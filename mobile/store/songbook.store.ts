import { create } from 'zustand';
import {
  BUILTIN_SONGBOOK_ID,
  HINDI_SONGBOOK_ID,
  SongbookImportJob,
  SongbookService,
  SongbookSummary,
} from '../services/songbook.service';

export const BUILTIN_SONGBOOK_META = {
  id: BUILTIN_SONGBOOK_ID,
  title: 'सीयोनाची गीते 2025',
  subtitle: 'मराठी (140 Songs • Sionachi Gite)',
};

export const HINDI_SONGBOOK_META = {
  id: HINDI_SONGBOOK_ID,
  title: 'सिय्योन के गीत 2025',
  subtitle: 'हिन्दी (853 Songs • Zion Ke Geet)',
};

let activePollTimer: ReturnType<typeof setTimeout> | null = null;

function stopActivePoller() {
  if (activePollTimer) {
    clearTimeout(activePollTimer);
    activePollTimer = null;
  }
}

interface SongbookState {
  selectedBookId: string | null;
  selectedBookTitle: string;
  selectedBookSubtitle: string;
  selectedSongNumber: number | null;
  customBooks: SongbookSummary[];
  activeJob: SongbookImportJob | null;
  setSelectedBookId: (id: string | null) => void;
  setSelectedBook: (book: { id: string; title: string; subtitle: string }) => void;
  setCustomBooks: (books: SongbookSummary[]) => void;
  setSelectedSongNumber: (num: number | null) => void;
  setActiveJob: (job: SongbookImportJob | null) => void;
  startPollingImportJob: (orgId: string, job: SongbookImportJob) => void;
  clearSelection: () => void;
}

export const useSongbookStore = create<SongbookState>((set, get) => ({
  selectedBookId: null,
  selectedBookTitle: BUILTIN_SONGBOOK_META.title,
  selectedBookSubtitle: BUILTIN_SONGBOOK_META.subtitle,
  selectedSongNumber: null,
  customBooks: [],
  activeJob: null,
  setSelectedBookId: (id) => set({ selectedBookId: id }),
  setSelectedBook: (book) =>
    set({
      selectedBookId: book.id,
      selectedBookTitle: book.title,
      selectedBookSubtitle: book.subtitle,
    }),
  setCustomBooks: (books) => set({ customBooks: books }),
  setSelectedSongNumber: (num) => set({ selectedSongNumber: num }),
  setActiveJob: (job) => set({ activeJob: job }),
  startPollingImportJob: (orgId, initialJob) => {
    stopActivePoller();
    set({ activeJob: initialJob });
    let consecutiveErrors = 0;

    const poll = async () => {
      try {
        const latest = await SongbookService.getImportJob(orgId, initialJob.jobId);
        consecutiveErrors = 0;
        set({ activeJob: latest });

        if (latest.status === 'processing') {
          activePollTimer = setTimeout(poll, 2000);
          return;
        }

        if (latest.status === 'completed' && latest.songbook) {
          const current = get().customBooks;
          const exists = current.some((b) => b.id === latest.songbook!.id);
          if (!exists) {
            set({ customBooks: [latest.songbook, ...current] });
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (msg.toLowerCase().includes('not found')) {
          set({
            activeJob: {
              ...initialJob,
              status: 'failed',
              error: 'Upload session expired or server restarted. Please upload again.',
            },
          });
          return;
        }
        consecutiveErrors += 1;
        const currentJob = get().activeJob;
        if (
          consecutiveErrors < 5 &&
          currentJob &&
          currentJob.jobId === initialJob.jobId &&
          currentJob.status === 'processing'
        ) {
          activePollTimer = setTimeout(poll, 3500);
        } else {
          set({
            activeJob: {
              ...initialJob,
              status: 'failed',
              error: 'Lost connection while checking progress. Please refresh or retry.',
            },
          });
        }
      }
    };

    if (initialJob.status === 'processing') {
      activePollTimer = setTimeout(poll, 1500);
    }
  },
  clearSelection: () =>
    set({
      selectedBookId: null,
      selectedBookTitle: BUILTIN_SONGBOOK_META.title,
      selectedBookSubtitle: BUILTIN_SONGBOOK_META.subtitle,
      selectedSongNumber: null,
    }),
}));
