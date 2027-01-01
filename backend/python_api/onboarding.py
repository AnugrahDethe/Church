import asyncio
import logging
import re
import secrets
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends, Request

from .core import API, ApiError, Context, context, success, user, uuid_value

router = APIRouter(prefix=API)
join_lock = asyncio.Lock()


async def audit(db, uid, org, action, key, **extra):
    try:
        await db.query("audit_logs", {}, "POST", dict(
            user_id=uid, organization_id=org, action=action, entity_type=action.split(".")[0],
            entity_id=key, **extra))
    except (ApiError, httpx.HTTPError):
        logging.warning("Could not record %s", action)


async def org_values(db, name):
    async def rpc(fn, data):
        try:
            return await db.query("rpc/" + fn, {}, "POST", data)
        except ApiError:
            return None

    code, slug = await asyncio.gather(rpc("generate_church_code", {}), rpc("generate_org_slug", {"org_name": name}))
    if not code:
        for _ in range(100):
            code = "".join(secrets.choice(chars) for chars in ["ABCDEFGHJKLMNPQRSTUVWXYZ"] * 3 + ["23456789"] * 3)
            if not await db.query("organizations", {"select": "id", "church_code": "eq." + code}):
                break
        else:
            raise ApiError(500, "Could not generate unique church code")
    if not slug:
        base = re.sub(r"\s+", "-", re.sub(r"[^a-z0-9\s-]", "", name.lower())).strip("-")[:50]
        slug = base
        counter = 0
        while await db.query("organizations", {"select": "id", "slug": "eq." + slug}):
            counter += 1
            slug = f"{base}-{counter}"
    return code, slug


@router.post("/organizations", status_code=201)
async def create(request: Request, identity=Depends(user)):
    data = await request.json()
    name, country = data.get("name"), data.get("country", "IN")
    if not isinstance(name, str) or not 3 <= len(name) <= 100:
        raise ApiError(400, "Organization name must contain between 3 and 100 characters")
    if not isinstance(country, str) or len(country) != 2:
        raise ApiError(400, "String must contain exactly 2 character(s)")
    db, uid = request.app.state.db, identity["id"]
    code, slug = await org_values(db, name)
    try:
        org, = await db.query("organizations", {"select": "*"}, "POST", dict(
            name=name, country=country, church_code=code, slug=slug, owner_id=uid))
    except ApiError:
        raise ApiError(400, "Failed to create organization") from None
    oid = org["id"]
    try:
        system = await db.query("roles", {"select": "id,name,display_name,description", "organization_id": "is.null"})
        originals = {r["name"]: r["id"] for r in system}
        copied = await db.query("roles", {"select": "id,name"}, "POST", [
            dict(organization_id=oid, name=r["name"], display_name=r["display_name"], description=r.get("description"),
                 is_system=True, is_custom=False) for r in system])
        permissions = []
        for role in copied:
            grants = await db.query("role_permissions", {"select": "permission_id,granted",
                                                         "role_id": "eq." + originals[role["name"]]})
            permissions.extend(dict(g, role_id=role["id"]) for g in grants)
        if permissions:
            await db.query("role_permissions", {}, "POST", permissions)
        owner = next(role for role in copied if role["name"] == "CHURCH_OWNER")
        await db.query("memberships", {}, "POST", dict(
            organization_id=oid, user_id=uid, role_id=owner["id"], status="active", joined_via="created_org"))
    except Exception:
        await db.query("organizations", {"id": "eq." + oid, "owner_id": "eq." + uid}, "DELETE")
        raise ApiError(500, "Failed to initialize organization structure. Rolled back.") from None
    await audit(db, uid, oid, "organization.created", oid)
    return success(org)


async def lookup(db, code, joining=False):
    matches = await db.query("invitations", {
        "select": "id,organization_id,role_id,is_active,expires_at,max_uses,use_count,organizations(id,name,logo_url)",
        "code": "eq." + code})
    if len(matches) == 1:
        invite = matches[0]
        if not invite["is_active"]:
            raise ApiError(400, "This invite code is no longer active")
        if invite["expires_at"] and datetime.fromisoformat(invite["expires_at"]) < datetime.now(timezone.utc):
            raise ApiError(400, "This invite code has expired")
        if invite["max_uses"] is not None and invite["use_count"] >= invite["max_uses"]:
            raise ApiError(400, "This invite code has reached its usage limit")
        return invite["organizations"], invite
    orgs = await db.query("organizations", {"select": "id,name,logo_url", "church_code": "eq." + code,
                                              "is_active": "eq.true"})
    if len(orgs) != 1:
        raise ApiError(404, "Invalid code. Please check and try again." if joining else
                       "Invalid invite code. Please check the code and try again.")
    return orgs[0], {}


@router.get("/invitations/validate/{code}")
async def validate(code: str, request: Request):
    org, invite = await lookup(request.app.state.db, code.upper())
    return success(dict(organization=org, invitationId=invite.get("id"), type="invitation" if invite else "church_code"))


@router.post("/invitations/generate", status_code=201)
async def generate(request: Request, c: Context = Depends(context)):
    c.permit("invitations.manage")
    data = await request.json()
    payload = dict(organization_id=c.org, created_by=c.uid)
    if "roleId" in data:
        payload["role_id"] = uuid_value(data["roleId"])
    if "note" in data:
        if not isinstance(data["note"], str):
            raise ApiError(400, "Invalid note")
        payload["note"] = data["note"]
    payload["code"] = await c.db.query("rpc/generate_church_code", {}, "POST", {})
    invite, = await c.db.query("invitations", {"select": "*"}, "POST", payload)
    await audit(c.db, c.uid, c.org, "invitation.created", invite["id"])
    return success(invite)


@router.post("/invitations/join")
async def join(request: Request, identity=Depends(user)):
    code = (await request.json()).get("code")
    if not isinstance(code, str) or not 6 <= len(code) <= 10:
        raise ApiError(400, "Invalid code format")
    db, uid = request.app.state.db, identity["id"]
    code = code.upper()
    async with join_lock:
        org, invitation = await lookup(db, code, True)
        oid = org["id"]
        scope = {"organization_id": "eq." + oid}
        existing = await db.query("memberships", dict(scope, select="*", user_id="eq." + uid))
        if existing:
            return success(existing[0])
        role = invitation.get("role_id")
        if not role:
            roles = await db.query("roles", dict(scope, select="id", name="eq.MEMBER"))
            if len(roles) != 1:
                raise ApiError(500, "Failed to join church")
            role = roles[0]["id"]
        row, = await db.query("memberships", {"select": "*"}, "POST", dict(
            user_id=uid, organization_id=oid, role_id=role, status="active",
            joined_via="invitation", invitation_id=invitation.get("id")))
        if invitation:
            await db.query("invitations", {"id": "eq." + invitation["id"]}, "PATCH",
                           {"use_count": invitation["use_count"] + 1})
    await audit(db, uid, oid, "membership.created_via_invite", row["id"], metadata={"code": code})
    return success(row)

