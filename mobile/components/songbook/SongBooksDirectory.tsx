import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { useOrganization } from '../../hooks/useOrganization';
import {
  isLegacyHindiImport,
  SongbookService,
  SongbookSummary,
} from '../../services/songbook.service';
import { BUILTIN_SONGBOOK_META, HINDI_SONGBOOK_META, useSongbookStore } from '../../store/songbook.store';

interface SongBooksDirectoryProps {
  isAdmin?: boolean;
  onSelectBook: (book: { id: string; title: string; subtitle: string }) => void;
}

const LANGUAGES = ['Hindi', 'Marathi', 'English', 'Other'] as const;

const COVER_IMAGES: Record<string, any> = {
  [BUILTIN_SONGBOOK_META.id]: require('../../assets/images/sionachi_gite_cover.png'),
  [HINDI_SONGBOOK_META.id]: require('../../assets/images/zion_ke_geet_cover.png'),
};

export default function SongBooksDirectory({
  isAdmin = false,
  onSelectBook,
}: SongBooksDirectoryProps) {
  const insets = useSafeAreaInsets();
  const { orgId } = useOrganization();
  const {
    customBooks,
    setCustomBooks,
    activeJob,
    setActiveJob,
    startPollingImportJob,
  } = useSongbookStore();
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Upload modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [language, setLanguage] = useState<string>('Hindi');
  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    size?: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);

  // Simple pulse & progress animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  const isJobRunning =
    activeJob?.status === 'uploading' || activeJob?.status === 'processing';

  useEffect(() => {
    if (!isJobRunning) {
      pulseAnim.setValue(1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isJobRunning, pulseAnim]);

  useEffect(() => {
    let target = 0;
    if (activeJob?.status === 'uploading') {
      target = Math.max(5, Math.min(100, activeJob.uploadProgress ?? 10)) / 100;
    } else if (activeJob?.status === 'processing') {
      if (activeJob.totalPages > 0) {
        target = Math.max(0.08, activeJob.processedPages / activeJob.totalPages);
      } else {
        target = 0.2;
      }
    } else if (activeJob?.status === 'completed') {
      target = 1;
    }

    Animated.timing(progressAnim, {
      toValue: target,
      duration: 350,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [activeJob, progressAnim]);

  const fetchCustomBooks = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    try {
      const books = await SongbookService.listCustomSongbooks(orgId);
      setCustomBooks(books);

      if (isAdmin) {
        const jobs = await SongbookService.listImportJobs(orgId).catch(() => []);
        const runningServerJob = jobs.find((j) => j.status === 'processing');
        if (runningServerJob && activeJob?.jobId !== runningServerJob.jobId) {
          startPollingImportJob(orgId, runningServerJob);
        }
      }
    } catch (err) {
      console.warn('[SongBooksDirectory] Failed to load custom songbooks:', err);
    } finally {
      setLoading(false);
    }
  }, [orgId, isAdmin, setCustomBooks, activeJob?.jobId, startPollingImportJob]);

  useFocusEffect(
    useCallback(() => {
      fetchCustomBooks();
    }, [fetchCustomBooks])
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchCustomBooks();
    setRefreshing(false);
  }, [fetchCustomBooks]);

  const resetModal = () => {
    setTitle('');
    setSubtitle('');
    setLanguage('Hindi');
    setPickedFile(null);
    setUploadPercent(0);
  };

  const handlePickPdf = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }
      const asset = res.assets[0];
      setPickedFile({
        uri: asset.uri,
        name: asset.name || 'songbook.pdf',
        size: asset.size,
      });
      if (!title.trim() && asset.name) {
        setTitle(asset.name.replace(/\.pdf$/i, ''));
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not pick PDF file');
    }
  };

  const handleUpload = async () => {
    if (!orgId) {
      Alert.alert('Error', 'No active church organization selected.');
      return;
    }
    if (!title.trim()) {
      Alert.alert('Missing Title', 'Please enter a songbook title.');
      return;
    }
    if (!pickedFile) {
      Alert.alert('Missing PDF', 'Please select a PDF file to upload.');
      return;
    }

    const bookTitle = title.trim();
    setUploading(true);
    setUploadPercent(0);
    setActiveJob({
      jobId: 'local-upload',
      organization_id: orgId,
      title: bookTitle,
      status: 'uploading',
      uploadProgress: 0,
      processedPages: 0,
      totalPages: 0,
    });

    try {
      const job = await SongbookService.uploadSongbookPdf(
        orgId,
        {
          title: bookTitle,
          subtitle: subtitle.trim() || undefined,
          language,
          fileUri: pickedFile.uri,
          filename: pickedFile.name,
        },
        (percent) => {
          setUploadPercent(percent);
          setActiveJob({
            jobId: 'local-upload',
            organization_id: orgId,
            title: bookTitle,
            status: 'uploading',
            uploadProgress: percent,
            processedPages: 0,
            totalPages: 0,
          });
        }
      );

      // Hand off to background poller and close modal so admin can keep using the app
      setUploading(false);
      setModalVisible(false);
      resetModal();
      startPollingImportJob(orgId, job);
    } catch (err: any) {
      setUploading(false);
      setActiveJob(null);
      Alert.alert('Upload Failed', err?.message || 'Could not upload this PDF file.');
    }
  };

  const handleDeleteBook = (book: SongbookSummary) => {
    if (!orgId) return;
    Alert.alert(
      'Delete Songbook',
      `Are you sure you want to delete "${book.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await SongbookService.deleteSongbook(orgId, book.id);
              setCustomBooks(customBooks.filter((b) => b.id !== book.id));
            } catch (err: any) {
              Alert.alert('Delete Failed', err?.message || 'Could not delete songbook.');
            }
          },
        },
      ]
    );
  };

  const renderJobBanner = () => {
    if (!activeJob) return null;

    const isCompleted = activeJob.status === 'completed';
    const isFailed = activeJob.status === 'failed';

    let statusLabel = 'Uploading PDF...';
    if (activeJob.status === 'uploading') {
      statusLabel = `Uploading PDF (${activeJob.uploadProgress ?? 0}%) • May take a moment`;
    } else if (activeJob.status === 'processing') {
      statusLabel =
        activeJob.totalPages > 0
          ? `Reading page ${activeJob.processedPages} of ${activeJob.totalPages} • Running in background`
          : 'Reading & extracting songs • Running in background';
    } else if (isCompleted) {
      statusLabel = `Ready! ${activeJob.songbook?.song_count ?? 0} songs extracted`;
    } else if (isFailed) {
      statusLabel = activeJob.error || 'Could not extract songs from PDF';
    }

    const barWidth = progressAnim.interpolate({
      inputRange: [0, 1],
      outputRange: ['0%', '100%'],
    });

    return (
      <View
        style={[
          styles.jobBanner,
          isCompleted && styles.jobBannerSuccess,
          isFailed && styles.jobBannerError,
        ]}
      >
        <View style={styles.jobRow}>
          <Animated.View
            style={[
              styles.jobIconWrap,
              isCompleted && styles.jobIconSuccess,
              isFailed && styles.jobIconError,
              isJobRunning && { opacity: pulseAnim },
            ]}
          >
            <Ionicons
              name={
                isCompleted
                  ? 'checkmark-circle'
                  : isFailed
                    ? 'alert-circle'
                    : 'cloud-upload-outline'
              }
              size={22}
              color={isCompleted ? '#55efc4' : isFailed ? '#ff7675' : '#a29bfe'}
            />
          </Animated.View>

          <View style={styles.jobTextWrap}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {activeJob.title}
            </Text>
            <Text style={styles.jobSubtitle} numberOfLines={2}>
              {statusLabel}
            </Text>
          </View>

          {(isCompleted || isFailed) && (
            <TouchableOpacity
              onPress={() => setActiveJob(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={18} color="#9aa0a6" />
            </TouchableOpacity>
          )}
        </View>

        {!isFailed && (
          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.progressFill,
                isCompleted && styles.progressFillSuccess,
                { width: barWidth },
              ]}
            />
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Song Books</Text>
          <Text style={styles.headerSubtitle}>
            Select a hymnal or songbook to browse songs
          </Text>
        </View>
        {isAdmin && (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setModalVisible(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={18} color="#ffffff" />
            <Text style={styles.addBtnText}>Add PDF</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#a29bfe"
            colors={['#6c5ce7']}
          />
        }
      >
        {renderJobBanner()}

        <View style={styles.booksGrid}>
          {[
            { ...BUILTIN_SONGBOOK_META, language: 'Marathi', shortSub: 'मराठी • 139 Songs' },
            { ...HINDI_SONGBOOK_META, language: 'Hindi', shortSub: 'हिन्दी • 853 Songs' },
          ].map((book) => (
            <TouchableOpacity
              key={book.id}
              style={styles.bookGridItem}
              onPress={() => onSelectBook(book)}
              activeOpacity={0.85}
            >
              <View style={styles.bookCoverFrame}>
                <Image
                  source={COVER_IMAGES[book.id]}
                  style={styles.bookCoverImage}
                  resizeMode="cover"
                />
              </View>
              <Text style={styles.bookGridTitle} numberOfLines={1}>
                {book.title}
              </Text>
              <Text style={styles.bookGridSub} numberOfLines={1}>
                {book.shortSub}
              </Text>
            </TouchableOpacity>
          ))}

          {customBooks
            .filter((book) => !isLegacyHindiImport(book))
            .map((book) => (
              <TouchableOpacity
                key={book.id}
                style={styles.bookGridItem}
                onPress={() =>
                  onSelectBook({
                    id: book.id,
                    title: book.title,
                    subtitle: book.subtitle || `${book.language} (${book.song_count} Songs)`,
                  })
                }
                activeOpacity={0.85}
              >
                <View style={[styles.bookCoverFrame, styles.customCoverFrame]}>
                  <View style={styles.customCoverInner}>
                    <Ionicons name="book" size={40} color="#55efc4" />
                    <Text style={styles.customCoverTitle} numberOfLines={3}>
                      {book.title}
                    </Text>
                    <View style={styles.customCoverBadge}>
                      <Text style={styles.customCoverBadgeText}>{book.language}</Text>
                    </View>
                  </View>
                  {isAdmin && (
                    <TouchableOpacity
                      style={styles.gridDeleteBtn}
                      onPress={() => handleDeleteBook(book)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="trash-outline" size={16} color="#ff7675" />
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.bookGridTitle} numberOfLines={1}>
                  {book.title}
                </Text>
                <Text style={styles.bookGridSub} numberOfLines={1}>
                  {book.language} • {book.song_count} Songs
                </Text>
              </TouchableOpacity>
            ))}
        </View>

        {/* Loading indicator */}
        {loading && customBooks.length === 0 ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#a29bfe" />
            <Text style={styles.loadingText}>Loading church songbooks...</Text>
          </View>
        ) : null}

        {customBooks.length === 0 && !loading && isAdmin && !activeJob && (
          <View style={styles.hintCard}>
            <Ionicons name="document-text-outline" size={24} color="#a29bfe" />
            <View style={styles.hintTextWrap}>
              <Text style={styles.hintTitle}>Add More Songbooks</Text>
              <Text style={styles.hintDesc}>
                Tap "Add PDF" above to upload a songbook PDF. Songs are extracted
                automatically in the background so members can read and search them
                just like सीयोनाची गीते.
              </Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Add PDF Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!uploading) setModalVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Songbook PDF</Text>
              <TouchableOpacity
                onPress={() => {
                  if (!uploading) {
                    setModalVisible(false);
                    resetModal();
                  }
                }}
              >
                <Ionicons name="close" size={24} color="#9aa0a6" />
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>Songbook Title *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Hindi Geet Sangrah"
              placeholderTextColor="#6b7280"
              value={title}
              onChangeText={setTitle}
              editable={!uploading}
            />

            <Text style={styles.fieldLabel}>Subtitle (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Church Youth Songbook"
              placeholderTextColor="#6b7280"
              value={subtitle}
              onChangeText={setSubtitle}
              editable={!uploading}
            />

            <Text style={styles.fieldLabel}>Language</Text>
            <View style={styles.langRow}>
              {LANGUAGES.map((lang) => {
                const active = language === lang;
                return (
                  <TouchableOpacity
                    key={lang}
                    style={[styles.langPill, active && styles.langPillActive]}
                    onPress={() => setLanguage(lang)}
                    disabled={uploading}
                  >
                    <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                      {lang}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>PDF File *</Text>
            <TouchableOpacity
              style={styles.pickerBtn}
              onPress={handlePickPdf}
              disabled={uploading}
            >
              <Ionicons
                name={pickedFile ? 'document-attach' : 'cloud-upload-outline'}
                size={22}
                color="#a29bfe"
              />
              <Text style={styles.pickerBtnText} numberOfLines={1}>
                {pickedFile ? pickedFile.name : 'Choose PDF File'}
              </Text>
            </TouchableOpacity>

            {uploading && (
              <View style={styles.modalUploadNote}>
                <Text style={styles.modalUploadText}>
                  Uploading PDF ({uploadPercent}%)... Large PDFs may take a little longer
                  and will finish extracting in the background.
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.submitBtn, uploading && styles.submitBtnDisabled]}
              onPress={handleUpload}
              disabled={uploading}
            >
              {uploading ? (
                <View style={styles.uploadingRow}>
                  <ActivityIndicator size="small" color="#ffffff" />
                  <Text style={styles.submitBtnText}>Uploading ({uploadPercent}%)...</Text>
                </View>
              ) : (
                <Text style={styles.submitBtnText}>Upload & Extract Songs</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f111a',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 16 : 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1f2335',
  },
  headerTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#ffffff',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#9aa0a6',
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#6c5ce7',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    gap: 4,
  },
  addBtnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 14,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  booksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 20,
  },
  bookGridItem: {
    width: '47.5%',
    alignItems: 'center',
  },
  bookCoverFrame: {
    width: '100%',
    aspectRatio: 0.72,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1a1d2e',
    borderWidth: 1,
    borderColor: '#2d3250',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
    marginBottom: 8,
  },
  bookCoverImage: {
    width: '100%',
    height: '100%',
  },
  customCoverFrame: {
    backgroundColor: '#14192c',
    borderColor: '#2a3356',
  },
  customCoverInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    gap: 10,
  },
  customCoverTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  customCoverBadge: {
    backgroundColor: 'rgba(85, 239, 196, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  customCoverBadgeText: {
    color: '#55efc4',
    fontSize: 11,
    fontWeight: '700',
  },
  gridDeleteBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 17, 26, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 118, 117, 0.4)',
  },
  bookGridTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  bookGridSub: {
    color: '#9aa0a6',
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
  jobBanner: {
    backgroundColor: '#171b2d',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(108, 92, 231, 0.45)',
    gap: 10,
  },
  jobBannerSuccess: {
    borderColor: 'rgba(85, 239, 196, 0.45)',
  },
  jobBannerError: {
    borderColor: 'rgba(255, 118, 117, 0.45)',
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  jobIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(108, 92, 231, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jobIconSuccess: {
    backgroundColor: 'rgba(85, 239, 196, 0.16)',
  },
  jobIconError: {
    backgroundColor: 'rgba(255, 118, 117, 0.16)',
  },
  jobTextWrap: {
    flex: 1,
  },
  jobTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  jobSubtitle: {
    color: '#9aa0a6',
    fontSize: 12,
    marginTop: 2,
  },
  progressTrack: {
    height: 5,
    backgroundColor: '#0f111a',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#6c5ce7',
    borderRadius: 999,
  },
  progressFillSuccess: {
    backgroundColor: '#55efc4',
  },
  mainCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1d2e',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#2d3250',
  },
  customCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161927',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#252a40',
  },
  cardIconBox: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: 'rgba(108, 92, 231, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  customIconBox: {
    backgroundColor: 'rgba(85, 239, 196, 0.14)',
  },
  cardBody: {
    flex: 1,
    marginRight: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  badge: {
    backgroundColor: 'rgba(162, 155, 254, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    color: '#a29bfe',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  customBadge: {
    backgroundColor: 'rgba(85, 239, 196, 0.16)',
  },
  customBadgeText: {
    color: '#55efc4',
  },
  langTag: {
    color: '#9aa0a6',
    fontSize: 11,
    fontWeight: '600',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
  },
  cardSubtitle: {
    fontSize: 13,
    color: '#9aa0a6',
    marginTop: 2,
  },
  deleteBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 118, 117, 0.12)',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  loadingText: {
    color: '#9aa0a6',
    fontSize: 13,
  },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#141726',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#23283d',
    gap: 12,
    marginTop: 4,
  },
  hintTextWrap: {
    flex: 1,
  },
  hintTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  hintDesc: {
    color: '#9aa0a6',
    fontSize: 12,
    lineHeight: 18,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#171a29',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    borderTopWidth: 1,
    borderColor: '#2a2f45',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#cbd5e1',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#0f111a',
    borderWidth: 1,
    borderColor: '#2a2f45',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 15,
  },
  langRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#0f111a',
    borderWidth: 1,
    borderColor: '#2a2f45',
  },
  langPillActive: {
    backgroundColor: 'rgba(108, 92, 231, 0.25)',
    borderColor: '#6c5ce7',
  },
  langPillText: {
    color: '#9aa0a6',
    fontSize: 13,
    fontWeight: '600',
  },
  langPillTextActive: {
    color: '#ffffff',
  },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0f111a',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#6c5ce7',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  pickerBtnText: {
    flex: 1,
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '500',
  },
  modalUploadNote: {
    marginTop: 12,
    backgroundColor: 'rgba(108, 92, 231, 0.14)',
    borderRadius: 10,
    padding: 10,
  },
  modalUploadText: {
    color: '#cbd5e1',
    fontSize: 12,
    lineHeight: 17,
  },
  submitBtn: {
    marginTop: 16,
    backgroundColor: '#6c5ce7',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  uploadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
