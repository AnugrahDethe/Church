import { AudioSession, registerGlobals, VideoTrack, type TrackReference } from '@livekit/react-native';
import { Platform, StyleSheet } from 'react-native';

registerGlobals();

export { LiveKitRoom, useConnectionState, useLocalParticipant, useParticipants, useTracks } from '@livekit/react-native';

export async function prepareAudio() {
  if (Platform.OS === 'ios') {
    await AudioSession.configureAudio({ ios: { defaultOutput: 'speaker' } });
  }
  await AudioSession.startAudioSession();
}

export async function releaseAudio() {
  await AudioSession.stopAudioSession();
}

// Native WebRTC plays subscribed audio through the active audio session.
export function CallAudio() { return null; }

export function Camera({ track }: { track: TrackReference }) {
  return <VideoTrack trackRef={track} style={StyleSheet.absoluteFill} objectFit="cover" mirror={track.participant.isLocal} />;
}
