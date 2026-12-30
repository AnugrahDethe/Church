import { useEffect } from 'react';
import { Modal } from 'react-native';
import { useMeetingStore } from '../../store/meeting.store';
import { useAuthStore } from '../../store/auth.store';

export default function MeetingOverlay() {
  const call = useMeetingStore(state => state.call);
  const leave = useMeetingStore(state => state.leave);
  const orgId = useAuthStore(state => state.activeOrganizationId);
  useEffect(() => {
    if (call && call.orgId !== orgId) leave();
  }, [call, orgId, leave]);
  if (!call || call.orgId !== orgId) return null;
  // Load native WebRTC only for an active meeting on a supported build.
  const MeetingRoom = call.provider === 'webrtc' || call.provider === 'sfu'
    ? (require('./FaithlyMeet') as typeof import('./FaithlyMeet')).default
    : (require('./MeetingRoom') as typeof import('./MeetingRoom')).default;
  return (
    <Modal visible presentationStyle="fullScreen" onRequestClose={leave}>
      <MeetingRoom key={call.id} call={call} />
    </Modal>
  );
}
