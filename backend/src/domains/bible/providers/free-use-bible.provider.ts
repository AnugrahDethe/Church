// ============================================================
// Free Use Bible API Provider (helloao.org)
//
// Implements BibleProvider using https://bible.helloao.org/
// Public, keyless, and free API for Bible translations.
// ============================================================

import {
  BibleProvider,
  BibleVersion,
  BibleBook,
  BibleChapterSummary,
  BibleChapterContent,
  BibleVerse,
  BibleSearchResult,
  BibleProviderError,
  BibleLanguage,
} from '../bible.types';
import { env } from '../../../config/env';
import { logger } from '../../../utils/logger';

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2;

// ── HTTP helper ───────────────────────────────────────────────

async function freeBibleFetch<T>(path: string): Promise<T> {
  const url = `${env.FREE_USE_BIBLE_BASE_URL}${path}`;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok) {
        return (await response.json()) as T;
      }

      if (response.status === 404) {
        throw new BibleProviderError('Bible content not found', 404, 'NOT_FOUND');
      }
      if (response.status >= 500 && attempt < MAX_RETRIES) {
        logger.warn(`[FreeUseBibleProvider] Server error ${response.status} for ${path}, attempt ${attempt + 1}`);
        await sleep(500 * (attempt + 1));
        continue;
      }
      
      throw new BibleProviderError(`Bible provider error: ${response.status}`, response.status, 'SERVER_ERROR');

    } catch (err) {
      clearTimeout(timer);

      if (err instanceof BibleProviderError) throw err;

      if ((err as Error).name === 'AbortError') {
        if (attempt < MAX_RETRIES) {
          logger.warn(`[FreeUseBibleProvider] Request timeout for ${path}, attempt ${attempt + 1}`);
          await sleep(500 * (attempt + 1));
          continue;
        }
        throw new BibleProviderError('Bible provider request timed out', 503, 'TIMEOUT');
      }

      if (attempt < MAX_RETRIES) {
        logger.warn(`[FreeUseBibleProvider] Network error for ${path}, attempt ${attempt + 1}`);
        await sleep(500 * (attempt + 1));
        continue;
      }
      throw new BibleProviderError('Unable to connect to Bible provider', 503, 'NETWORK_ERROR');
    }
  }

  throw new BibleProviderError('Bible provider is temporarily unavailable', 503, 'MAX_RETRIES');
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── HelloAO Types ──────────────────────────────────────────────

interface HelloAOTranslation {
  id: string;
  name: string;
  englishName: string;
  language: string; // "eng"
  languageName: string; // "English"
  licenseUrl?: string;
  website?: string;
  shortName: string;
  textDirection: string; // "ltr" or "rtl"
}

interface HelloAOBook {
  id: string; // "GEN"
  name: string; // "Genesis"
  numberOfChapters: number;
}

interface HelloAOChapterResponse {
  translation: HelloAOTranslation;
  book: HelloAOBook;
  chapter: {
    number: number;
    content: any[]; // The structured content array (headings, verses)
    footnotes?: any[];
  };
  thisChapterReference: { book: string; chapter: number };
  nextChapterReference?: { book: string; chapter: number } | null;
  previousChapterReference?: { book: string; chapter: number } | null;
}

// ── Normalizers ───────────────────────────────────────────────

function normalizeBible(raw: HelloAOTranslation): BibleVersion {
  const lang: BibleLanguage = {
    id: raw.language,
    name: raw.languageName,
    nameLocal: raw.languageName,
    scriptDirection: raw.textDirection === 'rtl' ? 'RTL' : 'LTR',
  };

  return {
    id: raw.id,
    name: raw.name,
    abbreviation: raw.shortName,
    description: raw.englishName,
    language: lang,
    copyright: raw.licenseUrl ? `License: ${raw.licenseUrl}` : undefined,
  };
}

// ── Provider Implementation ───────────────────────────────────

export class FreeUseBibleProvider implements BibleProvider {
  
  async listBibles(): Promise<BibleVersion[]> {
    const res = await freeBibleFetch<{ translations: HelloAOTranslation[] }>('/available_translations.json');
    return res.translations.map(normalizeBible);
  }

