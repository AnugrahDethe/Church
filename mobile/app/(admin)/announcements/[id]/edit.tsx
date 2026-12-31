import { useTheme } from '../../../../store/theme.store';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { announcementService, Announcement } from '../../../../services/announcement.service';
import { useOrganization } from '../../../../hooks/useOrganization';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const AMBER = '#F59E0B';
const AMBER_BG = 'rgba(245, 158, 11, 0.12)';

export default function EditAnnouncementScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId } = useOrganization();

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!orgId || !id) return;
    const fetchDetails = async () => {
      try {
        setLoading(true);
        const data = await announcementService.getAnnouncementById(orgId, id);
        setAnnouncement(data);
        setTitle(data.title || '');
        setMessage(data.message || '');
      } catch (err: any) {
        console.error('Failed to load announcement details:', err);
        Alert.alert('Error', err.message || 'Could not load announcement');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [orgId, id]);

  const handleSave = async () => {
    if (!orgId || !id) return;

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();

    if (!trimmedTitle) {
      Alert.alert('Validation Error', 'Please enter an announcement title');
      return;
    }

    if (trimmedTitle.length > 200) {
      Alert.alert('Validation Error', 'Title cannot exceed 200 characters');
      return;
    }

    if (!trimmedMessage) {
      Alert.alert('Validation Error', 'Please enter an announcement message');
      return;
    }

    try {
      setSaving(true);
      await announcementService.updateAnnouncement(orgId, id, {
        title: trimmedTitle,
        message: trimmedMessage,
      });

      Alert.alert('Success', 'Announcement updated successfully.', [
        {
          text: 'OK',
          onPress: () => {
            router.replace('/(admin)/announcements');
          },
        },
      ]);
    } catch (error: any) {
      console.error('Save error:', error);
      Alert.alert('Save Failed', error.message || 'Failed to update announcement');
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/announcements')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Edit Announcement</Text>
          <Text style={styles.headerSubtitle}>Update Title or Message</Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>Loading announcement details...</Text>
          </View>
        ) : (
          <>
            {/* Metadata Read-Only Card */}
            <View style={styles.metaCard}>
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <Ionicons name="calendar-outline" size={16} color={themeColor(MUTED)} />
                  <Text style={styles.metaLabel}>Posted:</Text>
                  <Text style={styles.metaValue}>{formatDate(announcement?.created_at)}</Text>
                </View>

                <View style={styles.metaItem}>
                  <Ionicons name="time-outline" size={16} color={themeColor(AMBER)} />
                  <Text style={styles.metaLabel}>Expires:</Text>
                  <Text style={[styles.metaValue, { color: themeColor(AMBER) }]}>
                    {formatDate(announcement?.expires_at)}
                  </Text>
                </View>
              </View>

              <View style={styles.noticeBox}>
                <Ionicons name="lock-closed-outline" size={14} color={themeColor(MUTED)} />
                <Text style={styles.noticeText}>
                  Expiration date is fixed at 7 days from creation date and cannot be altered.
                </Text>
              </View>
            </View>

            {/* Form Container */}
            <View style={styles.formCard}>
              <Text style={styles.fieldLabel}>Announcement Title *</Text>
              <View style={styles.inputBox}>
                <Ionicons name="create-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.textInput}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Title"
                  placeholderTextColor={themeColor(MUTED)}
                  maxLength={200}
                  keyboardAppearance="dark"
                />
              </View>

              <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Announcement Message *</Text>
              <View style={[styles.inputBox, styles.textAreaBox]}>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Message content..."
                  placeholderTextColor={themeColor(MUTED)}
                  multiline
                  numberOfLines={6}
                  textAlignVertical="top"
                  keyboardAppearance="dark"
                />
              </View>
            </View>

            {/* Action Button */}
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" />
                  <Text style={styles.saveBtnText}>Save Changes</Text>
                </>
              )}
            </TouchableOpacity>
          </>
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
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 30 },
  loadingBox: { paddingVertical: 40, alignItems: 'center' },
  loadingText: { color: MUTED, marginTop: 12, fontSize: 14 },
  metaCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaLabel: { fontSize: 12, color: MUTED },
  metaValue: { fontSize: 12, fontWeight: 'bold', color: TEXT },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(138, 155, 196, 0.08)',
    borderRadius: 8,
    padding: 8,
    gap: 6,
    marginTop: 4,
  },
  noticeText: { fontSize: 11, color: MUTED, flex: 1 },
  formCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 20,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: TEXT,
    marginBottom: 8,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D0F1E',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textInput: {
    flex: 1,
    color: TEXT,
    fontSize: 14,
  },
  textAreaBox: {
    alignItems: 'flex-start',
    paddingVertical: 12,
  },
  textArea: {
    minHeight: 120,
  },
  saveBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
