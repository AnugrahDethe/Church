import { supabaseAdmin } from '../../config/supabase';
import { logger } from '../../utils/logger';
import { internal } from '../../utils/errors';
import { ReportQueryInput } from './reports.schema';
import {
  FinancialSummary,
  YearlyFinancialItem,
  FinancialYearItem,
  MonthlyTrendItem,
  LocationBreakdownItem,
  PaymentMethodBreakdownItem,
  ExpenseBreakdownItem,
  AvailableFiltersResponse,
} from './reports.types';

export class ReportsService {
  /**
   * Helper: Resolves start and end date string (YYYY-MM-DD) based on filter query parameters
   */
  private resolveDateRange(query: ReportQueryInput): { from: string; to: string; label: string } {
    const today = new Date();
    const curYear = today.getFullYear();
    const curMonth = today.getMonth() + 1; // 1-indexed

    // 1. Specific Calendar Year filter takes priority
    if (query.year && /^\d{4}$/.test(query.year)) {
      const y = parseInt(query.year, 10);
      return {
        from: `${y}-01-01`,
        to: `${y}-12-31`,
        label: `Year ${y}`,
      };
    }

    // 2. Specific Financial Year filter (e.g., "2024-25" or "FY 2024-25")
    if (query.financialYear) {
      const match = query.financialYear.match(/(\d{4})[^\d]?(\d{2,4})/);
      if (match) {
        const startY = parseInt(match[1], 10);
        return {
          from: `${startY}-04-01`,
          to: `${startY + 1}-03-31`,
          label: `FY ${startY}-${(startY + 1).toString().slice(-2)}`,
        };
      }
    }

    // 3. Custom Date Range
    if (query.period === 'CUSTOM' || (query.startDate && query.endDate)) {
      const from = query.startDate || '2000-01-01';
      const to = query.endDate || today.toISOString().split('T')[0];
      return {
        from,
        to,
        label: `Custom (${from} to ${to})`,
      };
    }

    // 4. Period selection
    const period = query.period || 'ALL_TIME';
    switch (period) {
      case 'THIS_YEAR':
        return {
          from: `${curYear}-01-01`,
          to: `${curYear}-12-31`,
          label: `This Year (${curYear})`,
        };

      case 'PREVIOUS_YEAR':
        return {
          from: `${curYear - 1}-01-01`,
          to: `${curYear - 1}-12-31`,
          label: `Previous Year (${curYear - 1})`,
        };

      case 'THIS_FY': {
        const startY = curMonth >= 4 ? curYear : curYear - 1;
        return {
          from: `${startY}-04-01`,
          to: `${startY + 1}-03-31`,
          label: `Current Financial Year (FY ${startY}-${(startY + 1).toString().slice(-2)})`,
        };
      }

      case 'PREVIOUS_FY': {
        const startY = (curMonth >= 4 ? curYear : curYear - 1) - 1;
        return {
          from: `${startY}-04-01`,
          to: `${startY + 1}-03-31`,
          label: `Previous Financial Year (FY ${startY}-${(startY + 1).toString().slice(-2)})`,
        };
      }

      case 'THIS_MONTH': {
        const mStr = curMonth < 10 ? `0${curMonth}` : `${curMonth}`;
        const lastDay = new Date(curYear, curMonth, 0).getDate();
        return {
          from: `${curYear}-${mStr}-01`,
          to: `${curYear}-${mStr}-${lastDay < 10 ? '0' + lastDay : lastDay}`,
          label: `This Month (${new Date().toLocaleString('en-US', { month: 'short' })} ${curYear})`,
        };
      }

      case 'PREVIOUS_MONTH': {
        const prevDate = new Date(curYear, curMonth - 2, 1);
        const pYear = prevDate.getFullYear();
        const pMonth = prevDate.getMonth() + 1;
        const pMonthStr = pMonth < 10 ? `0${pMonth}` : `${pMonth}`;
        const pLastDay = new Date(pYear, pMonth, 0).getDate();
        return {
          from: `${pYear}-${pMonthStr}-01`,
          to: `${pYear}-${pMonthStr}-${pLastDay < 10 ? '0' + pLastDay : pLastDay}`,
          label: `Previous Month (${prevDate.toLocaleString('en-US', { month: 'short' })} ${pYear})`,
        };
      }

      case 'THIS_QUARTER': {
        const qStartMonth = Math.floor((curMonth - 1) / 3) * 3 + 1;
        const qEndMonth = qStartMonth + 2;
        const startStr = qStartMonth < 10 ? `0${qStartMonth}` : `${qStartMonth}`;
        const endLastDay = new Date(curYear, qEndMonth, 0).getDate();
        const endStr = qEndMonth < 10 ? `0${qEndMonth}` : `${qEndMonth}`;
        return {
          from: `${curYear}-${startStr}-01`,
          to: `${curYear}-${endStr}-${endLastDay}`,
          label: `This Quarter (${curYear} Q${Math.floor((curMonth - 1) / 3) + 1})`,
        };
      }

      case 'PREVIOUS_QUARTER': {
        const qStartMonth = (Math.floor((curMonth - 1) / 3) * 3 + 1) - 3;
        const qDate = new Date(curYear, qStartMonth - 1, 1);
        const qYear = qDate.getFullYear();
        const qActualStartMonth = qDate.getMonth() + 1;
        const qActualEndMonth = qActualStartMonth + 2;
        const startStr = qActualStartMonth < 10 ? `0${qActualStartMonth}` : `${qActualStartMonth}`;
        const endLastDay = new Date(qYear, qActualEndMonth, 0).getDate();
        const endStr = qActualEndMonth < 10 ? `0${qActualEndMonth}` : `${qActualEndMonth}`;
        return {
          from: `${qYear}-${startStr}-01`,
          to: `${qYear}-${endStr}-${endLastDay}`,
          label: `Previous Quarter (${qYear} Q${Math.floor((qActualStartMonth - 1) / 3) + 1})`,
        };
      }

      case 'LAST_3_MONTHS': {
        const d3 = new Date();
        d3.setMonth(d3.getMonth() - 3);
        return {
          from: d3.toISOString().split('T')[0],
          to: today.toISOString().split('T')[0],
          label: 'Last 3 Months',
        };
      }

      case 'LAST_6_MONTHS': {
        const d6 = new Date();
        d6.setMonth(d6.getMonth() - 6);
        return {
          from: d6.toISOString().split('T')[0],
          to: today.toISOString().split('T')[0],
          label: 'Last 6 Months',
        };
      }

      case 'LAST_12_MONTHS': {
        const d12 = new Date();
        d12.setFullYear(d12.getFullYear() - 1);
        return {
          from: d12.toISOString().split('T')[0],
          to: today.toISOString().split('T')[0],
          label: 'Last 12 Months',
        };
      }

      case 'ALL_TIME':
      default:
        return {
          from: '1970-01-01',
          to: '2099-12-31',
          label: 'All Time',
        };
    }
  }

