import { BUILTIN_SONGBOOK_ID, HINDI_SONGBOOK_ID, SongbookService } from './songbook.service';

export function preloadSongbooks() {
  for (const id of [BUILTIN_SONGBOOK_ID, HINDI_SONGBOOK_ID]) {
    void SongbookService.getSongs(id).catch(() => { /* Retry when opened. */ });
  }
}
