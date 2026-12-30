import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Share, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LiveKitRoom, Camera, CallAudio, useParticipants, useLocalParticipant, useConnectionState, useTracks, prepareAudio, releaseAudio } from './media';
import { ConnectionState, Track } from 'livekit-client';
import { useMeetingStore, type Call } from '../../store/meeting.store';
import { useLanguageStore } from '../../store/language.store';

export default function MeetingRoom({ call }: { call: Call }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = useMeetingStore(s => s.leave);
  const hi = useLanguageStore(s => s.language === 'hi');
  const fail = useCallback(() => setFailed(true), []);
  useEffect(() => {
    let active = true;
    const setup = prepareAudio().then(() => { if (active) setReady(true); })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      void setup.then(releaseAudio).catch(() => undefined);
    };
  }, []);

  return (
    <SafeAreaView style={s.page}>
      <View style={s.header}>
        <View style={s.flex}>
          <Text style={s.brand}>FAITHLY</Text>
          <Text style={s.title} numberOfLines={2}>{call.title}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" onPress={leave} style={s.leave}>
          <Ionicons name="call" size={18} color="white" />
          <Text style={s.bold}>{hi ? 'छोड़ें' : 'Leave'}</Text>
        </TouchableOpacity>
      </View>
      {failed ? (
        <Text style={s.notice}>{hi ? 'कनेक्शन नहीं हुआ। मीटिंग छोड़कर दोबारा जुड़ें।' : 'Connection failed. Leave and rejoin to try again.'}</Text>
      ) : ready ? (
        <LiveKitRoom token={call.token} serverUrl={call.serverUrl} connect audio={false} video={false}
          options={{ adaptiveStream: true, dynacast: true }}
          onDisconnected={leave} onError={fail}>
          <Gallery call={call} hi={hi} />
        </LiveKitRoom>
      ) : <ActivityIndicator color="#c4b5fd" />}
    </SafeAreaView>
  );
}