  /**
   * Helper: Map date string to Indian Financial Year string (e.g. "FY 2025-26")
   */
  private getFinancialYearCode(dateStr: string): { fyCode: string; startYear: number } {
    const d = new Date(dateStr);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const startYear = m >= 4 ? y : y - 1;
    const fyCode = `FY ${startYear}-${(startYear + 1).toString().slice(-2)}`;
    return { fyCode, startYear };
  }

  /**
   * 1. Get Main Financial Summary (KPI Cards)
   */
  async getFinancialSummary(orgId: string, query: ReportQueryInput): Promise<FinancialSummary> {
    const range = this.resolveDateRange(query);

    // Fetch Offering Collections for this org & range
    const { data: offerings, error: offError } = await supabaseAdmin
      .from('offering_collections')
      .select('total_amount')
      .eq('organization_id', orgId)
      .gte('collection_date', range.from)
      .lte('collection_date', range.to);

    if (offError) {
      logger.error('Failed to fetch offering summary:', offError);
      throw internal('Failed to compute offering summary');
    }

    // Fetch Debit Expenses for this org & range
    const { data: debits, error: debError } = await supabaseAdmin
      .from('debit_expenses')
      .select('amount')
      .eq('organization_id', orgId)
      .gte('debit_date', range.from)
      .lte('debit_date', range.to);

    if (debError) {
      logger.error('Failed to fetch debit summary:', debError);
      throw internal('Failed to compute debit summary');
    }

    const offeringCount = offerings?.length || 0;
    const debitCount = debits?.length || 0;

    const totalOffering = (offerings || []).reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0);
    const totalDebit = (debits || []).reduce((acc, d) => acc + (Number(d.amount) || 0), 0);
    const netMovement = totalOffering - totalDebit;

    const avgOffering = offeringCount > 0 ? totalOffering / offeringCount : 0;
    const avgDebit = debitCount > 0 ? totalDebit / debitCount : 0;

