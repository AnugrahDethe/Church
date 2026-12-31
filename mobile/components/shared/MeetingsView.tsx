import { useTheme } from '../../store/theme.store';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, Platform, RefreshControl, ScrollView,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { callingIssue, meetingStatus, type LiveRoom, type MeetingMode, meetingApi, useMeetingStore } from '../../store/meeting.store';
import { useOrganization } from '../../hooks/useOrganization';
import { useLanguageStore } from '../../store/language.store';
import { useNotificationStore } from '../../store/notification.store';
import { announcementService } from '../../services/announcement.service';
import { supabase } from '../../lib/supabase';
import { isMeetingInvite } from '../../utils/meetings';

type ActionProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
};

function Action({ icon, label, onPress, secondary, disabled }: ActionProps) {
  const { styles: s } = useTheme(baseStyles);
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[s.action, secondary && s.secondary, disabled && s.disabled]}>
      <Ionicons name={icon} size={19} color="#fff" />
      <Text style={s.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function MeetingsView({ admin }: { admin: boolean }) {
  const { orgId, organization, role } = useOrganization();
  // Never carry an invitation or room state across churches.
  return <ChurchMeetings key={orgId} orgId={orgId} name={organization?.name}
    admin={admin || role?.name === 'CHURCH_OWNER'} />;
}

function ChurchMeetings({ orgId, name, admin }: { orgId: string | null; name?: string; admin: boolean }) {
  const { styles: s, themeColor } = useTheme(baseStyles);
  const { t, language } = useLanguageStore();
  const hi = language === 'hi';
  const [mode, setMode] = useState<MeetingMode | null>(null);
  const localOnly = mode === 'desktop' || mode === 'wifi';
  const issue = [
    !mode && (hi ? 'मीटिंग सर्वर से कनेक्ट नहीं हुआ।' : 'Meeting server unavailable. Tap refresh to retry.'),
    mode && callingIssue(mode),
    mode === 'desktop' && Platform.OS !== 'web'
      ? (hi ? 'अभी मीटिंग केवल सर्वर वाले कंप्यूटर पर उपलब्ध हैं।' : 'The meeting server currently accepts calls only on the server computer.')
      : null,
  ].filter(Boolean).join('\n');
  const [room, setRoom] = useState<LiveRoom | null>(null);
  const [candidate, setCandidate] = useState<LiveRoom | null>(null);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const posting = useMeetingStore(s => s.busy);
  const call = useMeetingStore(s => s.call);
  const enter = useMeetingStore(s => s.enter);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const request = useRef(0);
  const join = hi ? 'जुड़ें' : 'Join meeting';
  const roomTitle = hi ? 'चर्च मीटिंग' : 'Church meeting';
  const checking = !mode || (!!candidate && candidate.id !== checkedId);

  // An announcement alone cannot establish that its room is still open.
  useFocusEffect(useCallback(() => {
    if (!candidate || call) return;
    let active = true;
    const channel = supabase.channel('faithly-room-' + candidate.id);
    channel.on('presence', { event: 'sync' }, () => {
      if (!active) return;
      const present = Object.values(channel.presenceState<{ connected: boolean }>()).flat()
        .some(peer => peer.connected === true);
      setRoom(present ? candidate : null);
      setCheckedId(candidate.id);
    }).subscribe(status => {
      if (active && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
        setFailed(true);
        setCheckedId(null);
      }
    });
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [candidate, call]));

  const refresh = useCallback(async (silent = false) => {
    if (!orgId) return;
    const id = ++request.current;
    if (!silent) setLoading(true);
    setFailed(false);
    let serverReached = false;
    try {
      const { mode: local, rooms } = await meetingStatus(orgId, true);
      if (id !== request.current) return;
      serverReached = true;
      setMode(local);
      if (rooms) {
        setCandidate(null);
        setRoom([...rooms].filter(r => (r.participants ?? 0) > 0)
          .sort((a,b) => b.startedAt - a.startedAt)[0] ?? null);
      } else if (local === 'webrtc') {
        const items = await announcementService.getAnnouncements(orgId, meetingApi);
        if (id !== request.current) return;
        const latest = items.find(item => item.organization_id === orgId && isMeetingInvite(item.message, item.id));
        if (!latest) {
          setCandidate(null);
          setRoom(null);
          setCheckedId(null);
        } else {
          setCandidate(prev => prev?.id === latest.id && silent ? prev :
            { id: latest.id, title: latest.title, startedAt: Date.parse(latest.created_at) });
        }
      } else {
        setCandidate(null);
        setRoom(null);
      }
    } catch {
      if (id === request.current) {
        if (!serverReached) setMode(null);
        setFailed(true);
      }
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [orgId]);

  useFocusEffect(useCallback(() => {
    if (call) return;
    void refresh();
    let followUp: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useNotificationStore.subscribe((state, prev) => {
      const banner = state.activeBanner;
      if (banner && banner !== prev.activeBanner && isMeetingInvite(banner.message, banner.sourceId)) {
        void refresh(true);
        // The announcement can arrive before the host's WebView connects.
        clearTimeout(followUp);
        followUp = setTimeout(() => void refresh(true), 4000);
      }
    });
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh(true);
    });
    const tick = setInterval(() => { if (AppState.currentState === 'active') void refresh(true); }, 30000);
    return () => { request.current++; unsubscribe(); foreground.remove(); clearTimeout(followUp); clearInterval(tick); };
  }, [refresh, call]));

  async function open(id?: string) {
    if (!orgId || posting) return;
    setNotice('');
    try {
      await enter(orgId, id === undefined ? { title: roomTitle } : { id });
      setRoom(null);
      setCheckedId(null);
    } catch (error) {
      void refresh(true);
      setNotice(error instanceof Error ? error.message : 'Could not open meeting.');
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={themeColor("#a78bfa")} />}>
        <View style={s.header}>
          <View style={s.badge}><Ionicons name="videocam" size={26} color={themeColor("#c4b5fd")} /></View>
          <View style={s.flex}>
            <Text accessibilityRole="header" style={s.title}>{t('tab_meetings')}</Text>
            {!!name && <Text style={s.hint}>{name}</Text>}
          </View>
        </View>
        {!!issue && (mode || failed) && <Text accessibilityRole="alert" style={s.link}>{issue}</Text>}
        {failed || (mode && issue) ? (
          <Action secondary icon="refresh" label={hi ? 'फिर कोशिश करें' : 'Retry connection'} onPress={() => void refresh()} />
        ) : checking ? (
          <ActivityIndicator color={themeColor("#c4b5fd")} />
        ) : room ? (
          <View style={s.card}>
            <Text style={s.heading}>{room.title}</Text>
            <Text style={s.hint}>{hi ? 'होस्ट ने मीटिंग शुरू कर दी है।' : 'The host has started the meeting.'}</Text>
            <Action icon="videocam" disabled={posting} label={posting ? t('loading') : join} onPress={() => open(room.id)} />
          </View>
        ) : admin ? (
          <Action icon="videocam" disabled={posting || !orgId}
            label={posting ? t('loading') : hi ? 'मीटिंग शुरू करें' : 'Start meeting'} onPress={() => open()} />
        ) : (
          <Text style={s.hint}>{hi ? 'होस्ट ने अभी मीटिंग शुरू नहीं की है।' : 'The host hasn’t started the meeting yet.'}</Text>
        )}
        {!checking && !failed && !issue && (room || admin) && (
          <Text style={s.hint}>{hi ? 'आपका माइक और कैमरा शुरू में बंद रहेंगे।' : 'Your microphone and camera start off.'}
            {admin && !room && !localOnly && (hi ? ' चर्च के सदस्यों को सूचना मिलेगी।' : ' Starting a meeting notifies your church.')}
            {mode === 'webrtc' && (hi ? ' अधिकतम 4 लोग। दूसरे प्रतिभागी आपका नेटवर्क पता देख सकते हैं।' : ' Up to 4 people. Direct calls may share your network address with participants.')}
          </Text>
        )}
        {!!notice && <Text accessibilityRole="alert" style={s.link}>{notice}</Text>}

      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0D0F1E' },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 20, gap: 16, paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  flex: { flex: 1 },
  badge: { backgroundColor: '#29204d', width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#F0F4FF', fontWeight: '700', fontSize: 26 },
  heading: { color: '#F0F4FF', fontWeight: '600', fontSize: 18 },
  hint: { color: '#a4b2d4', fontSize: 14, lineHeight: 21 },
  link: { color: '#c4b5fd', fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: '#15182d', padding: 18, borderRadius: 18, borderWidth: 1, borderColor: '#292e49', gap: 14 },
  action: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', minHeight: 50, padding: 12, gap: 9, backgroundColor: '#7042db', borderRadius: 12 },
  secondary: { backgroundColor: '#303554' },
  disabled: { opacity: 0.48 },
  actionText: { color: '#fff', fontWeight: '600', flexShrink: 1, fontSize: 15 },
});
