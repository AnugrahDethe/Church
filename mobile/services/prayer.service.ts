import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { useAuthStore } from '../store/auth.store';

export type PrayerStatus = 'ACTIVE' | 'ANSWERED' | 'ARCHIVED';

export interface PrayerRequest {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  request: string;
  visibility: 'PRIVATE' | 'PRAYER_TEAM' | 'CHURCH';
  status: PrayerStatus;
  created_at: string;
  updated_at: string;
  answered_at?: string | null;
  answered_by?: string | null;
  creator?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
  answerer?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
  profiles?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
}

export interface CreatePrayerPayload {
  title: string;
  request: string;
  visibility?: 'PRIVATE' | 'PRAYER_TEAM' | 'CHURCH';
}

export interface UpdatePrayerPayload {
  title?: string;
  request?: string;
  visibility?: 'PRIVATE' | 'PRAYER_TEAM' | 'CHURCH';
  status?: 'ACTIVE' | 'ANSWERED' | 'ARCHIVED';
}

export interface PrayerQueryFilters {
  tab?: 'my' | 'church' | 'active' | 'answered' | 'archived' | 'all';
  status?: 'ACTIVE' | 'ANSWERED' | 'ARCHIVED';
  visibility?: 'PRIVATE' | 'PRAYER_TEAM' | 'CHURCH';
  search?: string;
}

class PrayerService {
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

  private parseArgs<T>(arg1?: string | T, arg2?: T): { orgId?: string; filters?: T } {
    if (typeof arg1 === 'string' && arg1 !== 'undefined') {
      return { orgId: arg1, filters: arg2 };
    }
    return { orgId: undefined, filters: (arg1 as T) || arg2 };
  }

  async getPrayerRequests(
    arg1?: string | PrayerQueryFilters,
    arg2?: PrayerQueryFilters
  ): Promise<PrayerRequest[]> {
    try {
      const { orgId, filters } = this.parseArgs<PrayerQueryFilters>(arg1, arg2);
      const effectiveOrgId = this.resolveOrgId(orgId);

      const params = new URLSearchParams();
      if (filters?.tab) params.append('tab', filters.tab);
      if (filters?.status) params.append('status', filters.status);
      if (filters?.visibility) params.append('visibility', filters.visibility);
      if (filters?.search) params.append('search', filters.search);

      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const response = await authenticatedFetch(
        `${CONFIG.API_URL}/prayer-requests${queryStr}`,
        { method: 'GET' },
        effectiveOrgId
      );

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.message || 'Failed to fetch prayer requests');
      }

      return (json.data || []) as PrayerRequest[];
    } catch (err: any) {
      if (
        err.message?.includes('Not authenticated') ||
        err.message?.includes('No active organization')
      ) {
        return [];
      }
      throw err;
    }
  }

  async getPrayerRequestById(id: string, orgId?: string): Promise<PrayerRequest> {
    const effectiveOrgId = this.resolveOrgId(orgId);
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/prayer-requests/${id}`,
      { method: 'GET' },
      effectiveOrgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch prayer request details');
    }

    return json.data as PrayerRequest;
  }

  async createPrayerRequest(
    arg1: string | undefined | CreatePrayerPayload,
    arg2?: CreatePrayerPayload
  ): Promise<PrayerRequest> {
    const { orgId, filters: payload } = this.parseArgs<CreatePrayerPayload>(arg1, arg2);
    if (!payload) throw new Error('Missing prayer request payload');

    const effectiveOrgId = this.resolveOrgId(orgId);
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/prayer-requests`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      effectiveOrgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to submit prayer request');
    }

    return json.data as PrayerRequest;
  }

  async updatePrayerRequest(
    id: string,
    payload: UpdatePrayerPayload,
    orgId?: string
  ): Promise<PrayerRequest> {
    const effectiveOrgId = this.resolveOrgId(orgId);
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/prayer-requests/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      effectiveOrgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to update prayer request');
    }

    return json.data as PrayerRequest;
  }

  async markAsAnswered(id: string, orgId?: string): Promise<PrayerRequest> {
    const effectiveOrgId = this.resolveOrgId(orgId);
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/prayer-requests/${id}/answered`,
      { method: 'POST' },
      effectiveOrgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to mark prayer request as answered');
    }

    return json.data as PrayerRequest;
  }

  async archivePrayerRequest(id: string, orgId?: string): Promise<PrayerRequest> {
    return this.updatePrayerRequest(id, { status: 'ARCHIVED' }, orgId);
  }

  async deletePrayerRequest(id: string, orgId?: string): Promise<boolean> {
    const effectiveOrgId = this.resolveOrgId(orgId);
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/prayer-requests/${id}`,
      { method: 'DELETE' },
      effectiveOrgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to delete prayer request');
    }

    return true;
  }
}

export const prayerService = new PrayerService();
