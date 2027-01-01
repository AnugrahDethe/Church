import type { SQLiteDatabase } from 'expo-sqlite';

// Only reading content belongs here. Keep login, personal and financial data out.
let opening: Promise<SQLiteDatabase> | undefined;

async function open() {
  const sqlite = await import('expo-sqlite');
  const db = await sqlite.openDatabaseAsync('mychurchly-reading.db');
  await db.execAsync('CREATE TABLE IF NOT EXISTS reading (key TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL, touched INTEGER NOT NULL)');
  await db.runAsync('DELETE FROM reading WHERE expires <= ?', Date.now());
  return db;
}

function database() {
  return opening ??= open().catch(error => { opening = undefined; throw error; });
}

export async function read<T>(key: string): Promise<T | undefined> {
  try {
    const db = await database();
    const row = await db.getFirstAsync<{payload: string}>(
      'SELECT payload FROM reading WHERE key = ? AND expires > ?', key, Date.now());
    if (row) {
      await db.runAsync('UPDATE reading SET touched = ? WHERE key = ?', Date.now(), key);
      return JSON.parse(row.payload) as T;
    }
  } catch { /* A missing or corrupt cache must never block a server read. */ }
}

export async function save(key: string, value: unknown, ttl: number) {
  try {
    const db = await database();
    const payload = JSON.stringify(value);
    if (payload.length > 4000000) return;
    const now = Date.now();
    await db.runAsync('INSERT OR REPLACE INTO reading VALUES (?, ?, ?, ?)', key, payload, now + ttl, now);
    await db.runAsync('DELETE FROM reading WHERE expires <= ?', now);
    // Bound total payload bytes and row count, keeping most recently opened books.
    await db.execAsync(`DELETE FROM reading WHERE key IN (
      SELECT key FROM (
        SELECT key, row_number() OVER w AS position,
          sum(length(CAST(payload AS BLOB))) OVER w AS bytes
        FROM reading WINDOW w AS (ORDER BY touched DESC, key)
      ) WHERE bytes > 25165824 OR position > 300
    )`);
  } catch { /* Device storage may be full. */ }
}

export async function remove(prefix: string) {
  try {
    const db = await database();
    await db.runAsync('DELETE FROM reading WHERE instr(key, ?) = 1', prefix);
  } catch { /* Entries also expire automatically. */ }
}
