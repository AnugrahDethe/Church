import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Platform } from 'react-native';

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
  opening_balance: number;
  closing_balance: number;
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

  async dashboard(orgId: string, query: ReportFilterQuery) {
    const response = await authenticatedFetch(
      CONFIG.API_URL + '/reports/dashboard' + this.buildQueryString(query), { method: 'GET' }, orgId);
    if (!response.ok) {
      if (response.status === 403) throw new Error('Your role does not have access to financial reports.');
      if (response.status === 400) throw new Error('Check the selected dates.');
      throw new Error('Could not load the financial report. Try again.');
    }
    const { data } = await response.json();
    if (!data?.summary || !data['available-years']) throw new Error('Incomplete financial report.');
    return data as {
      summary: FinancialSummary;
      yearly: YearlyFinancialItem[];
      monthly: MonthlyTrendItem[];
      'financial-years': FinancialYearItem[];
      locations: LocationBreakdownItem[];
      'payment-methods': PaymentMethodBreakdownItem[];
      expenses: ExpenseBreakdownItem[];
      'available-years': AvailableFiltersResponse;
    };
  }

  async exportExcel(orgId: string, query: ReportFilterQuery): Promise<void> {
    const url = CONFIG.API_URL + '/reports/export/excel' + this.buildQueryString(query);
    const filename = 'Financial_Report_' + Date.now() + '.xlsx';
    if (Platform.OS === 'web') {
      const response = await authenticatedFetch(url, { method: 'GET' }, orgId);
      if (!response.ok) throw new Error('Report download failed.');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return;
    }

    const files = await import('expo-file-system/legacy');
    const sharing = await import('expo-sharing');
    if (!files.cacheDirectory || !(await sharing.isAvailableAsync())) {
      throw new Error('File sharing is unavailable on this device.');
    }
    const session = await getValidSession();
    const path = files.cacheDirectory + filename;
    try {
      const file = await files.downloadAsync(url, path, {
        headers: { Authorization: 'Bearer ' + session.access_token, 'x-organization-id': orgId },
      });
      if (file.status !== 200) throw new Error('Report download failed.');
      await sharing.shareAsync(path, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
        dialogTitle: 'Save or share financial report',
      });
    } finally {
      await files.deleteAsync(path, { idempotent: true });
    }
  }
}

export const mobileReportsService = new MobileReportsService();
