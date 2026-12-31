import { promises as fs } from 'node:fs';
import path from 'node:path';
import { supabaseAdmin } from '../../config/supabase';
import { RECEIPT_STORAGE_DIR, receiptImageStore } from '../debits/debit.service';

const bucket = 'debit-receipts';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function remoteFiles(org: string) {
  if (!uuid.test(org)) throw new Error('Invalid church');
  const info = await supabaseAdmin.storage.getBucket(bucket);
  if (info.error) {
    if (String(info.error.statusCode) === '404' || /bucket not found/i.test(info.error.message)) return [];
    throw info.error;
  }
  const files: { id: string; version: string }[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(org, {
      offset, limit: 100, sortBy: { column: 'name', order: 'asc' },
    });
    if (error) throw error;
    for (const file of data) {
      if (file.id && uuid.test(file.name)) files.push({ id: file.name, version: file.updated_at ?? file.id });
    }
    if (data.length < 100) break;
  }
  return files;
}

export async function receiptPlan(org: string, references: Map<string,string>) {
  const remote = await remoteFiles(org);
  // Remote paths include the church ID. Local legacy names require a matching debit.
  const owned = new Map<string,string>();
  for (const [id, ref] of references) {
    if (!uuid.test(id)) throw new Error('Invalid debit');
    owned.set(id, id);
    if (/^DEB-\d{8}-\d+$/i.test(ref)) owned.set(ref, id);
  }
  for (const file of remote) owned.set(file.id, file.id);
  const receiptIds = new Set(remote.map(f => f.id));
  const local = [];
  for (const file of (await fs.readdir(RECEIPT_STORAGE_DIR)).sort()) {
    const key = file.replace(/\.(jpeg|jpg|png)$/i, '');
    if (key === file || !owned.has(key)) continue;
    const stat = await fs.lstat(path.join(RECEIPT_STORAGE_DIR, file));
    if (!stat.isFile()) continue;
    local.push({ file, version: stat.mtimeMs });
    receiptIds.add(owned.get(key)!);
  }
  const memory = [...owned.keys()].filter(key => receiptImageStore.has(key));
  for (const key of memory) receiptIds.add(owned.get(key)!);
  return { remote, local, memory, count: receiptIds.size };
}

export async function removeReceipts(org: string, plan: Awaited<ReturnType<typeof receiptPlan>>) {
  for (let i = 0; i < plan.remote.length; i += 100) {
    const paths = plan.remote.slice(i,i+100).map(file => org + '/' + file.id);
    const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (error) throw error;
  }
  if (plan.remote.length) {
    const deleted = new Set(plan.remote.map(file => file.id));
    if ((await remoteFiles(org)).some(file => deleted.has(file.id))) throw new Error('Incomplete receipt removal');
  }
  for (const { file } of plan.local) await fs.unlink(path.join(RECEIPT_STORAGE_DIR, file));
  for (const key of plan.memory) receiptImageStore.delete(key);
}
