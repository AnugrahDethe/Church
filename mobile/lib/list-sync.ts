// Lists are session-only. No rows are served unless a fresh authorized response permits it.
type Snapshot = { version: string; rows: unknown[]; size: number; expires: number };
const lists = new Map<string, Snapshot>();
let generation = 0;

export function clearListSync() {
  generation++;
  lists.clear();
}

export function listRequest(url: string, user: string, org?: string, method = 'GET') {
  if (!org || method !== 'GET' ||
      !/\/(members|announcements|prayer-requests|debits|offerings|songbooks)\/?$/.test(url.split('?')[0])) return;
  const key = JSON.stringify([user, org, url]);
  const started = generation;
  for (const [id, snapshot] of lists) if (snapshot.expires <= Date.now()) lists.delete(id);
  const old = lists.get(key);
  return {
    version: old?.version || 'initial',
    async finish(response: Response): Promise<Response> {
      if (started !== generation) throw new Error('Session changed');
      if (!response.ok) {
        lists.delete(key);
        return response;
      }
      const version = response.headers.get('x-list-version');
      if (!version) return response; // Compatible with earlier servers.
      let body;
      if (response.status === 204) {
        if (!old || old.version !== version) throw new Error('Please refresh this list.');
        body = { status: 'success', results: old.rows.length, data: old.rows };
      } else {
        body = await response.json();
        if (started !== generation) throw new Error('Session changed');
        if (!Array.isArray(body.data)) throw new Error('Invalid list response');
        if (response.headers.get('x-list-delta') === '1') {
          body.data = body.data.map((row: unknown) => {
            if (typeof row !== 'number') return row;
            if (!old || !Number.isInteger(row) || !old.rows[row]) throw new Error('Please refresh this list.');
            return old.rows[row];
          });
        }
      }
      const text = JSON.stringify(body);
      if (lists.get(key) === old && text.length <= 1_000_000) {
        lists.delete(key);
        lists.set(key, { version, rows: body.data, size: text.length, expires: Date.now() + 300000 });
        while (lists.size > 24) lists.delete(lists.keys().next().value!);
        let total = 0;
        for (const [id, entry] of [...lists].reverse()) {
          total += entry.size;
          if (total > 3000000) lists.delete(id);
        }
      }
      return new Response(text, { headers: { 'Content-Type': 'application/json' } });
    },
  };
}
