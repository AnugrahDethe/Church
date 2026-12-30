import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Platform, RefreshControl, ScrollView, Share,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { callingIssue, localMeetingMode, useMeetingStore } from '../../store/meeting.store';
import { useOrganization } from '../../hooks/useOrganization';
import { useLanguageStore } from '../../store/language.store';
import { Announcement, announcementService } from '../../services/announcement.service';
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
  const { orgId, organization } = useOrganization();
  // Never carry an invitation or a room draft across churches.
  return <ChurchMeetings key={orgId} orgId={orgId} name={organization?.name} admin={admin} />;
}

function ChurchMeetings({ orgId, name, admin }: { orgId: string | null; name?: string; admin: boolean }) {
  const { t, language } = useLanguageStore();
  const hi = language === 'hi';
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'remote' | 'desktop' | 'wifi' | 'webrtc' | null>(null);
  const localOnly = mode === 'desktop' || mode === 'wifi';
  const issue = [
    mode && callingIssue(mode),
    mode === 'desktop' && Platform.OS !== 'web'
      ? (hi ? 'अभी मीटिंग केवल सर्वर वाले कंप्यूटर पर उपलब्ध हैं।' : 'The meeting server currently accepts calls only on the server computer.')
      : null,
  ].filter(Boolean).join('\n');
  const [draft, setDraft] = useState(false);
  const [title, setTitle] = useState('');
  const [invites, setInvites] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(false);
  const posting = useMeetingStore(s => s.busy);
  const call = useMeetingStore(s => s.call);
  const enter = useMeetingStore(s => s.enter);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const request = useRef(0);
  const join = hi ? 'जुड़ें' : 'Join meeting';
  const roomTitle = title.trim() || (hi ? 'चर्च मीटिंग' : 'Church meeting');

  const refresh = useCallback(async () => {
    if (!orgId) return;
    const id = ++request.current;
    setLoading(true);
    setFailed(false);
    try {
      const local = await localMeetingMode(orgId);
      if (id !== request.current) return;
      setMode(local);
      const items = local !== 'remote' ? [] : await announcementService.getAnnouncements(orgId);
      if (id === request.current) {
        setInvites(items.filter(item => item.organization_id === orgId && isMeetingInvite(item.message, item.id)));
      }
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [orgId]);

  useFocusEffect(useCallback(() => {
    if (!call) void refresh();
    return () => { request.current++; };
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

  async function share(item: Announcement) {
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(item.id);
        setNotice(hi ? 'कोड कॉपी हुआ।' : 'Code copied.');
      } else {
        await Share.share({ message: item.title + '\n' + item.message });
      }
    } catch {
      setNotice(hi ? 'कोड कॉपी नहीं हुआ।' : 'Could not share the meeting code.');
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor="#a78bfa" />}>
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
        {!!issue && <Text accessibilityRole="alert" style={s.link}>{issue}</Text>}
        {admin && mode && !issue && !draft && (
          <Action icon="add-circle-outline" label={hi ? 'नई मीटिंग' : 'New meeting'} onPress={() => {
            setNotice('');
            setDraft(true);
          }} />
        )}
        {draft && admin && !issue && (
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
            <Action icon="videocam" disabled={posting || !orgId} onPress={() => open()}
              label={posting ? t('loading') : localOnly ? 'Start local test meeting' : (hi ? 'मीटिंग शुरू करें और सभी को सूचित करें' : 'Start meeting & notify church')} />
          </View>
        )}

        {!!notice && <Text accessibilityRole="alert" style={s.link}>{notice}</Text>}
        <View style={s.card}>
          <Text style={s.heading}>{hi ? 'कोड से जुड़ें' : 'Join with a code'}</Text>
          <TextInput style={s.input} editable={!issue && !posting} autoCapitalize="none" autoCorrect={false} value={input}
            onChangeText={value => { setNotice(''); setInput(value); }} onSubmitEditing={() => open(input)}
            placeholder={hi ? 'Faithly मीटिंग कोड' : 'Faithly meeting code'}
            placeholderTextColor="#94a3b8" returnKeyType="go" />
          <Action icon="enter-outline" label={join} disabled={!!issue || posting || !input.trim()} onPress={() => open(input)} />
        </View>

        {(!localOnly || failed) && <>
        <View style={s.header}>
          <Text style={[s.heading, s.flex]}>{hi ? 'चर्च के निमंत्रण' : 'Church invitations'}</Text>
          {loading ? <ActivityIndicator color="#c4b5fd" /> : (
            <TouchableOpacity accessibilityLabel={hi ? 'रीफ़्रेश करें' : 'Refresh invitations'}
              accessibilityRole="button" hitSlop={12} onPress={refresh}>
              <Ionicons name="refresh" color="#c4b5fd" size={22} />
            </TouchableOpacity>
          )}
        </View>
        {failed && <Text style={s.hint}>{hi ? 'निमंत्रण लोड नहीं हुए। रीफ़्रेश करें।' : 'Could not load invitations. Tap refresh to retry.'}</Text>}
        {!failed && !loading && !invites.length && <Text style={s.hint}>{hi
          ? 'चर्च की घोषणाओं में पोस्ट किए गए मीटिंग निमंत्रण यहाँ दिखेंगे।'
          : 'Meetings started by your church will appear here.'}</Text>}
        {invites.map(item => (
          <View key={item.id} style={s.card}>
            <Text style={s.heading}>{item.title}</Text>
            <Text style={s.hint}>{hi ? 'प्रकाशित' : 'Posted'} · {new Date(item.created_at).toLocaleString()}</Text>
            <Action icon="videocam-outline" disabled={!!issue || posting} label={join} onPress={() => open(item.id)} />
            {admin && <Action secondary icon="share-outline" onPress={() => share(item)}
              label={Platform.OS === 'web' ? (hi ? 'कोड कॉपी करें' : 'Copy code') : (hi ? 'निमंत्रण भेजें' : 'Share invitation')} />}
          </View>
        ))}
        </>}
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
