"""Isolated contract tests. All writes go to in-memory fakes."""
import unittest
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx

from .app import app
from .core import API, Database


class Cases(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.uid, self.org, self.item = [str(uuid4()) for _ in range(3)]
        self.db = app.state.db = AsyncMock()
        self.db.verify.return_value = {"id": self.uid}
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                        base_url="http://test", headers={"x-organization-id": self.org})
        self.addAsyncCleanup(self.client.aclose)
        self.member = [{"status": "active", "roles": {"id": "1", "name": "MEMBER"}}]
        self.admin = [{"status": "active", "roles": {"id": "2", "name": "ADMIN"}}]

    async def test_health(self):
        r = await self.client.get("/health")
        self.assertEqual(r.json()["status"], "ok")

    async def test_confirmation(self):
        page = await self.client.get("/auth/verified")
        self.assertIn("MyChurchly", page.text)
        self.assertNotIn("__NONCE__", page.text)
        self.assertEqual((await self.client.post("/auth/verified", headers={"Authorization": "Bearer test"})).status_code, 403)
        self.db.verify.return_value["email_confirmed_at"] = "verified"
        self.assertEqual((await self.client.post("/auth/verified", headers={"Authorization": "Bearer test"})).status_code, 204)

    async def test_password_reset(self):
        self.db.anon = "public"
        self.db.client = AsyncMock()
        url = "/auth/verified/password"
        headers = {"Authorization": "Bearer test"}
        payload = {"password": "new-test-password"}
        self.assertEqual((await self.client.post(url, json=payload)).status_code, 401)
        self.assertEqual((await self.client.post(url, headers=headers, json={"password":"abc"})).status_code, 400)
        self.db.client.put.assert_not_called()
        for status, code in [(401, "expired"), (422, "same_password"), (422, "weak_password"), (429, "limit")]:
            self.db.client.put.return_value = httpx.Response(status, json={"code": code})
            response = await self.client.post(url, headers=headers, json=payload)
            self.assertEqual(response.status_code, status)
            self.assertNotIn(payload["password"], response.text)
        self.db.client.post.assert_not_called()
        self.db.client.put.return_value = httpx.Response(200, json={"id": self.uid})
        result = await self.client.post(url, headers=headers, json=payload)
        self.assertEqual(result.status_code, 204)
        expected = dict(headers, apikey="public")
        self.db.client.put.assert_awaited_with("/auth/v1/user", headers=expected, json=payload)
        self.db.client.post.assert_awaited_once_with("/auth/v1/logout?scope=global", headers=expected)

    async def test_missing_auth(self):
        app.state.db = Database(None, "anon", "dummy")
        for path in ("auth/session-bootstrap", "prayer-requests", "members", "announcements", "songbooks"):
            self.assertEqual((await self.client.get(API + "/" + path)).status_code, 401)

    async def test_bootstrap(self):
        grant = {"permissions": {"key": "members.read"}}
        role = {"id": "r", "name": "MEMBER", "display_name": "Member", "role_permissions": [grant]}
        self.db.query.side_effect = [[{"id": self.uid}], [
            {"id": self.item, "status": "active", "organizations": {"id": self.org}, "roles": role}]]
        r = await self.client.get(API + "/auth/session-bootstrap")
        self.assertEqual(r.json()["data"]["memberships"][0]["role"]["permissions"], ["members.read"])

    async def test_denied(self):
        for rows in ([], [{"status": "inactive"}], self.member):
            self.db.query.return_value = rows
            self.assertEqual((await self.client.get(API + "/members")).status_code, 403)

    async def test_members(self):
        self.db.query.side_effect = [self.admin, [{"user_id": self.uid, "id": self.item}], [{"id": self.uid}]]
        r = await self.client.get(API + "/members/")
        self.assertEqual(r.json()["data"][0]["profiles"]["id"], self.uid)

    async def test_visibility(self):
        self.db.query.side_effect = [self.member, [
            {"user_id": self.uid, "visibility": "PRIVATE"},
            {"user_id": "other", "visibility": "CHURCH"},
            {"user_id": "other", "visibility": "PRAYER_TEAM"}]]
        r = await self.client.get(API + "/prayer-requests?tab=all")
        self.assertEqual(r.json()["results"], 2)

    async def test_other_church(self):
        self.db.query.side_effect = [self.admin, [{"organization_id": "other"}]]
        r = await self.client.delete(API + "/prayer-requests/" + self.item)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.db.query.await_count, 2)

    async def test_prayer_creation(self):
        self.db.query.side_effect = [self.member, [{"id": self.item}], []]
        r = await self.client.post(API + "/prayer-requests", json={
            "title": " Test ", "request": "New", "user_id": "other", "organization_id": "other"})
        self.assertEqual(r.status_code, 201)
        payload = self.db.query.await_args_list[1].args[3]
        self.assertEqual((payload["user_id"], payload["organization_id"]), (self.uid, self.org))
        self.assertEqual(payload["visibility"], "PRAYER_TEAM")
        self.assertEqual(self.db.query.await_args.args[3]["action"], "prayer.created")

    async def test_announcements(self):
        self.db.query.side_effect = [self.admin, [{"id": self.item}], []]
        r = await self.client.post(API + "/announcements", json={"title": "Hello", "message": "Test"})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["message"], "Announcement created successfully")

    async def test_incremental_sync(self):
        endpoint = API + "/announcements"
        original = [{"id": str(i), "message": "A" * 250} for i in range(50)]

        async def load(rows, token="initial", membership=None):
            self.db.query.side_effect = [self.member if membership is None else membership, rows]
            return await self.client.get(endpoint, headers={"X-List-Version":token, "Accept-Encoding":"gzip"})

        full = await load(original)
        self.assertEqual(full.headers["content-encoding"], "gzip")
        self.assertEqual(full.json()["data"], original)
        version = full.headers["x-list-version"]
        same = await load(original, version)
        self.assertEqual((same.status_code, same.content), (204, b""))
        changed = [{"id":"new"}, original[3], {"id":"0","message":"edited"}, original[2]]
        delta = await load(changed, version)
        self.assertEqual(delta.json()["data"], [changed[0], 3, changed[2], 2])
        self.assertEqual(delta.headers["x-list-delta"], "1")
        self.assertEqual((await load(original, version, [])).status_code, 403)
        self.db.verify.return_value = {"id":str(uuid4())}
        separate = await load(original, version)
        self.assertNotIn("x-list-delta", separate.headers)
        self.assertEqual(separate.json()["data"], original)

    async def test_overview(self):
        self.db.query.side_effect = [self.admin, [{"id":"1", "collection_date":"2026-01-01","total_amount": "63245"}], [], [{"id":"2", "debit_date":"2026-01-01","amount": "39000"}], []]
        r = await self.client.get(API + "/accounts/overview")
        self.assertEqual(r.json()["data"]["net_balance"], 24245)



