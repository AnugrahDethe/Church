import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../../config/supabase';
import { badRequest, notFound } from '../../utils/errors';
import { parseSongsFromPdfBuffer, ParsedSong } from './songbook.parser';

const SONGBOOKS_BUCKET = 'songbooks';
let bucketEnsured = false;

async function ensureSupabaseBucket(): Promise<void> {
  if (bucketEnsured) return;
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const exists = buckets?.some((b) => b.name === SONGBOOKS_BUCKET);
    if (!exists) {
      await supabaseAdmin.storage.createBucket(SONGBOOKS_BUCKET, { public: false });
    }
    bucketEnsured = true;
  } catch {
    // Will fall back to local storage if Supabase Storage is unreachable
  }
}

export interface StoredSongbook {
  id: string;
  organization_id: string;
  title: string;
  subtitle: string;
  language: string;
  pdf_filename: string;
  song_count: number;
  created_by: string;
  created_at: string;
  songs: ParsedSong[];
}

export type SongbookSummary = Omit<StoredSongbook, 'songs'>;

export interface SongbookImportJob {
  jobId: string;
  organization_id: string;
  title: string;
  status: 'processing' | 'completed' | 'failed';
  processedPages: number;
  totalPages: number;
  songbook?: SongbookSummary;
  error?: string;
  createdAt: string;
}

const STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'songbooks');

function ensureStorageDir() {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
}

const importJobs = new Map<string, SongbookImportJob>();
const JOB_TTL_MS = 60 * 60 * 1000;
const JOBS_FILE = path.join(STORAGE_DIR, '_jobs.json');

function loadPersistedJobs(): void {
  ensureStorageDir();
  if (!fs.existsSync(JOBS_FILE)) return;
  try {
    const raw = fs.readFileSync(JOBS_FILE, 'utf8');
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const j of arr as SongbookImportJob[]) {
        if (j && j.jobId) {
          // If server restarted mid-OCR, mark stale processing jobs as failed instead of hanging
          if (j.status === 'processing') {
            j.status = 'failed';
            j.error = 'Server restarted during processing. Please upload again.';
          }
          importJobs.set(j.jobId, j);
        }
      }
    }
  } catch {
    // ignore corrupt jobs file
  }
}

function savePersistedJobs(): void {
  ensureStorageDir();
  try {
    fs.writeFileSync(JOBS_FILE, JSON.stringify(Array.from(importJobs.values()), null, 2), 'utf8');
  } catch {
    // ignore write error
  }
}

loadPersistedJobs();

function pruneOldJobs() {
  const now = Date.now();
  let changed = false;
  for (const [id, job] of importJobs.entries()) {
    if (now - new Date(job.createdAt).getTime() > JOB_TTL_MS) {
      importJobs.delete(id);
      changed = true;
    }
  }
  if (changed) savePersistedJobs();
}

function getOrgFilePath(orgId: string): string {
  const safeOrgId = orgId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(STORAGE_DIR, `${safeOrgId}.json`);
}

function getOrgStorageKey(orgId: string): string {
  const safeOrgId = orgId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `${safeOrgId}.json`;
}

function readLocalOrgSongbooks(orgId: string): StoredSongbook[] {
  ensureStorageDir();
  const filePath = getOrgFilePath(orgId);
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalOrgSongbooks(orgId: string, books: StoredSongbook[]): void {
  ensureStorageDir();
  const filePath = getOrgFilePath(orgId);
  fs.writeFileSync(filePath, JSON.stringify(books, null, 2), 'utf8');
}

async function readOrgSongbooks(orgId: string): Promise<StoredSongbook[]> {
  try {
    await ensureSupabaseBucket();
    const key = getOrgStorageKey(orgId);
    const { data, error } = await supabaseAdmin.storage.from(SONGBOOKS_BUCKET).download(key);
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed as StoredSongbook[];
      }
    }
  } catch {
    // Fallback to local file
  }
  return readLocalOrgSongbooks(orgId);
}

async function writeOrgSongbooks(orgId: string, books: StoredSongbook[]): Promise<void> {
  writeLocalOrgSongbooks(orgId, books);
  try {
    await ensureSupabaseBucket();
    const key = getOrgStorageKey(orgId);
    await supabaseAdmin.storage
      .from(SONGBOOKS_BUCKET)
      .upload(key, Buffer.from(JSON.stringify(books), 'utf8'), {
        contentType: 'application/json',
        upsert: true,
      });
  } catch {
    // Local file already written as fallback
  }
}

export class SongbookService {
  async listSongbooks(orgId: string): Promise<SongbookSummary[]> {
    const books = await readOrgSongbooks(orgId);
    return books.map(({ songs: _songs, ...summary }) => summary);
  }

  async getSongbook(orgId: string, bookId: string): Promise<StoredSongbook> {
    const books = await readOrgSongbooks(orgId);
    const found = books.find((b) => b.id === bookId);
    if (!found) {
      throw notFound('Songbook not found');
    }
    return found;
  }

