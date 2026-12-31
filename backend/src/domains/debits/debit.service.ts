import { persistReceipt, persistedLink, receiptVersions } from './receipt-storage';
import { receiptUrl } from '../debits/receipt-download';
import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '../../config/supabase';
import { notFound, badRequest, internal } from '../../utils/errors';
import { CreateDebitInput, UpdateDebitInput, DebitQueryInput } from './debit.schema';
import { logger } from '../../utils/logger';
import { buildGenuineDebitXlsx, DebitExportItem } from './debit.xlsx.generator';

export interface DebitExpense {
  id: string;
  organization_id: string;
  debit_reference: string;
  debit_date: string;
  expense: string;
  description: string | null;
  paid_to: string | null;
  payment_method: string;
  amount: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  has_receipt?: boolean;
  profiles?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    phone?: string | null;
  } | null;
}

// Persistent receipt storage directory
export const RECEIPT_STORAGE_DIR = path.join(process.cwd(), 'storage', 'receipts');

// Ensure storage directory exists on startup
if (!fs.existsSync(RECEIPT_STORAGE_DIR)) {
  fs.mkdirSync(RECEIPT_STORAGE_DIR, { recursive: true });
}

// In-memory volatile receipt store for receipt downloads (cache layer)
export const receiptImageStore = new Map<string, { buffer: Buffer; extension: string; timestamp: number }>();

/**
 * Get stored receipt - checks in-memory cache first, then falls back to disk
 */
export function getStoredReceipt(reference: string): { buffer: Buffer; extension: string } | undefined {
  // 1. Check in-memory cache
  const cached = receiptImageStore.get(reference);
  if (cached) return cached;

  // 2. Fallback: look for file on disk
  try {
    for (const ext of ['jpeg', 'jpg', 'png']) {
      const filePath = path.join(RECEIPT_STORAGE_DIR, `${reference}.${ext}`);
      if (fs.existsSync(filePath)) {
        const buffer = fs.readFileSync(filePath);
        const result = { buffer, extension: ext === 'jpg' ? 'jpeg' : ext };
        // Re-cache in memory for faster future access
        receiptImageStore.set(reference, { ...result, timestamp: Date.now() });
        return result;
      }
    }
  } catch (err) {
    // Silently ignore disk read errors
  }
  return undefined;
}

// Periodic cleanup of in-memory cache only (keep disk files)
setInterval(() => {
  const now = Date.now();
  const maxAge = 24 * 60 * 60 * 1000; // 24 hours
  for (const [key, value] of receiptImageStore.entries()) {
    if (now - value.timestamp > maxAge) {
      receiptImageStore.delete(key);
    }
  }
}, 60 * 60 * 1000).unref();

export class DebitService {
  /**
   * Keep a local fallback and persist receipts across deployments
   */
  async storeReceiptImage(org: string, id: string, base64Data: string) {
    const reference = id;
    try {
      let cleanBase64 = base64Data;
      let extension = 'png';

      if (base64Data.startsWith('data:')) {
        const matches = base64Data.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (matches && matches.length === 3) {
          extension = matches[1].toLowerCase() === 'jpeg' || matches[1].toLowerCase() === 'jpg' ? 'jpeg' : 'png';
          cleanBase64 = matches[2];
        }
      }

      const buffer = Buffer.from(cleanBase64, 'base64');

      // 1. Store in memory cache
      receiptImageStore.set(reference, {
        buffer,
        extension,
        timestamp: Date.now(),
      });

      // 2. Persist to disk so it survives server restarts
      try {
        const filePath = path.join(RECEIPT_STORAGE_DIR, `${reference}.${extension}`);
        fs.writeFileSync(filePath, buffer);
        logger.info(`Persisted receipt image to disk: ${filePath} (${buffer.length} bytes)`);
      } catch (diskErr) {
        logger.warn(`Failed to persist receipt to disk for ${reference}:`, diskErr);
      }

      await persistReceipt(org, id, buffer, extension);
      logger.info(`Stored receipt image for debit ${reference} (${buffer.length} bytes)`);
    } catch (err) {
      logger.warn(`Failed to process receipt image for ${reference}:`, err);
    }
  }

  /**
   * Generate next sequential debit reference for a date
   * Format: DEB-YYYYMMDD-001
   */
  async generateReference(orgId: string, dateStr: string): Promise<string> {
    const dateFormatted = dateStr.replace(/-/g, '');
    const prefix = `DEB-${dateFormatted}-`;

    const { data, error } = await supabaseAdmin
      .from('debit_expenses')
      .select('debit_reference')
      .eq('organization_id', orgId)
      .like('debit_reference', `${prefix}%`)
      .order('debit_reference', { ascending: false })
      .limit(1);

    if (error) {
      logger.warn('Failed to query latest debit reference, using fallback sequence', error);
      const rand = Math.floor(100 + Math.random() * 900);
      return `${prefix}${rand}`;
    }

    if (data && data.length > 0) {
      const lastRef = data[0].debit_reference;
      const parts = lastRef.split('-');
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      const nextSeq = isNaN(lastSeq) ? 1 : lastSeq + 1;
      return `${prefix}${String(nextSeq).padStart(3, '0')}`;
    }

    return `${prefix}001`;
  }

