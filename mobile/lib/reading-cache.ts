// Web uses the in-session cache, without adding SQLite WASM to its bundle.
const entries = new Map<string, { value: unknown; expires: number }>();

export async function read<T>(key: string): Promise<T | undefined> {
  const entry = entries.get(key);
  if (entry && entry.expires > Date.now()) return entry.value as T;
  entries.delete(key);
}

export async function save(key: string, value: unknown, ttl: number) {
  entries.set(key, { value, expires: Date.now() + ttl });
  if (entries.size > 40) entries.delete(entries.keys().next().value!);
}

export async function remove(prefix: string) {
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}
