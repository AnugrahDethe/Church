import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import {
  getBibleHealth,
  listBibles,
  listLanguages,
  listBiblesByLanguage,
  listBooks,
  listChapters,
  getChapter,
  getVerse,
  searchBible,
  getPreference,
  savePreference,
} from './bible.controller';

const router = Router();

// ── Development health check ──────────────────────────────────
// Returns { configured: true/false } — NEVER returns the API key
router.get('/health', getBibleHealth);

// ── All remaining routes require authentication ───────────────
router.use(requireAuth);

// ── Languages (derived from available Bibles) ─────────────────
router.get('/languages', listLanguages);
router.get('/languages/:languageId/bibles', listBiblesByLanguage);

// ── Bible versions ────────────────────────────────────────────
router.get('/bibles', listBibles);

// ── Books ─────────────────────────────────────────────────────
router.get('/bibles/:bibleId/books', listBooks);

// ── Chapters ──────────────────────────────────────────────────
router.get('/bibles/:bibleId/books/:bookId/chapters', listChapters);
router.get('/bibles/:bibleId/chapters/:chapterId', getChapter);

// ── Verses ────────────────────────────────────────────────────
router.get('/bibles/:bibleId/verses/:verseId', getVerse);

// ── Search ────────────────────────────────────────────────────
router.get('/bibles/:bibleId/search', searchBible);

// ── User Preferences ──────────────────────────────────────────
router.get('/preferences', getPreference);
router.put('/preferences', savePreference);

export default router;
