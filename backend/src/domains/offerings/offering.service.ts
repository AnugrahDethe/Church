import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '../../config/supabase';
import { notFound, badRequest, internal } from '../../utils/errors';
import { CreateOfferingInput, UpdateOfferingInput, OfferingQueryInput } from './offering.schema';
import { logger } from '../../utils/logger';
import { buildGenuineXlsx } from './xlsx.generator';

export interface OfferingCollection {
  id: string;
  organization_id: string;
  collection_reference: string;
  collection_date: string;
  location: string;
  qty_1: number;
  qty_2: number;
  qty_5: number;
  qty_10: number;
  qty_20: number;
  qty_50: number;
  qty_100: number;
  qty_200: number;
  qty_500: number;
  total_amount: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  profiles?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
}

export class OfferingService {
  /**
   * Calculate total from denomination quantities
   */
  calculateTotal(quantities: {
    qty_1?: number;
    qty_2?: number;
    qty_5?: number;
    qty_10?: number;
    qty_20?: number;
    qty_50?: number;
    qty_100?: number;
    qty_200?: number;
    qty_500?: number;
  }): number {
    const q1 = Number(quantities.qty_1 || 0);
    const q2 = Number(quantities.qty_2 || 0);
    const q5 = Number(quantities.qty_5 || 0);
    const q10 = Number(quantities.qty_10 || 0);
    const q20 = Number(quantities.qty_20 || 0);
    const q50 = Number(quantities.qty_50 || 0);
    const q100 = Number(quantities.qty_100 || 0);
    const q200 = Number(quantities.qty_200 || 0);
    const q500 = Number(quantities.qty_500 || 0);

    return (
      q1 * 1 +
      q2 * 2 +
      q5 * 5 +
      q10 * 10 +
      q20 * 20 +
      q50 * 50 +
      q100 * 100 +
      q200 * 200 +
      q500 * 500
    );
  }

  /**
   * Generate next sequential collection reference for a date
   * Format: OFF-YYYYMMDD-001 (for Offerings) or DON-YYYYMMDD-001 (for Donations)
   */
  async generateReference(orgId: string, dateStr: string, category: 'Offering' | 'Donation' = 'Offering'): Promise<string> {
    const dateFormatted = dateStr.replace(/-/g, '');
    const prefix = category === 'Donation' ? `DON-${dateFormatted}-` : `OFF-${dateFormatted}-`;

    const { data, error } = await supabaseAdmin
      .from('offering_collections')
      .select('collection_reference')
      .eq('organization_id', orgId)
      .like('collection_reference', `${prefix}%`)
      .order('collection_reference', { ascending: false })
      .limit(1);

    if (error) {
      logger.warn('Failed to query latest reference, using fallback timestamp', error);
      const rand = Math.floor(100 + Math.random() * 900);
      return `${prefix}${rand}`;
    }

    if (data && data.length > 0) {
      const lastRef = data[0].collection_reference;
      const parts = lastRef.split('-');
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      const nextSeq = isNaN(lastSeq) ? 1 : lastSeq + 1;
      return `${prefix}${String(nextSeq).padStart(3, '0')}`;
    }

    return `${prefix}001`;
  }

