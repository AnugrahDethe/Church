import { create } from 'zustand';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type NotificationType = 'announcement' | 'prayer';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  sourceId: string; // announcement.id or prayer_request.id
}

const STORAGE_KEYS = {
  CLEARED_IDS: 'gc_notif_cleared_ids',
  CLEARED_TIME: 'gc_notif_cleared_time',
  READ_IDS: 'gc_notif_read_ids',
};

async function getStorageItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setStorageItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {}
}

interface NotificationState {
  notifications: AppNotification[];
  unreadCount: number;
  activeBanner: AppNotification | null;
  clearedIds: Set<string>;
  readIds: Set<string>;
  lastClearedTime: number;

  // Actions
  loadPersistedState: () => Promise<void>;
  setInitialNotifications: (items: AppNotification[]) => Promise<void>;
  addNotification: (n: Omit<AppNotification, 'read'>, triggerBanner?: boolean) => void;
  markAllRead: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  showBanner: (n: AppNotification) => void;
  hideBanner: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  activeBanner: null,
  clearedIds: new Set<string>(),
  readIds: new Set<string>(),
  lastClearedTime: 0,

  loadPersistedState: async () => {
    try {
      const [clearedStr, readStr, timeStr] = await Promise.all([
        getStorageItem(STORAGE_KEYS.CLEARED_IDS),
        getStorageItem(STORAGE_KEYS.READ_IDS),
        getStorageItem(STORAGE_KEYS.CLEARED_TIME),
      ]);

      const clearedIds = new Set<string>(clearedStr ? JSON.parse(clearedStr) : []);
      const readIds = new Set<string>(readStr ? JSON.parse(readStr) : []);
      const lastClearedTime = timeStr ? parseInt(timeStr, 10) : 0;

      set({ clearedIds, readIds, lastClearedTime });
    } catch (err) {
      console.warn('[NotificationStore] Failed to load persisted state:', err);
    }
  },

  setInitialNotifications: async (items) => {
    // Ensure persisted state is loaded
    await get().loadPersistedState();
    const { clearedIds, readIds, lastClearedTime } = get();

    const filtered = items
      .filter(item => {
        // Exclude explicitly cleared items
        if (clearedIds.has(item.id) || clearedIds.has(item.sourceId)) {
          return false;
        }
        // Exclude items created before the last "Clear all" timestamp
        const itemTime = new Date(item.timestamp).getTime();
        if (lastClearedTime > 0 && !isNaN(itemTime) && itemTime <= lastClearedTime) {
          return false;
        }
        return true;
      })
      .map(item => ({
        ...item,
        read: item.read || readIds.has(item.id) || readIds.has(item.sourceId),
      }))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const unread = filtered.filter(n => !n.read).length;
    set({
      notifications: filtered.slice(0, 50),
      unreadCount: unread,
    });
  },

  addNotification: (n, triggerBanner = true) => {
    const { notifications, clearedIds, readIds, lastClearedTime } = get();

    // Check if this ID was cleared or created before last clear
    if (clearedIds.has(n.id) || clearedIds.has(n.sourceId)) {
      return;
    }
    const itemTime = new Date(n.timestamp).getTime();
    if (lastClearedTime > 0 && !isNaN(itemTime) && itemTime <= lastClearedTime) {
      return;
    }

    // Deduplicate
    const existing = notifications.find(x => x.sourceId === n.sourceId || x.id === n.id);
    if (existing) return;

    const isRead = readIds.has(n.id) || readIds.has(n.sourceId);
    const notification: AppNotification = { ...n, read: isRead };

    set(state => ({
      notifications: [notification, ...state.notifications].slice(0, 50),
      unreadCount: isRead ? state.unreadCount : state.unreadCount + 1,
      activeBanner: triggerBanner ? notification : state.activeBanner,
    }));
  },

  markAllRead: async () => {
    const { notifications, readIds } = get();
    const updatedReadIds = new Set(readIds);
    notifications.forEach(n => {
      updatedReadIds.add(n.id);
      if (n.sourceId) updatedReadIds.add(n.sourceId);
    });

    set({
      notifications: notifications.map(n => ({ ...n, read: true })),
      unreadCount: 0,
      readIds: updatedReadIds,
    });

    await setStorageItem(
      STORAGE_KEYS.READ_IDS,
      JSON.stringify(Array.from(updatedReadIds).slice(-200))
    );
  },

  markRead: async (id) => {
    const { notifications, readIds } = get();
    const updatedReadIds = new Set(readIds);
    updatedReadIds.add(id);

    const target = notifications.find(n => n.id === id);
    if (target?.sourceId) updatedReadIds.add(target.sourceId);

    const updated = notifications.map(n =>
      n.id === id ? { ...n, read: true } : n
    );

    set({
      notifications: updated,
      unreadCount: updated.filter(n => !n.read).length,
      readIds: updatedReadIds,
    });

    await setStorageItem(
      STORAGE_KEYS.READ_IDS,
      JSON.stringify(Array.from(updatedReadIds).slice(-200))
    );
  },

  deleteNotification: async (id) => {
    const { notifications, clearedIds } = get();
    const updatedClearedIds = new Set(clearedIds);
    updatedClearedIds.add(id);

    const target = notifications.find(n => n.id === id);
    if (target?.sourceId) updatedClearedIds.add(target.sourceId);

    const updated = notifications.filter(n => n.id !== id);

    set({
      notifications: updated,
      unreadCount: updated.filter(n => !n.read).length,
      clearedIds: updatedClearedIds,
    });

    await setStorageItem(
      STORAGE_KEYS.CLEARED_IDS,
      JSON.stringify(Array.from(updatedClearedIds).slice(-300))
    );
  },

  clearAll: async () => {
    const { notifications, clearedIds } = get();
    const now = Date.now();
    const updatedClearedIds = new Set(clearedIds);

    notifications.forEach(n => {
      updatedClearedIds.add(n.id);
      if (n.sourceId) updatedClearedIds.add(n.sourceId);
    });

    set({
      notifications: [],
      unreadCount: 0,
      clearedIds: updatedClearedIds,
      lastClearedTime: now,
    });

    await Promise.all([
      setStorageItem(STORAGE_KEYS.CLEARED_TIME, String(now)),
      setStorageItem(
        STORAGE_KEYS.CLEARED_IDS,
        JSON.stringify(Array.from(updatedClearedIds).slice(-300))
      ),
    ]);
  },

  showBanner: (n) => set({ activeBanner: n }),
  hideBanner: () => set({ activeBanner: null }),
}));


