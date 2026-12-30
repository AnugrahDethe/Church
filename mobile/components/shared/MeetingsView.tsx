import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, Platform, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { callingIssue, meetingStatus, type LiveRoom, type MeetingMode, meetingApi, useMeetingStore } from '../../store/meeting.store';
import { useOrganization } from '../../hooks/useOrganization';
import { useLanguageStore } from '../../store/language.store';
import { useNotificationStore } from '../../store/notification.store';
import { announcementService } from '../../services/announcement.service';
import { isMeetingInvite } from '../../utils/meetings';

type ActionProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
};

function Action({ icon, label, onPress, secondary, disabled }: ActionProps) {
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
  // Never carry an invitation or a room draft across churches.
  return <ChurchMeetings key={orgId} orgId={orgId} name={organization?.name}
    admin={admin || role?.name === 'CHURCH_OWNER'} />;
}

function ChurchMeetings({ orgId, name, admin }: { orgId: string | null; name?: string; admin: boolean }) {
  const { t, language } = useLanguageStore();
  const hi = language === 'hi';
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<MeetingMode | null>(null);
  const localOnly = mode === 'desktop' || mode === 'wifi';
  const issue = [
    !mode && (hi ? 'मीटिंग सर्वर से कनेक्ट नहीं हुआ।' : 'Meeting server unavailable. Tap refresh to retry.'),
    mode && callingIssue(mode),
    mode === 'desktop' && Platform.OS !== 'web'
      ? (hi ? 'अभी मीटिंग केवल सर्वर वाले कंप्यूटर पर उपलब्ध हैं।' : 'The meeting server currently accepts calls only on the server computer.')
      : null,
  ].filter(Boolean).join('\n');
  const [draft, setDraft] = useState(false);
  const [title, setTitle] = useState('');
  const [invites, setInvites] = useState<LiveRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const posting = useMeetingStore(s => s.busy);
  const call = useMeetingStore(s => s.call);
  const enter = useMeetingStore(s => s.enter);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const request = useRef(0);
  const join = hi ? 'जुड़ें' : 'Join meeting';
  const roomTitle = title.trim() || (hi ? 'चर्च मीटिंग' : 'Church meeting');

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
        setInvites([...rooms].sort((a,b) => b.startedAt - a.startedAt));
      } else if (!['desktop', 'wifi'].includes(local)) {
        // Older deployments only publish the room through announcements.
        const items = await announcementService.getAnnouncements(orgId, meetingApi);
        if (id === request.current) setInvites(items
          .filter(item => item.organization_id === orgId && isMeetingInvite(item.message, item.id))
          .map(item => ({ id: item.id, title: item.title, startedAt: Date.parse(item.created_at) })));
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
    const unsubscribe = useNotificationStore.subscribe((state, prev) => {
      const banner = state.activeBanner;
      if (banner && banner !== prev.activeBanner && isMeetingInvite(banner.message, banner.sourceId)) void refresh(true);
    });
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh(true);
    });
    const tick = setInterval(() => { if (AppState.currentState === 'active') void refresh(true); }, 30000);
    return () => { request.current++; unsubscribe(); foreground.remove(); clearInterval(tick); };
  }, [refresh, call]));

  async function open(id?: string) {
    if (!orgId || posting) return;
    setNotice('');
    try {
      await enter(orgId, id === undefined ? { title: roomTitle } : { id });
      setDraft(false);
      setInput('');
      setTitle('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open meeting.');
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor="#a78bfa" />}>
        <View style={s.header}>
          <View style={s.badge}><Ionicons name="videocam" size={26} color="#c4b5fd" /></View>
          <View style={s.flex}>
            <Text accessibilityRole="header" style={s.title}>{t('tab_meetings')}</Text>
            {!!name && <Text style={s.hint}>{name}</Text>}
          </View>
        </View>
        <Text style={s.hint}>{hi
          ? 'Faithly में ही जुड़ें। शुरुआत में आपका माइक और कैमरा बंद रहेंगे।'
          : 'Meet here in Faithly. Your microphone and camera start off.'}</Text>

        {mode === 'wifi' && <Text style={s.link}>{hi ? 'एक ही वाई-फ़ाई पर मीटिंग कोड से जुड़ें। चर्च सूचनाएँ बंद हैं।' : 'Wi-Fi test meeting. Join with the code on the same private network. Church notifications are off.'}</Text>}
        {mode === 'desktop' && Platform.OS === 'web' && <Text style={s.link}>Local test only. Open Faithly at http://localhost:8081 on the server computer. Share the code with another browser on that computer. Church notifications are off.</Text>}
        {mode === 'webrtc' && <Text style={s.hint}>{hi
          ? 'Faithly Meet में अधिकतम 4 लोग जुड़ सकते हैं। सीधे कॉल में दूसरे प्रतिभागी आपका नेटवर्क पता देख सकते हैं।'
          : 'Up to 4 people can join. Direct calls may share your network address with participants.'}</Text>}
        {!!issue && (mode || failed) && <Text accessibilityRole="alert" style={s.link}>{issue}</Text>}
        {(!localOnly || failed) && <>
        <View style={s.header}>
          <Text style={[s.heading, s.flex]}>{hi ? 'लाइव मीटिंग' : 'Live meetings'}</Text>
          {loading ? <ActivityIndicator color="#c4b5fd" /> : (
            <TouchableOpacity accessibilityLabel={hi ? 'रीफ़्रेश करें' : 'Refresh meetings'}
              accessibilityRole="button" hitSlop={12} onPress={() => void refresh()}>
              <Ionicons name="refresh" color="#c4b5fd" size={22} />
            </TouchableOpacity>
          )}
        </View>
        {failed && mode && <Text style={s.hint}>{hi ? 'निमंत्रण लोड नहीं हुए। रीफ़्रेश करें।' : 'Could not load live meetings. Tap refresh to retry.'}</Text>}
        {!failed && !loading && !invites.length && <Text style={s.hint}>{hi
          ? 'अभी कोई लाइव मीटिंग नहीं है।'
          : 'No live meetings right now.'}</Text>}
        {invites.map(item => (
          <View key={item.id} style={s.card}>
            <Text style={s.heading}>{item.title}</Text>
            <Text style={s.hint}>{hi ? 'लाइव' : 'Live'} · {new Date(item.startedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
              {item.participants !== undefined ? ' · ' + item.participants + (hi ? ' जुड़े हैं' : ' connected') : ''}</Text>
            <Action icon="videocam-outline" disabled={!!issue || posting} label={join} onPress={() => open(item.id)} />

          </View>
        ))}
        </>}
        {admin && !draft && (
          <Action icon="videocam" label={hi ? 'मीटिंग शुरू करें' : 'Start meeting'} onPress={() => {
            setNotice('');
            setDraft(true);
            if (!mode && !loading) void refresh();
          }} />
        )}
        {draft && admin && (
          <View style={s.card}>
            <View style={s.header}>
              <Text style={[s.heading, s.flex]}>{hi ? 'नई मीटिंग' : 'New meeting'}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('close')} hitSlop={12}
                disabled={posting} onPress={() => { setDraft(false); setTitle(''); setNotice(''); }}>
                <Ionicons name="close" size={24} color="#cbd5e1" />
              </TouchableOpacity>
            </View>
            <TextInput style={s.input} value={title} onChangeText={setTitle} editable={!posting}
              placeholder={hi ? 'मीटिंग का नाम (वैकल्पिक)' : 'Meeting title (optional)'}
              maxLength={120} placeholderTextColor="#94a3b8" />
            <Text style={s.hint}>{hi ? 'केवल आपके चर्च के सदस्य जुड़ सकते हैं।' : 'Only members of your church can join.'}</Text>
            {issue && <Action secondary icon="refresh" disabled={loading || !orgId} onPress={() => void refresh()}
              label={loading ? t('loading') : hi ? 'सर्वर फिर से जाँचें' : 'Retry connection'} />}
            <Action icon="videocam" disabled={!!issue || posting || !orgId} onPress={() => open()}
              label={posting ? t('loading') : localOnly ? 'Start local test meeting' : (hi ? 'मीटिंग शुरू करें और सभी को सूचित करें' : 'Start meeting & notify church')} />
          </View>
        )}

        {!!notice && <Text accessibilityRole="alert" style={s.link}>{notice}</Text>}
        {localOnly && <View style={s.card}>
          <Text style={s.heading}>{hi ? 'कोड से जुड़ें' : 'Join with a code'}</Text>
          <TextInput style={s.input} editable={!issue && !posting} autoCapitalize="none" autoCorrect={false} value={input}
            onChangeText={value => { setNotice(''); setInput(value); }} onSubmitEditing={() => open(input)}
            placeholder={hi ? 'Faithly मीटिंग कोड' : 'Faithly meeting code'}
            placeholderTextColor="#94a3b8" returnKeyType="go" />
          <Action icon="enter-outline" label={join} disabled={!!issue || posting || !input.trim()} onPress={() => open(input)} />
        </View>}

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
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
  input: { backgroundColor: '#0d1021', borderRadius: 12, borderWidth: 1, borderColor: '#39405d', minHeight: 50, paddingHorizontal: 14, color: '#fff', fontSize: 16 },
  action: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', minHeight: 50, padding: 12, gap: 9, backgroundColor: '#7042db', borderRadius: 12 },
  secondary: { backgroundColor: '#303554' },
  disabled: { opacity: 0.48 },
  actionText: { color: '#fff', fontWeight: '600', flexShrink: 1, fontSize: 15 },
});
