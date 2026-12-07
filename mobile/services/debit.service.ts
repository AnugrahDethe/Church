import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Platform, Linking } from 'react-native';

export interface DebitExpense {
  id: string;
  organization_id: string;
  debit_reference: string;
  debit_date: string;
  expense: string;
  description: string | null;
  paid_to: string | null;
  payment_method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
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

export interface CreateDebitPayload {
  debit_date?: string;
  expense: string;
  description?: string;
  paid_to?: string;
  payment_method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
  amount: number;
  receipt_image?: string; // base64 string
}

export interface DebitQueryFilters {
  search?: string;
  payment_method?: string;
  date?: string;
  from_date?: string;
  to_date?: string;
  limit?: number;
  offset?: number;
}

class DebitService {
  /**
   * Fetch debits with optional filters and pagination
   */
  async getDebits(
    orgId: string,
    filters?: DebitQueryFilters
  ): Promise<DebitExpense[]> {
    const params = new URLSearchParams();
    if (filters?.payment_method && filters.payment_method !== 'ALL') {
      params.append('payment_method', filters.payment_method);
    }
    if (filters?.date) params.append('date', filters.date);
    if (filters?.from_date) params.append('from_date', filters.from_date);
    if (filters?.to_date) params.append('to_date', filters.to_date);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.offset) params.append('offset', String(filters.offset));

    const queryStr = params.toString() ? `?${params.toString()}` : '';
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/debits${queryStr}`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch debit records');
    }

    return (json.data || []) as DebitExpense[];
  }

  /**
   * Get single debit by ID
   */
  async getDebitById(orgId: string, debitId: string): Promise<DebitExpense> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/debits/${debitId}`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch debit details');
    }

    return json.data as DebitExpense;
  }

  /**
   * Create a new debit expense record
   */
  async createDebit(orgId: string, payload: CreateDebitPayload): Promise<DebitExpense> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/debits`,
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: JSON.stringify(payload),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to save debit expense');
    }

    return json.data as DebitExpense;
  }

  /**
   * Trigger Genuine Excel (.xlsx) export download
   */
  async exportExcel(orgId: string): Promise<void> {
    const session = await getValidSession();

    const downloadUrl = `${CONFIG.API_URL}/debits/export/excel?token=${encodeURIComponent(
      session.access_token
    )}&orgId=${encodeURIComponent(orgId)}`;

    if (Platform.OS === 'web') {
      try {
        const response = await authenticatedFetch(downloadUrl, { method: 'GET' }, orgId);

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.message || `Server responded with status ${response.status}`);
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Cash_Debit_Expenses_${new Date().toISOString().split('T')[0]}.xlsx`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 200);
      } catch (err: any) {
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

  /**
   * Trigger CSV export download
   */
  async exportCsv(orgId: string): Promise<void> {
    const session = await getValidSession();

    const downloadUrl = `${CONFIG.API_URL}/debits/export/csv?token=${encodeURIComponent(
      session.access_token
    )}&orgId=${encodeURIComponent(orgId)}`;

    if (Platform.OS === 'web') {
      try {
        const response = await authenticatedFetch(downloadUrl, { method: 'GET' }, orgId);

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.message || `Server responded with status ${response.status}`);
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Cash_Debit_Expenses_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 200);
      } catch (err: any) {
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

  /**
   * Upload / attach a receipt image to an existing debit by its reference
   */
  async uploadReceiptForDebit(
    orgId: string,
    debitReference: string,
    receiptImageBase64: string
  ): Promise<void> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/debits/${encodeURIComponent(debitReference)}/receipt`,
      {
        method: 'POST',
        body: JSON.stringify({ receipt_image: receiptImageBase64 }),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to upload receipt');
    }
  }
}

export const debitService = new DebitService();
