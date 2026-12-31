import { useTheme } from '../../store/theme.store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Animated,
  useWindowDimensions,
  Pressable,
  Platform,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNotificationStore, AppNotification, NotificationType } from '../../store/notification.store';
import { isMeetingInvite } from '../../utils/meetings';
import { joinMeetingNotification } from '../../lib/meeting-notifications';
import { useLanguageStore } from '../../store/language.store';



const BG_MODAL = '#101726';
const CARD_BG = '#162032';
const CARD_UNREAD = '#1C2840';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.16)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#223048';
const AMBER = '#F59E0B';
const AMBER_BG = 'rgba(245, 158, 11, 0.16)';
const RED = '#EF4444';

function timeAgo(iso: string): string {
  if (!iso) return 'Recent';
  const diff = Date.now() - new Date(iso).getTime();
  if (isNaN(diff)) return 'Recent';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

interface NotificationItemProps {
  item: AppNotification;
  onRead: (item: AppNotification) => void;
  onDelete: (id: string) => void;
}

function NotificationItem({ item, onRead, onDelete }: NotificationItemProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const isAnnouncement = item.type === 'announcement';
  const meeting = isAnnouncement && isMeetingInvite(item.message, item.sourceId);
  const hi = useLanguageStore(s => s.language === 'hi');
  const iconColor = isAnnouncement ? ACCENT : AMBER;
  const iconBg = isAnnouncement ? ACCENT_BG : AMBER_BG;

  return (
    <TouchableOpacity
      style={[styles.notifItem, !item.read && styles.notifItemUnread]}
      onPress={() => onRead(item)}
      activeOpacity={0.7}
    >
      <View style={[styles.notifIcon, { backgroundColor: themeColor(iconBg, 'backgroundColor') }]}>
        {isAnnouncement ? (
          <Ionicons name={meeting ? 'videocam' : 'megaphone-outline'} size={18} color={themeColor(iconColor)} />
        ) : (
          <MaterialCommunityIcons name="hands-pray" size={18} color={themeColor(iconColor)} />
        )}
      </View>

      <View style={styles.notifBody}>
        <View style={styles.notifTitleRow}>
          <View style={styles.tagWrap}>
            <Text style={[styles.tagText, { color: themeColor(iconColor) }]}>
              {meeting ? (hi ? 'मीटिंग' : 'MEETING') : isAnnouncement ? 'ANNOUNCEMENT' : 'PRAYER'}
            </Text>
          </View>
          <Text style={styles.notifTime}>{timeAgo(item.timestamp)}</Text>
        </View>

        <Text style={styles.notifTitle} numberOfLines={2}>
          {item.title}
        </Text>

        {item.message ? (
          <Text style={styles.notifMessage} numberOfLines={3}>
            {meeting ? (hi ? 'जुड़ने के लिए टैप करें' : 'Tap to join meeting') : item.message}
          </Text>
        ) : null}
      </View>

      <View style={styles.itemRight}>
        {!item.read && <View style={styles.unreadDot} />}
        <TouchableOpacity
          onPress={event => { event.stopPropagation(); onDelete(item.id); }}
          style={styles.deleteBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close-circle-outline" size={18} color="rgba(138, 155, 196, 0.6)" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

interface Props {
  color?: string;
  size?: number;
}

export default function NotificationBell({ color = '#F0F4FF', size = 22 }: Props) {
  const { styles, themeColor } = useTheme(baseStyles);
  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    deleteNotification,
    clearAll,
  } = useNotificationStore();

  const [visible, setVisible] = useState(false);
  const [filter, setFilter] = useState<'ALL' | NotificationType>('ALL');
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(height)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  const openPanel = () => {
    setVisible(true);
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 65,
        friction: 10,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  };

  const closePanel = () => {
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(slideAnim, {
        toValue: height,
        duration: 220,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => setVisible(false));
  };

  const handleRead = (item: AppNotification) => {
    if (item.type === 'announcement' && isMeetingInvite(item.message, item.sourceId)) {
      closePanel();
      void joinMeetingNotification(item.sourceId);
    } else {
      void markRead(item.id);
    }
  };

  const handleDelete = (id: string) => {
    deleteNotification(id);
  };

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'ALL') return true;
    return n.type === filter;
  });

  return (
    <>
      {/* ── Bell Button ────────────────────────────────── */}
      <TouchableOpacity
        style={styles.bellBtn}
        onPress={openPanel}
        activeOpacity={0.7}
        accessibilityLabel={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
      >
        <Feather name="bell" size={size} color={themeColor(color)} />
        {unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {unreadCount > 99 ? '99+' : String(unreadCount)}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* ── Bottom Sheet Notification Modal ─────────────── */}
      <Modal
        visible={visible}
        transparent
        animationType="none"
        onRequestClose={closePanel}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          {/* Backdrop */}
          <Animated.View
            style={[
              styles.backdrop,
              { opacity: backdropAnim },
            ]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={closePanel} />
          </Animated.View>

          {/* Sheet Container */}
          <Animated.View
            style={[
              styles.sheet,
              { height: (height - insets.top) * (height < 640 ? 0.96 : 0.8), paddingBottom: insets.bottom },
              { transform: [{ translateY: slideAnim }] },
            ]}
          >
            {/* Grab Handle */}
            <View style={styles.handleWrap}>
              <View style={styles.handle} />
            </View>

            {/* Header */}
            <View style={styles.sheetHeader}>
              <View style={styles.headerLeft}>
                <View style={styles.bellIconCircle}>
                  <Feather name="bell" size={18} color={themeColor(ACCENT)} />
                </View>
                <Text style={styles.sheetTitle}>Notifications</Text>
                {unreadCount > 0 && (
                  <View style={styles.unreadChip}>
                    <Text style={styles.unreadChipText}>{unreadCount} new</Text>
                  </View>
                )}
              </View>

              <TouchableOpacity
                onPress={closePanel}
                style={styles.closeBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={20} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {/* Filter Tabs */}
              <View style={styles.tabRow}>
                <TouchableOpacity
                  style={[styles.tabBtn, filter === 'ALL' && styles.tabBtnActive]}
                  onPress={() => setFilter('ALL')}
                >
                  <Text style={[styles.tabText, filter === 'ALL' && styles.tabTextActive]}>
                    All ({notifications.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabBtn, filter === 'announcement' && styles.tabBtnActive]}
                  onPress={() => setFilter('announcement')}
                >
                  <Text style={[styles.tabText, filter === 'announcement' && styles.tabTextActive]}>
                    Announcements
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabBtn, filter === 'prayer' && styles.tabBtnActive]}
                  onPress={() => setFilter('prayer')}
                >
                  <Text style={[styles.tabText, filter === 'prayer' && styles.tabTextActive]}>
                    Prayers
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Quick Actions Bar */}
              {notifications.length > 0 && (
                <View style={styles.actionsBar}>
                  {unreadCount > 0 ? (
                    <TouchableOpacity onPress={markAllRead} style={styles.actionBtn}>
                      <Ionicons name="checkmark-done-outline" size={15} color={themeColor(ACCENT)} />
                      <Text style={styles.actionBtnText}>Mark all as read</Text>
                    </TouchableOpacity>
                  ) : (
                    <View />
                  )}

                  <TouchableOpacity onPress={clearAll} style={styles.actionBtn}>
                    <Ionicons name="trash-outline" size={14} color={themeColor(MUTED)} />
                    <Text style={[styles.actionBtnText, { color: themeColor(MUTED) }]}>Clear all</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Content List */}
              <View style={styles.listContent}>
                {filteredNotifications.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <View style={styles.emptyIconCircle}>
                      <Feather name="bell-off" size={32} color={themeColor(MUTED)} />
                    </View>
                    <Text style={styles.emptyTitle}>No notifications</Text>
                    <Text style={styles.emptySub}>
                      {filter === 'ALL'
                        ? "You're all caught up! Announcements and prayer requests will appear here."
                        : `No ${filter === 'announcement' ? 'announcements' : 'prayer requests'} found.`}
                    </Text>
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    {filteredNotifications.map(item => (
                      <NotificationItem
                        key={item.id}
                        item={item}
                        onRead={handleRead}
                        onDelete={handleDelete}
                      />
                    ))}
                  </View>
                )}
              </View>
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const baseStyles = StyleSheet.create({
  bellBtn: {
    position: 'relative',
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: RED,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#0D1521',
  },
  badgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
  },

  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheet: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: BG_MODAL,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 25,
  },

  handleWrap: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(138, 155, 196, 0.35)',
  },

  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerLeft: {
    flex: 1,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bellIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '700',
    color: TEXT,
  },
  unreadChip: {
    backgroundColor: ACCENT_BG,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(123, 92, 246, 0.3)',
  },
  unreadChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: ACCENT,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  tabRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 10,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabBtnActive: {
    backgroundColor: ACCENT_BG,
    borderColor: 'rgba(123, 92, 246, 0.4)',
  },
  tabText: {
    fontSize: 13,
    color: MUTED,
    fontWeight: '500',
  },
  tabTextActive: {
    color: TEXT,
    fontWeight: '700',
  },

  actionsBar: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: ACCENT,
  },

  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    paddingBottom: 20,
  },

  notifItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: CARD_BG,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
  },
  notifItemUnread: {
    backgroundColor: CARD_UNREAD,
    borderColor: 'rgba(123, 92, 246, 0.35)',
  },
  notifIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  notifBody: {
    flex: 1,
  },
  notifTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  tagWrap: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  tagText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  notifTime: {
    fontSize: 11,
    color: MUTED,
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: TEXT,
    lineHeight: 19,
    marginBottom: 4,
  },
  notifMessage: {
    fontSize: 13,
    color: '#A0B0D0',
    lineHeight: 18,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ACCENT,
    marginBottom: 6,
  },
  itemRight: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  deleteBtn: {
    padding: 2,
  },

  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(138, 155, 196, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: TEXT,
    marginBottom: 8,
  },
  emptySub: {
    fontSize: 13,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 19,
  },
});
