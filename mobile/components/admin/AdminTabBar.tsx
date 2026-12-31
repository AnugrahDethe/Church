import { useTheme } from '../../store/theme.store';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import type { BottomTabBarProps, TabsScreenOptions } from 'expo-router/tabs';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSidebarStore } from '../../store/sidebar.store';
import { useLanguageStore } from '../../store/language.store';

const BG = '#0D0F1E';
const ACCENT = '#7B5CF6';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';

export default function AdminTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { t } = useLanguageStore();
  const mainTabKeys = ['index', 'meetings', 'songs', 'prayer', 'announcements'];

  const visibleRoutes = state.routes.filter(route => {
    const options = descriptors[route.key].options as TabsScreenOptions;
    if (options.href === null) return false;
    if (route.name.includes('[') || route.name.includes('/[')) return false;
    
    const baseName = route.name.replace(/\/index$/, '');
    return mainTabKeys.includes(baseName);
  });

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {visibleRoutes.map((route) => {
        const { options } = descriptors[route.key];
        const baseName = route.name.replace(/\/index$/, '');
        const currentRouteName = state.routes[state.index]?.name || '';
        const currentBaseName = currentRouteName.replace(/\/index$/, '').replace(/\/\[id\]$/, '');
        
        const isFocused = baseName === currentBaseName;

        let label = t('tab_home');
        if (baseName === 'index') label = t('tab_home');
        else if (baseName === 'meetings') label = t('tab_meetings');
        else if (baseName === 'songs') label = t('tab_songs');
        else if (baseName === 'prayer') label = t('tab_prayer');
        else if (baseName === 'announcements') label = t('tab_updates');

        const onPress = () => {
          useSidebarStore.getState().closeAdminSidebar();
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        const onLongPress = () => {
          emitter.emit({
            type: 'tabLongPress',
            target: route.key,
          });
        };

        const renderIcon = () => {
          const color = isFocused ? ACCENT : MUTED;
          if (baseName === 'index') {
            return <Ionicons name={isFocused ? 'home' : 'home-outline'} size={22} color={themeColor(color)} />;
          }
          if (baseName === 'meetings') {
            return <Ionicons name={isFocused ? 'videocam' : 'videocam-outline'} size={22} color={themeColor(color)} />;
          }
          if (baseName === 'songs') {
            return <Ionicons name={isFocused ? 'musical-notes' : 'musical-notes-outline'} size={22} color={themeColor(color)} />;
          }
          if (baseName === 'prayer') {
            return <MaterialCommunityIcons name="hands-pray" size={22} color={themeColor(color)} />;
          }
          if (baseName === 'announcements') {
            return <Ionicons name={isFocused ? 'megaphone' : 'megaphone-outline'} size={22} color={themeColor(color)} />;
          }
          return <Ionicons name="apps-outline" size={22} color={themeColor(color)} />;
        };

        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            testID={options.tabBarButtonTestID}
            onPress={onPress}
            onLongPress={onLongPress}
            style={styles.tab}
            activeOpacity={0.7}
          >
            {isFocused && <View style={styles.activePill} />}
            <View style={styles.iconWrap}>
              {renderIcon()}
            </View>
            <Text
              style={[styles.label, isFocused && styles.labelActive]}
              numberOfLines={2}
              adjustsFontSizeToFit minimumFontScale={0.85}
            >
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: BG,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 0,
    paddingVertical: 2,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: -8,
    width: 24,
    height: 3,
    backgroundColor: ACCENT,
    borderRadius: 2,
  },
  iconWrap: {
    minHeight: 26,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    color: MUTED,
    maxWidth: '100%',
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
    textAlign: 'center',
  },
  labelActive: {
    color: ACCENT,
    fontWeight: '700',
  },
});

