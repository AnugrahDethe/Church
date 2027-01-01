"""Shared Supabase access, authorization and response formats."""
import asyncio
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

import httpx
from dotenv import load_dotenv
from fastapi import Request

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
API = "/api/" + os.getenv("API_VERSION", "v1")
PROFILE = "id,full_name,display_name,avatar_url,preferred_language,is_platform_admin,onboarding_completed"
ROLES = "roles(id,name,display_name,role_permissions(permissions(key)))"
MEMBERSHIPS = "id,status,title,organizations(id,name,slug,church_code,logo_url)," + ROLES


class ApiError(Exception):
    def __init__(self, status, message, **extra):
        self.status = status
        self.body = {"status": "error", "message": message, **extra}
        super().__init__(message)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def success(data, **extra):
    return {"status": "success", "data": data, **extra}


def uuid_value(value):
    try:
        return str(UUID(value))
    except (TypeError, ValueError, AttributeError):
        raise ApiError(400, "Invalid ID") from None


def role_details(role):
    if not role:
        return None
    grants = ((entry.get("permissions") or {}).get("key") for entry in role.get("role_permissions") or [])
    return {"id": role["id"], "name": role["name"], "displayName": role.get("display_name"),
            "permissions": [key for key in grants if key]}


class Database:
    def __init__(self, client, anon, service):
        self.client = client
        self.anon = anon
        self.service = service

    async def verify(self, token):
        if not token:
            raise ApiError(401, "Missing or invalid authorization token")
        r = await self.client.get("/auth/v1/user", headers={
            "apikey": self.anon, "Authorization": "Bearer " + token})
        if r.status_code >= 500:
            raise ApiError(503, "Authentication service unavailable")
        if r.status_code != 200 or not r.json().get("id"):
            raise ApiError(401, "Invalid or expired token")
        return r.json()

    async def query(self, table, params, method="GET", body=None):
        headers = {"apikey": self.service, "Authorization": "Bearer " + self.service}
        if method != "GET" and not table.startswith("rpc/"):
            headers["Prefer"] = "return=representation" if "select" in params else "return=minimal"
        if "on_conflict" in params:
            headers["Prefer"] += ",resolution=merge-duplicates"
        r = await self.client.request(method, "/rest/v1/" + table, params=params, json=body, headers=headers)
        if r.is_error:
            if table in {"prayer_requests", "announcements"} and method == "GET" and r.status_code == 404:
                return []
            failure = ApiError(500, "Database request failed")
            if "application/json" in r.headers.get("content-type", ""):
                failure.db_code = r.json().get("code")
            raise failure
        return r.json() if r.content else []


async def user(request: Request):
    header = request.headers.get("authorization", "")
    token = header[7:] if header.startswith("Bearer ") else request.query_params.get("token", "")
    return await request.app.state.db.verify(token.strip())


@dataclass
class Context:
    db: Database
    uid: str
    org: str
    role: dict
    display: str = "Church member"

    def permit(self, key):
        elevated = {"ADMIN", "OWNER", "CHURCH_OWNER", "ADMINISTRATOR", "PASTOR", "TREASURER"}
        if self.role.get("name", "").upper() not in elevated and key not in self.role.get("permissions", []):
            raise ApiError(403, "Missing required permission: " + key)


async def context(request: Request):
    identity = await user(request)
    uid = identity["id"]
    display = (identity.get("user_metadata") or {}).get("full_name")
    display = display.strip()[:80] if isinstance(display, str) and display.strip() else "Church member"
    org = request.headers.get("x-organization-id") or request.query_params.get("orgId")
    if not org:
        raise ApiError(400, "Organization ID header or parameter is missing")
    db = request.app.state.db
    try:
        org = uuid_value(org)
        rows = await db.query("memberships", {"user_id": "eq." + uid, "organization_id": "eq." + org,
                                               "select": "status," + ROLES})
    except (ApiError, httpx.HTTPError):
        rows = []
    if len(rows) != 1:
        raise ApiError(403, "You are not a member of this organization")
    if rows[0]["status"] != "active":
        raise ApiError(403, "Membership status is " + rows[0]["status"])
    return Context(db, uid, org, role_details(rows[0].get("roles")) or {}, display)


async def bootstrap(request: Request):
    identity = await user(request)
    uid = identity["id"]
    db = request.app.state.db
    profiles, memberships = await asyncio.gather(
        db.query("profiles", {"id": "eq." + uid, "select": PROFILE}),
        db.query("memberships", {"user_id": "eq." + uid, "status": "eq.active", "select": MEMBERSHIPS}))
    if not profiles:
        name = (identity.get("user_metadata") or {}).get("full_name") or (identity.get("email") or "").split("@")[0]
        profiles = await db.query("profiles", {"select": PROFILE}, "POST", {"id": uid, "full_name": name})
    return success({"profile": profiles[0], "memberships": [
        {"membershipId": m["id"], "organization": m["organizations"], "status": m["status"],
         "title": m.get("title"), "role": role_details(m.get("roles"))} for m in memberships]})

