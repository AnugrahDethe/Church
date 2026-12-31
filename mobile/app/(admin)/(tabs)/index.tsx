import { useTheme } from '../../../store/theme.store';
﻿import { useCardGrid } from '../../../hooks/useCardGrid';
import { SafeAreaView } from 'react-native-safe-area-context';
// ============================================================
// Admin Home Screen
// Uses separate AdminBottomNav and AdminSidebar components
// ============================================================

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  PanResponder,
  Share,
  Alert,
  Platform,
} from 'react-native';
import { useState, useRef } from 'react';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import { useOrganization } from '../../../hooks/useOrganization';
import { useSidebarStore } from '../../../store/sidebar.store';
import ThemeToggle from '../../../components/ui/ThemeToggle';
import NotificationBell from '../../../components/ui/NotificationBell';
import LanguageSelector from '../../../components/ui/LanguageSelector';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const ACCENT2 = '#9B7BF7';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#2ECC71';

function getDate() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

// ── Quick Action tile definitions ─────────────────────────────
const QUICK_ACTIONS_DEFS = [
  { id: 'accounts',      key: 'module_accounts',      subKey: 'module_accounts_sub',      icon: 'wallet-outline',         color: '#10B981' },
  { id: 'members',       key: 'module_members',       subKey: 'module_members_sub',       icon: 'people-outline',         color: ACCENT },
  { id: 'meetings',         key: 'module_meetings',         subKey: 'module_meetings_sub',         icon: 'videocam-outline',           color: '#5B8EFF' },
  { id: 'songs',         key: 'module_songs',         subKey: 'module_songs_sub',         icon: 'musical-notes-outline',  color: '#F66B5B' },
  { id: 'prayer',        key: 'module_prayer',        subKey: 'module_prayer_sub',        icon: 'hand-left-outline',      color: ACCENT2 },
  { id: 'announcements', key: 'module_announcements', subKey: 'module_announcements_sub', icon: 'megaphone-outline',      color: '#F6C85B' },
];

