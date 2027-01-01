import * as reading from '../lib/reading-cache';
import { useAuthStore } from '../store/auth.store';
// mobile/services/songbook.service.ts
import { Platform } from 'react-native';
import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';

export const BUILTIN_SONGBOOK_ID = 'sionachi-gite';
export const HINDI_SONGBOOK_ID = 'siyyon-ke-geet';

export function isLegacyHindiImport(book: SongbookSummary): boolean {
  // Only supersede the incomplete import of this edition. Preserve the uploaded file.
  return book.language.toLowerCase() === 'hindi' && book.song_count === 545 &&
    book.title.trim().toLowerCase() === 'zion ke geet' &&
    book.pdf_filename.replace(/%20/g, ' ').toLowerCase() === 'hindi full.pdf';
}

export interface Song {
  song_number: number;
  title: string;
  language?: string;
  section: string;
  printed_page?: number | string;
  pdf_page?: number;
  verse?: string | null;
  lyrics: string;
}

export interface SongbookSummary {
  id: string;
  organization_id: string;
  title: string;
  subtitle: string;
  language: string;
  pdf_filename: string;
  song_count: number;
  created_by: string;
  created_at: string;
}

export interface SongbookData extends SongbookSummary {
  songs: Song[];
}

export interface UploadSongbookPdfPayload {
  title: string;
  subtitle?: string;
  language?: string;
  fileUri: string;
  filename?: string;
  mimeType?: string;
}

export interface SongbookImportJob {
  jobId: string;
  organization_id: string;
  title: string;
  status: 'uploading' | 'processing' | 'completed' | 'failed';
  uploadProgress?: number;
  processedPages: number;
  totalPages: number;
  songbook?: SongbookSummary;
  error?: string;
  createdAt?: string;
}

// Lazy-load the 246KB JSON on first access instead of at module import time
let hindiSongs: Promise<Song[]> | undefined;
let _cachedSongs: Song[] | null = null;
function getAllSongsSync(): Song[] {
  if (!_cachedSongs) {
    _cachedSongs = require('../assets/data/songs.json') as Song[];
  }
  return _cachedSongs;
}

const pendingBooks = new Map<string, Promise<SongbookData>>();
const day = 86400000;
const directories = new Map<string, SongbookSummary[]>();

function scopeFor(orgId: string) {
  const state = useAuthStore.getState();
  if (!state.profile?.id || state.activeOrganizationId !== orgId ||
      !state.memberships.some(m => m.organization.id === orgId)) {
    throw new Error('Choose your active church to open songbooks.');
  }
  return 'church:' + state.profile.id + ':' + orgId + ':';
}

function ensureActive(orgId: string, scope: string) {
  if (scopeFor(orgId) !== scope) throw new Error('Active church changed.');
}

export function clearBookSession() {
  directories.clear();
  pendingBooks.clear();
}

async function getSongsForBook(
  bookId: string = BUILTIN_SONGBOOK_ID,
  orgId?: string
): Promise<Song[]> {
  if (!bookId || bookId === BUILTIN_SONGBOOK_ID) {
    return getAllSongsSync();
  }
  if (bookId === HINDI_SONGBOOK_ID) {
    hindiSongs ??= import('../assets/data/hindi-songs.json')
      .then(songs => songs.default as Song[])
      .catch(error => {
        hindiSongs = undefined;
        throw error;
      });
    return hindiSongs;
  }
  if (!orgId) {
    return [];
  }
  const book = await SongbookService.getCustomSongbook(orgId, bookId);
  return book.songs;
}

