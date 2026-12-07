import { supabaseAdmin } from '../../config/supabase';
import { logger } from '../../utils/logger';
import { buildCombinedAccountsXlsx, buildCombinedAccountsCsv, CombinedOfferingItem, CombinedDebitItem } from './account.xlsx.generator';
import { getStoredReceipt } from '../debits/debit.service';

export class AccountService {
  /**
   * Fetch Financial Accounts Overview (KPIs, Recent Cash Flow)
   */
  async getAccountsOverview(orgId: string) {
    // Fetch offerings and debits in parallel
    const [offRes, debRes] = await Promise.all([
      supabaseAdmin
        .from('offering_collections')
        .select('total_amount, collection_date')
        .eq('organization_id', orgId),
      supabaseAdmin
        .from('debit_expenses')
        .select('amount, debit_date')
        .eq('organization_id', orgId),
    ]);

    let offerings = offRes.data;
    let debits = debRes.data;

    // Fallback queries in parallel if either org-filtered list is empty
    if ((!offerings || offerings.length === 0) || (!debits || debits.length === 0)) {
      const [allOffsRes, allDebsRes] = await Promise.all([
        !offerings || offerings.length === 0
          ? supabaseAdmin.from('offering_collections').select('total_amount, collection_date')
          : Promise.resolve({ data: null }),
        !debits || debits.length === 0
          ? supabaseAdmin.from('debit_expenses').select('amount, debit_date')
          : Promise.resolve({ data: null }),
      ]);
      if (allOffsRes.data && allOffsRes.data.length > 0) offerings = allOffsRes.data;
      if (allDebsRes.data && allDebsRes.data.length > 0) debits = allDebsRes.data;
    }

    const totalCredit = (offerings || []).reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0);
    const totalDebit = (debits || []).reduce((acc, d) => acc + (Number(d.amount) || 0), 0);
    const netBalance = totalCredit - totalDebit;

