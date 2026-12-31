import { create } from 'zustand';
import { Appearance, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const key = 'faithly_theme';
let changed = false;
function apply(dark: boolean) {
  if (Platform.OS !== 'web') Appearance.setColorScheme(dark ? 'dark' : 'light');
}

export const useThemeStore = create<{ dark: boolean; toggle: () => void }>((set, get) => ({
  dark: false,
  toggle() {
    changed = true;
    const dark = !get().dark;
    set({ dark });
    apply(dark);
    const value = dark ? 'dark' : 'light';
    if (Platform.OS === 'web') {
      try { localStorage.setItem(key, value); } catch { /* session only */ }
    } else void SecureStore.setItemAsync(key, value).catch(() => {});
  },
}));

async function restore() {
  let dark = false;
  try {
    dark = (Platform.OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key)) === 'dark';
  } catch { /* default light */ }
  if (!changed) {
    apply(dark);
    useThemeStore.setState({ dark });
  }
}
void restore();

// Existing screens use several dark palettes. Keep their original values for dark mode.
const canvas = new Set(['#0d0f1e', '#0d1521', '#0f172a', '#0f111a', '#101223', '#0a0c1e', '#0a1628']);
const surfaces = new Set(['#13152a', '#13192b', '#161932', '#171b35', '#131d2e', '#13162c', '#1e293b', '#14172e', '#121927']);
const foreground: Record<string, string> = {
  '#f0f4ff': '#17213c', '#f1f5f9': '#17213c', '#f3f4f6': '#17213c',
  '#8a9bc4': '#566585', '#94a3b8': '#596983', '#cbd5e1': '#435372',
  '#e2e8f0': '#303d58', '#a0b0d0': '#546585', '#9aa0a6': '#596476',
  '#c4b5fd': '#6040bd', '#a29bfe': '#6040bd', '#9b7bf7': '#6442bd',
  '#7b5cf6': '#6040d4', '#5b8eff': '#245acc', '#60a5fa': '#245acc',
  '#10b981': '#047857', '#2ecc71': '#087848', '#55efc4': '#047857',
  '#f59e0b': '#995300', '#ff6b6b': '#be293c', '#ef4444': '#bf2736',
  '#f87171': '#bf2736', '#fca5a5': '#bf2736', '#ff9099': '#bf2736',
};

function lightColor<T>(value: T, property = 'color'): T {
  if (typeof value !== 'string') return value;
  const hex = value.toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex)) return value;
  const [r, g, b] = [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16));
  if (property === 'backgroundColor' || property.startsWith('border')) {
    if (property.startsWith('border') && Math.max(r,g,b) < 125) return '#d8deed' as T;
    if (canvas.has(hex)) return '#f5f6fc' as T;
    if (surfaces.has(hex)) return '#ffffff' as T;
    if (Math.max(r,g,b) < 110 && hex !== '#000000') {
      return (r > b && r > g ? '#fff0ee' : g > b ? '#e2f7ee' : '#e9edf8') as T;
    }
    return value;
  }
  if (foreground[hex]) return foreground[hex] as T;
  if (hex !== '#ffffff' && Math.min(r,g,b) > 125) return '#405071' as T;
  return value;
}

const cache = new WeakMap<object, object>();
function lightStyles<T extends object>(base: T): T {
  const cached = cache.get(base);
  if (cached) return cached as T;
  const result = Object.fromEntries(Object.entries(base).map(([name, style]) => {
    const copy = { ...style };
    for (const prop of Object.keys(copy)) {
      if (/^(color|backgroundColor|border\w*Color|tintColor)$/.test(prop)) {
        copy[prop] = lightColor(copy[prop], prop);
      }
    }
    return [name, copy];
  }));
  cache.set(base, result);
  return result as T;
}

const original = <T>(value: T, _property?: string) => value;
export function useTheme<T extends object = {}>(base?: T) {
  const dark = useThemeStore(state => state.dark);
  return { dark, themeColor: dark ? original : lightColor, styles: (base && !dark ? lightStyles(base) : base) as T };
}