export const SongbookService = {
  listCustomSongbooks: async (orgId: string): Promise<SongbookSummary[]> => {
    const scope = scopeFor(orgId);
    let response: Response;
    try {
      response = await authenticatedFetch(CONFIG.API_URL + '/songbooks', { method: 'GET' }, orgId);
    } catch (error) {
      const offline = await reading.read<SongbookSummary[]>(scope + 'index');
      ensureActive(orgId, scope);
      if (!(error instanceof TypeError) || !offline) throw error;
      directories.set(scope, offline);
      return offline;
    }
    ensureActive(orgId, scope);
    if (!response.ok) {
      if ([401, 403].includes(response.status)) {
        directories.delete(scope);
        await reading.remove(scope);
      }
      throw new Error('Failed to fetch songbooks');
    }
    const books: SongbookSummary[] = (await response.json()).data || [];
    ensureActive(orgId, scope);
    directories.set(scope, books);
    const previous = await reading.read<SongbookSummary[]>(scope + 'index');
    ensureActive(orgId, scope);
    for (const entry of previous || []) {
      if (!books.some(b => b.id === entry.id)) void reading.remove(scope + entry.id + ':');
    }
    await reading.save(scope + 'index', books, day);
    ensureActive(orgId, scope);
    return books;
  },

  getCustomSongbook: async (orgId: string, bookId: string): Promise<SongbookData> => {
    const scope = scopeFor(orgId);
    let directory = directories.get(scope);
    if (!directory?.some(b => b.id === bookId)) directory = await SongbookService.listCustomSongbooks(orgId);
    const entry = directory.find(b => b.id === bookId);
    if (!entry) throw new Error('Songbook is no longer available.');
    const key = scope + bookId + ':' + entry.created_at;
    const cached = await reading.read<SongbookData>(key);
    ensureActive(orgId, scope);
    if (cached && cached.id === bookId && cached.organization_id === orgId) return cached;
    const pending = pendingBooks.get(key);
    if (pending) return pending;
    const request = (async () => {
      const response = await authenticatedFetch(CONFIG.API_URL + '/songbooks/' + encodeURIComponent(bookId), { method: 'GET' }, orgId);
      if (!response.ok) throw new Error('Failed to fetch songbook');
      const book = (await response.json()).data as SongbookData;
      ensureActive(orgId, scope);
      if (!directories.get(scope)?.some(b => b.id === bookId)) throw new Error('Songbook removed.');
      await reading.save(key, book, 7 * day);
      ensureActive(orgId, scope);
      return book;
    })();
    pendingBooks.set(key, request);
    try {
      return await request;
    } finally {
      if (pendingBooks.get(key) === request) pendingBooks.delete(key);
    }
  },

  uploadSongbookPdf: async (
    orgId: string,
    payload: UploadSongbookPdfPayload,
    onUploadProgress?: (percent: number) => void
  ): Promise<SongbookImportJob> => {
    const session = await getValidSession();
    const formData = new FormData();
    formData.append('title', payload.title);
    if (payload.subtitle) {
      formData.append('subtitle', payload.subtitle);
    }
    if (payload.language) {
      formData.append('language', payload.language);
    }

    if (Platform.OS === 'web') {
      const fileResp = await fetch(payload.fileUri);
      const blob = await fileResp.blob();
      formData.append('file', blob, payload.filename || 'songbook.pdf');
    } else {
      formData.append('file', {
        uri: payload.fileUri,
        name: payload.filename || 'songbook.pdf',
        type: payload.mimeType || 'application/pdf',
      } as any);
    }

    const result = await new Promise<{ status: number; json: any }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${CONFIG.API_URL}/songbooks/upload-pdf`);
      xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
      if (orgId && orgId !== 'undefined') {
        xhr.setRequestHeader('x-organization-id', orgId);
      }

      if (xhr.upload && onUploadProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onUploadProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
      }

      xhr.onload = () => {
        try {
          const parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
          resolve({ status: xhr.status, json: parsed });
        } catch {
          reject(new Error(`Server error (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading PDF'));
      xhr.ontimeout = () => reject(new Error('Upload timed out'));
      xhr.send(formData);
    });

    if (result.status < 200 || result.status >= 300) {
      throw new Error(result.json?.message || 'Failed to upload PDF songbook');
    }
    return result.json.data as SongbookImportJob;
  },

  getImportJob: async (orgId: string, jobId: string): Promise<SongbookImportJob> => {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/songbooks/jobs/${jobId}`,
      { method: 'GET' },
      orgId
    );
    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to check import status');
    }
    return json.data as SongbookImportJob;
  },

  listImportJobs: async (orgId: string): Promise<SongbookImportJob[]> => {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/songbooks/jobs`,
      { method: 'GET' },
      orgId
    );
    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to list import jobs');
    }
    return (json.data || []) as SongbookImportJob[];
  },

  deleteSongbook: async (orgId: string, bookId: string): Promise<void> => {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/songbooks/${bookId}`,
      { method: 'DELETE' },
      orgId
    );
    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to delete songbook');
    }
    const scope = scopeFor(orgId);
    directories.delete(scope);
    await Promise.all([reading.remove(scope + bookId + ':'), reading.remove(scope + 'index')]);
  },

  getSongs: async (
    bookId: string = BUILTIN_SONGBOOK_ID,
    orgId?: string
  ): Promise<Song[]> => {
    return getSongsForBook(bookId, orgId);
  },

  getSongByNumber: async (
    songNumber: number,
    bookId: string = BUILTIN_SONGBOOK_ID,
    orgId?: string
  ): Promise<Song | null> => {
    const allSongs = await getSongsForBook(bookId, orgId);
    const song = allSongs.find((s) => s.song_number === songNumber);
    return song || null;
  },

  searchSongs: async (
    query: string,
    bookId: string = BUILTIN_SONGBOOK_ID,
    orgId?: string
  ): Promise<Song[]> => {
    const allSongs = await getSongsForBook(bookId, orgId);
    if (!query || query.trim() === '') {
      return allSongs;
    }

    const q = query.trim().normalize('NFC').toLowerCase()
      .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966));
    if (/^\d+$/.test(q)) {
      return allSongs.filter(song => song.song_number === Number(q));
    }

    return allSongs.filter((song) => {
      if (song.title.normalize('NFC').toLowerCase().includes(q)) {
        return true;
      }
      if (song.lyrics.normalize('NFC').toLowerCase().includes(q)) {
        return true;
      }
      if (song.section && song.section.toLowerCase().includes(q)) {
        return true;
      }
      return false;
    });
  },
};
