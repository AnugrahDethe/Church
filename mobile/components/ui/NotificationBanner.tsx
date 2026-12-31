import { useTheme } from '../../store/theme.store';
import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Animated,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNotificationStore } from '../../store/notification.store';
import { isMeetingInvite } from '../../utils/meetings';
import { joinMeetingNotification } from '../../lib/meeting-notifications';
import { useLanguageStore } from '../../store/language.store';

export default function NotificationBanner() {
  const { styles, themeColor } = useTheme(baseStyles);
  const hi = useLanguageStore(s => s.language === 'hi');
  const activeBanner = useNotificationStore((s) => s.activeBanner);
  const hideBanner = useNotificationStore((s) => s.hideBanner);
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (activeBanner) {
      if (timerRef.current) clearTimeout(timerRef.current);

      // Slide and fade in
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: Platform.OS !== 'web',
          tension: 80,
          friction: 9,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 250,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();

      // Auto dismiss after 4.5 seconds
      timerRef.current = setTimeout(() => {
        dismiss();
      }, 4500);
    }
  }, [activeBanner]);

  const dismiss = () => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -120,
        duration: 250,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => {
      hideBanner();
    });
  };

  if (!activeBanner) return null;

  const isAnnouncement = activeBanner.type === 'announcement';
  const meeting = isAnnouncement && isMeetingInvite(activeBanner.message, activeBanner.sourceId);
  const iconColor = isAnnouncement ? '#7B5CF6' : '#F59E0B';
  const iconBg = isAnnouncement ? 'rgba(123, 92, 246, 0.2)' : 'rgba(245, 158, 11, 0.2)';
  const typeLabel = meeting ? (hi ? 'मीटिंग' : 'MEETING') : isAnnouncement ? 'ANNOUNCEMENT' : 'PRAYER REQUEST';

  return (
    <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.safeContainer}>
      <Animated.View
        style={[
          styles.bannerWrapper,
          {
            transform: [{ translateY }],
            opacity,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.banner}
          onPress={() => {
            dismiss();
            if (meeting) void joinMeetingNotification(activeBanner.sourceId);
          }}
        >
          <View style={[styles.iconBox, { backgroundColor: themeColor(iconBg, 'backgroundColor') }]}>
            {isAnnouncement ? (
              <Ionicons name={meeting ? 'videocam' : 'megaphone-outline'} size={20} color={themeColor(iconColor)} />
            ) : (
              <MaterialCommunityIcons name="hands-pray" size={20} color={themeColor(iconColor)} />
            )}
          </View>

          <View style={styles.content}>
            <View style={styles.headerRow}>
              <Text style={[styles.typeLabel, { color: themeColor(iconColor) }]}>
                {typeLabel}
              </Text>
              <Text style={styles.timeText}>Just now</Text>
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {activeBanner.title}
            </Text>
            {activeBanner.message ? (
              <Text style={styles.message} numberOfLines={2}>
                {meeting ? (hi ? 'जुड़ने के लिए टैप करें' : 'Tap to join meeting') : activeBanner.message}
              </Text>
            ) : null}
          </View>

          <TouchableOpacity onPress={event => { event.stopPropagation(); dismiss(); }} style={styles.closeBtn}>
            <Ionicons name="close" size={16} color={themeColor("#8A9BC4")} />
          </TouchableOpacity>
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safeContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99999,
    alignItems: 'center',
  },
  bannerWrapper: {
    width: '92%',
    maxWidth: 420,
    marginTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 25,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#151D2E',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#26344E',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  typeLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  timeText: {
    fontSize: 10,
    color: '#8A9BC4',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F0F4FF',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    color: '#A0B0D0',
    lineHeight: 16,
  },
  closeBtn: {
    padding: 6,
    marginLeft: 6,
  },
});