    return {
      total_offering: Math.round(totalOffering * 100) / 100,
      total_debit: Math.round(totalDebit * 100) / 100,
      net_movement: Math.round(netMovement * 100) / 100,
      offering_count: offeringCount,
      debit_count: debitCount,
      avg_offering: Math.round(avgOffering * 100) / 100,
      avg_debit: Math.round(avgDebit * 100) / 100,
      date_range: {
        from: range.from === '1970-01-01' ? 'All Time' : range.from,
        to: range.to === '2099-12-31' ? 'Present' : range.to,
      },
      period_label: range.label,
    };
  }

  /**
   * 2. Get Year-to-Year Financial Comparison (Calendar Years dynamically discovered)
   */
  async getYearlyTrend(orgId: string): Promise<YearlyFinancialItem[]> {
    const { data: offerings } = await supabaseAdmin
      .from('offering_collections')
      .select('total_amount, collection_date')
      .eq('organization_id', orgId);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('amount, debit_date')
      .eq('organization_id', orgId);

    const yearlyMap = new Map<number, { offering: number; debit: number; offCount: number; debCount: number }>();

    (offerings || []).forEach((o) => {
      const y = new Date(o.collection_date).getFullYear();
      if (!yearlyMap.has(y)) {
        yearlyMap.set(y, { offering: 0, debit: 0, offCount: 0, debCount: 0 });
      }
      const item = yearlyMap.get(y)!;
      item.offering += Number(o.total_amount || 0);
      item.offCount += 1;
    });

    (debits || []).forEach((d) => {
      const y = new Date(d.debit_date).getFullYear();
      if (!yearlyMap.has(y)) {
        yearlyMap.set(y, { offering: 0, debit: 0, offCount: 0, debCount: 0 });
      }
      const item = yearlyMap.get(y)!;
      item.debit += Number(d.amount || 0);
      item.debCount += 1;
    });

    // If database has no records yet, return current year with zeroes
    if (yearlyMap.size === 0) {
      const curY = new Date().getFullYear();
      yearlyMap.set(curY, { offering: 0, debit: 0, offCount: 0, debCount: 0 });
    }

    const sortedYears = Array.from(yearlyMap.keys()).sort((a, b) => a - b);

    return sortedYears.map((y) => {
      const val = yearlyMap.get(y)!;
      const off = Math.round(val.offering * 100) / 100;
      const deb = Math.round(val.debit * 100) / 100;
      return {
        year: y,
        offering: off,
        debit: deb,
        net_movement: Math.round((off - deb) * 100) / 100,
        offering_count: val.offCount,
        debit_count: val.debCount,
      };
    });
  }

  /**
   * 3. Get Financial Years Trend (India FY: April to March dynamically discovered)
   */
  async getFinancialYearsTrend(orgId: string): Promise<FinancialYearItem[]> {
    const { data: offerings } = await supabaseAdmin
      .from('offering_collections')
      .select('total_amount, collection_date')
      .eq('organization_id', orgId);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('amount, debit_date')
      .eq('organization_id', orgId);

    const fyMap = new Map<
      string,
      { startYear: number; offering: number; debit: number; offCount: number; debCount: number }
    >();

    (offerings || []).forEach((o) => {
      const { fyCode, startYear } = this.getFinancialYearCode(o.collection_date);
      if (!fyMap.has(fyCode)) {
        fyMap.set(fyCode, { startYear, offering: 0, debit: 0, offCount: 0, debCount: 0 });
      }
      const item = fyMap.get(fyCode)!;
      item.offering += Number(o.total_amount || 0);
      item.offCount += 1;
    });

    (debits || []).forEach((d) => {
      const { fyCode, startYear } = this.getFinancialYearCode(d.debit_date);
      if (!fyMap.has(fyCode)) {
        fyMap.set(fyCode, { startYear, offering: 0, debit: 0, offCount: 0, debCount: 0 });
      }
      const item = fyMap.get(fyCode)!;
      item.debit += Number(d.amount || 0);
      item.debCount += 1;
    });

    if (fyMap.size === 0) {
      const today = new Date();
      const y = today.getFullYear();
      const m = today.getMonth() + 1;
      const startYear = m >= 4 ? y : y - 1;
      const fyCode = `FY ${startYear}-${(startYear + 1).toString().slice(-2)}`;
      fyMap.set(fyCode, { startYear, offering: 0, debit: 0, offCount: 0, debCount: 0 });
    }

    const sortedFyKeys = Array.from(fyMap.keys()).sort((a, b) => fyMap.get(a)!.startYear - fyMap.get(b)!.startYear);

    return sortedFyKeys.map((fyCode) => {
      const val = fyMap.get(fyCode)!;
      const off = Math.round(val.offering * 100) / 100;
      const deb = Math.round(val.debit * 100) / 100;
      return {
        fy: fyCode,
        start_date: `${val.startYear}-04-01`,
        end_date: `${val.startYear + 1}-03-31`,
        offering: off,
        debit: deb,
        net_movement: Math.round((off - deb) * 100) / 100,
        offering_count: val.offCount,
        debit_count: val.debCount,
      };
    });
  }

  /**
   * 4. Get Monthly Trend for Selected Period (YYYY-MM chronological grouping)
   */
  async getMonthlyTrend(orgId: string, query: ReportQueryInput): Promise<MonthlyTrendItem[]> {
    const range = this.resolveDateRange(query);

    const { data: offerings } = await supabaseAdmin
      .from('offering_collections')
      .select('total_amount, collection_date')
      .eq('organization_id', orgId)
      .gte('collection_date', range.from)
      .lte('collection_date', range.to);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('amount, debit_date')
      .eq('organization_id', orgId)
      .gte('debit_date', range.from)
      .lte('debit_date', range.to);

    const monthMap = new Map<string, { offering: number; debit: number }>();

    (offerings || []).forEach((o) => {
      const ym = o.collection_date.slice(0, 7); // "YYYY-MM"
      if (!monthMap.has(ym)) {
        monthMap.set(ym, { offering: 0, debit: 0 });
      }
      const item = monthMap.get(ym)!;
      item.offering += Number(o.total_amount || 0);
    });

    (debits || []).forEach((d) => {
      const ym = d.debit_date.slice(0, 7); // "YYYY-MM"
      if (!monthMap.has(ym)) {
        monthMap.set(ym, { offering: 0, debit: 0 });
      }
      const item = monthMap.get(ym)!;
      item.debit += Number(d.amount || 0);
    });

    const sortedYm = Array.from(monthMap.keys()).sort();

    return sortedYm.map((ym) => {
      const [yearStr, monthStr] = ym.split('-');
      const dateObj = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
      const monthLabel = `${dateObj.toLocaleString('en-US', { month: 'short' })} ${yearStr}`;

      const val = monthMap.get(ym)!;
      const off = Math.round(val.offering * 100) / 100;
      const deb = Math.round(val.debit * 100) / 100;
      return {
        year_month: ym,
        month_label: monthLabel,
        offering: off,
        debit: deb,
        net_movement: Math.round((off - deb) * 100) / 100,
      };
    });
  }

  /**
   * 5. Location Breakdown for Offerings
   */
  async getLocationBreakdown(orgId: string, query: ReportQueryInput): Promise<LocationBreakdownItem[]> {
    const range = this.resolveDateRange(query);

    const { data: offerings } = await supabaseAdmin
      .from('offering_collections')
      .select('location, total_amount')
      .eq('organization_id', orgId)
      .gte('collection_date', range.from)
      .lte('collection_date', range.to);

    const locMap = new Map<string, { total: number; count: number }>();
    let grandTotal = 0;

    (offerings || []).forEach((o) => {
      const loc = (o.location || 'Main Sanctuary').trim();
      const amt = Number(o.total_amount || 0);
      grandTotal += amt;
      if (!locMap.has(loc)) {
        locMap.set(loc, { total: 0, count: 0 });
      }
      const item = locMap.get(loc)!;
      item.total += amt;
      item.count += 1;
    });

    const items: LocationBreakdownItem[] = [];
    locMap.forEach((val, loc) => {
      const total = Math.round(val.total * 100) / 100;
      const pct = grandTotal > 0 ? Math.round((total / grandTotal) * 10000) / 100 : 0;
      items.push({
        location: loc,
        total_amount: total,
        collection_count: val.count,
        percentage: pct,
      });
    });

    return items.sort((a, b) => b.total_amount - a.total_amount);
  }

  /**
   * 6. Payment Method Breakdown for Debits
   */
  async getPaymentMethodBreakdown(orgId: string, query: ReportQueryInput): Promise<PaymentMethodBreakdownItem[]> {
    const range = this.resolveDateRange(query);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('payment_method, amount')
      .eq('organization_id', orgId)
      .gte('debit_date', range.from)
      .lte('debit_date', range.to);

    const pmMap = new Map<string, { total: number; count: number }>();
    let grandTotal = 0;

    (debits || []).forEach((d) => {
      const method = (d.payment_method || 'Cash').trim();
      const amt = Number(d.amount || 0);
      grandTotal += amt;
      if (!pmMap.has(method)) {
        pmMap.set(method, { total: 0, count: 0 });
      }
      const item = pmMap.get(method)!;
      item.total += amt;
      item.count += 1;
    });

    const items: PaymentMethodBreakdownItem[] = [];
    pmMap.forEach((val, method) => {
      const total = Math.round(val.total * 100) / 100;
      const pct = grandTotal > 0 ? Math.round((total / grandTotal) * 10000) / 100 : 0;
      items.push({
        payment_method: method,
        total_amount: total,
        transaction_count: val.count,
        percentage: pct,
      });
    });

    return items.sort((a, b) => b.total_amount - a.total_amount);
  }

  /**
   * 7. Expense Breakdown for Debits (aggregated by free-text expense description)
   */
  async getExpenseBreakdown(orgId: string, query: ReportQueryInput): Promise<ExpenseBreakdownItem[]> {
    const range = this.resolveDateRange(query);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('expense, amount')
      .eq('organization_id', orgId)
      .gte('debit_date', range.from)
      .lte('debit_date', range.to);

    const expMap = new Map<string, { total: number; count: number }>();
    let grandTotal = 0;

    (debits || []).forEach((d) => {
      const expName = (d.expense || 'General Expense').trim();
      const amt = Number(d.amount || 0);
      grandTotal += amt;
      if (!expMap.has(expName)) {
        expMap.set(expName, { total: 0, count: 0 });
      }
      const item = expMap.get(expName)!;
      item.total += amt;
      item.count += 1;
    });

    const items: ExpenseBreakdownItem[] = [];
    expMap.forEach((val, expName) => {
      const total = Math.round(val.total * 100) / 100;
      const pct = grandTotal > 0 ? Math.round((total / grandTotal) * 10000) / 100 : 0;
      items.push({
        expense: expName,
        total_amount: total,
        transaction_count: val.count,
        percentage: pct,
      });
    });

    return items.sort((a, b) => b.total_amount - a.total_amount);
  }

  /**
   * 8. Dynamically Discover Available Calendar Years & Financial Years in Database
   */
  async getAvailableFilters(orgId: string): Promise<AvailableFiltersResponse> {
    const { data: offerings } = await supabaseAdmin
      .from('offering_collections')
      .select('collection_date')
      .eq('organization_id', orgId);

    const { data: debits } = await supabaseAdmin
      .from('debit_expenses')
      .select('debit_date')
      .eq('organization_id', orgId);

    const yearSet = new Set<number>();
    const fyMap = new Map<string, { startYear: number; label: string; start_date: string; end_date: string }>();

    (offerings || []).forEach((o) => {
      if (o.collection_date) {
        const d = new Date(o.collection_date);
        const y = d.getFullYear();
        yearSet.add(y);

        const { fyCode, startYear } = this.getFinancialYearCode(o.collection_date);
        if (!fyMap.has(fyCode)) {
          fyMap.set(fyCode, {
            startYear,
            label: fyCode,
            start_date: `${startYear}-04-01`,
            end_date: `${startYear + 1}-03-31`,
          });
        }
      }
    });

    (debits || []).forEach((d) => {
      if (d.debit_date) {
        const dt = new Date(d.debit_date);
        const y = dt.getFullYear();
        yearSet.add(y);

        const { fyCode, startYear } = this.getFinancialYearCode(d.debit_date);
        if (!fyMap.has(fyCode)) {
          fyMap.set(fyCode, {
            startYear,
            label: fyCode,
            start_date: `${startYear}-04-01`,
            end_date: `${startYear + 1}-03-31`,
          });
        }
      }
    });

    // Always include current calendar year and current FY
    const curYear = new Date().getFullYear();
    yearSet.add(curYear);

    const curMonth = new Date().getMonth() + 1;
    const curFyStart = curMonth >= 4 ? curYear : curYear - 1;
    const curFyCode = `FY ${curFyStart}-${(curFyStart + 1).toString().slice(-2)}`;
    if (!fyMap.has(curFyCode)) {
      fyMap.set(curFyCode, {
        startYear: curFyStart,
        label: curFyCode,
        start_date: `${curFyStart}-04-01`,
        end_date: `${curFyStart + 1}-03-31`,
      });
    }

    const calendarYears = Array.from(yearSet).sort((a, b) => b - a); // Descending

    const financialYears = Array.from(fyMap.values())
      .sort((a, b) => b.startYear - a.startYear)
      .map((item) => ({
        code: `${item.startYear}-${(item.startYear + 1).toString().slice(-2)}`,
        label: item.label,
        start_date: item.start_date,
        end_date: item.end_date,
      }));

    return {
      calendar_years: calendarYears,
      financial_years: financialYears,
    };
  }
}

export const reportsService = new ReportsService();
