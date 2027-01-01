"""HelloAO provider and per-user reading preferences."""
import asyncio
import json
import os
import re
import time
from collections import OrderedDict

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from .core import API, ApiError, now, user

BASE = os.getenv("FREE_USE_BIBLE_BASE_URL", "https://bible.helloao.org/api").rstrip("/")
LANGS = set("eng hin ben tel mar tam urd guj kan mal pan ory ori asm mai san kas nep kok snd mni doi sat bod".split())
NT = set("MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split())
router = APIRouter(prefix=API + "/bible")
protected = APIRouter(dependencies=[Depends(user)])
cache = OrderedDict()


class BibleError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


async def bible_error(request, exc):
    return JSONResponse({"success": False, "error": exc.message}, exc.status)


def result(**fields):
    return {"success": True, "data": fields}


@router.get("/health")
async def health():
    return {"success": True, "provider": "helloao", "configured": True}


async def fetch(path, ttl=604800):
    if not re.fullmatch(r"[A-Za-z0-9_./-]+", path) or ".." in path:
        raise BibleError(404, "Bible content not found")
    if path in cache and cache[path][0] > time.monotonic():
        cache.move_to_end(path)
        return cache[path][1]
    async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
        for attempt in range(3):
            try:
                r = await client.get(BASE + "/" + path, headers={"Accept": "application/json"})
                if r.is_success:
                    data = r.json()
                    cache[path] = (time.monotonic() + ttl, data)
                    if len(cache) > 500:
                        cache.popitem(last=False)
                    return data
                if r.status_code == 404:
                    raise BibleError(404, "Bible content not found")
                if r.status_code < 500 or attempt == 2:
                    raise BibleError(r.status_code, f"Bible provider error: {r.status_code}")
            except (httpx.HTTPError, ValueError) as exc:
                if attempt == 2:
                    raise BibleError(503, "Bible provider request timed out" if isinstance(exc, httpx.TimeoutException)
                                     else "Unable to connect to Bible provider") from None
            await asyncio.sleep(0.5 * (attempt + 1))


def license_info(item):
    return {"copyright": "License: " + item["licenseUrl"]} if item.get("licenseUrl") else {}


async def versions():
    rows = (await fetch("available_translations.json"))["translations"]
    return [dict(id=v["id"], name=v["name"], abbreviation=v.get("shortName"), description=v.get("englishName"),
                 language=dict(id=v["language"], name=v["languageName"], nameLocal=v["languageName"],
                               scriptDirection="RTL" if v.get("textDirection") == "rtl" else "LTR"),
                 **license_info(v)) for v in rows]


@protected.get("/languages")
async def languages():
    values = {}
    for v in await versions():
        lang = v["language"]
        if lang["id"].lower() in LANGS:
            values.setdefault(lang["id"], lang)
    return result(languages=sorted(values.values(), key=lambda row: row["name"].casefold()))


@protected.get("/languages/{language}/bibles")
async def filtered(language: str):
    return result(bibles=[v for v in await versions() if v["language"]["id"] == language])


@protected.get("/bibles")
async def bibles():
    return result(bibles=await versions())


@protected.get("/bibles/{version}/books")
async def books(version: str):
    rows = (await fetch(version + "/books.json"))["books"]
    return result(books=[dict(id=b["id"], bibleId=version, abbreviation=b["id"], name=b["name"],
                              testament="NT" if b["id"] in NT else "OT") for b in rows])


@protected.get("/bibles/{version}/books/{book}/chapters")
async def chapters(version: str, book: str):
    rows = (await fetch(version + "/books.json"))["books"]
    item = next((b for b in rows if b["id"] == book), None)
    if not item:
        raise BibleError(404, "Book not found")
    return result(chapters=[dict(id=f"{book}.{i}", bibleId=version, bookId=book, number=str(i),
                                 reference=f"{item['name']} {i}") for i in range(1, item["numberOfChapters"] + 1)])


@protected.get("/bibles/{version}/chapters/{chapter}")
async def content(version: str, chapter: str):
    if "." not in chapter:
        raise BibleError(500, "FreeUseBibleProvider expects chapterId in format 'BOOK.CHAPTER' e.g. 'JHN.3'")
    book, num = chapter.split(".")[:2]
    doc = await fetch(f"{version}/{book}/{num}.json", 86400)

    def adjacent(ref):
        if ref:
            return dict(id=f"{ref['book']}.{ref['chapter']}", bibleId=version,
                        bookId=ref["book"], number=str(ref["chapter"]))

    return result(chapter=dict(id=f"{book}.{num}", bibleId=version, bookId=book, number=num,
                               reference=f"{doc['book']['name']} {num}", **license_info(doc["translation"]),
                               content=json.dumps(doc["chapter"]["content"], ensure_ascii=False, separators=(",", ":")),
                               next=adjacent(doc.get("nextChapterReference")),
                               previous=adjacent(doc.get("previousChapterReference"))))


@protected.get("/bibles/{version}/verses/{verse}")
async def verse(version: str, verse: str):
    raise BibleError(501, "Verse endpoint not natively supported by HelloAO static API")


@protected.get("/bibles/{version}/search")
async def search(version: str, q: str = ""):
    if len(q.strip()) < 2:
        raise BibleError(400, "Search query must be at least 2 characters.")
    raise BibleError(501, "Search is not supported by the Free Use Bible API")


@protected.api_route("/preferences", methods=["GET", "PUT"])
async def preferences(request: Request, identity=Depends(user)):
    params = {"select": "user_id,bible_id,updated_at"}
    save = request.method == "PUT"
    body = None
    if save:
        value = (await request.json()).get("bibleId")
        if not isinstance(value, str) or not value.strip():
            raise BibleError(400, "bibleId is required.")
        params["on_conflict"] = "user_id"
        body = dict(user_id=identity["id"], bible_id=value.strip(), updated_at=now())
    else:
        params["user_id"] = "eq." + identity["id"]
    try:
        rows = await request.app.state.db.query("user_bible_preferences", params, "POST" if save else "GET", body)
    except ApiError:
        rows = []
    if not rows:
        if save:
            raise BibleError(500, "Failed to save Bible preference")
        return result(preference=None)
    row = rows[0]
    return result(preference=dict(userId=row["user_id"], bibleId=row["bible_id"], updatedAt=row["updated_at"]))


router.include_router(protected)

