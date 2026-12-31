import { useTheme } from '../../../store/theme.store';
import React, { useState } from 'react';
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
import { useRouter } from 'expo-router';
import { announcementService } from '../../../services/announcement.service';
import { useOrganization } from '../../../hooks/useOrganization';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const AMBER = '#F59E0B';
const AMBER_BG = 'rgba(245, 158, 11, 0.12)';

export default function CreateAnnouncementScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { orgId } = useOrganization();
  const { t, language } = useLanguageStore();

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePublish = async () => {
    if (!orgId) {
      Alert.alert('Error', 'Organization context missing');
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();

    if (!trimmedTitle) {
      Alert.alert('Validation Error', language === 'hi' ? 'कृपया घोषणा का शीर्षक दर्ज करें' : 'Please enter an announcement title');
      return;
    }

    if (trimmedTitle.length > 200) {
      Alert.alert('Validation Error', language === 'hi' ? 'शीर्षक 200 वर्णों से अधिक नहीं हो सकता' : 'Title cannot exceed 200 characters');
      return;
    }

    if (!trimmedMessage) {
      Alert.alert('Validation Error', language === 'hi' ? 'कृपया घोषणा संदेश दर्ज करें' : 'Please enter an announcement message');
      return;
    }

    try {
      setSaving(true);
      await announcementService.createAnnouncement(orgId, {
        title: trimmedTitle,
        message: trimmedMessage,
      });

      Alert.alert(
        language === 'hi' ? 'सफल' : 'Success',
        language === 'hi' ? 'घोषणा सफलतापूर्वक प्रकाशित की गई।' : 'Announcement published successfully.',
        [
          {
            text: 'OK',
            onPress: () => {
              router.replace('/(admin)/announcements');
            },
          },
        ]
      );
    } catch (error: any) {
      console.error('Publish error:', error);
      Alert.alert('Publish Failed', error.message || 'Failed to publish announcement');
    } finally {
      setSaving(false);
    }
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
          <Text style={styles.headerTitle}>{t('create_announcement_title')}</Text>
          <Text style={styles.headerSubtitle}>{t('publish_message_subtitle')}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Automatic Expiration Notice */}
        <View style={styles.noticeCard}>
          <Ionicons name="information-circle-outline" size={22} color={themeColor(AMBER)} />
          <View style={{ flex: 1 }}>
            <Text style={styles.noticeTitle}>{t('auto_expiry_notice')}</Text>
            <Text style={styles.noticeText}>
              {t('auto_expiry_desc')}
            </Text>
          </View>
        </View>

        {/* Form Container */}
        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>{t('announcement_title_label')}</Text>
          <View style={styles.inputBox}>
            <Ionicons name="megaphone-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.textInput}
              value={title}
              onChangeText={setTitle}
              placeholder={t('announcement_title_placeholder')}
              placeholderTextColor={themeColor(MUTED)}
              maxLength={200}
              keyboardAppearance="dark"
            />
          </View>
          <Text style={styles.charCount}>{title.length}/200</Text>

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>{t('announcement_msg_label')}</Text>
          <View style={[styles.inputBox, styles.textAreaBox]}>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              value={message}
              onChangeText={setMessage}
              placeholder={t('announcement_msg_placeholder')}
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
          style={[styles.publishBtn, saving && styles.publishBtnDisabled]}
          onPress={handlePublish}
          disabled={saving}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <>
              <Ionicons name="paper-plane-outline" size={20} color="#FFF" />
              <Text style={styles.publishBtnText}>{t('publish_announcement_btn')}</Text>
            </>
          )}
        </TouchableOpacity>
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
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: AMBER_BG,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    gap: 10,
  },
  noticeTitle: { fontSize: 14, fontWeight: 'bold', color: AMBER },
  noticeText: { fontSize: 12, color: TEXT, marginTop: 2, lineHeight: 17 },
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
  charCount: {
    fontSize: 11,
    color: MUTED,
    textAlign: 'right',
    marginTop: 4,
  },
  textAreaBox: {
    alignItems: 'flex-start',
    paddingVertical: 12,
  },
  textArea: {
    minHeight: 120,
  },
  publishBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
  },
  publishBtnDisabled: {
    opacity: 0.6,
  },
  publishBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
