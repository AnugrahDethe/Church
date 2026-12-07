import { authenticatedFetch, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { Platform, Linking } from 'react-native';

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

export interface CreateOfferingPayload {
  category?: 'Offering' | 'Donation';
  amount?: number;
  total_amount?: number;
  donor_name?: string;
  collection_date?: string;
  location: string;
  qty_1?: number;
  qty_2?: number;
  qty_5?: number;
  qty_10?: number;
  qty_20?: number;
  qty_50?: number;
  qty_100?: number;
  qty_200?: number;
  qty_500?: number;
  notes?: string;
}

export interface UpdateOfferingPayload {
  collection_date?: string;
  location?: string;
  qty_1?: number;
  qty_2?: number;
  qty_5?: number;
  qty_10?: number;
  qty_20?: number;
  qty_50?: number;
  qty_100?: number;
  qty_200?: number;
  qty_500?: number;
  notes?: string;
}

export interface OfferingQueryFilters {
  search?: string;
  location?: string;
  date?: string;
  from_date?: string;
  to_date?: string;
  limit?: number;
  offset?: number;
}

export class OfferingService {
  /**
   * Fetch offerings with optional filters and pagination
   */
  async getOfferings(
    orgId: string,
    filters?: OfferingQueryFilters
  ): Promise<OfferingCollection[]> {
    const params = new URLSearchParams();
    if (filters?.location && filters.location !== 'ALL') {
      params.append('location', filters.location);
    }
    if (filters?.date) params.append('date', filters.date);
    if (filters?.from_date) params.append('from_date', filters.from_date);
    if (filters?.to_date) params.append('to_date', filters.to_date);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.offset) params.append('offset', String(filters.offset));

    const queryStr = params.toString() ? `?${params.toString()}` : '';
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/offerings${queryStr}`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch offering collections');
    }

    return (json.data || []) as OfferingCollection[];
  }

  /**
   * Get single offering collection by ID
   */
  async getOfferingById(orgId: string, offeringId: string): Promise<OfferingCollection> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/offerings/${offeringId}`,
      { method: 'GET' },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch offering details');
    }

    return json.data as OfferingCollection;
  }

  /**
   * Create a new cash offering collection
   */
  async createOffering(
    orgId: string,
    payload: CreateOfferingPayload
  ): Promise<OfferingCollection> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/offerings`,
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: JSON.stringify(payload),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to save offering collection');
    }

    return json.data as OfferingCollection;
  }

  /**
   * Trigger Real Excel (.xls / Spreadsheet) export download
   */
  async exportExcel(orgId: string): Promise<void> {
    const session = await getValidSession();

    const downloadUrl = `${CONFIG.API_URL}/offerings/export/excel?token=${encodeURIComponent(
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
        a.download = `Cash_Offering_Collections_${new Date().toISOString().split('T')[0]}.xlsx`;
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

    const downloadUrl = `${CONFIG.API_URL}/offerings/export/csv?token=${encodeURIComponent(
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
        a.download = `Cash_Offering_Collections_${new Date().toISOString().split('T')[0]}.csv`;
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

export const offeringService = new OfferingService();