export default function AdminHome() {
  const { styles, themeColor } = useTheme(baseStyles);
  const grid = useCardGrid(3);
  const { profile } = useAuth();
  const { organization, orgId } = useOrganization();
  const { openAdminSidebar } = useSidebarStore();
  const { t, language } = useLanguageStore();
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyInviteCode = async () => {
    const code = organization?.church_code;
    if (!code) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(code);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      await Share.share({
        message: `Join ${organization?.name || 'our church'} with invite code: ${code}`,
      });
    } catch {
      Alert.alert(t('invite_code'), code);
    }
  };

  // PanResponder to detect right-swipe to open sidebar drawer
  const rightSwipePanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Trigger only on predominant horizontal right swipe
        return gestureState.dx > 25 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 35 || gestureState.vx > 0.25) {
          openAdminSidebar();
        }
      },
    })
  ).current;

  const firstName = profile?.full_name?.split(' ')[0] || 'Admin';
  const initial = (profile?.full_name?.charAt(0) ?? 'A').toUpperCase();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe} {...rightSwipePanResponder.panHandlers}>

      {/* ── Top Header ───────────────────────────────────────── */}
      <View style={styles.header}>
        {/* Profile Avatar + Church info — tapping opens sidebar */}
        <TouchableOpacity style={styles.headerLeft} onPress={openAdminSidebar} activeOpacity={0.8}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.churchName} numberOfLines={2}>
              {organization?.name ?? 'Church Portal'}
            </Text>
            <Text style={styles.adminLabel}>{t('app_portal')}</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.headerRight}>
          {/* Language Switcher Button (आ / EN) next to Notification Bell */}
          <LanguageSelector />
          {/* Bell — live notifications */}
          <ThemeToggle />
          <NotificationBell size={22} color={themeColor(TEXT)} />
        </View>
      </View>

      {/* ── Main content ─────────────────────────────────────── */}
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Hero Banner ────────────────────────────────────── */}
        <View style={styles.hero}>
          <View style={styles.heroBg}>
            {/* Cross decoration */}
            <View style={styles.crossWrap}>
              <View style={styles.crossV} />
              <View style={styles.crossH} />
            </View>
            <View style={styles.heroContent}>
              <Text style={styles.heroDate}>{getDate()}</Text>
              <Text style={styles.heroTitle}>{t('hero_title')}</Text>
              <Text style={styles.heroVerse}>
                {t('hero_verse')}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Quick Actions ──────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('modules_title')}</Text>
          <View style={styles.grid} onLayout={grid.onLayout}>
            {QUICK_ACTIONS_DEFS.map(action => (
              <TouchableOpacity 
                key={action.id} 
                style={[styles.tile, { width: grid.itemWidth }]}
                activeOpacity={0.75}
                onPress={() => {
                  if (action.id === 'accounts') {
                    router.push('/(admin)/accounts');
                  } else if (action.id === 'members') {
                    router.push('/(admin)/members');
                  } else if (action.id === 'meetings') {
                    router.push('/(admin)/meetings');
                  } else if (action.id === 'songs') {
                    router.push('/(admin)/songs');
                  } else if (action.id === 'announcements') {
                    router.push('/(admin)/announcements');
                  } else if (action.id === 'prayer') {
                    router.push('/(admin)/prayer');
                  }
                }}
              >
                <View style={[styles.tileIcon, { backgroundColor: themeColor(action.color + '22', 'backgroundColor') }]}>
                  <Ionicons name={action.icon as any} size={22} color={themeColor(action.color)} />
                </View>
                <View style={styles.tileInfo}>
                  <Text style={styles.tileLabel}>
                    {t(action.key)}
                  </Text>
                  <Text style={styles.tileSub}>
                    {t(action.subKey)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ── Invite Code ────────────────────────────────────── */}
        {organization?.church_code ? (
          <View style={styles.section}>
            <View style={styles.inviteCard}>
              <Ionicons name="link-outline" size={20} color={themeColor(ACCENT)} />
              <View style={{ flex: 1 }}>
                <Text style={styles.inviteLabel}>{t('invite_code')}</Text>
                <Text style={styles.inviteCode}>{organization.church_code}</Text>
              </View>
              <TouchableOpacity style={styles.copyBtn} onPress={handleCopyInviteCode} activeOpacity={0.7}>
                <Ionicons name={copiedCode ? 'checkmark-outline' : 'copy-outline'} size={18} color={themeColor(copiedCode ? GREEN : ACCENT)} />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <View style={{ height: 16 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  scroll: { flex: 1 },

  // ── Header ─────────────────────────────────────────────────
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  churchName: { fontSize: 16, fontWeight: 'bold', color: TEXT },
  adminLabel: { fontSize: 11, color: MUTED, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  iconBtn: { position: 'relative', padding: 6 },
  bellDot: {
    position: 'absolute', top: 5, right: 5,
    width: 9, height: 9, borderRadius: 5,
    backgroundColor: '#FF3B30', borderWidth: 1.5, borderColor: BG,
  },
  avatar: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: '#3A2A6A',
    borderWidth: 2, borderColor: ACCENT,
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: 'bold' },

  // ── Hero ───────────────────────────────────────────────────
  hero: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  heroBg: {
    minHeight: 220,
    justifyContent: 'flex-end',
    borderRadius: 20,
    backgroundColor: '#0A0C1E',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    position: 'relative',
  },
  heroContent: {
    padding: 20, paddingBottom: 24,
    backgroundColor: 'rgba(5,5,20,0.55)',
  },
  heroDate: { fontSize: 12, color: 'rgba(255,255,255,0.65)', marginBottom: 2 },
  heroTitle: { fontSize: 28, fontWeight: 'bold', color: '#fff', lineHeight: 34, marginTop: 4 },
  heroVerse: { fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 8, lineHeight: 16 },
  crossWrap: {
    position: 'absolute', right: 36, top: 16,
    alignItems: 'center', zIndex: 1,
  },
  crossV: { width: 5, height: 90, backgroundColor: 'rgba(255,210,100,0.45)', borderRadius: 3 },
  crossH: {
    position: 'absolute', top: 22,
    width: 46, height: 5,
    backgroundColor: 'rgba(255,210,100,0.45)', borderRadius: 3,
  },

  // ── Sections ───────────────────────────────────────────────
  section: { paddingHorizontal: 16, marginTop: 20 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT, marginBottom: 12 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  viewAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewAllText: { fontSize: 13, color: ACCENT },

  // ── Quick Actions grid ─────────────────────────────────────
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  tile: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'column',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: BORDER,
    gap: 10,
    minHeight: 108,
    justifyContent: 'space-between',
  },
  tileIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileInfo: {
    width: '100%',
  },
  tileLabel: {
    fontSize: 14,
    color: TEXT,
    fontWeight: '700',
    marginBottom: 2,
  },
  tileSub: {
    fontSize: 11,
    color: MUTED,
    fontWeight: '500',
  },

  // ── Invite card ────────────────────────────────────────────
  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT + '18',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: ACCENT + '33',
    gap: 12,
  },
  inviteLabel: { fontSize: 11, color: MUTED, marginBottom: 2 },
  inviteCode: { fontSize: 22, fontWeight: 'bold', color: TEXT, letterSpacing: 3 },
  copyBtn: {
    padding: 8, backgroundColor: CARD,
    borderRadius: 10, borderWidth: 1, borderColor: BORDER,
  },
});