  /**
   * List debit expenses for an organization with filtering & search
   */
  async getDebits(orgId: string, query: DebitQueryInput, receiptIndex?: Map<string, string>): Promise<DebitExpense[]> {
    let qb = supabaseAdmin
      .from('debit_expenses')
      .select('*')
      .eq('organization_id', orgId)
      .order('debit_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (query.payment_method && query.payment_method !== 'ALL') {
      qb = qb.eq('payment_method', query.payment_method);
    }

    if (query.date) {
      qb = qb.eq('debit_date', query.date);
    }

    if (query.from_date) {
      qb = qb.gte('debit_date', query.from_date);
    }

    if (query.to_date) {
      qb = qb.lte('debit_date', query.to_date);
    }

    if (query.search) {
      const term = query.search.trim();
      qb = qb.or(`debit_reference.ilike.%${term}%,expense.ilike.%${term}%,paid_to.ilike.%${term}%`);
    }

    if (query.limit) {
      qb = qb.limit(query.limit);
    }

    if (query.offset) {
      qb = qb.range(query.offset, query.offset + (query.limit || 50) - 1);
    }

    const { data: debits, error } = await qb;

    if (error) {
      logger.error('Error fetching debit expenses:', error);
      throw internal('Failed to fetch debit records');
    }

    if (!debits || debits.length === 0) {
      return [];
    }

    // Hydrate creator profiles
    const userIds = [...new Set(debits.map((d: any) => d.created_by).filter(Boolean))];
    const profilesMap = new Map<string, any>();

    if (userIds.length > 0) {
      const { data: profiles } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url')
        .in('id', userIds);

      if (profiles) {
        profiles.forEach((p: any) => profilesMap.set(p.id, p));
      }
    }

    const versions = receiptIndex ?? await receiptVersions(orgId);
    return debits.map((d: any) => ({
      ...d,
      has_receipt: versions.has(d.id) || !!getStoredReceipt(d.id) || !!getStoredReceipt(d.debit_reference),
      profiles: profilesMap.get(d.created_by) || null,
    })) as DebitExpense[];
  }

  /**
   * Get single debit by ID with tenant isolation check
   */
  async getDebitById(orgId: string, debitId: string): Promise<DebitExpense> {
    const { data: debit, error } = await supabaseAdmin
      .from('debit_expenses')
      .select('*')
      .eq('organization_id', orgId)
      .eq('id', debitId)
      .single();

    if (error || !debit) {
      throw notFound('Debit expense record not found');
    }

    let profile = null;
    if (debit.created_by) {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url, phone')
        .eq('id', debit.created_by)
        .single();
      profile = prof || null;
    }

    return {
      ...debit,
      has_receipt: (await receiptVersions(orgId, debit.id)).has(debit.id) || !!getStoredReceipt(debit.id) || !!getStoredReceipt(debit.debit_reference),
      profiles: profile,
    } as DebitExpense;
  }

  /**
   * Create a new debit expense record
   */
  async createDebit(orgId: string, userId: string, input: CreateDebitInput): Promise<DebitExpense> {
    const dateStr = input.debit_date || new Date().toISOString().split('T')[0];

    if (input.amount <= 0) {
      throw badRequest('Debit expense amount must be greater than zero');
    }

    // 1. Generate unique reference
    const reference = await this.generateReference(orgId, dateStr);

    // 2. Insert record into database (NO image or location column)
    const insertPayload = {
      organization_id: orgId,
      debit_reference: reference,
      debit_date: dateStr,
      expense: input.expense.trim(),
      description: input.description?.trim() || null,
      paid_to: input.paid_to?.trim() || null,
      payment_method: input.payment_method,
      amount: input.amount,
      created_by: userId,
    };

    let debit = null;
    let insertError = null;

    const firstAttempt = await supabaseAdmin
      .from('debit_expenses')
      .insert(insertPayload)
      .select()
      .single();

    debit = firstAttempt.data;
    insertError = firstAttempt.error;

    // Fallback if profiles FK constraint fails on created_by
    if (insertError && insertError.code === '23503') {
      logger.warn('Foreign key violation on created_by for debit, falling back to created_by = null');
      const fallbackAttempt = await supabaseAdmin
        .from('debit_expenses')
        .insert({ ...insertPayload, created_by: null })
        .select()
        .single();
      debit = fallbackAttempt.data;
      insertError = fallbackAttempt.error;
    }

    if (insertError || !debit) {
      logger.error('Failed to create debit expense:', insertError);
      throw internal('Failed to create debit expense: ' + (insertError?.message || 'Database error'));
    }

    if (input.receipt_image?.trim()) await this.storeReceiptImage(orgId, debit.id, input.receipt_image);

    // 4. Log audit event
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'debit.created',
        entity_type: 'debit_expense',
        entity_id: debit.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for debit expense:', auditErr);
    }

