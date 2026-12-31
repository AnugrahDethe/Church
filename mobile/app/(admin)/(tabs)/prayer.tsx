import { useTheme } from '../../../store/theme.store';
import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '../../../hooks/useAuth';
import { useOrganization } from '../../../hooks/useOrganization';
import { useSidebarStore } from '../../../store/sidebar.store';
import { useLanguageStore } from '../../../store/language.store';
import {
  prayerService,
  PrayerRequest,
  PrayerStatus,
} from '../../../services/prayer.service';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#2ECC71';
const RED = '#FF6B6B';

export default function AdminPrayerScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { profile } = useAuth();
  const { organization, orgId } = useOrganization();
  const { openAdminSidebar } = useSidebarStore();
  const { t, language } = useLanguageStore();
  const [requests, setRequests] = useState<PrayerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ANSWERED' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected item modal state
  const [selectedRequest, setSelectedRequest] = useState<PrayerRequest | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  
  // Delete confirmation modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Add Prayer Request Modal State for Admin
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createRequest, setCreateRequest] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchRequests = useCallback(async () => {
    if (!orgId) {
      setRequests([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await prayerService.getPrayerRequests(orgId);
      setRequests(data);
    } catch (err: any) {
      console.warn('Error fetching admin prayer requests:', err);
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchRequests();
    setRefreshing(false);
  };

  const handleCreateSubmit = async () => {
    const titleTrim = createTitle.trim();
    const reqTrim = createRequest.trim();

    if (!titleTrim) {
      Alert.alert('Required', 'Please enter a title for the prayer request');
      return;
    }
    if (!reqTrim) {
      Alert.alert('Required', 'Please enter prayer request details');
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

      Alert.alert('Success', 'Prayer request added successfully.');
      fetchRequests();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit prayer request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkAnswered = async (req: PrayerRequest) => {
    try {
      setActionLoading(true);
      const updated = await prayerService.markAsAnswered(req.id, orgId || undefined);
      setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (selectedRequest?.id === updated.id) {
        setSelectedRequest(updated);
      }
      Alert.alert('Success', 'Prayer request marked as answered.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to update prayer request');
    } finally {
      setActionLoading(false);
    }
  };

  const handleArchive = async (req: PrayerRequest) => {
    try {
      setActionLoading(true);
      const updated = await prayerService.updatePrayerRequest(req.id, { status: 'ARCHIVED' }, orgId || undefined);
      setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (selectedRequest?.id === updated.id) {
        setSelectedRequest(updated);
      }
      Alert.alert('Success', 'Prayer request archived.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to archive prayer request');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDelete = (id: string) => {
    setDeletingId(id);
    setShowDeleteModal(true);
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      setActionLoading(true);
      await prayerService.deletePrayerRequest(deletingId, orgId || undefined);
      setRequests((prev) => prev.filter((item) => item.id !== deletingId));
      if (selectedRequest?.id === deletingId) {
        setShowDetailModal(false);
        setSelectedRequest(null);
      }
      setShowDeleteModal(false);
      setDeletingId(null);
      Alert.alert('Success', 'Prayer request deleted.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to delete prayer request');
    } finally {
      setActionLoading(false);
    }
  };

  // Filter requests by status & search
  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'ALL' && r.status !== statusFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = r.title.toLowerCase().includes(q);
      const matchText = r.request.toLowerCase().includes(q);
      const matchUser = r.creator?.full_name?.toLowerCase().includes(q) || false;
      return matchTitle || matchText || matchUser;
    }
    return true;
  });

  const getStatusBadge = (status: PrayerStatus) => {
    switch (status) {
      case 'ANSWERED':
        return { label: 'Answered', bg: '#2ECC7122', color: themeColor(GREEN), icon: 'checkmark-circle' };
      case 'ARCHIVED':
        return { label: 'Archived', bg: '#8A9BC422', color: themeColor(MUTED), icon: 'archive' };
      default:
        return { label: 'Active', bg: '#7B5CF622', color: themeColor(ACCENT), icon: 'flame' };
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const initial = (profile?.full_name?.charAt(0) ?? 'A').toUpperCase();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.churchIcon}>
            <MaterialCommunityIcons name="hands-pray" size={20} color={themeColor(ACCENT)} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{t('prayer_title')}</Text>
            <Text style={styles.headerSub} numberOfLines={2}>{organization?.name ?? 'Admin Portal'}</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TouchableOpacity
            style={styles.addBtnHeader}
            onPress={() => setShowCreateModal(true)}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={18} color="#FFF" />
            <Text style={styles.addBtnHeaderText}>{t('add')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.avatar} onPress={() => openAdminSidebar()}>
            <Text style={styles.avatarText}>{initial}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Container */}
      <View style={styles.container}>
        {/* Search Bar */}
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('search_prayer_requests')}
            placeholderTextColor={themeColor(MUTED)}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Status Filter Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, statusFilter === 'ACTIVE' && styles.activeTab]}
            onPress={() => setStatusFilter('ACTIVE')}
          >
            <Text style={[styles.tabText, statusFilter === 'ACTIVE' && styles.activeTabText]}>
              {t('status_active')} ({requests.filter((r) => r.status === 'ACTIVE').length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, statusFilter === 'ANSWERED' && styles.activeTab]}
            onPress={() => setStatusFilter('ANSWERED')}
          >
            <Text style={[styles.tabText, statusFilter === 'ANSWERED' && styles.activeTabText]}>
              {t('status_answered')} ({requests.filter((r) => r.status === 'ANSWERED').length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, statusFilter === 'ARCHIVED' && styles.activeTab]}
            onPress={() => setStatusFilter('ARCHIVED')}
          >
            <Text style={[styles.tabText, statusFilter === 'ARCHIVED' && styles.activeTabText]}>
              {t('status_archived')} ({requests.filter((r) => r.status === 'ARCHIVED').length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, statusFilter === 'ALL' && styles.activeTab]}
            onPress={() => setStatusFilter('ALL')}
          >
            <Text style={[styles.tabText, statusFilter === 'ALL' && styles.activeTabText]}>
              {t('all')} ({requests.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Requests List */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>{t('loading_prayer_requests')}</Text>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
            }
          >
            {filteredRequests.length === 0 ? (
              <View style={styles.emptyContainer}>
                <MaterialCommunityIcons name="hands-pray" size={48} color={themeColor(MUTED)} />
                <Text style={styles.emptyTitle}>{t('no_prayer_requests')}</Text>
                <Text style={styles.emptyText}>
                  {searchQuery
                    ? t('no_prayer_search_match')
                    : t('no_prayer_status_empty')}
                </Text>
                <TouchableOpacity
                  style={[styles.smallBtn, { backgroundColor: themeColor(ACCENT, 'backgroundColor'), marginTop: 16, paddingHorizontal: 16, paddingVertical: 10 }]}
                  onPress={() => setShowCreateModal(true)}
                >
                  <Ionicons name="add" size={18} color="#FFF" />
                  <Text style={[styles.smallBtnText, { color: '#FFF', fontSize: 14 }]}>{t('add_prayer_request')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredRequests.map((req) => {
                const st = getStatusBadge(req.status);
                return (
                  <TouchableOpacity
                    key={req.id}
                    style={styles.card}
                    activeOpacity={0.8}
                    onPress={() => {
                      setSelectedRequest(req);
                      setShowDetailModal(true);
                    }}
                  >
                    {/* Header Row */}
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {req.title}
                        </Text>
                        <Text style={styles.cardAuthor}>
                          By {req.creator?.full_name || 'Member'} • {formatDate(req.created_at)}
                        </Text>
                      </View>
                      <View style={[styles.statusBadge, { backgroundColor: themeColor(st.bg, 'backgroundColor') }]}>
                        <Text style={[styles.statusBadgeText, { color: themeColor(st.color) }]}>
                          {st.label}
                        </Text>
                      </View>
                    </View>

                    {/* Preview Content */}
                    <Text style={styles.cardPreview} numberOfLines={2}>
                      {req.request}
                    </Text>

                    {/* Footer Row */}
                    <View style={styles.cardFooter}>
                      <Text style={styles.cardAuthor}>
                        {formatDate(req.created_at)}
                      </Text>

                      {/* Quick Action Buttons */}
                      <View style={styles.cardActions}>
                        {req.status === 'ACTIVE' && (
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: themeColor(GREEN + '22', 'backgroundColor') }]}
                            onPress={() => handleMarkAnswered(req)}
                          >
                            <Ionicons name="checkmark" size={14} color={themeColor(GREEN)} />
                            <Text style={[styles.smallBtnText, { color: themeColor(GREEN) }]}>Answered</Text>
                          </TouchableOpacity>
                        )}
                        {req.status !== 'ARCHIVED' && (
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: themeColor(BORDER, 'backgroundColor') }]}
                            onPress={() => handleArchive(req)}
                          >
                            <Ionicons name="archive-outline" size={14} color={themeColor(MUTED)} />
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: themeColor(RED + '22', 'backgroundColor') }]}
                          onPress={() => confirmDelete(req.id)}
                        >
                          <Ionicons name="trash-outline" size={14} color={themeColor(RED)} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}
      </View>

      {/* Create Prayer Request Modal for Admin */}
      <Modal visible={showCreateModal} onRequestClose={() => setShowCreateModal(false)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.createModalContent}>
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
              <Text style={styles.label}>{t('name_label')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('prayer_title_placeholder')}
                placeholderTextColor={themeColor(MUTED)}
                value={createTitle}
                onChangeText={setCreateTitle}
                maxLength={200}
              />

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

      {/* Detail Modal */}
      <Modal visible={showDetailModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.detailContainer}>
            <View style={styles.detailHeader}>
              <Text style={styles.detailTitle} numberOfLines={2}>
                {selectedRequest?.title}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setShowDetailModal(false);
                  setSelectedRequest(null);
                }}
              >
                <Ionicons name="close" size={24} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            {selectedRequest && (
              <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                {/* Meta info badges */}
                <View style={styles.detailMetaRow}>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: themeColor(getStatusBadge(selectedRequest.status).bg, 'backgroundColor') },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        { color: themeColor(getStatusBadge(selectedRequest.status).color) },
                      ]}
                    >
                      {getStatusBadge(selectedRequest.status).label}
                    </Text>
                  </View>
                </View>

                {/* Author Info */}
                <View style={styles.authorBox}>
                  <Ionicons name="person-circle-outline" size={32} color={themeColor(ACCENT)} />
                  <View style={{ marginLeft: 10 }}>
                    <Text style={styles.authorName}>
                      {selectedRequest.creator?.full_name || 'Church Member'}
                    </Text>
                    <Text style={styles.authorDate}>
                      Submitted on {formatDate(selectedRequest.created_at)}
                    </Text>
                  </View>
                </View>

                {/* Answered Details */}
                {selectedRequest.status === 'ANSWERED' && (
                  <View style={styles.answeredBox}>
                    <Ionicons name="checkmark-circle" size={20} color={themeColor(GREEN)} />
                    <View style={{ marginLeft: 8 }}>
                      <Text style={styles.answeredTitle}>Answered Prayer</Text>
                      <Text style={styles.answeredSub}>
                        Answered on {formatDate(selectedRequest.answered_at || selectedRequest.updated_at)}
                        {selectedRequest.answerer?.full_name
                          ? ` by ${selectedRequest.answerer.full_name}`
                          : ''}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Full Request Text */}
                <Text style={styles.detailSectionLabel}>Prayer Request Detail</Text>
                <Text style={styles.detailText}>{selectedRequest.request}</Text>

                {/* Action Buttons */}
                <View style={styles.detailActionRow}>
                  {selectedRequest.status === 'ACTIVE' && (
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: themeColor(GREEN, 'backgroundColor') }]}
                      disabled={actionLoading}
                      onPress={() => handleMarkAnswered(selectedRequest)}
                    >
                      <Ionicons name="checkmark-circle-outline" size={18} color="#FFF" />
                      <Text style={styles.actionBtnText}>Mark as Answered</Text>
                    </TouchableOpacity>
                  )}

                  {selectedRequest.status !== 'ARCHIVED' && (
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: themeColor(CARD, 'backgroundColor'), borderColor: themeColor(BORDER, 'borderColor'), borderWidth: 1 }]}
                      disabled={actionLoading}
                      onPress={() => handleArchive(selectedRequest)}
                    >
                      <Ionicons name="archive-outline" size={18} color={themeColor(MUTED)} />
                      <Text style={[styles.actionBtnText, { color: themeColor(TEXT) }]}>Archive</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: themeColor(RED + '22', 'backgroundColor'), borderColor: themeColor(RED + '44', 'borderColor'), borderWidth: 1 }]}
                    disabled={actionLoading}
                    onPress={() => confirmDelete(selectedRequest.id)}
                  >
                    <Ionicons name="trash-outline" size={18} color={themeColor(RED)} />
                    <Text style={[styles.actionBtnText, { color: themeColor(RED) }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal visible={showDeleteModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.confirmBox}>
            <Ionicons name="warning-outline" size={40} color={themeColor(RED)} style={{ alignSelf: 'center', marginBottom: 12 }} />
            <Text style={styles.confirmTitle}>Delete Prayer Request?</Text>
            <Text style={styles.confirmText}>
              Are you sure you want to delete this prayer request? This action cannot be undone.
            </Text>
            <View style={styles.confirmBtnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                disabled={actionLoading}
                onPress={() => {
                  setShowDeleteModal(false);
                  setDeletingId(null);
                }}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                disabled={actionLoading}
                onPress={handleDelete}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.deleteBtnText}>Delete</Text>
                )}
              </TouchableOpacity>
            </View>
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerLeft: {
    flex: 1,
    marginRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: CARD,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  churchIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: ACCENT + '22',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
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
  addBtnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addBtnHeaderText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    color: TEXT,
    fontSize: 14,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: CARD,
    borderRadius: 10,
    padding: 3,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 7,
  },
  activeTab: {
    backgroundColor: ACCENT,
  },
  tabText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '600',
  },
  activeTabText: {
    color: '#FFF',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: MUTED,
    fontSize: 14,
    marginTop: 10,
  },
  listContent: {
    paddingBottom: 24,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
  },
  emptyText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 32,
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  cardTitle: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '700',
  },
  cardAuthor: {
    color: MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardPreview: {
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
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    gap: 4,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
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
  detailContainer: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: BG,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '80%',
    padding: 20,
    borderTopWidth: 1,
    borderColor: BORDER,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  detailTitle: {
    flex: 1,
    color: TEXT,
    fontSize: 20,
    fontWeight: '700',
    marginRight: 12,
  },
  detailMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  authorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  authorName: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '600',
  },
  authorDate: {
    color: MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  answeredBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GREEN + '15',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: GREEN + '44',
  },
  answeredTitle: {
    color: GREEN,
    fontSize: 14,
    fontWeight: '700',
  },
  answeredSub: {
    color: TEXT + 'BB',
    fontSize: 12,
    marginTop: 2,
  },
  detailSectionLabel: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  detailText: {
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
  detailActionRow: {
    gap: 10,
    marginBottom: 20,
  },
  actionBtn: {
    flexDirection: 'row',
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  actionBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '600',
  },
  confirmBox: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 24,
    marginHorizontal: 24,
    alignSelf: 'center',
    width: '85%',
    borderWidth: 1,
    borderColor: BORDER,
  },
  confirmTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  confirmText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    backgroundColor: BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '600',
  },
  deleteBtn: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    backgroundColor: RED,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
