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
  year?: string;          // e.g. "2025"
  financialYear?: string; // e.g. "2025-26" or "FY 2025-26"
  startDate?: string;     // YYYY-MM-DD
  endDate?: string;       // YYYY-MM-DD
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
  year_month: string;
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
