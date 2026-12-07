// ============================================================
// Bible Types — Mobile
// Mirror of backend types; mobile never sees API.Bible directly.
// ============================================================

export interface BibleLanguage {
  id: string;
  name: string;
  nameLocal: string;
  script?: string;
  scriptDirection?: 'LTR' | 'RTL';
}

export interface BibleVersion {
  id: string;
  name: string;
  nameLocal?: string;
  abbreviation: string;
  abbreviationLocal?: string;
  description?: string;
  language: BibleLanguage;
  copyright?: string;
}

export interface BibleBook {
  id: string;
  bibleId: string;
  abbreviation: string;
  name: string;
  nameLocal?: string;
  nameLong?: string;
  testament?: 'OT' | 'NT';
  chapters?: BibleChapterSummary[];
}

export interface BibleChapterSummary {
  id: string;
  bibleId: string;
  bookId: string;
  number: string;
  reference?: string;
}

export interface BibleChapterContent {
  id: string;
  bibleId: string;
  bookId: string;
  number: string;
  reference: string;
  content: string;
  copyright?: string;
  next?: BibleChapterSummary | null;
  previous?: BibleChapterSummary | null;
}

export interface BibleVerse {
  id: string;
  bibleId: string;
  bookId: string;
  chapterId: string;
  reference: string;
  content: string;
  copyright?: string;
}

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

export interface BiblePreference {
  userId: string;
  bibleId: string;
  updatedAt: string;
}
