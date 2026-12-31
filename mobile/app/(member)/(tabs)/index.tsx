import { useTheme } from '../../../store/theme.store';
﻿import { useCardGrid } from '../../../hooks/useCardGrid';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  PanResponder,
  Share,
} from 'react-native';
import { useState, useRef } from 'react';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../../../hooks/useAuth';
import { useOrganization } from '../../../hooks/useOrganization';
import { useSidebarStore } from '../../../store/sidebar.store';
import QuickTile from '../../../components/ui/QuickTile';
import ThemeToggle from '../../../components/ui/ThemeToggle';
import NotificationBell from '../../../components/ui/NotificationBell';
import LanguageSelector from '../../../components/ui/LanguageSelector';
import { useLanguageStore } from '../../../store/language.store';

// ── Main Screen ───────────────────────────────────────────────

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';

function getGreeting(lang: string = 'en') {
  const hour = new Date().getHours();
  if (lang === 'hi') {
    if (hour < 12) return 'सुप्रभात,';
    if (hour < 17) return 'शुभ दोपहर,';
    return 'शुभ संध्या,';
  }
  if (hour < 12) return 'Good Morning,';
  if (hour < 17) return 'Good Afternoon,';
  return 'Good Evening,';
}

const VERSES = [
  { ref: 'Joshua 1:9', text: 'Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you.' },
  { ref: 'Jeremiah 29:11', text: '"For I know the plans I have for you," declares the Lord, "plans to prosper you and not to harm you."' },
  { ref: 'Philippians 4:13', text: 'I can do all this through him who gives me strength.' },
  { ref: 'Psalm 23:1', text: 'The Lord is my shepherd, I lack nothing.' },
];

const BANNERS = [
  { title: "God's Love\nNever Fails", sub: 'His mercies are new every morning.' },
  { title: 'Walk in\nHis Light', sub: 'Your word is a lamp to my feet.' },
  { title: 'He Is\nFaithful', sub: 'Great is your faithfulness, O Lord.' },
  { title: 'Come As\nYou Are', sub: 'Cast all your anxiety on him.' },
];

export default function MemberHome() {
  const { styles, themeColor } = useTheme(baseStyles);
  const grid = useCardGrid(4);
  const { profile } = useAuth();
  const { organization, orgId } = useOrganization();
  const { openMemberSidebar } = useSidebarStore();
  const { t, language } = useLanguageStore();
  const [bannerIndex, setBannerIndex] = useState(0);
  const [savedVerse, setSavedVerse] = useState(false);

  // PanResponder to detect right-swipe to open sidebar drawer
  const rightSwipePanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Trigger only on predominant horizontal right swipe
        return gestureState.dx > 25 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 35 || gestureState.vx > 0.25) {
          openMemberSidebar();
        }
      },
    })
  ).current;

  const firstName = profile?.full_name?.split(' ')[0] || 'Friend';
  const initial = firstName.charAt(0).toUpperCase();
  const todayVerse = VERSES[new Date().getDay() % VERSES.length];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe} {...rightSwipePanResponder.panHandlers}>
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Header ─────────────────────────────────────────── */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {/* Avatar → opens sidebar */}
            <TouchableOpacity onPress={openMemberSidebar} style={styles.avatarWrap}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View style={styles.onlineDot} />
            </TouchableOpacity>
            <View style={{ marginLeft: 12, flex: 1 }}>
              <Text style={styles.greeting}>{getGreeting(language)}</Text>
              <Text style={styles.name} numberOfLines={2}>{firstName}</Text>
              <Text style={styles.verseRef} numberOfLines={1}>
                {todayVerse.ref}
              </Text>
            </View>
          </View>

          {/* Language Switcher Button (आ / EN) + Live Notification Bell */}
          <View style={styles.headerRight}>
            <LanguageSelector />
            <ThemeToggle />
            <NotificationBell size={24} color={themeColor(TEXT)} />
          </View>
        </View>

        {/* ── Hero Banner ─────────────────────────────────────── */}
        <View style={styles.heroWrap}>
          <View style={styles.heroBg}>
            <View style={styles.heroOverlay}>
              <Text style={styles.heroTitle}>{BANNERS[bannerIndex].title}</Text>
              <Text style={styles.heroSub}>{BANNERS[bannerIndex].sub}</Text>
            </View>
            <View style={styles.crossWrap}>
              <View style={styles.crossVert} />
              <View style={styles.crossHoriz} />
            </View>
          </View>
          <View style={styles.dots}>
            {BANNERS.map((_, i) => (
              <TouchableOpacity key={i} onPress={() => setBannerIndex(i)}>
                <View style={[styles.dot, i === bannerIndex && styles.dotActive]} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ── Quick Access ────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('quick_access')}</Text>
          <View style={styles.grid} onLayout={grid.onLayout}>
            <QuickTile width={grid.itemWidth} onPress={() => router.push('/(member)/meetings')} iconName="videocam-outline" IconComponent={Ionicons} label={t('tab_meetings')} color={themeColor("#C0392B")} bg="#2D1515" iconColor="#E74C3C" />
            <QuickTile width={grid.itemWidth} onPress={() => router.push('/(member)/songs')} iconName="musical-notes-outline" IconComponent={Ionicons} label={t('tab_songs')} color={themeColor("#1ABC9C")} bg="#0D2A25" iconColor="#2ECC71" />
            <QuickTile width={grid.itemWidth} onPress={() => router.push('/(member)/prayer')} iconName="hands-pray" IconComponent={MaterialCommunityIcons} label={t('tab_prayer')} color={themeColor("#E67E22")} bg="#2A1E0D" iconColor="#F39C12" />
            <QuickTile width={grid.itemWidth} onPress={() => router.push('/(member)/announcements')} iconName="megaphone-outline" IconComponent={Ionicons} label={t('module_announcements')} color={themeColor("#E74C3C")} bg="#2A1010" iconColor="#E74C3C" />
          </View>
        </View>

        {/* ── Verse of the Day ───────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>{t('verse_of_day')}</Text>
            <TouchableOpacity
              onPress={() => {
                Share.share({
                  message: `"${todayVerse.text}" — ${todayVerse.ref}`,
                }).catch(() => {});
              }}
            >
              <Text style={styles.seeAll}>{t('share')}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.verseCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.verseText}>"{todayVerse.text}"</Text>
              <Text style={styles.verseRefCard}>{todayVerse.ref}</Text>
            </View>
            <TouchableOpacity onPress={() => setSavedVerse(!savedVerse)} style={styles.bookmark}>
              <Ionicons name={savedVerse ? 'bookmark' : 'bookmark-outline'} size={24} color={themeColor(savedVerse ? ACCENT : MUTED)} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Church Info ─────────────────────────────────────── */}
        {organization && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('my_church')}</Text>
            <View style={styles.churchCard}>
              <View style={styles.churchLogo}>
                <Ionicons name="home-outline" size={24} color={themeColor("#5B8EFF")} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.churchName}>{organization.name}</Text>
                <Text style={styles.churchCode}>Code: {organization.church_code}</Text>
              </View>
            </View>
          </View>
        )}

        <View style={{ height: 20 }} />
      </ScrollView>
    </SafeAreaView>
  );
}


