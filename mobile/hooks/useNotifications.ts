import { useEffect, useRef } from 'react';
import { watchPushRegistration } from '../lib/push';
import { supabase, createRealtimeChannel } from '../lib/supabase';
import { useNotificationStore, AppNotification } from '../store/notification.store';

/**
 * useNotifications
 *
 * 1. Fetches recent announcements and prayer requests for the organization.
 * 2. Subscribes to Supabase Realtime for INSERT events on announcements and prayer_requests.
 * 3. Shows animated in-app notification banners when new events arrive.
 */
export function useNotifications(orgId: string | null | undefined) {
  useEffect(() => orgId ? watchPushRegistration(orgId) : undefined, [orgId]);
  const addNotification = useNotificationStore(s => s.addNotification);
  const setInitialNotifications = useNotificationStore(s => s.setInitialNotifications);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    if (!orgId) return;

    let isMounted = true;
    let startupTimer: ReturnType<typeof setTimeout> | null = null;

    // ── 1. Fetch initial recent items from Supabase ──────────
    const loadInitialNotifications = async () => {
      try {
        const notifs: AppNotification[] = [];

        // Fetch announcements and prayer requests in parallel
        const [
          { data: announcements, error: annError },
          { data: prayers, error: prayError },
        ] = await Promise.all([
          supabase
            .from('announcements')
            .select('id, title, message, created_at, expires_at')
            .eq('organization_id', orgId)
            .order('created_at', { ascending: false })
            .limit(20),
          supabase
            .from('prayer_requests')
            .select('id, title, request, created_at, status')
            .eq('organization_id', orgId)
            .order('created_at', { ascending: false })
            .limit(20),
        ]);

        if (!annError && announcements) {
          announcements.forEach((a: any) => {
            notifs.push({
              id: `announcement-${a.id}`,
              sourceId: a.id,
              type: 'announcement',
              title: a.title || 'Announcement',
              message: a.message || '',
              timestamp: a.created_at || new Date().toISOString(),
              read: false,
            });
          });
        }

        if (!prayError && prayers) {
          prayers.forEach((p: any) => {
            notifs.push({
              id: `prayer-${p.id}`,
              sourceId: p.id,
              type: 'prayer',
              title: p.title || 'Prayer Request',
              message: p.request || '',
              timestamp: p.created_at || new Date().toISOString(),
              read: false,
            });
          });
        }

        if (isMounted) {
          setInitialNotifications(notifs);
        }
      } catch (err) {
        console.warn('[Notifications] Error fetching initial notifications:', err);
      }
    };

    // Defer notification queries & realtime handshake slightly so initial UI renders first
    startupTimer = setTimeout(() => {
      if (!isMounted) return;
      loadInitialNotifications();

      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      const channel = createRealtimeChannel(`org_notifs_${orgId}`)
        // Announcements Realtime INSERT
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'announcements',
            filter: `organization_id=eq.${orgId}`,
          },
          (payload) => {
            const row = payload.new as {
              id: string;
              title: string;
              message: string;
              created_at: string;
            };
            if (!row || !row.id) return;

            addNotification(
              {
                id: `announcement-${row.id}`,
                sourceId: row.id,
                type: 'announcement',
                title: row.title || 'New Announcement',
                message: row.message || '',
                timestamp: row.created_at || new Date().toISOString(),
              },
              true // trigger in-app banner
            );
          }
        )
        // Prayer Requests Realtime INSERT
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'prayer_requests',
            filter: `organization_id=eq.${orgId}`,
          },
          (payload) => {
            const row = payload.new as {
              id: string;
              title: string;
              request: string;
              created_at: string;
            };
            if (!row || !row.id) return;

            addNotification(
              {
                id: `prayer-${row.id}`,
                sourceId: row.id,
                type: 'prayer',
                title: row.title || 'New Prayer Request',
                message: row.request || '',
                timestamp: row.created_at || new Date().toISOString(),
              },
              true // trigger in-app banner
            );
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            console.log(`[Realtime] Subscribed to notifications for org: ${orgId}`);
          }
        });

      channelRef.current = channel;
    }, 350);

    return () => {
      isMounted = false;
      if (startupTimer) clearTimeout(startupTimer);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [orgId, addNotification, setInitialNotifications]);
}

