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
  ScrollView,
  PanResponder,
  BackHandler,
} from 'react-native';
import { useRef, useEffect, useState } from 'react';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useLanguageStore } from '../../store/language.store';

const ADMIN_SIDEBAR_ROUTES: Record<string, string> = {
  profile: '/(admin)/profile',
  members: '/(admin)/members',
  accounts: '/(admin)/accounts',
  reports: '/(admin)/accounts/reports',
  songs: '/(admin)/songs',
  meetings: '/(admin)/meetings',
  announcements: '/(admin)/announcements',
  prayer: '/(admin)/prayer',
  settings: '/(admin)/settings',
  help: '/(admin)/help',
};


const BG = '#0C0E1C';
const CARD = '#13162C';
const ACCENT = '#8B5CF6';
const ACCENT_LIGHT = '#A78BFA';
const ACCENT_BG = 'rgba(139, 92, 246, 0.14)';
const TEXT = '#F3F4F6';
const MUTED = '#94A3B8';
const DANGER = '#F87171';
const DANGER_BG = 'rgba(239, 68, 68, 0.12)';
const BORDER = '#1E2342';

export interface AdminSidebarProps {
  visible: boolean;
  onClose: () => void;
  name: string;
  email?: string;
  initial: string;
  churchName?: string;
  role?: string;
  onLogout: () => void;
  onNavigate?: (screen: string) => void;
}

interface MenuItemDef {
  id: string;
  key: string;
  icon: string;
}

const MENU_ITEMS_DEFS: MenuItemDef[] = [
  { id: 'members',       key: 'menu_members',       icon: 'people-outline' },
  { id: 'accounts',      key: 'menu_accounts',      icon: 'wallet-outline' },
  { id: 'reports',       key: 'menu_reports',       icon: 'bar-chart-outline' },
  { id: 'settings',      key: 'menu_settings',      icon: 'settings-outline' },
];

export default function AdminSidebar({
  visible,
  onClose,
  name,
  email,
  initial,
  churchName,
  role = 'Church Administrator',
  onLogout,
  onNavigate,
}: AdminSidebarProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(width * 0.88, 360);
  const { t } = useLanguageStore();
  const slideAnim = useRef(new Animated.Value(-drawerWidth)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;
  const isVisibleRef = useRef(visible);
  const [rendered, setRendered] = useState(visible);
  const [activeItem, setActiveItem] = useState('');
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
    setActiveItem(id);
    onClose();
    if (onNavigate) {
      onNavigate(id);
    } else if (ADMIN_SIDEBAR_ROUTES[id]) {
      router.push(ADMIN_SIDEBAR_ROUTES[id] as any);
    }
  };

  if (!rendered) return null;

  const topPadding = Math.max(insets.top + 16, 52);
  const bottomPadding = Math.max(insets.bottom + 16, 32);

  return (
    <View style={styles.drawerRoot} pointerEvents={visible ? 'auto' : 'none'}>
      {/* Dim overlay */}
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
        <TouchableOpacity style={styles.profileRow} onPress={() => handleNavItem('profile')} activeOpacity={0.8}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName} numberOfLines={1}>{name}</Text>
            <Text style={styles.profileRole} numberOfLines={1}>{role}</Text>
            {churchName ? (
              <View style={styles.churchRow}>
                <Ionicons name="business-outline" size={12} color={themeColor(ACCENT_LIGHT)} />
                <Text style={styles.profileChurch} numberOfLines={1}> {churchName}</Text>
              </View>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={16} color={themeColor(MUTED)} />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Navigation menu */}
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          <View style={styles.menuList}>
            {MENU_ITEMS_DEFS.map(item => {
              const isActive = activeItem === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.menuItem, isActive && styles.menuItemActive]}
                  onPress={() => handleNavItem(item.id)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.iconWrap, isActive && styles.iconWrapActive]}>
                    <Ionicons
                      name={item.icon as any}
                      size={20}
                      color={themeColor(isActive ? ACCENT_LIGHT : MUTED)}
                    />
                  </View>
                  <Text style={[styles.menuLabel, isActive && styles.menuLabelActive]}>
                    {t(item.key)}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={themeColor(isActive ? ACCENT_LIGHT : '#2E335A')}
                    style={{ marginLeft: 'auto' }}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.divider} />

          <View style={styles.menuList}>
            {/* Help */}
            <TouchableOpacity style={styles.menuItem} onPress={() => handleNavItem('help')} activeOpacity={0.7}>
              <View style={styles.iconWrap}>
                <Ionicons name="help-circle-outline" size={20} color={themeColor(MUTED)} />
              </View>
              <Text style={styles.menuLabel}>{t('menu_help')}</Text>
              <Ionicons name="chevron-forward" size={14} color={themeColor("#2E335A")} style={{ marginLeft: 'auto' }} />
            </TouchableOpacity>

            {/* Sign Out */}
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
          </View>

          <View style={{ height: bottomPadding }} />
        </ScrollView>
      </Animated.View>
    </View>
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
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 20,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#2A1F52',
    borderWidth: 2,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  profileName: { fontSize: 16, fontWeight: '700', color: TEXT, letterSpacing: 0.2 },
  profileRole: { fontSize: 12, color: MUTED, marginTop: 2, fontWeight: '500' },
  churchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  profileChurch: { fontSize: 11.5, color: ACCENT_LIGHT, fontWeight: '500' },

  divider: { height: 1, backgroundColor: BORDER, marginVertical: 10, marginHorizontal: 16 },

  menuList: {
    paddingHorizontal: 10,
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    gap: 12,
    borderRadius: 12,
  },
  menuItemActive: {
    backgroundColor: ACCENT_BG,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#161936',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrapActive: {
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
  },
  menuLabel: { fontSize: 14.5, color: TEXT, fontWeight: '500' },
  menuLabelActive: { color: ACCENT_LIGHT, fontWeight: '700' },
  logoutItem: {
    marginTop: 4,
  },

  confirmBox: {
    marginHorizontal: 4,
    marginTop: 8,
    backgroundColor: '#1A1025',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#4A1515',
    gap: 10,
  },
  confirmText: { fontSize: 13, color: TEXT, textAlign: 'center', fontWeight: '500' },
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
