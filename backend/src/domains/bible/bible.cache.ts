// ============================================================
// Bible Cache — Simple in-memory cache with TTL
//
// This abstraction allows swapping to Redis / Supabase-backed
// cache later without rewriting BibleService.
//
// Per API.Bible ToS, cached content must be refreshed at least
// every 30 days. We use much shorter TTLs to stay well within limits.
// ============================================================

import { logger } from '../../utils/logger';

// TTL constants (in milliseconds)
export const BIBLE_CACHE_TTL = {
  /** Bible version list — rarely changes */
  BIBLES: 7 * 24 * 60 * 60 * 1000,       // 7 days
  /** Book list per Bible — rarely changes */
  BOOKS: 7 * 24 * 60 * 60 * 1000,        // 7 days
  /** Chapter list per book */
  CHAPTERS: 3 * 24 * 60 * 60 * 1000,     // 3 days
  /** Chapter content */
  CHAPTER_CONTENT: 24 * 60 * 60 * 1000,  // 1 day
  /** Search results — keep short to avoid stale results */
  SEARCH: 60 * 60 * 1000,                // 1 hour
} as const;

// Maximum contractual TTL per API.Bible ToS (30 days)
const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  cachedAt: number;
  expiresAt: number;
}

export interface BibleCache {
  get<T>(key: string): T | null;
  set<T>(key: string, value: T, ttlMs: number): void;
  delete(key: string): void;
  clear(): void;
  stats(): { size: number; keys: string[] };
}

class InMemoryBibleCache implements BibleCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;

    const now = Date.now();
    if (now > entry.expiresAt) {
      this.store.delete(key);
      logger.debug(`[BibleCache] Cache MISS (expired): ${key}`);
      return null;
    }

    logger.debug(`[BibleCache] Cache HIT: ${key}`);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    // Enforce the 30-day maximum per API.Bible ToS
    const safeTtl = Math.min(ttlMs, MAX_TTL_MS);
    const now = Date.now();

    this.store.set(key, {
      value,
      cachedAt: now,
      expiresAt: now + safeTtl,
    });

    logger.debug(`[BibleCache] Cache SET: ${key} (TTL: ${safeTtl / 1000}s)`);
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    logger.info('[BibleCache] Cache cleared');
  }

  stats(): { size: number; keys: string[] } {
    // Purge expired before reporting
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now > entry.expiresAt) this.store.delete(key);
    }
    return {
      size: this.store.size,
      keys: Array.from(this.store.keys()),
    };
  }
}

// Singleton cache instance
export const bibleCache: BibleCache = new InMemoryBibleCache();

// ── Cache key helpers ────────────────────────────────────────
export const cacheKeys = {
  bibles: () => 'bible:bibles',
  books: (bibleId: string) => `bible:books:${bibleId}`,
  chapters: (bibleId: string, bookId: string) => `bible:chapters:${bibleId}:${bookId}`,
  chapter: (bibleId: string, chapterId: string) => `bible:chapter:${bibleId}:${chapterId}`,
  search: (bibleId: string, query: string) => `bible:search:${bibleId}:${query.toLowerCase().trim()}`,
};
