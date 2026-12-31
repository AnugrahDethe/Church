import { useTheme } from '../../store/theme.store';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
  Pressable,
  useWindowDimensions,
  PanResponder,
  ScrollView,
  BackHandler,
} from 'react-native';
import { useRef, useEffect, useState } from 'react';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useLanguageStore } from '../../store/language.store';

const MEMBER_SIDEBAR_ROUTES: Record<string, string> = {
  profile: '/(member)/profile',
  settings: '/(member)/settings',
  help: '/(member)/help',
  songs: '/(member)/songs',
  meetings: '/(member)/meetings',
  prayer: '/(member)/prayer',
  announcements: '/(member)/announcements',
};


const BG = '#0B111E';
const CARD = '#121B2F';
const ACCENT = '#3B82F6';
const ACCENT_LIGHT = '#60A5FA';
const ACCENT_BG = 'rgba(59, 130, 246, 0.14)';
const TEXT = '#F3F4F6';
const MUTED = '#94A3B8';
const DANGER = '#F87171';
const DANGER_BG = 'rgba(239, 68, 68, 0.12)';
const BORDER = '#1A243B';

export interface MemberSidebarProps {
  visible: boolean;
  onClose: () => void;
  name: string;
  email?: string;
  initial: string;
  churchName?: string;
  churchCode?: string;
  onLogout: () => void;
  onNavigate?: (screen: string) => void;
}

