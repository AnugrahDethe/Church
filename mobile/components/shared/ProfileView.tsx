import { roleTitleForDisplay } from '../../utils/roles';
import { useTheme } from '../../store/theme.store';
import React, { useEffect, useState } from 'react';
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
import { Ionicons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../hooks/useAuth';
import { useOrganization } from '../../hooks/useOrganization';
import { useLanguageStore } from '../../store/language.store';
import { supabase } from '../../lib/supabase';

const BG = '#0D0F1E';
const CARD = '#13152A';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const DANGER = '#F87171';
const DANGER_BG = 'rgba(239, 68, 68, 0.12)';

export default function ProfileView({ portal }: { portal: 'admin' | 'member' }) {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const { organization, role } = useOrganization();
  const { t } = useLanguageStore();
  const [email, setEmail] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const accent = portal === 'admin' ? '#7B5CF6' : '#5B8EFF';
  const homeRoute = portal === 'admin' ? '/(admin)' : '/(member)';
  const settingsRoute = portal === 'admin' ? '/(admin)/settings' : '/(member)/settings';

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user?.email) {
        setEmail(session.user.email);
      }
    });
  }, []);

  const fullName = profile?.full_name || (portal === 'admin' ? 'Admin' : 'Member');
  const initial = fullName.charAt(0).toUpperCase();
  const roleLabel =
    roleTitleForDisplay(role) ||
    (portal === 'admin' ? 'Church Administrator' : 'Church Member');

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(homeRoute as any);
    }
  };

  const handleShareCode = async () => {
    if (!organization?.church_code) return;
    const code = organization.church_code;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      } catch {
        // Fallback to Share below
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

  const handleLogout = () => {
    Alert.alert(t('confirm_logout_title'), undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('sign_out'),
        style: 'destructive',
        onPress: async () => {
          await signOut();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('profile_title')}</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={[styles.avatar, { borderColor: themeColor(accent, 'borderColor') }]}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.name}>{fullName}</Text>
          {email ? <Text style={styles.email}>{email}</Text> : null}
          <View style={[styles.roleBadge, { backgroundColor: themeColor(accent + '22', 'backgroundColor'), borderColor: themeColor(accent + '55', 'borderColor') }]}>
            <Text style={[styles.roleText, { color: themeColor(accent) }]}>{roleLabel}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('church_details')}</Text>

          <View style={styles.infoRow}>
            <Ionicons name="business-outline" size={18} color={themeColor(accent)} />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>{t('church_name')}</Text>
              <Text style={styles.infoValue}>{organization?.name || 'Not assigned'}</Text>
            </View>
          </View>

          {organization?.church_code ? (
            <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
              <Ionicons name="key-outline" size={18} color={themeColor(accent)} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>{t('invite_code')}</Text>
                <Text style={[styles.infoValue, { letterSpacing: 1.5 }]}>
                  {organization.church_code}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.copyChip, { backgroundColor: themeColor(accent + '22', 'backgroundColor') }]}
                onPress={handleShareCode}
                activeOpacity={0.75}
              >
                <Ionicons name={copied ? 'checkmark' : 'share-social-outline'} size={15} color={themeColor(accent)} />
                <Text style={[styles.copyChipText, { color: themeColor(accent) }]}>
                  {copied ? t('copied') : t('share')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.actionRow}
          onPress={() => router.push(settingsRoute as any)}
          activeOpacity={0.75}
        >
          <View style={styles.actionIcon}>
            <Ionicons name="settings-outline" size={20} color={themeColor(accent)} />
          </View>
          <Text style={styles.actionLabel}>{t('settings_title')}</Text>
          <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <Feather name="log-out" size={18} color={themeColor(DANGER)} />
          <Text style={styles.logoutText}>{t('menu_logout')}</Text>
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
  heroCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 24,
    alignItems: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1E2547',
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: { color: '#FFF', fontSize: 32, fontWeight: 'bold' },
  name: { color: TEXT, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  email: { color: MUTED, fontSize: 13, marginTop: 4 },
  roleBadge: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  roleText: { fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },
  sectionTitle: { color: MUTED, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginBottom: 8 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  infoLabel: { color: MUTED, fontSize: 12 },
  infoValue: { color: TEXT, fontSize: 15, fontWeight: '600', marginTop: 2 },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  copyChipText: { fontSize: 12, fontWeight: '700' },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#191E3A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { flex: 1, color: TEXT, fontSize: 15, fontWeight: '600' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DANGER_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#4A1515',
    paddingVertical: 14,
  },
  logoutText: { color: DANGER, fontSize: 15, fontWeight: '700' },
});
