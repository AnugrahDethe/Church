import { useTheme } from '../../../../store/theme.store';
﻿import { SafeAreaView } from 'react-native-safe-area-context';
// Chapter grid for a selected book
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../../../store/bible.store';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';

export default function ChaptersScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { bibleId, bookId, bookName } = useLocalSearchParams<{
    bibleId: string; bookId: string; bookName: string;
  }>();
  const { chapters, loadChapters, isLoading, error } = useBibleStore();

  useEffect(() => {
    if (bibleId && bookId) loadChapters(bibleId, bookId);
  }, [bibleId, bookId]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.replace('/(member)/bible')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.title}>{bookName || 'Chapters'}</Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading && (
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} size="large" />
        </View>
      )}

      {error && !isLoading && (
        <View style={styles.center}>
          <Text style={styles.errorText}>Unable to load chapters. Please try again.</Text>
          <TouchableOpacity onPress={() => bibleId && bookId && loadChapters(bibleId, bookId)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isLoading && !error && (
        <ScrollView contentContainerStyle={styles.grid}>
          {chapters.map(ch => (
            <TouchableOpacity
              key={ch.id}
              style={styles.chapterBtn}
              onPress={() => router.push({
                pathname: '/(member)/bible/reader',
                params: { bibleId, chapterId: ch.id, bookName, chapterNum: ch.number },
              })}
            >
              <Text style={styles.chapterNum}>{ch.number}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingTop: 12 },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: 'bold', color: TEXT },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  errorText: { color: '#FF6B6B', fontSize: 15, textAlign: 'center' },
  retryBtn: { marginTop: 16, backgroundColor: ACCENT, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10 },
  retryText: { color: '#fff', fontWeight: '600' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 16,
    gap: 10,
  },
  chapterBtn: {
    width: 56, height: 56,
    backgroundColor: CARD,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  chapterNum: { fontSize: 16, fontWeight: '600', color: TEXT },
});
