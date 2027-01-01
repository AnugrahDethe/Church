"""Songbook imports, shared storage and one-hour import status records."""
import asyncio
import base64
import hashlib
import json
import logging
import re
import sys
from datetime import datetime, timezone
from uuid import uuid4

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, Request

from .church import read_books
from .core import API, ROOT, ApiError, Context, context, now, success
from .storage import put

router = APIRouter(prefix=API + "/songbooks")
HOME = ROOT / "storage" / "songbooks"
EDITIONS = {
    "0019697b60c9bbfc8c1bcc99687d80501f38b0192012f089558052b6384054ed": ("hindi-songs.json", "Hindi"),
    "b2be78037c79036af346b28f446a54eab000df0e8a356c28cc6c066ebddc35f7": ("songs.json", "Marathi"),
}
write_lock = asyncio.Lock()
jobs = None


def current_jobs():
    global jobs
    if jobs is None:
        try:
            saved = json.loads((HOME / "_jobs.json").read_text(encoding="utf8"))
        except (OSError, ValueError):
            saved = []
        jobs = {j["jobId"]: j for j in saved}
        for j in jobs.values():
            if j["status"] == "processing":
                j.update(status="failed", error="Server restarted during processing. Please upload again.")
    for key, value in list(jobs.items()):
        elapsed = datetime.now(timezone.utc) - datetime.fromisoformat(value["createdAt"])
        if elapsed.total_seconds() > 3600:
            del jobs[key]
    return jobs


def persist():
    HOME.mkdir(parents=True, exist_ok=True)
    temp = HOME / "_jobs.tmp"
    temp.write_text(json.dumps(list(jobs.values()), ensure_ascii=False), encoding="utf8")
    temp.replace(HOME / "_jobs.json")


async def save(c, books):
    HOME.mkdir(parents=True, exist_ok=True)
    path = HOME / (c.org + ".json")
    data = json.dumps(books, ensure_ascii=False).encode()
    temp = path.with_suffix(".tmp")
    await asyncio.to_thread(temp.write_bytes, data)
    temp.replace(path)
    try:
        await put(c.db, "songbooks", path.name, data, "application/json")
    except (httpx.HTTPError, ApiError):
        logging.warning("Songbook saved locally only")


@router.get("/jobs")
async def list_jobs(c: Context = Depends(context)):
    return success([j for j in current_jobs().values() if j["organization_id"] == c.org])


@router.get("/jobs/{key}")
async def progress(key: str, c: Context = Depends(context)):
    job = current_jobs().get(key)
    if not job or job["organization_id"] != c.org:
        raise ApiError(404, "Import job not found")
    return success(job)


@router.delete("/{book}")
async def delete(book: str, c: Context = Depends(context)):
    c.permit("songs.manage")
    async with write_lock:
        original = await read_books(c)
        remaining = [b for b in original if b["id"] != book]
        if len(original) == len(remaining):
            raise ApiError(404, "Songbook not found")
        await save(c, remaining)
    return {"status": "success", "message": "Songbook deleted"}


def parse_pages(pages, language, lang):
    section = {"hin": "गीत", "mar": "गीते"}.get(lang, "Hymns")
    songs, fallback = [], []
    current = None
    digits = str.maketrans("०१२३४५६७८९", "0123456789")
    header = re.compile(r"^(?:(song|hymn|गीत|भजन|गाणे)\s*(?:no\.?|क्र\.?)?\s*)?(\d{1,4})(?:[.।:)-]?\s+|[.।:)-]|\s*$)(.*)$", re.I)
    cross = re.compile(r"^(?:T[eao]l|T[ae]m|Mar|Eng|Hin|तेल|तम|तन|ग७)\b", re.I)
    stanza = re.compile(r"^(\d{1,2}\s*[.),]|धृ|॥\s*धृ|कोरस|chorus|refrain)", re.I)

    def entry(number, title, page):
        return dict(song_number=number, title=title[:120], section=section, language=language,
                    printed_page="", pdf_page=page, verse="", lyrics="")

    for page, raw in pages:
        lines = [s.strip() for s in raw if s.strip() and not re.fullmatch(
            r"(?:\d+\s+)?(?:सिय्योन के गीत|सीयोनाची गीते|अधिक गीत|भजन संहिता)(?:\s+\d+)?", s.strip())]
        if not lines or any(re.search(r"table of contents|विषय\s*सूची|पहिली पंक्ती|गीतों की पहली पंक्तियों", s, re.I) for s in lines):
            continue
        single = entry(len(fallback)+1, lines[0], page)
        single["lyrics"] = "\n".join(lines[1:] or lines)
        fallback.append(single)
        for line in lines:
            norm = line.translate(digits)
            match = header.match(norm)
            if match:
                explicit, num, title = match.groups()
                num = int(num)
                tune = cross.match(title)
                previous = current["song_number"] if current else 0
                if 0 < num <= 2000 and (explicit or tune or not current or previous < num <= previous+5):
                    current = entry(num, "" if tune else title, page)
                    songs.append(current)
                    continue
            if not current:
                continue
            if not current["title"] and re.fullmatch(r"\(.{2,60}\)", line):
                current["verse"] = line
                continue
            current["title"] = current["title"] or line[:120]
            if current["lyrics"]:
                current["lyrics"] += "\n\n" if stanza.match(norm) else "\n"
            current["lyrics"] += line
    seen = set()
    for song in songs:
        while song["song_number"] in seen:
            song["song_number"] += 1
        seen.add(song["song_number"])
        song["title"] = song["title"] or f"Song {song['song_number']}"
        song["lyrics"] = song["lyrics"] or song["title"]
    return sorted(songs, key=lambda s: s["song_number"]) or fallback


