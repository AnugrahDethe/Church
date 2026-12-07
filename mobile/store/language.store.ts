import { create } from 'zustand';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { LanguageCode, translate } from '../i18n/translations';

interface LanguageState {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  toggleLanguage: () => void;
  t: (key: string) => string;
}

const STORAGE_KEY = 'app_user_language';

async function getStoredLanguage(): Promise<LanguageCode> {
  try {
    if (Platform.OS === 'web') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'hi' || stored === 'en') return stored;
    } else {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (stored === 'hi' || stored === 'en') return stored;
    }
  } catch {
    // fallback
  }
  return 'en';
}

async function saveStoredLanguage(lang: LanguageCode) {
  try {
    if (Platform.OS === 'web') {
      localStorage.setItem(STORAGE_KEY, lang);
    } else {
      await SecureStore.setItemAsync(STORAGE_KEY, lang);
    }
  } catch {
    // ignore
  }
}

export const useLanguageStore = create<LanguageState>((set, get) => ({
  language: 'en',

  setLanguage: (lang: LanguageCode) => {
    set({ language: lang });
    saveStoredLanguage(lang);
  },

  toggleLanguage: () => {
    const next: LanguageCode = get().language === 'en' ? 'hi' : 'en';
    set({ language: next });
    saveStoredLanguage(next);
  },

  t: (key: string) => {
    return translate(key, get().language);
  },
}));

// Initialize language from storage on app startup
getStoredLanguage().then((stored) => {
  if (stored) {
    useLanguageStore.setState({ language: stored });
  }
});
