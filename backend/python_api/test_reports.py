import io
import unittest
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

from openpyxl import load_workbook

from .core import ApiError, Context
from .exports import financial_report
from .reports import build_report, period


class Reports(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.context = Context(AsyncMock(), "user", "church", {"name": "ADMIN"})
        self.tables = {
            "offering_collections": [
                dict(id="1", collection_date="2025-03-31", total_amount="100.20"),
                dict(id="2", collection_date="2025-04-01", total_amount="10.01", location="Hall"),
                dict(id="3", collection_date="2026-03-31", total_amount="10.02", location="Hall"),
                dict(id="4", collection_date="2026-04-01", total_amount="999.99")],
            "debit_expenses": [
                dict(id="5", debit_date="2025-03-31", amount="5.10"),
                dict(id="6", debit_date="2025-04-01", amount="30.04", payment_method="UPI", expense="Water")],
        }

        for row in self.tables["offering_collections"]:
            row["collection_reference"] = "DON-" + row["id"]
        for row in self.tables["debit_expenses"]:
            row["debit_reference"] = "DEB-" + row["id"]

        async def query(table, params):
            if table == "organizations":
                self.assertEqual(params["id"], "eq.church")
                return [{"name": "Test Church"}]
            self.assertEqual(params["organization_id"], "eq.church")
            after = params.get("id", "gt.")[3:]
            # Simulate a server limit smaller than the requested page size.
            return [r for r in self.tables[table] if r["id"] > after][:1]

        self.context.db.query.side_effect = query
        self.query = {"financialYear": "2025-26"}

    async def test_period_reconciles(self):
        result = await build_report(self.context, self.query)
        s = result["summary"]
        self.assertEqual(s["opening_balance"], 95.10)
        self.assertEqual(s["total_offering"], 20.03)
        self.assertEqual(s["avg_offering"], 10.02)
        self.assertEqual(s["net_movement"], -10.01)
        self.assertEqual(s["closing_balance"], 85.09)
        self.assertEqual(result["expenses"][0]["expense"], "Water")
        self.assertEqual(result["locations"][0]["percentage"], 100)
        self.assertEqual(result["payment-methods"][0]["total_amount"], 30.04)
        self.assertEqual(len(result["financial-years"]), 1)
        self.assertEqual(len(result["monthly"]), 2)
        self.assertEqual([r["offering"] for r in result["yearly"]], [10.01, 10.02])

    async def test_download(self):
        request = SimpleNamespace(query_params=self.query)
        _, raw = await financial_report(self.context, request, True)
        book = load_workbook(io.BytesIO(raw))
        sheet = book.active
        ledger = book["Transactions"]
        self.assertEqual(ledger.max_row, 4)
        self.assertEqual(ledger["H4"].value, 85.09)
        self.assertEqual(ledger["B4"].value, "DON-3")
        values = {row[0]: row[1] for row in sheet.values}
        self.assertEqual(values["Closing balance"], 85.09)
        self.assertEqual(values["FY 2025-26"], 20.03)
        self.assertEqual(values["UPI"], 30.04)
        _, raw = await financial_report(self.context, request, False)
        self.assertIn("Closing balance,85.09", raw.decode("utf-8-sig"))

    async def test_no_activity(self):
        result = await build_report(self.context, {"year": "2027"})
        self.assertEqual(result["monthly"], [])
        s = result["summary"]
        self.assertEqual(s["opening_balance"], s["closing_balance"])
        self.assertEqual(s["offering_count"], 0)

    async def test_permission(self):
        self.context.role = {"name": "MEMBER"}
        with self.assertRaises(ApiError) as error:
            await build_report(self.context, {})
        self.assertEqual(error.exception.status, 403)
        self.context.db.query.assert_not_called()

    def test_dates(self):
        for start, end in [("2026-02-29", "2026-03-01"), ("2026-02-01", "2026-01-01")]:
            with self.assertRaises(ApiError):
                period({"period":"CUSTOM", "startDate": start, "endDate": end})
        self.assertEqual(period({"period":"LAST_3_MONTHS"}, date(2026, 3, 31))[0], "2026-01-01")
        self.assertEqual(period({"period":"THIS_FY"}, date(2026, 3, 31))[0], "2025-04-01")
