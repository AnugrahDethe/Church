import { useTheme } from '../../store/theme.store';
import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useLanguageStore } from '../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';

interface HelpTopic {
  icon: string;
  title: string;
  description: string;
}

const COMMON_TOPICS: HelpTopic[] = [
  {
    icon: 'videocam-outline',
    title: 'Meetings',
    description: 'Open Meetings in MyChurchly and tap Join meeting, or tap a meeting notification. Use the microphone and camera buttons inside the call. Only members of your church can join.',
  },
  {
    icon: 'musical-notes-outline',
    title: 'Song Books (Sionachi Gite)',
    description: 'Search songs by number or Marathi/Hindi title and swipe left/right inside a song to move between hymns.',
  },
  {
    icon: 'hands-pray',
    title: 'Prayer Requests',
    description: 'Post church-wide prayer requests, tap a request to view details, and mark your own requests as Answered.',
  },
  {
    icon: 'megaphone-outline',
    title: 'Updates & Notifications',
    description: 'View active church broadcasts in the Updates tab or tap the notification bell on Home for recent alerts.',
  },
];

const ADMIN_TOPICS: HelpTopic[] = [
  {
    icon: 'wallet-outline',
    title: 'Accounts, Offerings & Debits',
    description: 'Record offerings with cash denomination counts, log debit expenses with receipts, view Financial Reports, and export Excel/CSV statements.',
  },
  {
    icon: 'people-outline',
    title: 'Members & Invite Code',
    description: 'Share your church invite code from Home or Profile so congregation members can join, then manage roles in Members Directory.',
  },
];

export default function HelpView({ portal }: { portal: 'admin' | 'member' }) {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { t } = useLanguageStore();

  const accent = portal === 'admin' ? '#7B5CF6' : '#5B8EFF';
  const homeRoute = portal === 'admin' ? '/(admin)' : '/(member)';
  const topics = portal === 'admin' ? [...ADMIN_TOPICS, ...COMMON_TOPICS] : COMMON_TOPICS;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(homeRoute as any);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('menu_help')}</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {topics.map((topic) => (
          <View key={topic.title} style={styles.card}>
            <View style={[styles.iconBox, { backgroundColor: themeColor(accent + '20', 'backgroundColor') }]}>
              <Ionicons
                name={(topic.icon === 'hands-pray' ? 'hand-left-outline' : topic.icon) as any}
                size={20}
                color={themeColor(accent)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.topicTitle}>{topic.title}</Text>
              <Text style={styles.topicDesc}>{topic.description}</Text>
            </View>
          </View>
        ))}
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
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicTitle: { color: TEXT, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  topicDesc: { color: MUTED, fontSize: 13, lineHeight: 19 },
});
