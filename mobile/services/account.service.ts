import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Platform, Linking } from 'react-native';

export interface AccountsOverview {
  total_credit: number;
  total_debit: number;
  net_balance: number;
  offerings_count: number;
  debits_count: number;
}

class AccountService {
  /**
   * Fetch Overview Metrics (Total Credit, Total Debit, Net Balance)
   */
  async getOverview(orgId: string): Promise<AccountsOverview> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/accounts/overview`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch financial overview');
    }

    return json.data as AccountsOverview;
  }

  /**
   * Clear / Reset all cash offering and debit records
   */
  async clearAllRecords(orgId: string): Promise<void> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/accounts/clear-all-records`,
      { method: 'POST' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to clear records');
    }
  }

  /**
   * Export Combined Cash Statement (Credit Offerings on Left vs Debit Expenses on Right in one Excel file)
   */
  async exportCombinedExcel(orgId: string): Promise<void> {
    const session = await getValidSession();

    const downloadUrl = `${CONFIG.API_URL}/accounts/export/combined-excel?token=${encodeURIComponent(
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
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.download = `Cash_Statement_Credit_Debit_${stamp}.xlsx`;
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
   * Export Combined Cash Statement as CSV
   */
  async exportCombinedCsv(orgId: string): Promise<void> {
    const session = await getValidSession();

    const downloadUrl = `${CONFIG.API_URL}/accounts/export/combined-csv?token=${encodeURIComponent(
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
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.download = `Cash_Statement_Credit_Debit_${stamp}.csv`;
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
}

export const accountService = new AccountService();
