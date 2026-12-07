// ============================================================
// Bible Controller
//
// Handles HTTP requests for the Bible domain.
// Sanitizes inputs, translates provider errors to HTTP responses.
// NEVER exposes internal stack traces.
// ============================================================

import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ParamsDictionary } from 'express-serve-static-core';
import { ParsedQs } from 'qs';
import { BibleService } from './bible.service';
import { BibleProviderError, BibleNotConfiguredError } from './bible.types';
import { supabaseAdmin } from '../../config/supabase';

// Lazy singleton service
let _service: BibleService | null = null;
function getService(): BibleService {
  if (!_service) {
    _service = new BibleService(supabaseAdmin);
  }
  return _service;
}

// ── Error translator ──────────────────────────────────────────

function handleBibleError(err: unknown, res: Response): void {
  if (err instanceof BibleNotConfiguredError) {
    res.status(503).json({
      success: false,
      error: 'Bible service is not configured on this server.',
    });
    return;
  }
  if (err instanceof BibleProviderError) {
    const status = err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    let message = err.message;
    if (err.providerCode === 'RATE_LIMITED') {
      message = 'Bible service is temporarily busy. Please try again shortly.';
    }
    res.status(status).json({ success: false, error: message });
    return;
  }
  // Unknown errors — don't leak internal details
  const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
  res.status(500).json({ success: false, error: msg });
}

// ── Helper: safely extract a string param ────────────────────

function param(req: Request, key: string): string {
  const val = req.params[key];
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

// ── Health ────────────────────────────────────────────────────

export const getBibleHealth: RequestHandler = async (_req, res) => {
  const service = getService();
  res.status(200).json({
    success: true,
    provider: 'helloao',
    configured: service.isConfigured(),
  });
};

// ── Bibles ────────────────────────────────────────────────────

export const listBibles: RequestHandler = async (_req, res) => {
  try {
    const bibles = await getService().listBibles();
    res.json({ success: true, data: { bibles } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

export const listLanguages: RequestHandler = async (_req, res) => {
  try {
    const languages = await getService().listLanguages();
    res.json({ success: true, data: { languages } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

export const listBiblesByLanguage: RequestHandler = async (req, res) => {
  try {
    const languageId = param(req, 'languageId');
    const bibles = await getService().listBiblesByLanguage(languageId);
    res.json({ success: true, data: { bibles } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

// ── Books ─────────────────────────────────────────────────────

export const listBooks: RequestHandler = async (req, res) => {
  try {
    const bibleId = param(req, 'bibleId');
    const books = await getService().listBooks(bibleId);
    res.json({ success: true, data: { books } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

// ── Chapters ──────────────────────────────────────────────────

export const listChapters: RequestHandler = async (req, res) => {
  try {
    const bibleId = param(req, 'bibleId');
    const bookId = param(req, 'bookId');
    const chapters = await getService().listChapters(bibleId, bookId);
    res.json({ success: true, data: { chapters } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

export const getChapter: RequestHandler = async (req, res) => {
  try {
    const bibleId = param(req, 'bibleId');
    const chapterId = param(req, 'chapterId');
    const chapter = await getService().getChapter(bibleId, chapterId);
    res.json({ success: true, data: { chapter } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

// ── Verse ─────────────────────────────────────────────────────

export const getVerse: RequestHandler = async (req, res) => {
  try {
    const bibleId = param(req, 'bibleId');
    const verseId = param(req, 'verseId');
    const verse = await getService().getVerse(bibleId, verseId);
    res.json({ success: true, data: { verse } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

// ── Search ────────────────────────────────────────────────────

export const searchBible: RequestHandler = async (req, res) => {
  try {
    const bibleId = param(req, 'bibleId');
    const q = String(req.query['q'] ?? '').trim();
    const limit = Math.min(Number(req.query['limit']) || 20, 50);
    const offset = Number(req.query['offset']) || 0;

    if (!q || q.length < 2) {
      res.status(400).json({ success: false, error: 'Search query must be at least 2 characters.' });
      return;
    }

    const result = await getService().search(bibleId, q, limit, offset);
    res.json({ success: true, data: result });
  } catch (err) {
    handleBibleError(err, res);
  }
};

// ── Preferences ───────────────────────────────────────────────

export const getPreference: RequestHandler = async (req, res) => {
  try {
    const userId = req.user!.id;
    const pref = await getService().getPreference(userId);
    res.json({ success: true, data: { preference: pref } });
  } catch (err) {
    handleBibleError(err, res);
  }
};

export const savePreference: RequestHandler = async (req, res) => {
  try {
    const userId = req.user!.id;
    const { bibleId } = req.body as { bibleId?: unknown };

    if (!bibleId || typeof bibleId !== 'string' || bibleId.trim().length === 0) {
      res.status(400).json({ success: false, error: 'bibleId is required.' });
      return;
    }

    const pref = await getService().savePreference(userId, bibleId.trim());
    res.json({ success: true, data: { preference: pref } });
  } catch (err) {
    handleBibleError(err, res);
  }
};
