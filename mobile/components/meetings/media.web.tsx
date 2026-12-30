import { VideoTrack, RoomAudioRenderer, StartAudio, type TrackReference } from '@livekit/components-react';

export { LiveKitRoom, useConnectionState, useLocalParticipant, useParticipants, useTracks } from '@livekit/components-react';

export async function prepareAudio() {}
export async function releaseAudio() {}

export function CallAudio() {
  return <>
    <RoomAudioRenderer />
    <StartAudio label="Enable meeting sound" />
  </>;
}

export function Camera({ track }: { track: TrackReference }) {
  return <VideoTrack trackRef={track} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />;
}
