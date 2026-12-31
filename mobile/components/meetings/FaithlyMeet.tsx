import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Alert, Share, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { roomPage, useMeetingStore, type Call } from '../../store/meeting.store';

import { Ionicons } from '@expo/vector-icons';
import { roomControls } from './roomControls';

export default function FaithlyMeet({ call }: { call: Call }) {
  const leave = useMeetingStore(s => s.leave);
  const end = useMeetingStore(s => s.end);
  const [failed, setFailed] = useState(false);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!connected || failed || !call.legacyPresence) return;
    const channel = supabase.channel('faithly-room-' + call.id);
    channel.on('presence', { event: 'sync' }, () => {}).subscribe(status => {
      if (status === 'SUBSCRIBED') void channel.track({ connected: true });
    });
    return () => { void supabase.removeChannel(channel); };
  }, [call, connected, failed]);
  const page = call.provider === 'sfu' ? roomPage + 'large.html' : roomPage;
  const uri = page + '#' + encodeURIComponent(call.token);
  function confirmEnd() {
    Alert.alert('End meeting for everyone?', 'Everyone will be disconnected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End meeting', style: 'destructive', onPress: () => {
        void end().catch(() => Alert.alert('Could not end the meeting', 'Check your connection and try again.'));
      } },
    ]);
  }
  function leaveOptions() {
    if (!call.host) return leave();
    Alert.alert('Leave meeting?', 'You can leave or end the meeting for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', onPress: leave },
      { text: 'End for everyone', style: 'destructive', onPress: confirmEnd },
    ]);
  }
  function handleAction(action: string) {
    if (action === 'connected' || action === 'disconnected') setConnected(action === 'connected');
    if (action === 'end' && call.host) confirmEnd();
    if (action === 'invite') {
      void Share.share({ message: 'Join “' + call.title + '” in MyChurchly. Open Meetings and tap Join meeting with your church account.' })
        .catch(() => Alert.alert('Could not share the invitation'));
    }
  }
  return <SafeAreaView style={s.page}>
    <View style={s.row}>
      <Ionicons name="people-outline" size={21} color="#d0d1da" />
      <View style={s.flex}>
        <Text numberOfLines={1} style={s.title}>{call.title}</Text>
        <Text style={s.brand}>{connected ? 'Live  ·  ' : ''}MyChurchly Meet</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={leaveOptions} style={s.leave}><Text style={s.label}>Leave</Text></Pressable>
    </View>
    {failed ? <Text style={[s.label, s.flex]}>Could not load this meeting. Leave and rejoin.</Text> :
      <WebView style={s.page} source={{ uri }} incognito
        injectedJavaScript={roomControls(call.host, call.provider === 'sfu')}
        onMessage={event => handleAction(event.nativeEvent.data)}
        allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="prompt"
        javaScriptCanOpenWindowsAutomatically={false}
        onShouldStartLoadWithRequest={({ url }) => url === page || url === uri}
        onError={() => setFailed(true)} onHttpError={() => setFailed(true)}
        onContentProcessDidTerminate={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)} />}
  </SafeAreaView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, gap: 10, borderBottomWidth: 1, borderBottomColor: '#25262a' },
  brand: { fontSize: 12, color: '#b7bac5', marginTop: 2 },
  title: { fontSize: 16, color: 'white', fontWeight: '700' },
  leave: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  label: { fontSize: 16, color: '#ff686e', fontWeight: '700', textAlign: 'center' },
});