const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  scroll: { flex: 1 },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#3A4A7A',
    borderWidth: 2,
    borderColor: '#5B8EFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  onlineDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#2ECC71',
    borderWidth: 2,
    borderColor: BG,
  },
  greeting: { fontSize: 14, color: MUTED },
  name: { fontSize: 22, fontWeight: 'bold', color: TEXT, lineHeight: 26 },
  verseRef: { fontSize: 12, color: MUTED, marginTop: 2 },

  bellWrap: { position: 'relative', padding: 8 },
  bellBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF3B30',
    borderWidth: 1.5,
    borderColor: BG,
  },

  heroWrap: { marginHorizontal: 16, marginBottom: 8 },
  heroBg: {
    minHeight: 210,
    borderRadius: 20,
    backgroundColor: '#0A1628',
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: '#1E2D4A',
  },
  heroOverlay: {
    padding: 20,
    paddingBottom: 28,
    zIndex: 2,
    backgroundColor: 'rgba(5,10,25,0.6)',
  },
  heroTitle: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#FFFFFF',
    lineHeight: 36,
    marginBottom: 6,
  },
  heroSub: { fontSize: 14, color: 'rgba(255,255,255,0.75)' },
  crossWrap: {
    position: 'absolute',
    right: 40,
    top: 20,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  crossVert: {
    width: 6,
    height: 100,
    backgroundColor: 'rgba(255,220,140,0.55)',
    borderRadius: 3,
  },
  crossHoriz: {
    position: 'absolute',
    top: 25,
    width: 52,
    height: 6,
    backgroundColor: 'rgba(255,220,140,0.55)',
    borderRadius: 3,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    marginBottom: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2A3A5A',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
    width: 22,
    borderRadius: 4,
  },

  section: { paddingHorizontal: 16, marginTop: 20 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT, marginBottom: 12 },
  sectionRow: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  seeAll: { fontSize: 14, color: ACCENT },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },

  verseCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#1E2A3A',
    gap: 12,
  },
  verseText: { fontSize: 15, color: TEXT, lineHeight: 22, marginBottom: 8 },
  verseRefCard: { fontSize: 13, color: MUTED },
  bookmark: { paddingTop: 2 },

  churchCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E2A3A',
    gap: 14,
  },
  churchLogo: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#1E2A4A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  churchName: { fontSize: 16, fontWeight: 'bold', color: TEXT, marginBottom: 4 },
  churchCode: { fontSize: 13, color: MUTED },
});
