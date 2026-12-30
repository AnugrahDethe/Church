import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import { CONFIG } from '../constants/config';
import { authenticatedFetch } from '../lib/supabase';
import { meetingId } from '../utils/meetings';
import { useAuthStore } from './auth.store';

export type Call = {
  id: string;
  orgId: string;
  title: string;
  provider?: 'webrtc';
  serverUrl: string;
  token: string;
  host: boolean;
};

type Request = { title: string } | { id: string };
type State = {
  call: Call | null;
  busy: boolean;
  enter: (orgId: string, request: Request) => Promise<void>;
  leave: () => void;
  end: () => Promise<void>;
};

const api = process.env.EXPO_PUBLIC_MEETING_API_URL || CONFIG.API_URL;
export const roomPage = api.split('/api/')[0] + '/faithly/room/';
const endpoint = api + '/announcements/meetings';

export function callingIssue(mode: string) {
  if (mode === 'webrtc') {
    if (Platform.OS === 'web') return 'Join Faithly Meet from the iPhone or Android app.';
    return api.startsWith('https://') ? null : 'Faithly Meet needs an HTTPS meeting server for camera and microphone access.';
  }
  if (Platform.OS === 'web') return null;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return 'This server uses LiveKit. To call from Expo Go, connect to a Faithly Meet server with WebRTC enabled.';
  }
  if (!NativeModules.LivekitReactNativeModule || !NativeModules.LKRNWebRTCModule) {
    return 'This app was built without video support. A new Faithly native build is required.';
  }
  return null;
}

export async function localMeetingMode(orgId: string) {
  const res = await authenticatedFetch(endpoint + '/status', {}, orgId);
  if (!res.ok) throw new Error('Cannot check meeting server.');
  const status = await res.json();
  if (status.provider === 'webrtc') return 'webrtc';
  return status.localOnly ? (status.wifi ? 'wifi' : 'desktop') : 'remote';
}

export const useMeetingStore = create<State>((set, get) => ({
  call: null,
  busy: false,
  async enter(orgId, request) {
    if (get().busy || get().call) throw new Error('Leave the current meeting before joining another.');
    if (useAuthStore.getState().activeOrganizationId !== orgId) throw new Error('Select the correct church first.');
    const id = 'id' in request ? meetingId(request.id) : null;
    if ('id' in request && !id) throw new Error('Enter a valid Faithly meeting code.');
    set({ busy: true });
    try {
      const issue = callingIssue(await localMeetingMode(orgId));
      if (issue) throw new Error(issue);
      const response = await authenticatedFetch(id ? endpoint + '/' + id + '/join' : endpoint, {
        method: 'POST', body: JSON.stringify(id ? {} : request),
      }, orgId);
      const json = await response.json().catch(() => ({}));
      if (response.status === 503) throw new Error('The meeting server is unavailable. Try again later.');
      if (!response.ok) throw new Error(json.message || 'Could not join this meeting.');
      if (useAuthStore.getState().activeOrganizationId !== orgId) return;
      set({ call: { ...json.data, orgId } });
    } finally {
      set({ busy: false });
    }
  },
  leave: () => set({ call: null }),
  async end() {
    const call = get().call;
    if (!call?.host) return;
    const res = await authenticatedFetch(endpoint + '/' + call.id + '/end', { method: 'POST' }, call.orgId);
    if (!res.ok) throw new Error('Could not end meeting.');
    if (get().call === call) set({ call: null });
  },
}));
