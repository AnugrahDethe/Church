import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { useAuthStore } from '../store/auth.store';
import { Platform, Linking } from 'react-native';

export type PeriodType =
  | 'ALL_TIME'
  | 'THIS_YEAR'
  | 'PREVIOUS_YEAR'
  | 'THIS_FY'
  | 'PREVIOUS_FY'
  | 'THIS_MONTH'
  | 'PREVIOUS_MONTH'
  | 'THIS_QUARTER'
  | 'PREVIOUS_QUARTER'
  | 'LAST_3_MONTHS'
  | 'LAST_6_MONTHS'
  | 'LAST_12_MONTHS'
  | 'CUSTOM';

export interface ReportFilterQuery {
  period?: PeriodType;
  year?: string;
  financialYear?: string;
  startDate?: string;
  endDate?: string;
}

export interface FinancialSummary {
  total_offering: number;
  total_debit: number;
  net_movement: number;
  offering_count: number;
  debit_count: number;
  avg_offering: number;
  avg_debit: number;
  date_range: {
    from: string;
    to: string;
  };
  period_label: string;
}

export interface YearlyFinancialItem {
  year: number;
  offering: number;
  debit: number;
  net_movement: number;
  offering_count: number;
  debit_count: number;
}

export interface FinancialYearItem {
  fy: string;
  start_date: string;
  end_date: string;
  offering: number;
  debit: number;
  net_movement: number;
  offering_count: number;
  debit_count: number;
}

export interface MonthlyTrendItem {
  month_label: string;
  offering: number;
  debit: number;
  net_movement: number;
}

export interface LocationBreakdownItem {
  location: string;
  total_amount: number;
  collection_count: number;
  percentage: number;
}

export interface PaymentMethodBreakdownItem {
  payment_method: string;
  total_amount: number;
  transaction_count: number;
  percentage: number;
}

export interface ExpenseBreakdownItem {
  expense: string;
  total_amount: number;
  transaction_count: number;
  percentage: number;
}

export interface AvailableFiltersResponse {
  calendar_years: number[];
  financial_years: {
    code: string;
    label: string;
    start_date: string;
    end_date: string;
  }[];
}

class MobileReportsService {
  private resolveOrgId(orgId?: string): string | undefined {
    const store = useAuthStore.getState();
    return (
      (orgId && orgId !== 'undefined' ? orgId : undefined) ||
      store.activeOrganizationId ||
      (store.memberships && store.memberships.length > 0
        ? store.memberships[0].organization?.id
        : undefined)
    );
  }

  private buildQueryString(query?: ReportFilterQuery): string {
    if (!query) return '';
    const params = new URLSearchParams();
    if (query.period) params.append('period', query.period);
    if (query.year) params.append('year', query.year);
    if (query.financialYear) params.append('financialYear', query.financialYear);
    if (query.startDate) params.append('startDate', query.startDate);
    if (query.endDate) params.append('endDate', query.endDate);
    return params.toString() ? `?${params.toString()}` : '';
  }

  async getSummary(orgId?: string, query?: ReportFilterQuery): Promise<FinancialSummary> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const queryStr = this.buildQueryString(query);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/summary${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch financial summary');
      return json.data as FinancialSummary;
    } catch (err: any) {
      if (
        err.message?.includes('Not authenticated') ||
        err.message?.includes('No active organization')
      ) {
        return {
          total_offering: 0,
          total_debit: 0,
          net_movement: 0,
          offering_count: 0,
          debit_count: 0,
          avg_offering: 0,
          avg_debit: 0,
          date_range: { from: 'N/A', to: 'N/A' },
          period_label: 'No Active Organization',
        };
      }
      throw err;
    }
  }

  async getYearlyTrend(orgId?: string): Promise<YearlyFinancialItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/yearly`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch yearly trend');
      return (json.data || []) as YearlyFinancialItem[];
    } catch {
      return [];
    }
  }

  async getFinancialYearsTrend(orgId?: string): Promise<FinancialYearItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/financial-years`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch financial years trend');
      return (json.data || []) as FinancialYearItem[];
    } catch {
      return [];
    }
  }

  async getMonthlyTrend(
    orgId?: string,
    query?: ReportFilterQuery
  ): Promise<MonthlyTrendItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const queryStr = this.buildQueryString(query);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/monthly${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch monthly trend');
      return (json.data || []) as MonthlyTrendItem[];
    } catch {
      return [];
    }
  }

  async getLocationBreakdown(
    orgId?: string,
    query?: ReportFilterQuery
  ): Promise<LocationBreakdownItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const queryStr = this.buildQueryString(query);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/offering/locations${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch location breakdown');
      return (json.data || []) as LocationBreakdownItem[];
    } catch {
      return [];
    }
  }

  async getPaymentMethodBreakdown(
    orgId?: string,
    query?: ReportFilterQuery
  ): Promise<PaymentMethodBreakdownItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const queryStr = this.buildQueryString(query);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/debit/payment-methods${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch payment method breakdown');
      return (json.data || []) as PaymentMethodBreakdownItem[];
    } catch {
      return [];
    }
  }

  async getExpenseBreakdown(
    orgId?: string,
    query?: ReportFilterQuery
  ): Promise<ExpenseBreakdownItem[]> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const queryStr = this.buildQueryString(query);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/debit/expenses${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch expense breakdown');
      return (json.data || []) as ExpenseBreakdownItem[];
    } catch {
      return [];
    }
  }

  async getAvailableFilters(orgId?: string): Promise<AvailableFiltersResponse> {
    try {
      const effectiveOrgId = this.resolveOrgId(orgId);
      const res = await authenticatedFetch(
        `${CONFIG.API_URL}/reports/filters/available-years`,
        { method: 'GET' },
        effectiveOrgId
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch available filters');
      return json.data as AvailableFiltersResponse;
    } catch {
      return { calendar_years: [new Date().getFullYear()], financial_years: [] };
    }
  }

  async exportExcel(orgId?: string, query?: ReportFilterQuery): Promise<void> {
    const session = await getValidSession();
    const effectiveOrgId = this.resolveOrgId(orgId);
    if (!effectiveOrgId) throw new Error('No active organization found');

    const queryStr = this.buildQueryString(query);
    const downloadUrl = `${CONFIG.API_URL}/reports/export/excel${queryStr}${
      queryStr ? '&' : '?'
    }token=${encodeURIComponent(session.access_token)}&orgId=${encodeURIComponent(
      effectiveOrgId
    )}`;

    if (Platform.OS === 'web') {
      try {
        const res = await authenticatedFetch(
          downloadUrl,
          { method: 'GET' },
          effectiveOrgId
        );
        if (!res.ok) throw new Error(`Export failed with status ${res.status}`);
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.download = `Financial_Report_${stamp}.xlsx`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 200);
      } catch (err) {
        if (typeof window !== 'undefined') {
          window.open(downloadUrl, '_blank');
        } else {
          throw err;
        }
      }
    } else {
      await Linking.openURL(downloadUrl);
    }
  }
}

export const mobileReportsService = new MobileReportsService();
