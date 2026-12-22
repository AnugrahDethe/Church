import argparse
import concurrent.futures
import io
import json
import os
import sys

import pymupdf
from PIL import Image
import pytesseract

DEFAULT_TESSERACT_PATHS = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
]


def resolve_tesseract_cmd() -> str:
    for p in DEFAULT_TESSERACT_PATHS:
        if os.path.exists(p):
            return p
    return "tesseract"


def ocr_single_region(args: tuple[int, int, bytes, str]) -> dict:
    page_num, half_idx, png_bytes, lang = args
    img = Image.open(io.BytesIO(png_bytes))
    text = pytesseract.image_to_string(img, lang=lang, config="--psm 6")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return {"pageNumber": page_num, "halfIndex": half_idx, "lines": lines}


def main() -> None:
    parser = argparse.ArgumentParser(description="OCR scanned PDF from stdin")
    parser.add_argument("--lang", default="hin+eng", help="Tesseract language(s)")
    parser.add_argument("--tessdata-dir", default="", help="Path to tessdata directory")
    parser.add_argument("--dpi", type=int, default=230, help="Render DPI for OCR")
    parser.add_argument("--pages", default="")
    args = parser.parse_args()

    pytesseract.pytesseract.tesseract_cmd = resolve_tesseract_cmd()
    if args.tessdata_dir:
        os.environ["TESSDATA_PREFIX"] = os.path.abspath(args.tessdata_dir)

    pdf_bytes = sys.stdin.buffer.read()
    if not pdf_bytes:
        print("[]")
        return

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    total_pages = len(doc)
    tasks: list[tuple[int, int, bytes, str]] = []

    selected = [int(n) - 1 for n in args.pages.split(",") if n]
    for idx in selected or range(total_pages):
        page = doc.load_page(idx)
        pix = page.get_pixmap(dpi=args.dpi)
        # Detect 2-up landscape spreads (two facing book pages on one PDF page)
        if pix.width > pix.height * 1.15:
            full_img = Image.open(io.BytesIO(pix.tobytes("png")))
            w, h = full_img.size
            mid = w // 2
            for half_idx, box in enumerate([(0, 0, mid, h), (mid, 0, w, h)]):
                crop_buf = io.BytesIO()
                full_img.crop(box).save(crop_buf, format="PNG")
                tasks.append((idx + 1, half_idx, crop_buf.getvalue(), args.lang))
        else:
            tasks.append((idx + 1, 0, pix.tobytes("png"), args.lang))
    doc.close()

    total_tasks = len(tasks)
    print(f"PROGRESS:0/{total_tasks}", file=sys.stderr, flush=True)

    results: list[dict] = []
    workers = min(4, max(1, os.cpu_count() or 2))
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
        futures = [executor.submit(ocr_single_region, task) for task in tasks]
        completed = 0
        for fut in concurrent.futures.as_completed(futures):
            results.append(fut.result())
            completed += 1
            print(f"PROGRESS:{completed}/{total_tasks}", file=sys.stderr, flush=True)

    results.sort(key=lambda item: (item["pageNumber"], item["halfIndex"]))
    output = [{"pageNumber": r["pageNumber"], "lines": r["lines"]} for r in results]
    sys.stdout.buffer.write(json.dumps(output, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
