// ============================================================
// Bible Domain — Shared Types
// All Bible content goes through our backend; never API.Bible directly.
// ============================================================

// ── Language ────────────────────────────────────────────────

export interface BibleLanguage {
  id: string;       // e.g. "eng"
  name: string;     // e.g. "English"
  nameLocal: string; // e.g. "English"
  script?: string;
  scriptDirection?: 'LTR' | 'RTL';
}

// ── Bible Version ────────────────────────────────────────────

export interface BibleVersion {
  id: string;          // API.Bible Bible ID, e.g. "de4e12af7f28f599-01"
  dblId?: string;      // DBL ID (different from Bible ID)
  name: string;        // Full name, e.g. "King James Version"
  nameLocal?: string;  // Name in local language
  abbreviation: string;
  abbreviationLocal?: string;
  description?: string;
  language: BibleLanguage;
  countries?: { id: string; name: string; nameLocal: string }[];
  copyright?: string;  // Must be displayed per API.Bible attribution requirements
  updatedAt?: string;
}

// ── Book ────────────────────────────────────────────────────

export interface BibleBook {
  id: string;     // e.g. "GEN", "JHN"
  bibleId: string;
  abbreviation: string;
  name: string;
  nameLocal?: string;
  nameLong?: string;
  chapters?: BibleChapterSummary[];
  /** 'OT' = Old Testament, 'NT' = New Testament */
  testament?: 'OT' | 'NT';
}

// ── Chapter Summary (list view) ──────────────────────────────

export interface BibleChapterSummary {
  id: string;    // e.g. "JHN.3"
  bibleId: string;
  bookId: string;
  number: string;  // "1", "2", "intro"
  reference?: string;
}

// ── Chapter Content (reader) ─────────────────────────────────

export interface BibleChapterContent {
  id: string;
  bibleId: string;
  bookId: string;
  number: string;
  reference: string;
  copyright?: string;
  content: string;  // HTML or plain text
  next?: BibleChapterSummary | null;
  previous?: BibleChapterSummary | null;
}

// ── Verse ────────────────────────────────────────────────────

export interface BibleVerse {
  id: string;       // e.g. "JHN.3.16"
  bibleId: string;
  bookId: string;
  chapterId: string;
  reference: string;
  content: string;
  copyright?: string;
}

// ── Search Result ────────────────────────────────────────────

export interface BibleSearchResult {
  query: string;
  limit: number;
  offset: number;
  total: number;
  verses: {
    id: string;
    reference: string;
    text: string;
    bibleId: string;
    bookId: string;
    chapterId: string;
  }[];
}

// ── User Preference ──────────────────────────────────────────

export interface BiblePreference {
  userId: string;
  bibleId: string;
  updatedAt: string;
}

// ── Provider Interface ───────────────────────────────────────
// All Bible providers must implement this interface.
// API.Bible is the first implementation.
// Future providers can be swapped without changing the service layer.

export interface BibleProvider {
  listBibles(): Promise<BibleVersion[]>;
  listBooks(bibleId: string): Promise<BibleBook[]>;
  listChapters(bibleId: string, bookId: string): Promise<BibleChapterSummary[]>;
  getChapter(bibleId: string, chapterId: string): Promise<BibleChapterContent>;
  getVerse(bibleId: string, verseId: string): Promise<BibleVerse>;
  search(bibleId: string, query: string, limit?: number, offset?: number): Promise<BibleSearchResult>;
}

// ── Error Types ──────────────────────────────────────────────

export class BibleProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly providerCode?: string
  ) {
    super(message);
    this.name = 'BibleProviderError';
  }
}

export class BibleNotConfiguredError extends Error {
  constructor() {
    super('Bible provider is not configured. API_BIBLE_API_KEY is missing.');
    this.name = 'BibleNotConfiguredError';
  }
}