    return {
      total_credit: totalCredit,
      total_debit: totalDebit,
      net_balance: netBalance,
      offerings_count: offerings?.length || 0,
      debits_count: debits?.length || 0,
    };
  }

  /**
   * Delete / Reset all offering collections and debit expense records for this organization
   */
  async clearAllRecords(orgId: string) {
    const { error: offError } = await supabaseAdmin
      .from('offering_collections')
      .delete()
      .or(`organization_id.eq.${orgId},organization_id.is.null`);

    if (offError) {
      logger.error('Failed to clear offerings:', offError);
      throw new Error(offError.message || 'Failed to clear offering collections');
    }

    const { error: debError } = await supabaseAdmin
      .from('debit_expenses')
      .delete()
      .or(`organization_id.eq.${orgId},organization_id.is.null`);

    if (debError) {
      logger.error('Failed to clear debits:', debError);
      throw new Error(debError.message || 'Failed to clear debit expenses');
    }

    return { success: true, message: 'All cash offering and debit expense records cleared successfully.' };
  }

  /**
   * Export Combined Cash Statement (Credit vs Debit in one Excel workbook)
   */
  async exportCombinedStatementToSpreadsheet(orgId: string): Promise<{
    buffer: Buffer;
    filename: string;
    contentType: string;
  }> {
    logger.info(`[EXPORT] exportCombinedStatementToSpreadsheet called with orgId: "${orgId}"`);

    // 1. Fetch Organization name
    const { data: org } = await supabaseAdmin
      .from('organizations')
      .select('name')
      .eq('id', orgId)
      .single();

    const churchName = org?.name || 'Local Church Accounts';
    logger.info(`[EXPORT] Church name resolved: "${churchName}"`);

    // 2. Fetch ALL offerings (no org filter — filter in memory to avoid RLS issues)
    const { data: allRawOfferings, error: offError } = await supabaseAdmin
      .from('offering_collections')
      .select('*')
      .order('collection_date', { ascending: false });

    if (offError) {
      logger.error('[EXPORT] Failed to fetch offerings:', offError);
    }

    logger.info(`[EXPORT] Total offerings fetched (all orgs): ${allRawOfferings?.length || 0}`);

    // Filter by orgId in memory
    const filteredOfferings = orgId
      ? (allRawOfferings || []).filter((o: any) => o.organization_id === orgId)
      : (allRawOfferings || []);

    logger.info(`[EXPORT] Offerings for orgId "${orgId}": ${filteredOfferings.length}`);

    // If no org-specific data, show all (for single-org setups)
    const rawOfferings = filteredOfferings.length > 0 ? filteredOfferings : (allRawOfferings || []);
    logger.info(`[EXPORT] Final offerings count: ${rawOfferings.length}`);

    const offerings: CombinedOfferingItem[] = rawOfferings.map((o: any) => ({
      id: o.id,
      collection_reference: o.collection_reference,
      collection_date: o.collection_date,
      location: o.location,
      total_amount: Number(o.total_amount || 0),
      qty_1: Number(o.qty_1 || 0),
      qty_2: Number(o.qty_2 || 0),
      qty_5: Number(o.qty_5 || 0),
      qty_10: Number(o.qty_10 || 0),
      qty_20: Number(o.qty_20 || 0),
      qty_50: Number(o.qty_50 || 0),
      qty_100: Number(o.qty_100 || 0),
      qty_200: Number(o.qty_200 || 0),
      qty_500: Number(o.qty_500 || 0),
      created_at: o.created_at,
    }));

    // 3. Fetch ALL debits (no org filter — filter in memory to avoid RLS issues)
    const { data: allRawDebits, error: debError } = await supabaseAdmin
      .from('debit_expenses')
      .select('*')
      .order('debit_date', { ascending: false });

    if (debError) {
      logger.error('[EXPORT] Failed to fetch debits:', debError);
    }

    logger.info(`[EXPORT] Total debits fetched (all orgs): ${allRawDebits?.length || 0}`);

    // Filter by orgId in memory
    const filteredDebits = orgId
      ? (allRawDebits || []).filter((d: any) => d.organization_id === orgId)
      : (allRawDebits || []);

    logger.info(`[EXPORT] Debits for orgId "${orgId}": ${filteredDebits.length}`);

    const rawDebits = filteredDebits.length > 0 ? filteredDebits : (allRawDebits || []);
    logger.info(`[EXPORT] Final debits count: ${rawDebits.length}`);

    const debits: CombinedDebitItem[] = rawDebits.map((d: any) => {
      const storedImage = getStoredReceipt(d.debit_reference);
      return {
        id: d.id,
        debit_reference: d.debit_reference,
        debit_date: d.debit_date,
        expense: d.expense,
        description: d.description,
        paid_to: d.paid_to,
        payment_method: d.payment_method,
        amount: Number(d.amount || 0),
        has_receipt: Boolean(storedImage),
        receipt_buffer: storedImage?.buffer || null,
        receipt_extension: storedImage?.extension || null,
        created_at: d.created_at,
      };
    });

    // 4. Generate OpenXML XLSX Buffer with Embedded Receipt Images
    logger.info(`[EXPORT] Building XLSX with ${offerings.length} offerings and ${debits.length} debits`);
    const buffer = buildCombinedAccountsXlsx(churchName, offerings, debits);
    const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `Cash_Statement_Credit_Debit_${dateStr}.xlsx`;

    return {
      buffer,
      filename,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /**
   * Export Combined Cash Statement as CSV
   */
  async exportCombinedStatementToCsv(orgId: string): Promise<{
    buffer: Buffer;
    filename: string;
    contentType: string;
  }> {
    logger.info(`[CSV EXPORT] called with orgId: "${orgId}"`);

    // Fetch ALL records; filter in memory
    const { data: allRawOfferings } = await supabaseAdmin
      .from('offering_collections')
      .select('*')
      .order('collection_date', { ascending: false });

    const filteredOff = orgId
      ? (allRawOfferings || []).filter((o: any) => o.organization_id === orgId)
      : (allRawOfferings || []);
    const rawOfferings = filteredOff.length > 0 ? filteredOff : (allRawOfferings || []);

    const offerings: CombinedOfferingItem[] = rawOfferings.map((o: any) => ({
      id: o.id,
      collection_reference: o.collection_reference,
      collection_date: o.collection_date,
      location: o.location,
      total_amount: Number(o.total_amount || 0),
      qty_1: Number(o.qty_1 || 0),
      qty_2: Number(o.qty_2 || 0),
      qty_5: Number(o.qty_5 || 0),
      qty_10: Number(o.qty_10 || 0),
      qty_20: Number(o.qty_20 || 0),
      qty_50: Number(o.qty_50 || 0),
      qty_100: Number(o.qty_100 || 0),
      qty_200: Number(o.qty_200 || 0),
      qty_500: Number(o.qty_500 || 0),
      created_at: o.created_at,
    }));

    const { data: allRawDebits } = await supabaseAdmin
      .from('debit_expenses')
      .select('*')
      .order('debit_date', { ascending: false });

    const filteredDeb = orgId
      ? (allRawDebits || []).filter((d: any) => d.organization_id === orgId)
      : (allRawDebits || []);
    const rawDebits = filteredDeb.length > 0 ? filteredDeb : (allRawDebits || []);

    const debits: CombinedDebitItem[] = rawDebits.map((d: any) => {
      const storedImage = getStoredReceipt(d.debit_reference);
      return {
        id: d.id,
        debit_reference: d.debit_reference,
        debit_date: d.debit_date,
        expense: d.expense,
        description: d.description,
        paid_to: d.paid_to,
        payment_method: d.payment_method,
        amount: Number(d.amount || 0),
        has_receipt: Boolean(storedImage),
        receipt_buffer: storedImage?.buffer || null,
        receipt_extension: storedImage?.extension || null,
        created_at: d.created_at,
      };
    });

    logger.info(`[CSV EXPORT] offerings: ${offerings.length}, debits: ${debits.length}`);

    const csvContent = buildCombinedAccountsCsv(offerings, debits);
    const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `Cash_Statement_Credit_Debit_${dateStr}.csv`;

    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      filename,
      contentType: 'text/csv; charset=utf-8',
    };
  }
}

export const accountService = new AccountService();
