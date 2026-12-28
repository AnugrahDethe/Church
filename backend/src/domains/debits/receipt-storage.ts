import { supabaseAdmin } from '../../config/supabase';
import { logger } from '../../utils/logger';
import { receiptUrl, validReceiptLink } from './receipt-download';

const bucket = 'debit-receipts';
const storage = () => supabaseAdmin.storage.from(bucket);

export async function persistReceipt(org: string, id: string, bytes: Buffer, extension: string) {
  const result = await supabaseAdmin.storage.getBucket(bucket);
  if (!result.data) {
    const created = await supabaseAdmin.storage.createBucket(bucket, { public: false });
    if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
  } else if (result.data.public) {
    throw new Error('Receipt bucket must be private');
  }
  const { error } = await storage().upload(`${org}/${id}`, bytes, {
    upsert: true, contentType: `image/${extension}`,
  });
  if (error) throw error;
}

// List metadata once per export. Only download image bytes when someone follows a link.
export async function receiptVersions(org: string, search?: string) {
  const versions = new Map<string, string>();
  try {
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await storage().list(org, {
        limit: 100, offset, search, sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw error;
      for (const file of data) {
        if (file.id && file.updated_at) versions.set(file.name, file.updated_at);
      }
      if (data.length < 100 || search) break;
    }
  } catch (error) {
    logger.warn('Cannot list persisted debit receipts', error);
  }
  return versions;
}

export function persistedLink(origin: string | undefined, reference: string, org: string, id: string, version: string) {
  const url = new URL(receiptUrl(origin, reference, Buffer.from(`${org}/${id}/${version}`)));
  url.searchParams.set('org', org);
  url.searchParams.set('id', id);
  url.searchParams.set('v', version);
  return url.href;
}

export async function downloadPersisted(reference: string, query: Record<string, unknown>) {
  const { org, id, v, sig } = query;
  if (typeof org !== 'string' || typeof id !== 'string' || typeof v !== 'string') return;
  if (!validReceiptLink(reference, Buffer.from(`${org}/${id}/${v}`), sig)) return;
  const { data, error } = await storage().download(`${org}/${id}`);
  if (error || !data || (await receiptVersions(org, id)).get(id) !== v) return;
  return { buffer: Buffer.from(await data.arrayBuffer()), extension: data.type === 'image/jpeg' ? 'jpeg' : 'png' };
}