    // 5. Automatically update local Excel backup on server filesystem
    this.syncLocalExcelBackup(orgId).catch((err) => {
      logger.warn('Non-blocking Debit Excel backup sync failed:', err);
    });

    return {
      ...debit,
      has_receipt: receiptImageStore.has(debit.id),
    } as DebitExpense;
  }

  /**
   * Generate Genuine Microsoft Excel (.xlsx) OpenXML Workbook with receipt download links
   */
  async exportDebitsToSpreadsheet(orgId: string, origin?: string): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const versions = await receiptVersions(orgId);
    const debits = await this.getDebits(orgId, { limit: 1000, offset: 0 }, versions);

    const { data: org } = await supabaseAdmin
      .from('organizations')
      .select('name')
      .eq('id', orgId)
      .single();

    const churchName = org?.name || 'Church';
    const dateStamp = new Date().toISOString().split('T')[0];
    const filename = `Cash_Debit_Expenses_${dateStamp}.xlsx`;

    const exportItems: DebitExportItem[] = debits.map((d) => {
      const version = versions.get(d.id);
      const local = version ? undefined : getStoredReceipt(d.id);
      const storedImage = version ? undefined : local || getStoredReceipt(d.debit_reference);
      return {
        id: d.id,
        debit_reference: d.debit_reference,
        debit_date: d.debit_date,
        expense: d.expense,
        description: d.description,
        paid_to: d.paid_to,
        payment_method: d.payment_method,
        amount: d.amount,
        receipt_url: version ? persistedLink(origin, d.debit_reference, orgId, d.id, version)
          : storedImage ? receiptUrl(origin, local ? d.id : d.debit_reference, storedImage.buffer) : null,
      };
    });

    const xlsxBuffer = buildGenuineDebitXlsx(churchName, exportItems);

    return {
      buffer: xlsxBuffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /**
   * Export debits as standard CSV (UTF-8 with BOM for Excel compatibility)
   */
  async exportDebitsToCsv(orgId: string): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const debits = await this.getDebits(orgId, { limit: 1000, offset: 0 });
    const dateStamp = new Date().toISOString().split('T')[0];
    const filename = `Cash_Debit_Expenses_${dateStamp}.csv`;

    const headers = [
      'Debit Reference',
      'Date',
      'Expense',
      'Description',
      'Paid To',
      'Payment Method',
      'Amount',
      'Receipt Available',
    ];

    const rows: string[] = [headers.join(',')];
    let grandTotal = 0;

    debits.forEach((d) => {
      const amt = Number(d.amount || 0);
      grandTotal += amt;
      const hasReceipt = d.has_receipt ? 'Yes (In Excel)' : 'No';

      rows.push(
        [
          `"${d.debit_reference}"`,
          `"${d.debit_date}"`,
          `"${d.expense.replace(/"/g, '""')}"`,
          `"${(d.description || '').replace(/"/g, '""')}"`,
          `"${(d.paid_to || '').replace(/"/g, '""')}"`,
          `"${d.payment_method}"`,
          amt,
          `"${hasReceipt}"`,
        ].join(',')
      );
    });

    // Summary Total Row
    rows.push(
      [
        '"TOTAL"',
        '""',
        '""',
        '""',
        '""',
        '""',
        grandTotal,
        '""',
      ].join(',')
    );

    const csvContent = '\uFEFF' + rows.join('\r\n');

    return {
      buffer: Buffer.from(csvContent, 'utf8'),
      filename,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  /**
   * Automatically update and maintain the Excel backup file on the server disk
   */
  async syncLocalExcelBackup(orgId: string): Promise<string | null> {
    try {
      const backupDir = path.join(process.cwd(), 'backups', 'debits');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }

      const { buffer, filename } = await this.exportDebitsToSpreadsheet(orgId);
      const filePath = path.join(backupDir, filename);
      fs.writeFileSync(filePath, buffer);
      logger.info(`Updated local Debit Excel backup file: ${filePath}`);
      return filePath;
    } catch (err) {
      logger.warn('Failed to update local Debit Excel backup:', err);
      return null;
    }
  }
}

export const debitService = new DebitService();