  startPdfImportJob(
    orgId: string,
    userId: string,
    input: {
      title: string;
      subtitle?: string;
      language?: string;
      pdfBuffer?: Buffer;
      pdfBase64?: string;
      filename?: string;
    }
  ): SongbookImportJob {
    pruneOldJobs();
    const title = input.title?.trim();
    if (!title) {
      throw badRequest('Songbook title is required');
    }

    let buffer: Buffer | null = input.pdfBuffer ?? null;
    if (!buffer && input.pdfBase64 && input.pdfBase64.trim()) {
      const base64Clean = input.pdfBase64.includes(',')
        ? input.pdfBase64.split(',')[1]
        : input.pdfBase64;
      buffer = Buffer.from(base64Clean, 'base64');
    }

    if (!buffer || buffer.length === 0) {
      throw badRequest('Uploaded PDF file is empty or missing');
    }

    const job: SongbookImportJob = {
      jobId: `job-${uuidv4()}`,
      organization_id: orgId,
      title,
      status: 'processing',
      processedPages: 0,
      totalPages: 0,
      createdAt: new Date().toISOString(),
    };
    importJobs.set(job.jobId, job);
    savePersistedJobs();

    const language = input.language?.trim() || 'Hindi';
    const subtitle = input.subtitle?.trim();
    const filename = input.filename?.trim() || `${title}.pdf`;

    // Process PDF in the background without holding the HTTP request open
    void (async () => {
      try {
        let lastSavedCount = -1;
        const songs = await parseSongsFromPdfBuffer(buffer!, language, (processed, total) => {
          job.processedPages = processed;
          job.totalPages = total;
          if (processed === total || processed - lastSavedCount >= 10) {
            lastSavedCount = processed;
            savePersistedJobs();
          }
        });

        if (songs.length === 0) {
          job.status = 'failed';
          job.error = 'Could not extract text from this PDF.';
          savePersistedJobs();
          return;
        }

        const newBook: StoredSongbook = {
          id: `custom-${uuidv4()}`,
          organization_id: orgId,
          title,
          subtitle: subtitle || `${songs[0].language} (${songs.length} Songs)`,
          language: songs[0].language,
          pdf_filename: filename,
          song_count: songs.length,
          created_by: userId,
          created_at: new Date().toISOString(),
          songs,
        };

        const existing = await readOrgSongbooks(orgId);
        await writeOrgSongbooks(orgId, [newBook, ...existing]);

        const { songs: _songs, ...summary } = newBook;
        job.songbook = summary;
        job.status = 'completed';
        savePersistedJobs();
      } catch (err: any) {
        job.status = 'failed';
        job.error = err?.message || 'Failed to process PDF songbook';
        savePersistedJobs();
      }
    })();

    return job;
  }

  getJob(orgId: string, jobId: string): SongbookImportJob {
    const job = importJobs.get(jobId);
    if (!job || job.organization_id !== orgId) {
      throw notFound('Import job not found');
    }
    return job;
  }

  listJobs(orgId: string): SongbookImportJob[] {
    pruneOldJobs();
    return Array.from(importJobs.values()).filter((j) => j.organization_id === orgId);
  }

  async createFromPdf(
    orgId: string,
    userId: string,
    input: {
      title: string;
      subtitle?: string;
      language?: string;
      pdfBuffer?: Buffer;
      pdfBase64?: string;
      filename?: string;
    }
  ): Promise<SongbookSummary> {
    const title = input.title?.trim();
    if (!title) {
      throw badRequest('Songbook title is required');
    }

    let buffer: Buffer | null = input.pdfBuffer ?? null;
    if (!buffer && input.pdfBase64 && input.pdfBase64.trim()) {
      const base64Clean = input.pdfBase64.includes(',')
        ? input.pdfBase64.split(',')[1]
        : input.pdfBase64;
      buffer = Buffer.from(base64Clean, 'base64');
    }

    if (!buffer || buffer.length === 0) {
      throw badRequest('Uploaded PDF file is empty or missing');
    }

    const language = input.language?.trim() || 'Hindi';
    const songs = await parseSongsFromPdfBuffer(buffer, language);

    if (songs.length === 0) {
      throw badRequest(
        'Could not extract selectable text from this PDF. Please upload a text-based PDF (not a scanned image).'
      );
    }

    const newBook: StoredSongbook = {
      id: `custom-${uuidv4()}`,
      organization_id: orgId,
      title,
      subtitle: input.subtitle?.trim() || `${songs[0].language} (${songs.length} Songs)`,
      language: songs[0].language,
      pdf_filename: input.filename?.trim() || `${title}.pdf`,
      song_count: songs.length,
      created_by: userId,
      created_at: new Date().toISOString(),
      songs,
    };

    const existing = await readOrgSongbooks(orgId);
    await writeOrgSongbooks(orgId, [newBook, ...existing]);

    const { songs: _songs, ...summary } = newBook;
    return summary;
  }

  async deleteSongbook(orgId: string, bookId: string): Promise<void> {
    const existing = await readOrgSongbooks(orgId);
    const filtered = existing.filter((b) => b.id !== bookId);
    if (filtered.length === existing.length) {
      throw notFound('Songbook not found');
    }
    await writeOrgSongbooks(orgId, filtered);
  }
}

export const songbookService = new SongbookService();
