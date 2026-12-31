import { lazy, Suspense, useEffect, useMemo } from 'react';
import { ActivityIndicator, Modal, Text, TouchableOpacity } from 'react-native';
import { useMeetingStore } from '../../store/meeting.store';
import { useAuthStore } from '../../store/auth.store';

// A synchronous require still puts the entire native video SDK in Expo Go's initial bundle.
const createLiveKitMeeting = () => lazy(() => import('./MeetingRoom').catch(() => ({
  default: function LoadFailure() {
    const leave = useMeetingStore(state => state.leave);
    return (
      <TouchableOpacity style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }} onPress={leave}>
        <Text>Couldn’t load video. Tap to return and try again.</Text>
      </TouchableOpacity>
    );
  },
})));

export default function MeetingOverlay() {
  const call = useMeetingStore(state => state.call);
  const leave = useMeetingStore(state => state.leave);
  const orgId = useAuthStore(state => state.activeOrganizationId);
  useEffect(() => {
    if (call && call.orgId !== orgId) leave();
  }, [call, orgId, leave]);
  const LiveKitMeeting = useMemo(createLiveKitMeeting, [call?.id]);
  if (!call || call.orgId !== orgId) return null;
  // Load native WebRTC only for an active meeting on a supported build.
  const MeetingRoom = call.provider === 'webrtc' || call.provider === 'sfu'
    ? (require('./FaithlyMeet') as typeof import('./FaithlyMeet')).default
    : LiveKitMeeting;
  return (
    <Modal visible presentationStyle="fullScreen" onRequestClose={leave}>
      <Suspense fallback={<ActivityIndicator style={{ flex: 1 }} size="large" />}>
        <MeetingRoom key={call.id} call={call} />
      </Suspense>
    </Modal>
  );
}
