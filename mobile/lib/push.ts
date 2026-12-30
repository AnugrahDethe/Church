import Constants, { ExecutionEnvironment } from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { supabase } from './supabase';
import { joinMeetingNotification } from './meeting-notifications';
import type { NotificationResponse } from 'expo-notifications';

export function watchPushRegistration(orgId: string) {
  if (Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
  let stopped = false;
  let busy = false;
  let listener: { remove(): void } | undefined;
  let taps: { remove(): void } | undefined;
  let handled: string | undefined;

  async function register(prompt = false) {
    if (busy || stopped) return;
    busy = true;
    try {
      const notifications = await import('expo-notifications');
      if (stopped) return;
      if (!taps) {
        const handleTap = (response: NotificationResponse | null) => {
          if (stopped || !response || response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER) return;
          const { identifier, content } = response.notification.request;
          const data = content.data;
          if (data?.type !== 'church-meeting' || data.orgId !== orgId || handled === identifier) return;
          if (typeof data.announcementId !== 'string' ||
              !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(data.announcementId)) return;
          handled = identifier;
          notifications.clearLastNotificationResponse();
          void joinMeetingNotification(data.announcementId, orgId);
        };
        taps = notifications.addNotificationResponseReceivedListener(handleTap);
        handleTap(notifications.getLastNotificationResponse());
      }
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: false, // Realtime supplies the foreground banner.
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });
      if (Platform.OS === 'android') {
        await notifications.setNotificationChannelAsync('church-updates', {
          name: 'Meetings, announcements and prayer requests',
          importance: notifications.AndroidImportance.HIGH,
        });
      }
      let permission = await notifications.getPermissionsAsync();
      if (prompt && !stopped && !permission.granted && permission.canAskAgain) {
        permission = await notifications.requestPermissionsAsync();
      }
      if (stopped || !permission.granted) return;
      listener ??= notifications.addPushTokenListener(() => void register());
      const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
      const { data } = await notifications.getExpoPushTokenAsync({ projectId });
      if (stopped) return;
      const { error } = await supabase.rpc('register_church_push', { device_token: data, org_id: orgId });
      if (error) throw error;
    } catch {
      console.warn('[Notifications] Push registration failed. Will retry on resume.');
    } finally {
      busy = false;
    }
  }

  void register(true);
  const resume = AppState.addEventListener('change', state => {
    if (state === 'active') void register();
  });
  return () => {
    stopped = true;
    resume.remove();
    listener?.remove();
    taps?.remove();
  };
}
