import Constants from 'expo-constants';
import { Platform } from 'react-native';

const getDevApiUrl = (): string => {
  // 1. Standalone / production builds: always prefer explicit EXPO_PUBLIC_API_URL
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (!__DEV__ && envUrl && !envUrl.includes('localhost')) {
    return envUrl;
  }

  // 2. Web browser: always use the browser hostname or localhost
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return envUrl?.startsWith('https://') ? envUrl : window.location.origin + '/api/v1';
    }
    const host = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';
    return `http://${host}:3000/api/v1`;
  }

  // 3. Physical mobile device over Wi-Fi (Expo Go / Dev Client)
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const hostIp = hostUri.split(':')[0];
    if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
      return `http://${hostIp}:3000/api/v1`;
    }
  }

  // 4. Explicit env URL in dev
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl;
  }

  // 5. Default LAN fallback for physical iPhone/Android devices
  return 'http://192.168.0.102:3000/api/v1';
};

export const CONFIG = {
  EMAIL_REDIRECT_URL: process.env.EXPO_PUBLIC_EMAIL_REDIRECT_URL || 'https://church-3da4.onrender.com/auth/verified',
  // Mobile uses anon key only
  SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://upevkccwzoafmemejxjs.supabase.co',
  SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_PQE74lqr6El7TaAwekrwqw_Xu6QivLc',
  
  // Backend API dynamically resolved per platform
  get API_URL(): string {
    return getDevApiUrl();
  },
};