  async listBooks(bibleId: string): Promise<BibleBook[]> {
    const res = await freeBibleFetch<{ books: HelloAOBook[] }>(`/${bibleId}/books.json`);
    
    // Standard biblical book IDs for testament classification
    const NT_BOOK_IDS = new Set([
      'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL',
      'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM',
      'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
    ]);

    return res.books.map(b => ({
      id: b.id,
      bibleId,
      abbreviation: b.id,
      name: b.name,
      testament: NT_BOOK_IDS.has(b.id) ? 'NT' : 'OT',
    }));
  }

  async listChapters(bibleId: string, bookId: string): Promise<BibleChapterSummary[]> {
    // HelloAO provides numberOfChapters in books.json. 
    // We can fetch books.json, find the book, and generate the chapter summaries.
    const res = await freeBibleFetch<{ books: HelloAOBook[] }>(`/${bibleId}/books.json`);
    const book = res.books.find(b => b.id === bookId);
    
    if (!book) throw new BibleProviderError('Book not found', 404, 'NOT_FOUND');
    
    const chapters: BibleChapterSummary[] = [];
    for (let i = 1; i <= book.numberOfChapters; i++) {
      chapters.push({
        id: `${bookId}.${i}`, // Encoded as BOOK.CHAPTER for getChapter
        bibleId,
        bookId,
        number: i.toString(),
        reference: `${book.name} ${i}`
      });
    }
    
    return chapters;
  }

  async getChapter(bibleId: string, chapterId: string): Promise<BibleChapterContent> {
    // chapterId in our interface was something like "JHN.3", but now it should just be "3" (since bookId is passed or implicit, wait: BibleProvider interface passes (bibleId, chapterId)).
    // Ah, wait. The BibleProvider interface in `bible.types.ts`:
    // `getChapter(bibleId: string, chapterId: string): Promise<BibleChapterContent>;`
    // In our existing implementation we were relying on API.Bible's global `chapterId` (like `JHN.3`). 
    // We should parse it, or update the interface. Let's assume the frontend passes `JHN.3` and we parse it.
    let bookId = '';
    let chapterNum = '';
    
    if (chapterId.includes('.')) {
      const parts = chapterId.split('.');
      bookId = parts[0];
      chapterNum = parts[1];
    } else {
      // If the frontend has been updated to pass just the number, we need bookId. 
      // But the interface is getChapter(bibleId, chapterId).
      // Let's assume frontend passes `{bookId}.{chapterNum}` as `chapterId` for compatibility, 
      // OR we just change the interface and service. Let's change the interface/service in a moment.
      // For now, let's parse `bookId.chapterNum`.
      throw new Error("FreeUseBibleProvider expects chapterId in format 'BOOK.CHAPTER' e.g. 'JHN.3'");
    }

    const res = await freeBibleFetch<HelloAOChapterResponse>(`/${bibleId}/${bookId}/${chapterNum}.json`);
    
    return {
      id: `${bookId}.${chapterNum}`,
      bibleId,
      bookId,
      number: chapterNum,
      reference: `${res.book.name} ${chapterNum}`,
      content: JSON.stringify(res.chapter.content), // Pass the JSON structure as string to mobile
      copyright: res.translation.licenseUrl ? `License: ${res.translation.licenseUrl}` : undefined,
      next: res.nextChapterReference ? {
        id: `${res.nextChapterReference.book}.${res.nextChapterReference.chapter}`,
        bibleId,
        bookId: res.nextChapterReference.book,
        number: res.nextChapterReference.chapter.toString()
      } : null,
      previous: res.previousChapterReference ? {
        id: `${res.previousChapterReference.book}.${res.previousChapterReference.chapter}`,
        bibleId,
        bookId: res.previousChapterReference.book,
        number: res.previousChapterReference.chapter.toString()
      } : null,
    };
  }

  async getVerse(bibleId: string, verseId: string): Promise<BibleVerse> {
    throw new BibleProviderError('Verse endpoint not natively supported by HelloAO static API', 501);
  }

  async search(
    bibleId: string,
    query: string,
    limit = 20,
    offset = 0
  ): Promise<BibleSearchResult> {
    throw new BibleProviderError('Search is not supported by the Free Use Bible API', 501);
  }
}

export const freeUseBibleProvider = new FreeUseBibleProvider();
