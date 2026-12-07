// ============================================================
// Bible Store — Zustand
// Manages all Bible state for the mobile app.
// ============================================================

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { BibleVersion, BibleLanguage, BibleBook, BibleChapterSummary, BibleChapterContent, BiblePreference } from '../types/bible.types';
import * as bibleService from '../services/bible.service';

const customStorage = {
  getItem: async (name: string) => {
    if (Platform.OS === 'web') return localStorage.getItem(name);
    return (await SecureStore.getItemAsync(name)) || null;
  },
  setItem: async (name: string, value: string) => {
    if (Platform.OS === 'web') return localStorage.setItem(name, value);
    await SecureStore.setItemAsync(name, value);
  },
  removeItem: async (name: string) => {
    if (Platform.OS === 'web') return localStorage.removeItem(name);
    await SecureStore.deleteItemAsync(name);
  },
};

interface BibleState {
  // Data
  languages: BibleLanguage[];
  bibles: BibleVersion[];
  books: BibleBook[];
  chapters: BibleChapterSummary[];
  currentChapter: BibleChapterContent | null;
  preference: BiblePreference | null;

  // Selection state
  selectedBibleId: string | null;
  selectedBible: BibleVersion | null;
  selectedLanguageId: string | null;
  selectedBookId: string | null;
  selectedChapterId: string | null;

  // UI state
  isLoading: boolean;
  error: string | null;

  // Actions
  loadLanguages: () => Promise<void>;
  loadBiblesByLanguage: (languageId: string) => Promise<void>;
  loadBooks: (bibleId: string) => Promise<void>;
  loadChapters: (bibleId: string, bookId: string) => Promise<void>;
  loadChapter: (bibleId: string, chapterId: string) => Promise<void>;
  loadPreference: () => Promise<void>;
  selectLanguage: (languageId: string) => void;
  selectBible: (bible: BibleVersion) => Promise<void>;
  selectBook: (bookId: string) => void;
  clearError: () => void;
  reset: () => void;
}

const initialState = {
  languages: [],
  bibles: [],
  books: [],
  chapters: [],
  currentChapter: null,
  preference: null,
  selectedBibleId: null,
  selectedBible: null,
  selectedLanguageId: null,
  selectedBookId: null,
  selectedChapterId: null,
  isLoading: false,
  error: null,
};

export const useBibleStore = create<BibleState>()(
  persist(
    (set, get) => ({
      ...initialState,

      loadLanguages: async () => {
    set({ isLoading: true, error: null });
    try {
      const languages = await bibleService.getLanguages();
      set({ languages, isLoading: false });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load Bible languages.', isLoading: false });
    }
  },

  loadBiblesByLanguage: async (languageId: string) => {
    set({ isLoading: true, error: null, bibles: [] });
    try {
      const bibles = await bibleService.getBiblesByLanguage(languageId);
      set({ bibles, isLoading: false });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load Bible versions.', isLoading: false });
    }
  },

  loadBooks: async (bibleId: string) => {
    set({ isLoading: true, error: null });
    try {
      const books = await bibleService.getBooks(bibleId);
      set({ books, isLoading: false });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load Bible books.', isLoading: false });
    }
  },

  loadChapters: async (bibleId: string, bookId: string) => {
    set({ isLoading: true, error: null, chapters: [] });
    try {
      const chapters = await bibleService.getChapters(bibleId, bookId);
      set({ chapters, selectedBookId: bookId, isLoading: false });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load chapters.', isLoading: false });
    }
  },

  loadChapter: async (bibleId: string, chapterId: string) => {
    set({ isLoading: true, error: null, currentChapter: null });
    try {
      const chapter = await bibleService.getChapter(bibleId, chapterId);
      set({ currentChapter: chapter, selectedChapterId: chapterId, isLoading: false });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load this chapter.', isLoading: false });
    }
  },

  loadPreference: async () => {
    try {
      const preference = await bibleService.getBiblePreference();
      if (preference) {
        set({ preference, selectedBibleId: preference.bibleId });
        // Also fetch the full Bible object so selectedBible is populated
        try {
          const allBibles = await bibleService.getBibles();
          const bible = allBibles.find(b => b.id === preference.bibleId);
          if (bible) set({ selectedBible: bible });
        } catch {
          // Not critical — selectedBibleId is enough for loading books
        }
      }
    } catch {
      // Silently fail — preference is optional
    }
  },

  selectLanguage: (languageId: string) => {
    set({ selectedLanguageId: languageId, bibles: [], selectedBibleId: null, selectedBible: null });
  },

  selectBible: async (bible: BibleVersion) => {
    set({ selectedBibleId: bible.id, selectedBible: bible, books: [], chapters: [], currentChapter: null });
    // Save preference (non-blocking)
    bibleService.saveBiblePreference(bible.id)
      .then(() => set({ preference: { userId: '', bibleId: bible.id, updatedAt: new Date().toISOString() } }))
      .catch(() => {});
    // Immediately load books
    try {
      const books = await bibleService.getBooks(bible.id);
      set({ books });
    } catch (err) {
      set({ error: (err as Error).message || 'Unable to load Bible books.' });
    }
  },

  selectBook: (bookId: string) => {
    set({ selectedBookId: bookId, chapters: [], currentChapter: null });
  },

  clearError: () => set({ error: null }),

      reset: () => set(initialState),
    }),
    {
      name: 'bible-storage',
      storage: createJSONStorage(() => customStorage),
      partialize: (state) => ({
        selectedBibleId: state.selectedBibleId,
        selectedBible: state.selectedBible,
      }),
    }
  )
);
