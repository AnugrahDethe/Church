import { useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/auth.store';
import { authService } from '../services/auth.service';

let authListenerInitialized = false;
let inFlightBootstrap: Promise<void> | null = null;
let lastBootstrappedToken: string | null = null;

async function runBootstrap(token?: string, force = false, userId?: string): Promise<void> {
  const store = useAuthStore.getState();

  // Deduplicate concurrent bootstrap calls; skip if already initialized for the same token unless forced
  if (inFlightBootstrap) {
    return inFlightBootstrap;
  }
  if (!force && token && token === lastBootstrappedToken && store.isInitialized && store.isAuthenticated) {
    return;
  }

  inFlightBootstrap = (async () => {
    try {
      const { data, unauthorized } = await authService.fetchBootstrapWithStatus(token);
      if (data) {
        lastBootstrappedToken = token ?? lastBootstrappedToken;
        useAuthStore.getState().setBootstrapData(data, userId);
      } else if (unauthorized || !useAuthStore.getState().isAuthenticated) {
        lastBootstrappedToken = null;
        useAuthStore.getState().logout();
      }
    } catch {
      if (!useAuthStore.getState().isAuthenticated) {
        lastBootstrappedToken = null;
        useAuthStore.getState().logout();
      }
    } finally {
      useAuthStore.getState().setInitialized(true);
      inFlightBootstrap = null;
    }
  })();

  return inFlightBootstrap;
}

function ensureAuthInitialized() {
  if (authListenerInitialized) return;
  authListenerInitialized = true;

  supabase.auth.getSession().then(async ({ data: { session } }) => {
    if (session) {
      // Hydrate immediately from local cache if available, then refresh in background
      await useAuthStore.getState().hydrateFromCache(session.user.id);
      runBootstrap(session.access_token, false, session.user.id);
    } else {
      useAuthStore.getState().setInitialized(true);
    }
  });

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
      if (session) {
        // Initial session restoration already hydrates the cache and refreshes the profile.
        if (event === 'TOKEN_REFRESHED' && !useAuthStore.getState().isInitialized) return;
        await useAuthStore.getState().hydrateFromCache(session.user.id);
        await runBootstrap(session.access_token, false, session.user.id);
      }
    } else if (event === 'SIGNED_OUT') {
      lastBootstrappedToken = null;
      useAuthStore.getState().logout();
    }
  });
}

export function useAuth() {
  const store = useAuthStore();

  useEffect(() => {
    ensureAuthInitialized();
  }, []);

  const refreshBootstrap = async (token?: string) => {
    await runBootstrap(token, true);
  };

  return {
    ...store,
    isRefreshing: false,
    refreshBootstrap,
    signOut: authService.signOut,
  };
}
