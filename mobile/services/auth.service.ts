import { supabase, getValidSession } from '../lib/supabase';
import { CONFIG } from '../constants/config';
import { useAuthStore } from '../store/auth.store';
import { SessionBootstrapData } from '../types/auth.types';

export interface BootstrapFetchResult {
  data: SessionBootstrapData | null;
  unauthorized: boolean;
}

export class AuthService {
  /**
   * Calls the backend to bootstrap session data and distinguishes 401 from transient network errors.
   */
  async fetchBootstrapWithStatus(passedToken?: string): Promise<BootstrapFetchResult> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      let token = passedToken;
      if (!token) {
        try {
          const session = await getValidSession();
          token = session.access_token;
        } catch {
          clearTimeout(timeoutId);
          return { data: null, unauthorized: true };
        }
      }

      let response = await fetch(`${CONFIG.API_URL}/auth/session-bootstrap`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 401 && !passedToken) {
        // Try refreshing session once
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
        if (!refreshError && refreshData.session) {
          token = refreshData.session.access_token;
          response = await fetch(`${CONFIG.API_URL}/auth/session-bootstrap`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          });
        }
      }

      clearTimeout(timeoutId);

      if (response.status === 401) {
        return { data: null, unauthorized: true };
      }

      if (!response.ok) {
        console.warn('Bootstrap failed with status:', response.status);
        return { data: null, unauthorized: false };
      }

      const json = await response.json();
      return { data: json.data as SessionBootstrapData, unauthorized: false };
    } catch (error: any) {
      clearTimeout(timeoutId);
      if (error?.name === 'AbortError') {
        console.warn('Bootstrap request timed out after 12s');
      } else {
        console.warn('Failed to fetch bootstrap data:', error?.message || error);
      }
      return { data: null, unauthorized: false };
    }
  }

  /**
   * Calls the backend to bootstrap session data (profile, orgs, roles, permissions)
   */
  async fetchBootstrapData(passedToken?: string): Promise<SessionBootstrapData | null> {
    const result = await this.fetchBootstrapWithStatus(passedToken);
    return result.data;
  }

  /**
   * Sign out from Supabase and clear local store
   */
  signOut = async () => {
    useAuthStore.getState().logout();
    await supabase.auth.signOut();
  };
}

export const authService = new AuthService();
