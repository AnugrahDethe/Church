// ============================================================
// Bible Service
//
// Orchestrates BibleProvider + Cache + Supabase preferences.
// Does NOT depend directly on API.Bible — uses the BibleProvider interface.
// ============================================================

import { SupabaseClient } from '@supabase/supabase-js';
import {
  BibleProvider,
  BibleVersion,
  BibleBook,
  BibleChapterSummary,
  BibleChapterContent,
  BibleVerse,
  BibleSearchResult,
  BiblePreference,
  BibleNotConfiguredError,
  BibleProviderError,
} from './bible.types';
import { bibleCache, cacheKeys, BIBLE_CACHE_TTL } from './bible.cache';
import { freeUseBibleProvider } from './providers/free-use-bible.provider';
import { logger } from '../../utils/logger';

export class BibleService {
  private readonly provider: BibleProvider;

  constructor(
    private readonly supabase: SupabaseClient,
    provider?: BibleProvider
  ) {
    this.provider = provider ?? freeUseBibleProvider;
  }

  // ── Configuration ──────────────────────────────────────────

  isConfigured(): boolean {
    return true; // Free Use Bible API needs no configuration
  }

  // ── Bibles ─────────────────────────────────────────────────

  async listBibles(): Promise<BibleVersion[]> {
    const cacheKey = cacheKeys.bibles();
    const cached = bibleCache.get<BibleVersion[]>(cacheKey);
    if (cached) return cached;

    const bibles = await this.provider.listBibles();
    bibleCache.set(cacheKey, bibles, BIBLE_CACHE_TTL.BIBLES);
    return bibles;
  }

  /** Returns unique languages from available Bibles, sorted by name */
  async listLanguages() {
    const bibles = await this.listBibles();
    const langMap = new Map<string, BibleVersion['language']>();
    for (const bible of bibles) {
      if (!langMap.has(bible.language.id)) {
        langMap.set(bible.language.id, bible.language);
      }
    }
    // Filter to Indian languages + English
    const allowedLanguageCodes = new Set([
      'eng', // English
      'hin', // Hindi
      'ben', // Bengali
      'tel', // Telugu
      'mar', // Marathi
      'tam', // Tamil
      'urd', // Urdu
      'guj', // Gujarati
      'kan', // Kannada
      'mal', // Malayalam
      'pan', // Punjabi
      'ory', 'ori', // Odia
      'asm', // Assamese
      'mai', // Maithili
      'san', // Sanskrit
      'kas', // Kashmiri
      'nep', // Nepali
      'kok', // Konkani
      'snd', // Sindhi
      'mni', // Manipuri
      'doi', // Dogri
      'sat', // Santali
      'bod', // Bodo
    ]);

    return Array.from(langMap.values())
      .filter(lang => allowedLanguageCodes.has(lang.id.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Returns Bibles filtered by language ID */
  async listBiblesByLanguage(languageId: string): Promise<BibleVersion[]> {
    const bibles = await this.listBibles();
    return bibles.filter(b => b.language.id === languageId);
  }

  // ── Books ──────────────────────────────────────────────────

  async listBooks(bibleId: string): Promise<BibleBook[]> {
    const cacheKey = cacheKeys.books(bibleId);
    const cached = bibleCache.get<BibleBook[]>(cacheKey);
    if (cached) return cached;

    const books = await this.provider.listBooks(bibleId);
    bibleCache.set(cacheKey, books, BIBLE_CACHE_TTL.BOOKS);
    return books;
  }

  // ── Chapters ───────────────────────────────────────────────

  async listChapters(bibleId: string, bookId: string): Promise<BibleChapterSummary[]> {
    const cacheKey = cacheKeys.chapters(bibleId, bookId);
    const cached = bibleCache.get<BibleChapterSummary[]>(cacheKey);
    if (cached) return cached;

    const chapters = await this.provider.listChapters(bibleId, bookId);
    bibleCache.set(cacheKey, chapters, BIBLE_CACHE_TTL.CHAPTERS);
    return chapters;
  }

  async getChapter(bibleId: string, chapterId: string): Promise<BibleChapterContent> {
    const cacheKey = cacheKeys.chapter(bibleId, chapterId);
    const cached = bibleCache.get<BibleChapterContent>(cacheKey);
    if (cached) return cached;

    const chapter = await this.provider.getChapter(bibleId, chapterId);
    bibleCache.set(cacheKey, chapter, BIBLE_CACHE_TTL.CHAPTER_CONTENT);
    return chapter;
  }

  // ── Verse ──────────────────────────────────────────────────

  async getVerse(bibleId: string, verseId: string): Promise<BibleVerse> {
    return this.provider.getVerse(bibleId, verseId);
  }

  // ── Search ─────────────────────────────────────────────────

  async search(
    bibleId: string,
    query: string,
    limit = 20,
    offset = 0
  ): Promise<BibleSearchResult> {
    if (!query || query.trim().length < 2) {
      return { query, limit, offset, total: 0, verses: [] };
    }

    const cacheKey = cacheKeys.search(bibleId, query);
    const cached = bibleCache.get<BibleSearchResult>(cacheKey);
    if (cached) return cached;

    const result = await this.provider.search(bibleId, query, limit, offset);
    bibleCache.set(cacheKey, result, BIBLE_CACHE_TTL.SEARCH);
    return result;
  }

  // ── User Bible Preference ──────────────────────────────────

  async getPreference(userId: string): Promise<BiblePreference | null> {
    const { data, error } = await this.supabase
      .from('user_bible_preferences')
      .select('user_id, bible_id, updated_at')
      .eq('user_id', userId)
      .single();

    if (error || !data) return null;
    return {
      userId: data.user_id,
      bibleId: data.bible_id,
      updatedAt: data.updated_at,
    };
  }

  async savePreference(userId: string, bibleId: string): Promise<BiblePreference> {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('user_bible_preferences')
      .upsert(
        { user_id: userId, bible_id: bibleId, updated_at: now },
        { onConflict: 'user_id' }
      )
      .select('user_id, bible_id, updated_at')
      .single();

    if (error || !data) {
      logger.error('[BibleService] Failed to save preference:', error?.message);
      throw new BibleProviderError('Failed to save Bible preference', 500);
    }

    return {
      userId: data.user_id,
      bibleId: data.bible_id,
      updatedAt: data.updated_at,
    };
  }

  // ── Private helpers ────────────────────────────────────────
}
