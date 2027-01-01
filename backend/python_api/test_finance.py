import base64
import io
import json
import time
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from openpyxl import load_workbook

from . import reset
from .core import ApiError, Context
from .exports import as_csv, as_excel


class FinanceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.c = Context(AsyncMock(), str(uuid4()), str(uuid4()), {})
        self.row = {"id": str(uuid4()), "total_amount": "15.25"}
        self.c.db.verify.return_value = {"id": self.c.uid}
        claims = {"amr": [{"method": "password", "timestamp": time.time()}]}
        token = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode()
        self.request = AsyncMock()
        self.request.headers = {"authorization": "Bearer dummy." + token + ".dummy"}
        self.addCleanup(reset.previews.pop, (self.c.org, self.c.uid), None)

    async def test_non_owner(self):
        self.c.db.query.return_value = []
        with self.assertRaises(ApiError) as error:
            await reset.preview(self.c)
        self.assertEqual(error.exception.status, 403)

    async def review(self):
        async def query(table, params, method="GET", body=None):
            if table == "organizations":
                return [{"id": self.c.org}]
            if table == reset.OFFER and (method == "DELETE" or "id" not in params):
                return [self.row]
            return []
        self.c.db.query.side_effect = query
        self.enterContext(patch.object(reset, "storage", return_value=httpx.Response(404)))
        preview = json.loads((await reset.preview(self.c)).body)
        self.assertEqual(preview["inflow"], "15.25")
        self.request.json.return_value = dict(confirmation="DELETE_WITH_RECEIPTS", token=preview["token"])

    async def test_stale_review(self):
        await self.review()
        self.row["total_amount"] = "16.00"
        with self.assertRaises(ApiError) as error:
            await reset.reset(self.request, self.c)
        self.assertEqual(error.exception.status, 409)
        self.assertTrue(all(len(call.args) == 2 for call in self.c.db.query.await_args_list))

    async def test_scoped_and_single_use(self):
        await self.review()
        self.assertEqual((await reset.reset(self.request, self.c))["credits"], 1)
        table, filters, method = self.c.db.query.await_args.args
        self.assertEqual((table, method), (reset.OFFER, "DELETE"))
        self.assertEqual(filters["organization_id"], "eq." + self.c.org)
        self.assertEqual(filters["id"], "in.(" + self.row["id"] + ")")
        with self.assertRaises(ApiError):
            await reset.reset(self.request, self.c)

    def test_spreadsheet(self):
        rows = [["Name", "Amount"], ["=1+1", 15.25], ["TOTAL", 15.25]]
        book = load_workbook(io.BytesIO(as_excel([("Statement", rows)])))
        self.assertEqual(book["Statement"]["A2"].data_type, "s")
        self.assertEqual(book["Statement"]["B3"].value, 15.25)
        self.assertIn("'=1+1,15.25", as_csv(rows).decode("utf-8-sig"))