  /**
   * List offering collections for an organization with filtering & search
   */
  async getOfferings(orgId: string, query: OfferingQueryInput) {
    let qb = supabaseAdmin
      .from('offering_collections')
      .select('*')
      .eq('organization_id', orgId)
      .order('collection_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (query.location && query.location !== 'ALL') {
      qb = qb.eq('location', query.location);
    }

    if (query.date) {
      qb = qb.eq('collection_date', query.date);
    }

    if (query.from_date) {
      qb = qb.gte('collection_date', query.from_date);
    }

    if (query.to_date) {
      qb = qb.lte('collection_date', query.to_date);
    }

    if (query.search) {
      qb = qb.ilike('collection_reference', `%${query.search.trim()}%`);
    }

    if (query.limit) {
      qb = qb.limit(query.limit);
    }

    if (query.offset) {
      qb = qb.range(query.offset, query.offset + (query.limit || 50) - 1);
    }

    let { data: offerings, error } = await qb;

    if (error) {
      logger.error('Error fetching offerings:', error);
      throw internal('Failed to fetch offering records');
    }

    if ((!offerings || offerings.length === 0) && !query.location && !query.date && !query.from_date && !query.to_date && !query.search) {
      const { data: allOffs } = await supabaseAdmin
        .from('offering_collections')
        .select('*')
        .order('collection_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(query.limit || 50);
      if (allOffs && allOffs.length > 0) {
        offerings = allOffs;
      }
    }

    if (!offerings || offerings.length === 0) {
      return [];
    }

    // Hydrate creator profiles
    const userIds = [...new Set(offerings.map((o: any) => o.created_by).filter(Boolean))];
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

    return offerings.map((o: any) => ({
      ...o,
      profiles: profilesMap.get(o.created_by) || null,
    })) as OfferingCollection[];
  }

  /**
   * Get single offering by ID with tenant isolation check
   */
  async getOfferingById(orgId: string, offeringId: string) {
    const { data: offering, error } = await supabaseAdmin
      .from('offering_collections')
      .select('*')
      .eq('organization_id', orgId)
      .eq('id', offeringId)
      .single();

    if (error || !offering) {
      throw notFound('Offering collection not found');
    }

    let profile = null;
    if (offering.created_by) {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url, phone')
        .eq('id', offering.created_by)
        .single();
      profile = prof || null;
    }

    return {
      ...offering,
      profiles: profile,
    } as OfferingCollection;
  }

  /**
   * Create a new cash offering collection
   * Enforces backend recalculation of total and audit logging
   */
  async createOffering(orgId: string, userId: string, input: CreateOfferingInput) {
    const dateStr = input.collection_date || new Date().toISOString().split('T')[0];
    
    // 1. Calculate total server-side
    const category = input.category === 'Donation' ? 'Donation' : 'Offering';
    let totalAmount = 0;
    if (category === 'Donation' && (input.amount || input.total_amount)) {
      totalAmount = Number(input.amount || input.total_amount || 0);
    } else {
      totalAmount = this.calculateTotal(input);
    }

    if (totalAmount <= 0) {
      throw badRequest(`Total ${category.toLowerCase()} collection amount must be greater than zero`);
    }

    // 2. Generate unique reference (OFF- for Offering, DON- for Donation)
    const reference = await this.generateReference(orgId, dateStr, category);

    // 3. Insert record into database
    let offering = null;
    let insertError = null;

    const insertPayload = {
      organization_id: orgId,
      collection_reference: reference,
      collection_date: dateStr,
      location: input.location,
      qty_1: input.qty_1 || 0,
      qty_2: input.qty_2 || 0,
      qty_5: input.qty_5 || 0,
      qty_10: input.qty_10 || 0,
      qty_20: input.qty_20 || 0,
      qty_50: input.qty_50 || 0,
      qty_100: input.qty_100 || 0,
      qty_200: input.qty_200 || 0,
      qty_500: input.qty_500 || 0,
      total_amount: totalAmount,
      created_by: userId,
    };

    const firstAttempt = await supabaseAdmin
      .from('offering_collections')
      .insert(insertPayload)
      .select()
      .single();

    offering = firstAttempt.data;
    insertError = firstAttempt.error;

    // Fallback if profiles FK constraint fails on created_by
    if (insertError && insertError.code === '23503') {
      logger.warn('Foreign key violation on created_by, falling back to created_by = null');
      const fallbackAttempt = await supabaseAdmin
        .from('offering_collections')
        .insert({ ...insertPayload, created_by: null })
        .select()
        .single();
      offering = fallbackAttempt.data;
      insertError = fallbackAttempt.error;
    }

    if (insertError || !offering) {
      logger.error('Failed to create offering collection:', insertError);
      throw internal('Failed to create offering collection: ' + (insertError?.message || 'Database error'));
    }

    // 4. Log audit event
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'offering.created',
        entity_type: 'offering_collection',
        entity_id: offering.id,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for offering collection:', auditErr);
    }

    // 5. Automatically update Excel backup on server filesystem
    this.syncLocalExcelBackup(orgId).catch((err) => {
      logger.warn('Non-blocking Excel backup sync failed:', err);
    });

    return offering as OfferingCollection;
  }

  /**
   * Update an existing offering collection
   */
  async updateOffering(orgId: string, userId: string, offeringId: string, input: UpdateOfferingInput) {
    // 1. Check existing record
    const existing = await this.getOfferingById(orgId, offeringId);

    // Merge quantities
    const merged = {
      qty_1: input.qty_1 !== undefined ? input.qty_1 : existing.qty_1,
      qty_2: input.qty_2 !== undefined ? input.qty_2 : existing.qty_2,
      qty_5: input.qty_5 !== undefined ? input.qty_5 : existing.qty_5,
      qty_10: input.qty_10 !== undefined ? input.qty_10 : existing.qty_10,
      qty_20: input.qty_20 !== undefined ? input.qty_20 : existing.qty_20,
      qty_50: input.qty_50 !== undefined ? input.qty_50 : existing.qty_50,
      qty_100: input.qty_100 !== undefined ? input.qty_100 : existing.qty_100,
      qty_200: input.qty_200 !== undefined ? input.qty_200 : existing.qty_200,
      qty_500: input.qty_500 !== undefined ? input.qty_500 : existing.qty_500,
    };

    const newTotal = this.calculateTotal(merged);
    if (newTotal <= 0) {
      throw badRequest('Updated offering total must be greater than zero');
    }

    const updatePayload: any = {
      ...merged,
      total_amount: newTotal,
      updated_at: new Date().toISOString(),
    };

    if (input.location) updatePayload.location = input.location;
    if (input.collection_date) updatePayload.collection_date = input.collection_date;

    const { data: updated, error } = await supabaseAdmin
      .from('offering_collections')
      .update(updatePayload)
      .eq('organization_id', orgId)
      .eq('id', offeringId)
      .select()
      .single();

    if (error || !updated) {
      throw internal('Failed to update offering collection');
    }

    // Log audit event
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'offering.updated',
        entity_type: 'offering_collection',
        entity_id: offeringId,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for offering update:', auditErr);
    }

