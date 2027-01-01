import * as reading from '../lib/reading-cache';
// ============================================================
// Bible Service — Mobile
//
// All calls go to the Python backend.
// The mobile app NEVER contacts API.Bible directly.
// The API.Bible key is NEVER present in this file.
// ============================================================

import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import {
  BibleVersion,
  BibleLanguage,
  BibleBook,
  BibleChapterSummary,
  BibleChapterContent,
  BibleSearchResult,
  BiblePreference,
} from '../types/bible.types';

const BASE = `${CONFIG.API_URL}/bible`;

async function get<T>(path: string): Promise<T> {
  const cacheable = path !== '/preferences' && !path.includes('/search');
  const key = 'bible:v1:' + path;
  if (cacheable) {
    const cached = await reading.read<T>(key);
    if (cached !== undefined) return cached;
  }
  const res = await authenticatedFetch(`${BASE}${path}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error || 'Bible request failed');
  }
  if (cacheable) void reading.save(key, json.data, 7 * 86400000);
  return json.data as T;
}

// ── Languages ─────────────────────────────────────────────────

export async function getLanguages(): Promise<BibleLanguage[]> {
  const data = await get<{ languages: BibleLanguage[] }>('/languages');
  return data.languages;
}

export async function getBiblesByLanguage(languageId: string): Promise<BibleVersion[]> {
  const data = await get<{ bibles: BibleVersion[] }>(`/languages/${encodeURIComponent(languageId)}/bibles`);
  return data.bibles;
}

// ── Bibles ────────────────────────────────────────────────────

export async function getBibles(): Promise<BibleVersion[]> {
  const data = await get<{ bibles: BibleVersion[] }>('/bibles');
  return data.bibles;
}

// ── Books ─────────────────────────────────────────────────────

export async function getBooks(bibleId: string): Promise<BibleBook[]> {
  const data = await get<{ books: BibleBook[] }>(`/bibles/${encodeURIComponent(bibleId)}/books`);
  return data.books;
}

// ── Chapters ──────────────────────────────────────────────────

export async function getChapters(bibleId: string, bookId: string): Promise<BibleChapterSummary[]> {
  const data = await get<{ chapters: BibleChapterSummary[] }>(
    `/bibles/${encodeURIComponent(bibleId)}/books/${encodeURIComponent(bookId)}/chapters`
  );
  return data.chapters;
}

export async function getChapter(bibleId: string, chapterId: string): Promise<BibleChapterContent> {
  const data = await get<{ chapter: BibleChapterContent }>(
    `/bibles/${encodeURIComponent(bibleId)}/chapters/${encodeURIComponent(chapterId)}`
  );
  return data.chapter;
}

// ── Search ────────────────────────────────────────────────────

export async function searchBible(
  bibleId: string,
  query: string,
  limit = 20,
  offset = 0
): Promise<BibleSearchResult> {
  const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) });
  const data = await get<BibleSearchResult>(
    `/bibles/${encodeURIComponent(bibleId)}/search?${params.toString()}`
  );
  return data;
}

// ── Preferences ───────────────────────────────────────────────

export async function getBiblePreference(): Promise<BiblePreference | null> {
  const data = await get<{ preference: BiblePreference | null }>('/preferences');
  return data.preference;
}

export async function saveBiblePreference(bibleId: string): Promise<BiblePreference> {
  const res = await authenticatedFetch(`${BASE}/preferences`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
    },
    body: JSON.stringify({ bibleId }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || 'Failed to save Bible preference');
  return json.data.preference as BiblePreference;
}