class MeetingCases(unittest.TestCase):
    def test_room(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from . import meetings
        from .core import Context, context
        from .app import error
        from .core import ApiError
        service = FastAPI(exception_handlers={ApiError: error})
        service.include_router(meetings.router)
        org = str(uuid4())
        db = AsyncMock()
        actor = Context(db, "host", org, {"name": "ADMIN"}, "Host")
        service.dependency_overrides[context] = lambda: actor
        self.addCleanup(meetings.rooms.clear)
        with TestClient(service) as client:
            path = meetings.PREFIX
            result = client.post(path, json={"title": "Test"})
            self.assertEqual(result.status_code, 201)
            data = result.json()["data"]
            self.assertEqual(client.post(path, json={"title": "Test"}).status_code, 409)
            item = data["id"]
            db.query.return_value = [{"created_by":"host", "organization_id":org,
                                      "message":"Join in MyChurchly · Meeting code: " + item}]
            with client.websocket_connect("/faithly/signal") as host:
                host.send_json({"token": data["token"]})
                self.assertEqual(host.receive_json()["type"], "ready")
                actor = Context(db, "member", org, {"name":"MEMBER"}, "Member")
                url = path + "/" + item
                self.assertEqual(client.get(path + "/status?rooms=1").json()["rooms"][0]["participants"], 1)
                self.assertEqual(client.post(url + "/end").status_code, 403)
                joined = client.post(url + "/join").json()["data"]
                with client.websocket_connect("/faithly/signal") as member:
                    member.send_json({"token": joined["token"]})
                    self.assertEqual(member.receive_json()["peers"][0]["name"], "Host")
                    self.assertEqual(host.receive_json()["type"], "join")
                    member.send_json({"type":"offer","to":"host","value":"test"})
                    self.assertEqual(host.receive_json(), {"type":"offer","from":"member","value":"test"})
                    member.close()
                    self.assertEqual(host.receive_json()["type"], "leave")
                actor = Context(db, "host", org, {"name":"ADMIN"})
                self.assertEqual(client.post(url + "/end").status_code, 204)
                self.assertEqual(host.receive()["code"], 4001)
