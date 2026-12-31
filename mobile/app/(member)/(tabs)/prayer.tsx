import { useTheme } from '../../../store/theme.store';
﻿import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { prayerService, PrayerRequest } from '../../../services/prayer.service';
import { useOrganization } from '../../../hooks/useOrganization';
import { useAuth } from '../../../hooks/useAuth';
import { useSidebarStore } from '../../../store/sidebar.store';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D1521';
const CARD = '#131D2E';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2B40';
const GREEN = '#10B981';
const GREEN_BG = 'rgba(16, 185, 129, 0.14)';

export default function MemberPrayerScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();
  const { profile } = useAuth();
  const { t, language } = useLanguageStore();

  const [requests, setRequests] = useState<PrayerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Detail Modal
  const [selectedRequest, setSelectedRequest] = useState<PrayerRequest | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createRequest, setCreateRequest] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPrayerRequests = useCallback(async () => {
    if (!orgId) {
      setRequests([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      setLoading(true);
      const data = await prayerService.getPrayerRequests(orgId, {
        visibility: 'CHURCH',
      });
      setRequests(data);
    } catch (err: any) {
      console.warn('Failed to load prayer requests:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId]);

  useFocusEffect(
    useCallback(() => {
      loadPrayerRequests();
    }, [loadPrayerRequests])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadPrayerRequests();
  };

  const handleCreateSubmit = async () => {
    const titleTrim = createTitle.trim();
    const reqTrim = createRequest.trim();

    if (!titleTrim) {
      Alert.alert('Required', 'Please enter a title for your prayer request');
      return;
    }
    if (!reqTrim) {
      Alert.alert('Required', 'Please enter your prayer request details');
      return;
    }

    try {
      setSubmitting(true);
      await prayerService.createPrayerRequest(orgId || undefined, {
        title: titleTrim,
        request: reqTrim,
        visibility: 'CHURCH',
      });

      setShowCreateModal(false);
      setCreateTitle('');
      setCreateRequest('');

      Alert.alert('Submitted', 'Prayer request added successfully.');
      loadPrayerRequests();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit prayer request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkAsAnswered = async (id: string) => {
    try {
      setActionLoading(true);
      const updated = await prayerService.markAsAnswered(id, orgId || undefined);
      setSelectedRequest(updated);
      setRequests((prev) => prev.map((item) => (item.id === id ? updated : item)));
      Alert.alert('Praise God!', 'Prayer request marked as answered.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not update prayer request');
    } finally {
      setActionLoading(false);
    }
  };

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoStr;
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('prayer_title')}</Text>
          <Text style={styles.headerSub} numberOfLines={2}>
            {organization?.name ? `${organization.name}` : 'Church Wall'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setShowCreateModal(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={18} color="#FFF" />
          <Text style={styles.addBtnText}>{t('add')}</Text>
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {loading ? (
          <View style={styles.centerLoading}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>{t('loading')}</Text>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.listContainer}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
            }
          >
            {requests.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                  <MaterialCommunityIcons name="hands-pray" size={44} color={themeColor(ACCENT)} />
                </View>
                <Text style={styles.emptyTitle}>{t('no_prayers_yet')}</Text>
                <Text style={styles.emptyText}>
                  {t('prayer_details_input')}
                </Text>
                <TouchableOpacity
                  style={styles.emptyAddBtn}
                  onPress={() => setShowCreateModal(true)}
                >
                  <Ionicons name="add-circle-outline" size={18} color="#FFF" style={{ marginRight: 6 }} />
                  <Text style={styles.emptyAddBtnText}>{t('new_prayer_request')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              requests.map((item) => {
                const isOwner = profile?.id === item.user_id;
                const isAnswered = item.status === 'ANSWERED';

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.card}
                    activeOpacity={0.85}
                    onPress={() => setSelectedRequest(item)}
                  >
                    {/* Top Meta Row */}
                    <View style={styles.cardHeader}>
                      <View style={styles.creatorRow}>
                        <Ionicons name="person-circle-outline" size={20} color={themeColor(ACCENT)} />
                        <Text style={styles.creatorName} numberOfLines={1}>
                          {item.creator?.full_name || (isOwner ? 'You' : 'Church Member')}
                        </Text>
                      </View>

                      {isAnswered ? (
                        <View style={[styles.statusBadge, { backgroundColor: themeColor(GREEN_BG, 'backgroundColor') }]}>
                          <Ionicons name="checkmark-circle" size={12} color={themeColor(GREEN)} />
                          <Text style={[styles.statusText, { color: themeColor(GREEN) }]}>Answered</Text>
                        </View>
                      ) : (
                        <View style={[styles.statusBadge, { backgroundColor: themeColor(ACCENT_BG, 'backgroundColor') }]}>
                          <Ionicons name="flame-outline" size={12} color={themeColor(ACCENT)} />
                          <Text style={[styles.statusText, { color: themeColor(ACCENT) }]}>Active</Text>
                        </View>
                      )}
                    </View>

                    {/* Title */}
                    <Text style={styles.cardTitle}>{item.title}</Text>

                    {/* Request Preview */}
                    <Text style={styles.cardRequest} numberOfLines={3}>
                      {item.request}
                    </Text>

                    {/* Footer */}
                    <View style={styles.cardFooter}>
                      <Text style={styles.dateText}>{formatDate(item.created_at)}</Text>
                      {isOwner && !isAnswered && (
                        <TouchableOpacity
                          style={styles.cardAnswerBtn}
                          onPress={() => handleMarkAsAnswered(item.id)}
                        >
                          <Ionicons name="checkmark" size={14} color={themeColor(GREEN)} />
                          <Text style={styles.cardAnswerBtnText}>Mark Answered</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}
      </View>

      {/* Create Prayer Request Modal */}
      <Modal visible={showCreateModal} onRequestClose={() => setShowCreateModal(false)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.createModalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                <MaterialCommunityIcons name="hands-pray" size={22} color={themeColor(ACCENT)} style={{ marginRight: 8 }} />
                <Text style={styles.modalTitle}>{t('add_prayer_request')}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={24} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {/* Name Input */}
              <Text style={styles.label}>{t('name_label')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('prayer_title_placeholder')}
                placeholderTextColor={themeColor(MUTED)}
                value={createTitle}
                onChangeText={setCreateTitle}
                maxLength={200}
              />

              {/* Request Textarea */}
              <Text style={styles.label}>{t('prayer_details_label')}</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder={t('prayer_details_placeholder')}
                placeholderTextColor={themeColor(MUTED)}
                value={createRequest}
                onChangeText={setCreateRequest}
                multiline
                numberOfLines={5}
                textAlignVertical="top"
              />

              <Text style={styles.noteText}>
                {t('prayer_share_note')}
              </Text>

              {/* Submit Button */}
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleCreateSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <>
                    <Ionicons name="send-outline" size={18} color="#FFF" style={{ marginRight: 6 }} />
                    <Text style={styles.submitBtnText}>{t('submit_prayer_request')}</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Request Detail Modal */}
      <Modal visible={selectedRequest !== null} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.detailModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedRequest?.title}
              </Text>
              <TouchableOpacity onPress={() => setSelectedRequest(null)}>
                <Ionicons name="close" size={24} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            {selectedRequest && (
              <ScrollView style={{ flex: 1 }}>
                <View style={styles.detailMetaRow}>
                  <Text style={styles.detailAuthor}>
                    {t('by_author')} {selectedRequest.creator?.full_name || t('church_member_label')}
                  </Text>
                  <Text style={styles.detailDate}>{formatDate(selectedRequest.created_at)}</Text>
                </View>

                {selectedRequest.status === 'ANSWERED' && (
                  <View style={styles.answeredBanner}>
                    <Ionicons name="checkmark-circle" size={18} color={themeColor(GREEN)} />
                    <Text style={styles.answeredBannerText}>
                      {t('answered_on')} {formatDate(selectedRequest.answered_at || selectedRequest.updated_at)}
                    </Text>
                  </View>
                )}

                <Text style={styles.detailBody}>{selectedRequest.request}</Text>

                {profile?.id === selectedRequest.user_id && selectedRequest.status !== 'ANSWERED' && (
                  <TouchableOpacity
                    style={styles.detailAnswerBtn}
                    onPress={() => handleMarkAsAnswered(selectedRequest.id)}
                    disabled={actionLoading}
                  >
                    {actionLoading ? (
                      <ActivityIndicator color="#FFF" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle-outline" size={18} color="#FFF" style={{ marginRight: 6 }} />
                        <Text style={styles.detailAnswerBtnText}>{t('mark_as_answered')}</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    color: MUTED,
    fontSize: 12,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
  content: {
    flex: 1,
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: MUTED,
    fontSize: 14,
    marginTop: 10,
  },
  listContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
    marginBottom: 20,
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyAddBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  creatorName: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 4,
  },
  cardTitle: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  cardRequest: {
    color: TEXT + 'DD',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 10,
  },
  dateText: {
    color: MUTED,
    fontSize: 12,
  },
  cardAnswerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GREEN_BG,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  cardAnswerBtnText: {
    color: GREEN,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  createModalContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: BG,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    height: '90%',
    maxHeight: 720,
    borderTopWidth: 1,
    borderColor: BORDER,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  modalTitle: {
    flexShrink: 1,
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
  },
  label: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: CARD,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: TEXT,
    fontSize: 15,
    borderWidth: 1,
    borderColor: BORDER,
  },
  textArea: {
    height: 110,
  },
  noteText: {
    color: MUTED,
    fontSize: 12,
    marginTop: 10,
    marginBottom: 20,
  },
  submitBtn: {
    backgroundColor: ACCENT,
    minHeight: 48,
    paddingVertical: 10,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  submitBtnText: {
    flexShrink: 1,
    textAlign: 'center',
    color: '#FFF',
    fontSize: 15,
    fontWeight: '600',
  },
  detailModalContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: BG,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
    borderTopWidth: 1,
    borderColor: BORDER,
  },
  detailMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  detailAuthor: {
    color: ACCENT,
    fontSize: 14,
    fontWeight: '600',
  },
  detailDate: {
    color: MUTED,
    fontSize: 12,
  },
  answeredBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GREEN_BG,
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
  },
  answeredBannerText: {
    color: GREEN,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  detailBody: {
    color: TEXT,
    fontSize: 15,
    lineHeight: 22,
    backgroundColor: CARD,
    padding: 16,
    borderRadius: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: BORDER,
  },
  detailAnswerBtn: {
    backgroundColor: GREEN,
    height: 46,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  detailAnswerBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
