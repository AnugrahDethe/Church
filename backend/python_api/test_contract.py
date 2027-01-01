"""Check the API against the route inventory captured before migration."""
import json
import unittest
from uuid import uuid4
from unittest.mock import AsyncMock

import httpx

from .app import app
from .core import API, ROOT, Database


def routes():
    inventory = json.loads((ROOT / "python_api/routes.json").read_text())
    for method, path in inventory:
        yield method, API + path.format(id=uuid4())


class RouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_routes(self):
        inventory = list(routes())
        self.assertGreater(len(inventory), 60)
        db = Database(None, "anon", "service")
        db.query = AsyncMock(return_value=[])
        app.state.db = db
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            for method, path in inventory:
                with self.subTest(method=method, path=path):
                    r = await client.request(method, path)
                    if "/bible/health" in path:
                        self.assertEqual(r.json(), {"success": True, "provider": "helloao", "configured": True})
                    elif "/debits/receipt-image/" in path:
                        self.assertEqual(r.text, "Receipt image not found")
                    elif "/invitations/validate/" in path:
                        self.assertEqual(r.status_code, 404)
                        self.assertIn("Invalid invite code", r.json()["message"])
                    else:
                        self.assertEqual(r.status_code, 401, r.text)
                        self.assertEqual(r.json()["message"], "Missing or invalid authorization token")
