import * as reading from '../lib/reading-cache';
import { clearListSync } from '../lib/list-sync';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { UserProfile, Membership, SessionBootstrapData } from '../types/auth.types';

const AUTH_CACHE_KEY = 'gc_auth_bootstrap_v1';

export interface CachedBootstrapPayload extends SessionBootstrapData {
  userId: string;
  activeOrganizationId: string | null;
}

async function readAuthCache(): Promise<CachedBootstrapPayload | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof localStorage !== 'undefined'
          ? localStorage.getItem(AUTH_CACHE_KEY)
          : null
        : await SecureStore.getItemAsync(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBootstrapPayload;
    if (!parsed?.userId || !parsed?.profile) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeAuthCache(payload: CachedBootstrapPayload | null): Promise<void> {
  try {
    if (!payload) {
      if (Platform.OS === 'web') {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(AUTH_CACHE_KEY);
      } else {
        await SecureStore.deleteItemAsync(AUTH_CACHE_KEY);
      }
      return;
    }
    const serialized = JSON.stringify(payload);
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(AUTH_CACHE_KEY, serialized);
    } else {
      await SecureStore.setItemAsync(AUTH_CACHE_KEY, serialized);
    }
  } catch {
    // Cache persistence is best-effort (never block auth)
  }
}

interface AuthState {
  isInitialized: boolean;
  isAuthenticated: boolean;
  profile: UserProfile | null;
  memberships: Membership[];
  activeOrganizationId: string | null;
  
  // Computed helpers
  activeMembership: () => Membership | undefined;
  hasPermission: (permissionKey: string) => boolean;

  // Actions
  setBootstrapData: (data: SessionBootstrapData, userId?: string) => void;
  setActiveOrganization: (orgId: string) => void;
  hydrateFromCache: (userId: string) => Promise<boolean>;
  logout: () => void;
  setInitialized: (val: boolean) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isInitialized: false,
  isAuthenticated: false,
  profile: null,
  memberships: [],
  activeOrganizationId: null,

  activeMembership: () => {
    const { memberships, activeOrganizationId } = get();
    if (!activeOrganizationId) return undefined;
    return memberships.find(m => m.organization.id === activeOrganizationId);
  },

  hasPermission: (permissionKey: string) => {
    const active = get().activeMembership();
    if (!active || !active.role) return false;
    return active.role.permissions.includes(permissionKey);
  },

  setBootstrapData: (data, userId) => {
    const nextOrgId =
      get().activeOrganizationId ||
      (data.memberships.length > 0 ? data.memberships[0].organization.id : null);
    set({
      isAuthenticated: true,
      profile: data.profile,
      memberships: data.memberships,
      activeOrganizationId: nextOrgId,
    });
    const cacheUserId = userId || data.profile?.id;
    if (cacheUserId) {
      writeAuthCache({
        userId: cacheUserId,
        profile: data.profile,
        memberships: data.memberships,
        activeOrganizationId: nextOrgId,
      });
    }
  },

  setActiveOrganization: (orgId: string) => {
    set({ activeOrganizationId: orgId });
    const { profile, memberships } = get();
    if (profile?.id) {
      writeAuthCache({
        userId: profile.id,
        profile,
        memberships,
        activeOrganizationId: orgId,
      });
    }
  },

  hydrateFromCache: async (userId: string) => {
    const cached = await readAuthCache();
    if (!cached || cached.userId !== userId) return false;
    const validOrgId =
      cached.activeOrganizationId &&
      cached.memberships.some(m => m.organization?.id === cached.activeOrganizationId)
        ? cached.activeOrganizationId
        : cached.memberships.length > 0
          ? cached.memberships[0].organization.id
          : null;
    set({
      isAuthenticated: true,
      isInitialized: true,
      profile: cached.profile,
      memberships: cached.memberships,
      activeOrganizationId: validOrgId,
    });
    return true;
  },

  logout: () => {
    clearListSync();
    require('../services/songbook.service').clearBookSession();
    void reading.remove('church:');
    writeAuthCache(null);
    set({
      isAuthenticated: false,
      isInitialized: true,   // keep true so guard can redirect immediately
      profile: null,
      memberships: [],
      activeOrganizationId: null,
    });
  },

  setInitialized: (val: boolean) => set({
    isInitialized: val
  })
}));