def extract(raw):
    import pymupdf
    with pymupdf.open(stream=raw, filetype="pdf") as doc:
        return [(page.number+1, page.get_text(sort=True).splitlines()) for page in doc]


async def recognize(raw, lang, missing, job):
    process = await asyncio.create_subprocess_exec(
        sys.executable, str(ROOT / "scripts" / "ocr_pdf.py"), "--lang", lang,
        "--tessdata-dir", str(ROOT / "tessdata"), "--pages", ",".join(map(str, missing)),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    async def monitor():
        async for line in process.stderr:
            match = re.match(rb"PROGRESS:(\d+)/(\d+)", line)
            if match:
                done, total = map(int, match.groups())
                job.update(processedPages=done, totalPages=total)
                if done % 10 == 0 or done == total:
                    persist()
    try:
        process.stdin.write(raw)
        process.stdin.close()
        _, output, code = await asyncio.gather(monitor(), process.stdout.read(), process.wait())
        if code:
            raise ValueError("OCR failed")
        return json.loads(output)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


async def parse(raw, language, job):
    known = EDITIONS.get(hashlib.sha256(raw).hexdigest())
    if known:
        path = ROOT / "songbooks" / known[0]
        return [dict(s, language=known[1], printed_page=str(s["printed_page"])) for s in
                json.loads(path.read_text(encoding="utf-8-sig"))]
    lang = next((v for k, v in [("hindi","hin"),("हिन्दी","hin"),("marathi","mar"),("मराठी","mar"),
                                ("english","eng")] if k in language.lower()), "hin+mar+eng")
    pages = await asyncio.to_thread(extract, raw)
    missing = []
    for num, lines in pages:
        text = "".join(lines)
        if not any(ch.isalpha() for ch in text) or (lang in ("hin","mar") and not re.search(r"[\u0900-\u097f]", text)):
            missing.append(num)
    if missing:
        ocr = await recognize(raw, lang, missing, job)
        replacements = {}
        for row in ocr:
            if row["lines"]:
                replacements.setdefault(row["pageNumber"], []).append(row["lines"])
        pages = [(n, part) for n, lines in pages for part in replacements.get(n, [lines])]
    return parse_pages(pages, language, lang)


async def process_pdf(c, job, raw, language, subtitle, filename):
    try:
        songs = await parse(raw, language, job)
        if not songs:
            job.update(status="failed", error="Could not extract text from this PDF.")
            return
        title = job["title"]
        language = songs[0]["language"]
        summary = dict(id="custom-" + str(uuid4()), organization_id=c.org, title=title,
                       subtitle=subtitle or f"{language} ({len(songs)} Songs)", language=language,
                       pdf_filename=filename or title + ".pdf", song_count=len(songs), created_by=c.uid, created_at=now())
        async with write_lock:
            await save(c, [dict(summary, songs=songs), *await read_books(c)])
        job.update(status="completed", songbook=summary)
    except Exception:
        job.update(status="failed", error="Failed to process PDF songbook")
        logging.warning("PDF import failed for %s", job["jobId"])
    finally:
        persist()


@router.post("/upload-pdf", status_code=202)
async def upload(request: Request, tasks: BackgroundTasks, c: Context = Depends(context)):
    c.permit("songs.manage")
    if request.headers.get("content-type", "").startswith("multipart/form-data"):
        async with request.form() as form:
            data = dict(form)
            file = form.get("file")
            if file and hasattr(file, "read"):
                data["filename"] = file.filename
                raw = await file.read()
            else:
                raw = b""
    else:
        data = await request.json()
        raw = b""
    if not raw and isinstance(data.get("pdfBase64"), str):
        try:
            raw = base64.b64decode(data["pdfBase64"].split(",")[-1])
        except ValueError:
            raw = b""
    title = str(data.get("title") or "").strip()
    if not title:
        raise ApiError(400, "Songbook title is required")
    if not raw:
        raise ApiError(400, "Uploaded PDF file is empty or missing")
    job = dict(jobId="job-" + str(uuid4()), organization_id=c.org, title=title,
               status="processing", processedPages=0, totalPages=0, createdAt=now())
    current_jobs()[job["jobId"]] = job
    persist()
    tasks.add_task(process_pdf, c, job, raw, str(data.get("language") or "").strip() or "Hindi",
                   str(data.get("subtitle") or "").strip(), str(data.get("filename") or "").strip())
    return success(job.copy())