export default function MemberSidebar({
  visible,
  onClose,
  name,
  email,
  initial,
  churchName,
  churchCode,
  onLogout,
  onNavigate,
}: MemberSidebarProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(width * 0.88, 360);
  const { t } = useLanguageStore();
  const slideAnim = useRef(new Animated.Value(-drawerWidth)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;
  const isVisibleRef = useRef(visible);
  const [rendered, setRendered] = useState(visible);
  const [confirmingLogout, setConfirmingLogout] = useState(false);

  // PanResponder to handle swipe-left to close drawer
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return gestureState.dx < -15 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx < -30 || gestureState.vx < -0.2) {
          onClose();
        }
      },
    })
  ).current;

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  useEffect(() => {
    isVisibleRef.current = visible;
    if (visible) {
      setConfirmingLogout(false);
      if (!rendered) {
        slideAnim.setValue(-drawerWidth);
        overlayAnim.setValue(0);
        setRendered(true);
      }
    } else if (rendered) {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -drawerWidth,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(overlayAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start(() => {
        if (!isVisibleRef.current) {
          setRendered(false);
        }
      });
    }
  }, [visible, rendered, drawerWidth]);

  useEffect(() => {
    if (visible && rendered) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: Platform.OS !== 'web',
          tension: 65,
          friction: 11,
        }),
        Animated.timing(overlayAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();
    }
  }, [visible, rendered]);

  const handleNavItem = (id: string) => {
    onClose();
    if (onNavigate) {
      onNavigate(id);
    } else if (MEMBER_SIDEBAR_ROUTES[id]) {
      router.push(MEMBER_SIDEBAR_ROUTES[id] as any);
    }
  };

  if (!rendered) return null;

  const topPadding = Math.max(insets.top + 16, 52);
  const bottomPadding = Math.max(insets.bottom + 16, 32);

  return (
    <View style={styles.drawerRoot} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[styles.overlay, { opacity: overlayAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        style={[
          styles.panel,
          { width: drawerWidth, paddingTop: topPadding, transform: [{ translateX: slideAnim }] }
        ]}
        {...panResponder.panHandlers}
      >
          {/* Profile header */}
          <TouchableOpacity style={styles.profileSection} onPress={() => handleNavItem('profile')} activeOpacity={0.8}>
            <View style={styles.bigAvatar}>
              <Text style={styles.bigAvatarText}>{initial}</Text>
            </View>
            <Text style={styles.drawerName} numberOfLines={1}>{name}</Text>
            {email ? <Text style={styles.drawerEmail} numberOfLines={1}>{email}</Text> : null}
          </TouchableOpacity>

          {churchName ? (
            <View style={styles.churchBox}>
              <Ionicons name="business-outline" size={16} color={themeColor(ACCENT_LIGHT)} />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={styles.churchBoxName} numberOfLines={1}>{churchName}</Text>
                {churchCode ? <Text style={styles.churchBoxCode}>Code: {churchCode}</Text> : null}
              </View>
            </View>
          ) : null}

          <View style={styles.divider} />

          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            <View style={styles.menuList}>
              <DrawerItem icon="person-outline" label={t('profile_title')} onPress={() => handleNavItem('profile')} />
              <DrawerItem icon="settings-outline" label={t('settings_title')} onPress={() => handleNavItem('settings')} />
              <DrawerItem icon="help-circle-outline" label={t('menu_help')} onPress={() => handleNavItem('help')} />
            </View>

          <View style={{ flex: 1, minHeight: 40 }} />

          {confirmingLogout ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmText}>{t('confirm_logout_title')}</Text>
              <View style={styles.confirmRow}>
                <TouchableOpacity
                  style={styles.confirmCancel}
                  onPress={() => setConfirmingLogout(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.confirmCancelText}>{t('cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmYes} onPress={onLogout} activeOpacity={0.8}>
                  <Text style={styles.confirmYesText}>{t('sign_out')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.menuItem, styles.logoutItem]}
              onPress={() => setConfirmingLogout(true)}
              activeOpacity={0.7}
            >
              <View style={[styles.iconWrap, { backgroundColor: themeColor(DANGER_BG, 'backgroundColor') }]}>
                <Feather name="log-out" size={18} color={themeColor(DANGER)} />
              </View>
              <Text style={[styles.menuLabel, { color: themeColor(DANGER) }]}>{t('menu_logout')}</Text>
            </TouchableOpacity>
          )}

          <View style={{ height: bottomPadding }} />
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function DrawerItem({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const { styles, themeColor } = useTheme(baseStyles);
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={20} color={themeColor(MUTED)} />
      </View>
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={14} color={themeColor("#2A3859")} style={{ marginLeft: 'auto' }} />
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  drawerRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    elevation: 30,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: BG,
    borderRightWidth: 1,
    borderRightColor: BORDER,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 20,
  },
  profileSection: { alignItems: 'center', marginBottom: 14 },
  bigAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#1E2D4A',
    borderWidth: 2,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  bigAvatarText: { color: '#fff', fontSize: 26, fontWeight: 'bold' },
  drawerName: { fontSize: 16.5, fontWeight: '700', color: TEXT, marginBottom: 2, textAlign: 'center' },
  drawerEmail: { fontSize: 12, color: MUTED, textAlign: 'center' },
  churchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  churchBoxName: { fontSize: 13.5, fontWeight: '600', color: TEXT },
  churchBoxCode: { fontSize: 11.5, color: MUTED, marginTop: 2 },
  divider: { height: 1, backgroundColor: BORDER, marginBottom: 10, marginHorizontal: 4 },
  menuList: {
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    gap: 12,
    borderRadius: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: CARD,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuLabel: { fontSize: 14.5, color: TEXT, fontWeight: '500' },
  logoutItem: {
    marginTop: 10,
  },
  confirmBox: {
    backgroundColor: '#1C1220',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#4A1515',
    gap: 10,
    marginTop: 10,
  },
  confirmText: { fontSize: 13, color: TEXT, textAlign: 'center', lineHeight: 18, fontWeight: '500' },
  confirmRow: { flexDirection: 'row', gap: 10 },
  confirmCancel: {
    flex: 1, paddingVertical: 9, borderRadius: 10,
    backgroundColor: CARD, alignItems: 'center',
  },
  confirmCancelText: { color: MUTED, fontWeight: '600', fontSize: 13 },
  confirmYes: {
    flex: 1, paddingVertical: 9, borderRadius: 10,
    backgroundColor: '#4A1515', alignItems: 'center',
  },
  confirmYesText: { color: DANGER, fontWeight: '700', fontSize: 13 },
});