    return updated as OfferingCollection;
  }

  /**
   * Delete / Soft remove an offering collection
   */
  async deleteOffering(orgId: string, userId: string, offeringId: string) {
    const existing = await this.getOfferingById(orgId, offeringId);

    const { error } = await supabaseAdmin
      .from('offering_collections')
      .delete()
      .eq('organization_id', orgId)
      .eq('id', offeringId);

    if (error) {
      throw internal('Failed to delete offering record');
    }

    // Log audit event
    try {
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: orgId,
        user_id: userId,
        action: 'offering.deleted',
        entity_type: 'offering_collection',
        entity_id: offeringId,
      });
    } catch (auditErr) {
      logger.warn('Failed to write audit log for offering deletion:', auditErr);
    }

    return { success: true, id: offeringId, reference: existing.collection_reference };
  }

  /**
   * Generate Genuine Microsoft Excel (.xlsx) OpenXML Workbook matching the exact template layout
   */
  async exportOfferingsToSpreadsheet(orgId: string): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const offerings = await this.getOfferings(orgId, { limit: 1000, offset: 0 });

    // Fetch org details
    const { data: org } = await supabaseAdmin
      .from('organizations')
      .select('name')
      .eq('id', orgId)
      .single();

    const churchName = org?.name || 'Church';
    const dateStamp = new Date().toISOString().split('T')[0];
    const filename = `Cash_Offering_Collections_${dateStamp}.xlsx`;

    const xlsxBuffer = buildGenuineXlsx(churchName, offerings);

    return {
      buffer: xlsxBuffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /**
   * Export offerings as standard CSV (UTF-8 with BOM for Excel compatibility)
   */
  async exportOfferingsToCsv(orgId: string): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const offerings = await this.getOfferings(orgId, { limit: 1000, offset: 0 });
    const dateStamp = new Date().toISOString().split('T')[0];
    const filename = `Cash_Offering_Collections_${dateStamp}.csv`;

    const headers = [
      'Date',
      '₹1',
      '₹2',
      '₹5',
      '₹10',
      '₹20',
      '₹50',
      '₹100',
      '₹200',
      '₹500',
      'Total',
      'Place',
    ];

    const rows: string[] = [headers.join(',')];

    let total1 = 0, total2 = 0, total5 = 0, total10 = 0, total20 = 0, total50 = 0, total100 = 0, total200 = 0, total500 = 0, grandTotal = 0;

    offerings.forEach((o) => {
      const q1 = o.qty_1 || 0;
      const q2 = o.qty_2 || 0;
      const q5 = o.qty_5 || 0;
      const q10 = o.qty_10 || 0;
      const q20 = o.qty_20 || 0;
      const q50 = o.qty_50 || 0;
      const q100 = o.qty_100 || 0;
      const q200 = o.qty_200 || 0;
      const q500 = o.qty_500 || 0;
      const tot = o.total_amount || 0;

      total1 += q1;
      total2 += q2;
      total5 += q5;
      total10 += q10;
      total20 += q20;
      total50 += q50;
      total100 += q100;
      total200 += q200;
      total500 += q500;
      grandTotal += tot;

      rows.push(
        [
          `"${o.collection_date}"`,
          q1,
          q2,
          q5,
          q10,
          q20,
          q50,
          q100,
          q200,
          q500,
          tot,
          `"${o.location || ''}"`,
        ].join(',')
      );
    });

    // Summary Total Row
    rows.push(
      [
        '"TOTAL"',
        total1,
        total2,
        total5,
        total10,
        total20,
        total50,
        total100,
        total200,
        total500,
        grandTotal,
        '"All Places"',
      ].join(',')
    );

    // Add UTF-8 BOM so Excel opens it with proper symbols and columns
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
      const backupDir = path.join(process.cwd(), 'backups', 'offerings');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }

      const { buffer, filename } = await this.exportOfferingsToSpreadsheet(orgId);
      const filePath = path.join(backupDir, filename);
      fs.writeFileSync(filePath, buffer);
      logger.info(`Updated local Excel backup file: ${filePath}`);
      return filePath;
    } catch (err) {
      logger.warn('Failed to update local Excel backup:', err);
      return null;
    }
  }
}

export const offeringService = new OfferingService();
