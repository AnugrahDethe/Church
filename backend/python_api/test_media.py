import unittest
from unittest.mock import patch

from . import songbooks, video
from .core import Context


class MediaTests(unittest.IsolatedAsyncioTestCase):
    async def test_bundled_editions(self):
        for digest in songbooks.EDITIONS:
            with patch.object(songbooks.hashlib, "sha256") as checksum:
                checksum.return_value.hexdigest.return_value = digest
                records = await songbooks.parse(b"", "", {})
                self.assertTrue(records)

    async def test_pdf(self):
        import pymupdf
        with pymupdf.open() as document:
            document.new_page().insert_text((72, 72), "Song 1. Sample heading\nFirst test paragraph\nSecond test paragraph")
            raw = document.tobytes()
        records = await songbooks.parse(raw, "English", {})
        self.assertEqual(records[0]["song_number"], 1)
        self.assertIn("First test paragraph", records[0]["lyrics"])

    def test_sfu_session(self):
        c = Context(None, "person", "church", {})
        with patch.multiple(video, KEY="test", SECRET="x" * 40, LARGE=True):
            session = video.session(c, "wss://example.invalid", "room", "Title", True)
            claims = video.api.TokenVerifier(video.KEY, video.SECRET).verify(session["token"])
        self.assertEqual(session["provider"], "sfu")
        self.assertEqual(claims.identity, c.uid)
        self.assertEqual(claims.video.room, "faithly-church-room")
