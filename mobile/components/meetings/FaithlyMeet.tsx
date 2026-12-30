import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { roomPage, useMeetingStore, type Call } from '../../store/meeting.store';

export default function FaithlyMeet({ call }: { call: Call }) {
  const leave = useMeetingStore(s => s.leave);
  const end = useMeetingStore(s => s.end);
  const [failed, setFailed] = useState(false);
  const uri = roomPage + '#' + encodeURIComponent(call.token);
  function confirmEnd() {
    Alert.alert('End meeting for everyone?', 'Everyone will be disconnected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End meeting', style: 'destructive', onPress: () => {
        void end().catch(() => Alert.alert('Could not end the meeting', 'Check your connection and try again.'));
      } },
    ]);
  }
  return <SafeAreaView style={s.page}>
    <View style={s.row}>
      <View style={s.flex}>
        <Text style={s.brand}>FAITHLY MEET</Text>
        <Text numberOfLines={2} style={s.title}>{call.title}</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={leave} style={s.leave}><Text style={s.label}>Leave</Text></Pressable>
    </View>
    {failed ? <Text style={[s.label, s.flex]}>Could not load this meeting. Leave and rejoin.</Text> :
      <WebView style={s.page} source={{ uri }} incognito
        allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="prompt"
        javaScriptCanOpenWindowsAutomatically={false}
        onShouldStartLoadWithRequest={({ url }) => url === roomPage || url === uri}
        onError={() => setFailed(true)} onHttpError={() => setFailed(true)}
        onContentProcessDidTerminate={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)} />}
    <View style={s.row}>
      <Pressable accessibilityRole="button" style={s.flex} onPress={() => {
        void Share.share({message: 'Join in Faithly · Meeting code: ' + call.id})
          .catch(() => Alert.alert('Could not share the meeting code.'));
      }}>
        <Text style={s.brand}>Share meeting code</Text>
        <Text selectable style={s.code}>{call.id}</Text>
      </Pressable>
      {call.host && <Pressable accessibilityRole="button" onPress={confirmEnd} style={s.leave}>
        <Text style={s.label}>End for all</Text>
      </Pressable>}
    </View>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0c1022' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  brand: { fontSize: 13, color: '#c4b5fd', fontWeight: '700' },
  title: { fontSize: 19, color: 'white', fontWeight: '700' },
  leave: { backgroundColor: '#ad2440', padding: 13, borderRadius: 14 },
  label: { color: 'white', fontWeight: '700', textAlign: 'center' },
  code: { fontSize: 12, color: '#cbd5e1' },
});
