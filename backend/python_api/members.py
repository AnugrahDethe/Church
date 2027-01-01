from fastapi import APIRouter, Depends, Request

from .transfer import synced
from .core import API, ApiError, Context, context, now, success, uuid_value

router = APIRouter(prefix=API + "/members")
FIELDS = "id,user_id,status,created_at,roles(id,name,display_name)"


async def with_profiles(c, memberships):
    ids = sorted({m["user_id"] for m in memberships if m["user_id"]})
    profiles = {}
    if ids:
        try:
            rows = await c.db.query("profiles", {
                "select": "id,full_name,avatar_url,phone", "id": "in.(" + ",".join(ids) + ")"})
            profiles = {p["id"]: p for p in rows}
        except ApiError:
            pass
    return [dict(id=m["id"], user_id=m["user_id"], status=m.get("status") or "active",
                 title=m.get("title") or None, joined_at=m.get("joined_at") or m.get("created_at") or now(),
                 profiles=profiles.get(m["user_id"]), roles=m.get("roles")) for m in memberships]


@router.get("")
async def members(request: Request, c: Context = Depends(context)):
    c.permit("members.read")
    rows = await c.db.query("memberships", {"organization_id": "eq." + c.org, "select": FIELDS})
    return synced(request, c, await with_profiles(c, rows))


@router.get("/{member}")
async def detail(member: str, c: Context = Depends(context)):
    c.permit("members.read")
    rows = await c.db.query("memberships", {"organization_id": "eq." + c.org,
                                            "id": "eq." + uuid_value(member), "select": FIELDS})
    if not rows:
        raise ApiError(404, "Member not found")
    return success((await with_profiles(c, rows))[0])


@router.patch("/{member}/role")
async def change(member: str, request: Request, c: Context = Depends(context)):
    c.permit("members.update")
    body = await request.json()
    role = body.get("role") if isinstance(body, dict) else None
    if not isinstance(role, str) or not role:
        raise ApiError(400, "Role is required")
    filters = {"organization_id": "eq." + c.org, "id": "eq." + uuid_value(member)}
    if not await c.db.query("memberships", dict(filters, select="id")):
        raise ApiError(404, "Member not found in this organization")
    for scope in ["eq." + c.org, "is.null"]:
        roles = await c.db.query("roles", {"select": "id,name", "organization_id": scope,
                                            "name": "ilike." + role})
        roles = [r for r in roles if r["name"].casefold() == role.casefold()]
        if len(roles) == 1:
            break
    if len(roles) != 1 and role.upper() in {"ADMIN", "ADMINISTRATOR"}:
        roles = await c.db.query("roles", {"select": "id", "organization_id": "eq." + c.org,
                                            "name": "in.(PASTOR,SECRETARY,CHURCH_OWNER)", "limit": 1})
    if len(roles) != 1:
        raise ApiError(404, f"Role '{role}' not found")
    updated = await c.db.query("memberships", dict(filters, select=FIELDS), "PATCH", {"role_id": roles[0]["id"]})
    if not updated:
        raise ApiError(404, "Member not found")
    return success((await with_profiles(c, updated))[0])

