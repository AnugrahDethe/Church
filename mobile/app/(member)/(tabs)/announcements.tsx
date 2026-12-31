import { useTheme } from '../../../store/theme.store';
﻿import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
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

const BG = '#0D1521';
const CARD = '#131D2E';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2B40';
const AMBER = '#F59E0B';

export default function MemberAnnouncementsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();
  const { t, language } = useLanguageStore();

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);

  const loadAnnouncements = useCallback(async () => {
    if (!orgId) return;
    try {
      const data = await announcementService.getAnnouncements(orgId);
      setAnnouncements(data);
    } catch (err: any) {
      console.warn('Failed to load announcements for member:', err);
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

  const formatDate = (isoStr?: string) => {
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
      {/* Top Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('announcements_title')}</Text>
          <Text style={styles.headerSubtitle}>
            {organization?.name ?? 'Church Updates'}
          </Text>
        </View>
        <View style={styles.bellIconBox}>
          <Ionicons name="megaphone" size={18} color={themeColor(ACCENT)} />
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {loading && !refreshing ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>{t('loading')}</Text>
          </View>
        ) : announcements.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="notifications-off-outline" size={48} color={themeColor(MUTED)} />
            </View>
            <Text style={styles.emptyTitle}>{t('no_announcements')}</Text>
            <Text style={styles.emptySubtitle}>
              {language === 'hi' ? 'वर्तमान में कोई सक्रिय घोषणा नहीं है।' : 'There are no active church announcements at this time.'}
            </Text>
          </View>
        ) : (
          announcements.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.card}
              onPress={() => isMeetingInvite(item.message, item.id)
                ? void joinMeetingNotification(item.id, item.organization_id)
                : setSelectedAnnouncement(item)}
              activeOpacity={0.85}
            >
              <View style={styles.cardHeader}>
                <View style={styles.iconCircle}>
                  <Ionicons name="megaphone-outline" size={18} color={themeColor(ACCENT)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.cardDate}>Posted: {formatDate(item.created_at)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
              </View>

              {!isMeetingInvite(item.message, item.id) &&
                <Text style={styles.cardMessagePreview} numberOfLines={3}>{item.message}</Text>}

              <View style={styles.cardFooter}>
                <Text style={styles.readMoreText}>{isMeetingInvite(item.message, item.id)
                  ? (language === 'hi' ? 'मीटिंग में जुड़ें' : 'Join meeting') : 'Tap to read full announcement'}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {/* Full Announcement Detail Modal (Read-Only) */}
      <Modal
        visible={selectedAnnouncement !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedAnnouncement(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setSelectedAnnouncement(null)}
            >
              <Ionicons name="close" size={22} color={themeColor(TEXT)} />
            </TouchableOpacity>

            <View style={styles.modalHeaderRow}>
              <View style={styles.modalIconBox}>
                <Ionicons name="megaphone" size={24} color={themeColor(ACCENT)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{selectedAnnouncement?.title}</Text>
              </View>
            </View>

            {/* Date Details */}
            <View style={styles.modalMetaRow}>
              <View style={styles.metaBadge}>
                <Ionicons name="calendar-outline" size={13} color={themeColor(MUTED)} />
                <Text style={styles.metaBadgeText}>
                  {language === 'hi' ? 'दिनांक: ' : 'Posted: '}<Text style={styles.metaValue}>{formatDate(selectedAnnouncement?.created_at)}</Text>
                </Text>
              </View>

              <View style={styles.metaBadge}>
                <Ionicons name="time-outline" size={13} color={themeColor(AMBER)} />
                <Text style={styles.metaBadgeText}>
                  {language === 'hi' ? 'समाप्ति: ' : 'Expires: '}<Text style={[styles.metaValue, { color: themeColor(AMBER) }]}>{formatDate(selectedAnnouncement?.expires_at)}</Text>
                </Text>
              </View>
            </View>

            {/* Message Body */}
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={true}>
              <Text style={styles.modalMessageText}>{selectedAnnouncement?.message}</Text>
            </ScrollView>

            {/* Dismiss Button */}
            <TouchableOpacity
              style={styles.modalDismissBtn}
              onPress={() => setSelectedAnnouncement(null)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalDismissBtnText}>{t('close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  bellIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 30 },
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
  },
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
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: TEXT },
  cardDate: { fontSize: 11, color: MUTED, marginTop: 2 },
  cardMessagePreview: {
    fontSize: 14,
    color: MUTED,
    lineHeight: 20,
    marginBottom: 10,
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 8,
    alignItems: 'flex-end',
  },
  readMoreText: {
    fontSize: 12,
    color: ACCENT,
    fontWeight: '600',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
    paddingRight: 30,
  },
  modalIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT },
  modalMetaRow: {
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(138, 155, 196, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 6,
  },
  metaBadgeText: { fontSize: 12, color: MUTED },
  metaValue: { fontWeight: 'bold', color: TEXT },
  modalScroll: { maxHeight: 300, marginBottom: 16 },
  modalMessageText: { fontSize: 15, color: TEXT, lineHeight: 24 },
  modalDismissBtn: {
    backgroundColor: ACCENT,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalDismissBtnText: { color: '#FFF', fontSize: 15, fontWeight: 'bold' },
});
