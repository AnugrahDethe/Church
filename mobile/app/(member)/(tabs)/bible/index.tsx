import { useTheme } from '../../../../store/theme.store';
﻿import { SafeAreaView } from 'react-native-safe-area-context';
// ============================================================
// Bible Tab — Home / Entry point
// Handles: first-time setup → select language/version
//          returning user → show books
// ============================================================

import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../../../store/bible.store';
import { useLanguageStore } from '../../../../store/language.store';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';

export default function BibleHome() {
  const { styles, themeColor } = useTheme(baseStyles);
  const {
    selectedBible, selectedBibleId, preference,
    books, loadBooks, loadPreference,
    isLoading, error, clearError
  } = useBibleStore();
  const { t } = useLanguageStore();

  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    const init = async () => {
      // If Bible is already persisted in local store, skip the API call
      if (selectedBibleId) {
        setInitialized(true);
      } else {
        // First launch — try to load saved preference from server
        await loadPreference();
        setInitialized(true);
      }
    };
    init();
  }, []);

  // Auto-load books whenever a Bible is selected but books aren't cached yet
  useEffect(() => {
    if (initialized && selectedBibleId && books.length === 0) {
      loadBooks(selectedBibleId);
    }
  }, [initialized, selectedBibleId]);

  const hasPreference = !!selectedBibleId;
  const otBooks = books.filter(b => b.testament === 'OT');
  const ntBooks = books.filter(b => b.testament === 'NT');

  if (!initialized || (isLoading && books.length === 0)) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} size="large" />
          <Text style={styles.loadingText}>Loading Bible...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // First-time user — no Bible selected
  if (!hasPreference) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <View style={styles.center}>
          <Ionicons name="book-outline" size={72} color={themeColor(ACCENT)} />
          <Text style={styles.welcomeTitle}>Choose Your Bible</Text>
          <Text style={styles.welcomeSub}>
            Select a language and Bible version to get started.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push('/(member)/bible/languages')}
          >
            <Text style={styles.primaryBtnText}>Select Bible</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(member)');
              }
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>{t('tab_bible')}</Text>
            <TouchableOpacity
              style={styles.versionBadge}
              onPress={() => router.push('/(member)/bible/languages')}
            >
              <Text style={styles.versionText}>
                {selectedBible?.abbreviation || '...'}
              </Text>
              <Ionicons name="chevron-down" size={14} color={themeColor(ACCENT)} />
            </TouchableOpacity>
          </View>
        </View>
        <TouchableOpacity
          style={styles.searchBtn}
          onPress={() => router.push('/(member)/bible/search')}
        >
          <Ionicons name="search-outline" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={clearError}>
            <Ionicons name="close" size={18} color={themeColor(MUTED)} />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Bible version info */}
        {selectedBible && (
          <View style={styles.bibleInfoCard}>
            <Ionicons name="book" size={28} color={themeColor(ACCENT)} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.bibleInfoName}>{selectedBible.name}</Text>
              {selectedBible.copyright && (
                <Text style={styles.bibleInfoCopyright} numberOfLines={2}>
                  {selectedBible.copyright}
                </Text>
              )}
            </View>
          </View>
        )}

        {isLoading ? (
          <ActivityIndicator color={themeColor(ACCENT)} style={{ marginTop: 40 }} />
        ) : (
          <>
            {/* Old Testament */}
            {otBooks.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.testamentLabel}>OLD TESTAMENT</Text>
                {otBooks.map(book => (
                  <BookRow key={book.id} book={book} bibleId={selectedBibleId!} />
                ))}
              </View>
            )}

            {/* New Testament */}
            {ntBooks.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.testamentLabel}>NEW TESTAMENT</Text>
                {ntBooks.map(book => (
                  <BookRow key={book.id} book={book} bibleId={selectedBibleId!} />
                ))}
              </View>
            )}
          </>
        )}

        {/* HelloAO Attribution */}
        <View style={styles.attribution}>
          <Text style={styles.attributionText}>
            Bible content provided by{' '}
            <Text style={styles.attributionLink}>HelloAO</Text>
          </Text>
        </View>

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function BookRow({ book, bibleId }: { book: { id: string; name: string }; bibleId: string }) {
  const { styles, themeColor } = useTheme(baseStyles);
  return (
    <TouchableOpacity
      style={styles.bookRow}
      onPress={() => router.push({
        pathname: '/(member)/bible/chapters',
        params: { bibleId, bookId: book.id, bookName: book.name },
      })}
    >
      <Text style={styles.bookName}>{book.name}</Text>
      <Ionicons name="chevron-forward" size={16} color={themeColor(MUTED)} />
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: MUTED, marginTop: 16, fontSize: 15 },

  // First-time screen
  welcomeTitle: { fontSize: 26, fontWeight: 'bold', color: TEXT, marginTop: 24, marginBottom: 10, textAlign: 'center' },
  welcomeSub: { fontSize: 15, color: MUTED, textAlign: 'center', lineHeight: 22, marginBottom: 32 },
  primaryBtn: { backgroundColor: ACCENT, borderRadius: 14, paddingHorizontal: 32, paddingVertical: 14 },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // Header
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 16 },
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
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: TEXT },
  versionBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  versionText: { fontSize: 14, color: ACCENT, fontWeight: '600' },
  searchBtn: { padding: 8, backgroundColor: CARD, borderRadius: 10, borderWidth: 1, borderColor: BORDER },

  errorBanner: {
    marginHorizontal: 16, backgroundColor: '#2A1010', borderRadius: 10, padding: 12,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
  },
  errorText: { color: '#FF6B6B', fontSize: 13, flex: 1, marginRight: 8 },

  bibleInfoCard: {
    margin: 16, backgroundColor: CARD, borderRadius: 14, padding: 16,
    flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1, borderColor: BORDER,
  },
  bibleInfoName: { fontSize: 15, fontWeight: '600', color: TEXT, marginBottom: 4 },
  bibleInfoCopyright: { fontSize: 11, color: MUTED, lineHeight: 16 },

  section: { paddingHorizontal: 16, marginBottom: 8 },
  testamentLabel: { fontSize: 12, fontWeight: '700', color: MUTED, letterSpacing: 1.5, marginBottom: 8, marginTop: 12 },

  bookRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  bookName: { fontSize: 16, color: TEXT },

  attribution: { alignItems: 'center', marginTop: 20, marginBottom: 8 },
  attributionText: { fontSize: 11, color: MUTED, textAlign: 'center' },
  attributionLink: { color: ACCENT },
});
