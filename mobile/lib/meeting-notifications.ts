import { Alert, Platform } from 'react-native';
import { useMeetingStore } from '../store/meeting.store';
import { useAuthStore } from '../store/auth.store';
import { useNotificationStore } from '../store/notification.store';
import { useLanguageStore } from '../store/language.store';

const joining = new Set<string>();

// A push is only a pointer. Recheck membership and the current invitation before entering the room.
export async function joinMeetingNotification(id: string, orgId = useAuthStore.getState().activeOrganizationId) {
  if (!orgId || joining.has(id)) return;
  const hi = useLanguageStore.getState().language === 'hi';
  const failure = hi
    ? 'निमंत्रण उपलब्ध नहीं है। मीटिंग टैब में फिर से देखें।'
    : 'Could not open this invitation. Check the Meetings tab and try again.';
  joining.add(id);
  try {
    if (useAuthStore.getState().activeOrganizationId !== orgId) return;
    await useMeetingStore.getState().enter(orgId, { id });
    void useNotificationStore.getState().markRead('announcement-' + id);
  } catch {
    if (Platform.OS === 'web') window.alert(failure);
    else Alert.alert(hi ? 'मीटिंग' : 'Meetings', failure);
  } finally {
    joining.delete(id);
  }
}
