import { receiptPlan, removeReceipts } from './finance-receipts';
import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { supabaseAdmin, supabaseClient } from '../../config/supabase';
import { badRequest, conflict, forbidden, internal } from '../../utils/errors';

const previews = new Map<string, { token: string; version: string; expires: number }>();
const running = new Set<string>();
const ttl = 300000;

async function checkOwner(org: string, user: string) {
  const { data, error } = await supabaseAdmin.from('organizations').select('id')
    .eq('id', org).eq('owner_id', user).maybeSingle();
  if (error) throw internal('Could not check church ownership');
  if (!data) throw forbidden('OWNER_REQUIRED');
}

// Verify this new session with Supabase before reading its authentication method.
async function checkPasswordSession(header: string | undefined, user: string) {
  const token = header?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) throw forbidden('CONFIRMATION_REQUIRED');
  const { data, error } = await supabaseClient.auth.getUser(token);
  if (error || data?.user?.id !== user) throw forbidden('CONFIRMATION_REQUIRED');
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  const now = Date.now();
  if (!claims.amr?.some((a: {method: string; timestamp: number}) =>
    a.method === 'password' && a.timestamp * 1000 >= now - ttl && a.timestamp * 1000 <= now + 30000)) {
    throw forbidden('CONFIRMATION_REQUIRED');
  }
}

type Ledger = 'offering_collections' | 'debit_expenses';
async function readLedger(table: Ledger, org: string) {
  const field = table === 'offering_collections' ? 'total_amount' : 'amount';
  const ids: string[] = [];
  const references = new Map<string,string>();
  const version = createHash('sha256');
  let cents = 0;
  while (true) {
    const page = supabaseAdmin.from(table).select('id,updated_at,' + field + (table === 'debit_expenses' ? ',debit_reference' : ''))
      .eq('organization_id', org).order('id').limit(500);
    if (ids.length) page.gt('id', ids[ids.length - 1]);
    const { data, error } = await page;
    if (error || !data) throw internal('Could not read financial records');
    if (!data.length) break;
    for (const row of data as unknown as Record<string,string>[]) {
      ids.push(row.id);
      if (table === 'debit_expenses') references.set(row.id, row.debit_reference);
      cents += Math.round(Number(row[field]) * 100);
      version.update(JSON.stringify([row.id, row.updated_at, row[field]]));
    }
  }
  return { ids, references, total: (cents / 100).toFixed(2), version: version.digest('hex') };
}

async function snapshot(org: string) {
  const [credits, debits] = await Promise.all([
    readLedger('offering_collections', org), readLedger('debit_expenses', org),
  ]);
  const receipts = await receiptPlan(org, debits.references);
  const version = createHash('sha256').update(credits.version + debits.version + JSON.stringify(receipts)).digest('hex');
  return { credits, debits, receipts, version };
}

export const financeReset = Router();
financeReset.get('/', async (req, res, next) => {
  try {
    const org = req.organizationId!, user = req.user!.id;
    await checkOwner(org, user);
    const { credits, debits, receipts, version } = await snapshot(org);
    for (const [key, item] of previews) if (item.expires <= Date.now()) previews.delete(key);
    const token = randomUUID();
    previews.set(org + ':' + user, { token, version, expires: Date.now() + ttl });
    res.set('Cache-Control', 'no-store').json({
      church: org, token, credits: credits.ids.length, debits: debits.ids.length, receipts: receipts.count,
      inflow: credits.total, outflow: debits.total,
    });
  } catch (error) { next(error); }
});

financeReset.post('/', async (req, res, next) => {
  const org = req.organizationId!, user = req.user!.id;
  const key = org + ':' + user;
  const preview = previews.get(key);
  if (req.body?.confirmation !== 'DELETE_WITH_RECEIPTS') return next(badRequest('CONFIRMATION_REQUIRED'));
  if (!preview || preview.token !== req.body.token || preview.expires <= Date.now() || running.has(org)) {
    return next(conflict('FINANCE_CHANGED'));
  }
  running.add(org);
  let attempted = false;
  try {
    await checkPasswordSession(req.headers.authorization, user);
    await checkOwner(org, user);
    const { credits, debits, receipts, version } = await snapshot(org);
    if (version !== preview.version || previews.get(key) !== preview || preview.expires <= Date.now()) {
      throw conflict('FINANCE_CHANGED');
    }
    previews.delete(key);
    const audit = await supabaseAdmin.from('audit_logs').insert({
      organization_id: org, user_id: user, action: 'finance.reset_requested', entity_type: 'organization',
      metadata: { credits: credits.ids.length, debits: debits.ids.length, receipts: receipts.count },
    });
    if (audit.error) throw internal('Could not log the reset');
    if (receipts.count) {
      attempted = true;
      await removeReceipts(org, receipts);
    }
    // Only delete IDs present in the confirmed snapshot. Later entries are untouched.
    for (const [table, ids] of [['offering_collections', credits.ids], ['debit_expenses', debits.ids]] as const) {
      for (let i = 0; i < ids.length; i += 75) {
        const batch = ids.slice(i, i + 75);
        attempted = true;
        const { error, count } = await supabaseAdmin.from(table).delete({ count: 'exact' })
          .eq('organization_id', org).in('id', batch);
        if (error || count !== batch.length) throw new Error('Incomplete reset');
      }
    }
    res.json({ church: org, credits: credits.ids.length, debits: debits.ids.length, receipts: receipts.count });
  } catch (error) {
    if (attempted) return res.status(500).json({ message: 'CHECK_REMAINING' });
    next(error);
  } finally { running.delete(org); }
});
