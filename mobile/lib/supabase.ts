import { listRequest } from './list-sync';
import { AppState, Platform } from 'react-native';
import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import { createClient, Session } from '@supabase/supabase-js';
import { CONFIG } from '../constants/config';

const ExpoSecureStoreAdapter = {
  getItem: (key: string) => {
    return SecureStore.getItemAsync(key);
  },
  setItem: (key: string, value: string) => {
    SecureStore.setItemAsync(key, value);
  },
  removeItem: (key: string) => {
    SecureStore.deleteItemAsync(key);
  },
};

const customStorage = Platform.OS === 'web' ? localStorage : ExpoSecureStoreAdapter;

export const supabase = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: {
    storage: customStorage as any,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

let realtimeChannelSeq = 0;

/**
 * Create a uniquely named Supabase Realtime channel so re-mounts or fast
 * filter changes never collide with an async-unsubscribing channel instance.
 */
export function createRealtimeChannel(prefix: string) {
  realtimeChannelSeq += 1;
  return supabase.channel(`${prefix}_${Date.now()}_${realtimeChannelSeq}`);
}

// Tells Supabase Auth to continuously refresh the session automatically if
// the app is in the foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});

let inFlightRefresh: Promise<Session | null> | null = null;

async function refreshSessionSingleFlight(): Promise<Session | null> {
  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (error || !data.session) return null;
        return data.session;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }
  return inFlightRefresh;
}

/**
 * Get a valid, non-expired Supabase session.
 * Automatically attempts to refresh the session if expired or close to expiry.
 */
export async function getValidSession(): Promise<Session> {
  let {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session) {
    // Try refreshing once in case storage had an expired session
    const refreshed = await refreshSessionSingleFlight();
    if (!refreshed) {
      throw new Error('Not authenticated. Please log in again.');
    }
    return refreshed;
  }

  // Check if token expires within 90 seconds (expires_at is unix timestamp in seconds)
  const now = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at - now < 90) {
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      return refreshed;
    }
  }

  return session;
}

/**
 * Helper to build auth headers with valid Bearer token and optional organization ID
 */
export async function getAuthHeaders(orgId?: string): Promise<Record<string, string>> {
  const session = await getValidSession();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
  };
  if (orgId && orgId !== 'undefined') {
    headers['x-organization-id'] = orgId;
  }
  return headers;
}

/**
 * Authenticated fetch with automatic token validation, retry on 401, and org context
 */
export async function authenticatedFetch(
  url: string,
  options: RequestInit = {},
  orgId?: string
): Promise<Response> {
  let session = await getValidSession();

  const sync = listRequest(url, session.user.id, orgId, options.method);
  const buildHeaders = (token: string) => {
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const baseHeaders: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...((options.headers as Record<string, string>) || {}),
    };
    if (orgId && orgId !== 'undefined') {
      baseHeaders['x-organization-id'] = orgId;
    }
    if (sync) baseHeaders['X-List-Version'] = sync.version;
    return baseHeaders;
  };

  let response = await fetch(url, {
    ...options,
    headers: buildHeaders(session.access_token),
  });

  // If response is 401 (token expired on backend), refresh and retry once
  if (response.status === 401) {
    console.warn('[authenticatedFetch] 401 received, attempting session refresh...');
    try {
      const refreshed = await refreshSessionSingleFlight();
      if (refreshed) {
        if (refreshed.user.id !== session.user.id) return response;
        session = refreshed;
        response = await fetch(url, {
          ...options,
          headers: buildHeaders(session.access_token),
        });
      } else {
        // Refresh token itself is dead/expired -> log user out cleanly to login screen
        const { useAuthStore } = require('../store/auth.store');
        useAuthStore.getState().logout();
      }
    } catch {
      const { useAuthStore } = require('../store/auth.store');
      useAuthStore.getState().logout();
    }
  }

  return sync ? sync.finish(response) : response;
}
