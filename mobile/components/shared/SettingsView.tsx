import { useTheme } from '../../store/theme.store';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useOrganization } from '../../hooks/useOrganization';
import { useLanguageStore } from '../../store/language.store';
import { SUPPORTED_LANGUAGES } from '../../i18n/translations';
import { DEVELOPER_NAME } from './DeveloperCredit';

const BG = '#0D0F1E';
const CARD = '#13152A';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';

export default function SettingsView({ portal }: { portal: 'admin' | 'member' }) {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization } = useOrganization();
  const { t, language, setLanguage } = useLanguageStore();
  const [copied, setCopied] = useState(false);

  const accent = portal === 'admin' ? '#7B5CF6' : '#5B8EFF';
  const homeRoute = portal === 'admin' ? '/(admin)' : '/(member)';

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(homeRoute as any);
    }
  };

  const handleShareInvite = async () => {
    if (!organization?.church_code) return;
    const code = organization.church_code;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      } catch {
        // Fallback below
      }
    }
    try {
      await Share.share({
        message: `Join ${organization.name} with invite code: ${code}`,
      });
    } catch {
      Alert.alert(t('invite_code'), code);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('settings_title')}</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('switch_language')}</Text>
          <View style={styles.langRow}>
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <TouchableOpacity
                  key={lang.code}
                  style={[
                    styles.langCard,
                    active && { borderColor: themeColor(accent, 'borderColor'), backgroundColor: themeColor(accent + '1A', 'backgroundColor') },
                  ]}
                  onPress={() => setLanguage(lang.code)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.langFlag}>{lang.flag}</Text>
                  <Text style={styles.langNative}>{lang.nativeLabel}</Text>
                  <Text style={styles.langSub}>{lang.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('church_details')}</Text>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('church_name')}</Text>
            <Text style={styles.rowValue}>{organization?.name || 'Not assigned'}</Text>
          </View>
          {organization?.church_code ? (
            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <View>
                <Text style={styles.rowLabel}>{t('invite_code')}</Text>
                <Text style={[styles.rowValue, { letterSpacing: 1.5 }]}>
                  {organization.church_code}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.shareBtn, { backgroundColor: themeColor(accent, 'backgroundColor') }]}
                onPress={handleShareInvite}
                activeOpacity={0.8}
              >
                <Ionicons name={copied ? 'checkmark' : 'share-social-outline'} size={16} color="#FFF" />
                <Text style={styles.shareBtnText}>{copied ? t('copied') : t('share')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>About</Text>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t('developed_by')}</Text>
            <Text style={styles.rowValue}>{DEVELOPER_NAME}</Text>
          </View>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <Text style={styles.rowLabel}>{t('app_version')}</Text>
            <Text style={styles.rowValue}>1.0.0</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: TEXT },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  card: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },
  sectionTitle: { color: MUTED, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginBottom: 12 },
  langRow: { flexDirection: 'row', gap: 12 },
  langCard: {
    flex: 1,
    backgroundColor: BG,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BORDER,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  langFlag: { fontSize: 22 },
  langNative: { color: TEXT, fontSize: 15, fontWeight: '700' },
  langSub: { color: MUTED, fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  rowLabel: { color: MUTED, fontSize: 13 },
  rowValue: { color: TEXT, fontSize: 14, fontWeight: '600' },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  shareBtnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
});
