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
  provider?: 'webrtc' | 'sfu';
  legacyPresence?: boolean;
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

// Metro's LAN origin is HTTP. Native calls need a secure origin even in Expo Go.
const configuredApi = process.env.EXPO_PUBLIC_MEETING_API_URL?.trim() || CONFIG.API_URL;
export const meetingApi = (Platform.OS !== 'web' && !configuredApi.startsWith('https://')
  ? 'https://church-3da4.onrender.com/api/v1'
  : configuredApi).replace(/\/+$/, '');
export const roomPage = new URL('/faithly/room/', meetingApi).href;
const endpoint = meetingApi + '/announcements/meetings';

export function callingIssue(mode: string) {
  if (mode === 'webrtc' || mode === 'sfu') {
    if (Platform.OS === 'web') return 'Join MyChurchly Meet from the iPhone or Android app.';
    return null;
  }
  if (Platform.OS === 'web') return null;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return 'This server uses LiveKit. To call from Expo Go, connect to a MyChurchly Meet server with WebRTC enabled.';
  }
  if (!NativeModules.LivekitReactNativeModule || !NativeModules.LKRNWebRTCModule) {
    return 'This app was built without video support. A new MyChurchly native build is required.';
  }
  return null;
}

export type LiveRoom = { id: string; title: string; startedAt: number; participants?: number };
export type MeetingMode = 'remote' | 'desktop' | 'wifi' | 'webrtc' | 'sfu';
export async function meetingStatus(orgId: string, list = false): Promise<{mode: MeetingMode; rooms?: LiveRoom[]}> {
  const res = await authenticatedFetch(endpoint + (list ? '/status?rooms=1' : '/status'), {}, orgId);
  if (!res.ok) throw new Error('Cannot check meeting server.');
  const status = await res.json();
  const mode = status.provider === 'webrtc' || status.provider === 'sfu' ? status.provider
    : status.localOnly ? (status.wifi ? 'wifi' : 'desktop') : 'remote';
  return { mode, rooms: status.rooms };
}

export const useMeetingStore = create<State>((set, get) => ({
  call: null,
  busy: false,
  async enter(orgId, request) {
    if (get().busy || get().call) throw new Error('Leave the current meeting before joining another.');
    if (useAuthStore.getState().activeOrganizationId !== orgId) throw new Error('Select the correct church first.');
    const id = 'id' in request ? meetingId(request.id) : null;
    if ('id' in request && !id) throw new Error('This meeting invitation is invalid.');
    set({ busy: true });
    try {
      const status = await meetingStatus(orgId, true);
      const issue = callingIssue(status.mode);
      if (issue) throw new Error(issue);
      if (!id && status.rooms?.some(room => room.participants)) {
        throw new Error('A meeting has already started. Tap Join meeting.');
      }
      const response = await authenticatedFetch(id ? endpoint + '/' + id + '/join' : endpoint, {
        method: 'POST', body: JSON.stringify(id ? {} : request),
      }, orgId);
      const json = await response.json().catch(() => ({}));
      if (response.status === 503) throw new Error('The meeting server is unavailable. Try again later.');
      if (!response.ok) throw new Error(json.message || 'Could not join this meeting.');
      if (useAuthStore.getState().activeOrganizationId !== orgId) return;
      set({ call: { ...json.data, orgId, legacyPresence: status.mode === 'webrtc' && !status.rooms } });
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
