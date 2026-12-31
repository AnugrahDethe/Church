import { useTheme } from '../../../store/theme.store';
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { announcementService, Announcement } from '../../../services/announcement.service';
import { useOrganization } from '../../../hooks/useOrganization';
import { isMeetingInvite } from '../../../utils/meetings';
import { joinMeetingNotification } from '../../../lib/meeting-notifications';
import { useSidebarStore } from '../../../store/sidebar.store';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const DANGER = '#EF4444';
const DANGER_BG = 'rgba(239, 68, 68, 0.12)';
const AMBER = '#F59E0B';

export default function AdminAnnouncementsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();
  const { t, language } = useLanguageStore();

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    if (!orgId) return;
    try {
      const data = await announcementService.getAnnouncements(orgId);
      setAnnouncements(data);
    } catch (err: any) {
      console.warn('Failed to load announcements:', err);
      Alert.alert('Error', err.message || 'Failed to load announcements');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId]);

  useFocusEffect(
    useCallback(() => {
      loadAnnouncements();
    }, [loadAnnouncements])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadAnnouncements();
  };

  const handleDelete = (item: Announcement) => {
    Alert.alert(
      'Delete Announcement?',
      `Are you sure you want to delete "${item.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!orgId) return;
            try {
              setDeletingId(item.id);
              await announcementService.deleteAnnouncement(orgId, item.id);
              setAnnouncements((prev) => prev.filter((a) => a.id !== item.id));
            } catch (err: any) {
              Alert.alert('Delete Failed', err.message || 'Could not delete announcement');
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  };

  const formatDate = (isoStr: string) => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {/* ── Top Header ────────────────────────────────────────── */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('announcements_title')}</Text>
          <Text style={styles.headerSubtitle}>
            {organization?.name ?? 'Church Management'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.createBtnHeader}
          onPress={() => router.push('/(admin)/announcements/create')}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={20} color="#FFF" />
          <Text style={styles.createBtnHeaderLabel}>{t('create')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {/* Banner Action Card */}
        <View style={styles.createBanner}>
          <View style={styles.createBannerIcon}>
            <Ionicons name="megaphone" size={26} color={themeColor(ACCENT)} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.createBannerTitle}>Church Announcements</Text>
            <Text style={styles.createBannerDesc}>
              Publish announcements that automatically expire after 7 days for all church members.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.bannerAddBtn}
            onPress={() => router.push('/(admin)/announcements/create')}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle" size={18} color="#FFF" />
            <Text style={styles.bannerAddBtnText}>New</Text>
          </TouchableOpacity>
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>Loading active announcements...</Text>
          </View>
        ) : announcements.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="notifications-off-outline" size={48} color={themeColor(MUTED)} />
            </View>
            <Text style={styles.emptyTitle}>No Active Announcements</Text>
            <Text style={styles.emptySubtitle}>
              There are currently no active announcements published for your church.
            </Text>
            <TouchableOpacity
              style={styles.emptyCreateBtn}
              onPress={() => router.push('/(admin)/announcements/create')}
              activeOpacity={0.8}
            >
              <Ionicons name="add" size={18} color="#FFF" />
              <Text style={styles.emptyCreateBtnText}>Create Announcement</Text>
            </TouchableOpacity>
          </View>
        ) : (
          announcements.map((item) => {
            const isDeleting = deletingId === item.id;
            if (isMeetingInvite(item.message, item.id)) return (
              <TouchableOpacity key={item.id} style={styles.card} accessibilityRole="button"
                onPress={() => void joinMeetingNotification(item.id, item.organization_id)}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardMessage}>{language === 'hi' ? 'मीटिंग में जुड़ें' : 'Join meeting'}</Text>
              </TouchableOpacity>
            );

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={styles.activeBadge}>
                    <View style={styles.greenDot} />
                    <Text style={styles.activeBadgeText}>ACTIVE</Text>
                  </View>
                </View>

                <Text style={styles.cardMessage} numberOfLines={3}>
                  {item.message}
                </Text>

                {/* Dates row */}
                <View style={styles.metaRow}>
                  <View style={styles.metaItem}>
                    <Ionicons name="calendar-outline" size={14} color={themeColor(MUTED)} />
                    <Text style={styles.metaText}>
                      Posted: <Text style={styles.metaValue}>{formatDate(item.created_at)}</Text>
                    </Text>
                  </View>

                  <View style={styles.metaItem}>
                    <Ionicons name="time-outline" size={14} color={themeColor(AMBER)} />
                    <Text style={styles.metaText}>
                      Expires: <Text style={[styles.metaValue, { color: themeColor(AMBER) }]}>{formatDate(item.expires_at)}</Text>
                    </Text>
                  </View>
                </View>

                {/* Card action controls */}
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => router.push(`/(admin)/announcements/${item.id}/edit`)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="create-outline" size={16} color={themeColor(ACCENT)} />
                    <Text style={styles.editBtnText}>Edit</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => handleDelete(item)}
                    disabled={isDeleting}
                    activeOpacity={0.8}
                  >
                    {isDeleting ? (
                      <ActivityIndicator size="small" color={themeColor(DANGER)} />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={16} color={themeColor(DANGER)} />
                        <Text style={styles.deleteBtnText}>Delete</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: CARD,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: 'bold', color: TEXT },
  headerSubtitle: { fontSize: 12, color: MUTED, marginTop: 1 },
  createBtnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 4,
  },
  createBtnHeaderLabel: { color: '#FFF', fontSize: 13, fontWeight: 'bold' },
  content: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 30 },
  createBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
  },
  createBannerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createBannerTitle: { fontSize: 15, fontWeight: 'bold', color: TEXT },
  createBannerDesc: { fontSize: 12, color: MUTED, marginTop: 2, lineHeight: 17 },
  bannerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 4,
  },
  bannerAddBtnText: { color: '#FFF', fontSize: 13, fontWeight: 'bold' },
  loadingBox: { paddingVertical: 40, alignItems: 'center' },
  loadingText: { color: MUTED, marginTop: 12, fontSize: 14 },
  emptyState: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 20,
  },
  emptyIconBox: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(138, 155, 196, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT, marginBottom: 6 },
  emptySubtitle: {
    fontSize: 14,
    color: MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    gap: 6,
  },
  emptyCreateBtnText: { color: '#FFF', fontSize: 14, fontWeight: 'bold' },
  card: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 10,
  },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: 'bold', color: TEXT },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 5,
  },
  greenDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  activeBadgeText: { color: '#10B981', fontSize: 10, fontWeight: 'bold' },
  cardMessage: { fontSize: 14, color: MUTED, lineHeight: 20, marginBottom: 14 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginBottom: 14,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12, color: MUTED },
  metaValue: { fontWeight: '600', color: TEXT },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT_BG,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 6,
  },
  editBtnText: { color: ACCENT, fontSize: 13, fontWeight: '600' },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DANGER_BG,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 6,
  },
  deleteBtnText: { color: DANGER, fontSize: 13, fontWeight: '600' },
});