function Gallery({ call, hi }: { call: Call; hi: boolean }) {
  const { width, height } = useWindowDimensions();
  const people = useParticipants();
  const tracks = useTracks([Track.Source.Camera, Track.Source.Microphone], { onlySubscribed: false });
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  const status = useConnectionState();
  const connected = status === ConnectionState.Connected;
  const end = useMeetingStore(s => s.end);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const columns = people.length <= 1 ? 1 : width >= 760 ? 3 : 2;
  const tileHeight = Math.max(155, Math.min(height * 0.57, (height - 290) / Math.min(3, Math.ceil(people.length / columns) || 1)));

  const [copied, setCopied] = useState(false);
  async function shareCode() {
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(call.id);
        setCopied(true);
      } else {
        await Share.share({ message: call.title + '\nJoin in Faithly · Meeting code: ' + call.id });
      }
    } catch {
      setNotice(hi ? 'कोड साझा नहीं हुआ।' : 'Could not share the meeting code.');
    }
  }

  async function change(action: 'audio' | 'camera' | 'end') {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      if (action === 'audio') await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      if (action === 'camera') await localParticipant.setCameraEnabled(!isCameraEnabled);
      if (action === 'end') await end();
    } catch {
      setNotice(action === 'end'
        ? (hi ? 'मीटिंग समाप्त नहीं हुई। फिर कोशिश करें।' : 'Could not end the meeting. Try again.')
        : (hi ? 'माइक और कैमरे की अनुमति जाँचें।' : 'Check your camera and microphone permissions and try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.flex}>
      <CallAudio />
      <View style={s.header}>
        <Text style={[s.status, s.flex]}>{connected
        ? (hi ? 'मीटिंग में सदस्य: ' : 'In the meeting · ') + people.length
        : (hi ? 'जुड़ रहे हैं…' : 'Connecting…')}</Text>
        {call.host && <TouchableOpacity accessibilityRole="button" onPress={shareCode}>
          <Text style={s.bold}>{copied ? (hi ? 'कोड कॉपी हुआ' : 'Code copied') : (hi ? 'कोड भेजें' : 'Share code')}</Text>
        </TouchableOpacity>}
      </View>
      <ScrollView style={s.flex} contentContainerStyle={s.grid}>
        {people.map(person => {
          const camera = tracks.find(t => t.participant.identity === person.identity && t.source === Track.Source.Camera);
          const mic = tracks.find(t => t.participant.identity === person.identity && t.source === Track.Source.Microphone);
          const name = person.name || (hi ? 'सदस्य' : 'Member');
          return (
            <View key={person.identity} style={{ width: (100 / columns + '%') as `${number}%`, height: tileHeight, padding: 4 }}>
              <View style={[s.tile, person.isSpeaking && s.speaking]}>
                {camera?.publication.track && !camera.publication.isMuted
                  ? <Camera track={camera} />
                  : <View style={s.avatar}><Text style={s.initial}>{name.slice(0, 1).toUpperCase()}</Text></View>}
                <View style={s.name}>
                  <Ionicons name={mic && !mic.publication.isMuted ? 'mic' : 'mic-off'} color="white" size={15} />
                  <Text style={s.person} numberOfLines={1}>{person.isLocal ? (hi ? 'आप' : 'You') : name}</Text>
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>
      {!!notice && <Text accessibilityRole="alert" style={s.notice}>{notice}</Text>}
      <View style={s.controls}>
        <TouchableOpacity accessibilityRole="button" disabled={!connected || busy}
          onPress={() => change('audio')} style={[s.control, isMicrophoneEnabled && s.on]}>
          <Ionicons name={isMicrophoneEnabled ? 'mic' : 'mic-off'} color="white" size={23} />
          <Text style={s.bold}>{isMicrophoneEnabled ? (hi ? 'म्यूट' : 'Mute') : (hi ? 'माइक चालू' : 'Unmute')}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={!connected || busy}
          onPress={() => change('camera')} style={[s.control, isCameraEnabled && s.on]}>
          <Ionicons name={isCameraEnabled ? 'videocam' : 'videocam-off'} color="white" size={23} />
          <Text style={s.bold}>{isCameraEnabled ? (hi ? 'कैमरा बंद' : 'Stop video') : (hi ? 'कैमरा चालू' : 'Start video')}</Text>
        </TouchableOpacity>
      </View>
      {call.host && <View style={s.endRow}>
        {confirm && <TouchableOpacity accessibilityRole="button" onPress={() => setConfirm(false)}><Text style={s.bold}>{hi ? 'रद्द करें' : 'Cancel'}</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => confirm ? change('end') : setConfirm(true)}>
          <Text style={s.end}>{confirm ? (hi ? 'हाँ, समाप्त करें' : 'Confirm end for everyone') : (hi ? 'सभी के लिए समाप्त करें' : 'End for everyone')}</Text>
        </TouchableOpacity>
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#090c18', paddingHorizontal: 12 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 6, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  brand: { color: '#bdaaff', fontWeight: '700', fontSize: 11, letterSpacing: 2 },
  title: { color: 'white', fontWeight: '700', fontSize: 21, marginTop: 3 },
  leave: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 22, padding: 12, backgroundColor: '#bf3549' },
  bold: { color: 'white', fontWeight: '600', fontSize: 15 },
  notice: { color: '#ffc1bc', textAlign: 'center', padding: 12 },
  status: { color: '#adbbdc', padding: 9, marginBottom: 5 },
  grid: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center' },
  tile: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#1c2441', borderWidth: 2, borderColor: '#252e50', justifyContent: 'center', alignItems: 'center' },
  speaking: { borderColor: '#6ce8b7' },
  avatar: { backgroundColor: '#6043b8', borderRadius: 40, height: 72, width: 72, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 32, color: 'white', fontWeight: '600' },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6, position: 'absolute', bottom: 10, left: 10, maxWidth: '90%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: '#050714cc' },
  person: { color: 'white', flexShrink: 1, fontWeight: '500' },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 16 },
  control: { alignItems: 'center', paddingVertical: 12, borderRadius: 16, backgroundColor: '#252d46', gap: 6, flex: 1, maxWidth: 180 },
  on: { backgroundColor: '#6740c8' },
  endRow: { flexDirection: 'row', justifyContent: 'center', gap: 24, paddingBottom: 16 },
  end: { color: '#ff9da8', fontWeight: '600', paddingVertical: 6 },
});
