import { useTheme } from '../../store/theme.store';
import { SafeAreaView } from 'react-native-safe-area-context';
// Bible search with 400ms debounce — shared between admin & member portals
import { View, Text, StyleSheet, TouchableOpacity, TextInput, FlatList, ActivityIndicator } from 'react-native';
import { useState, useEffect, useRef, useCallback } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../store/bible.store';
import * as bibleService from '../../services/bible.service';
import { BibleSearchResult } from '../../types/bible.types';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';
const DEBOUNCE_MS = 400;

export default function BibleSearchView({ portal }: { portal: 'admin' | 'member' }) {
  const { styles, themeColor } = useTheme(baseStyles);
  const { selectedBibleId, selectedBible } = useBibleStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BibleSearchResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bibleBase = portal === 'admin' ? '/(admin)/bible' : '/(member)/bible';

  const doSearch = useCallback(async (q: string) => {
    if (!selectedBibleId || q.trim().length < 2) {
      setResults(null);
      return;
    }
    setIsSearching(true);
    setError(null);
    try {
      const res = await bibleService.searchBible(selectedBibleId, q.trim());
      setResults(res);
    } catch (err) {
      setError((err as Error).message || 'Bible search is temporarily unavailable.');
      setResults(null);
    } finally {
      setIsSearching(false);
    }
  }, [selectedBibleId]);

  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    debounceTimer.current = setTimeout(() => doSearch(query), DEBOUNCE_MS);
    return () => { if (debounceTimer.current) clearTimeout(debounceTimer.current); };
  }, [query, doSearch]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.replace(bibleBase as any)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search the Bible..."
            placeholderTextColor={themeColor(MUTED)}
            value={query}
            onChangeText={setQuery}
            autoFocus={true}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
      </View>

      {selectedBible && (
        <Text style={styles.versionHint}>Searching in {selectedBible.abbreviation}</Text>
      )}

      {isSearching && (
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} />
        </View>
      )}

      {error && !isSearching && (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {!isSearching && results && (
        <FlatList
          data={results.verses}
          keyExtractor={item => item.id}
          contentContainerStyle={{ padding: 16 }}
          ListHeaderComponent={
            <Text style={styles.resultCount}>
              {results.total} result{results.total !== 1 ? 's' : ''} for "{results.query}"
            </Text>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="search-outline" size={48} color={themeColor(MUTED)} />
              <Text style={styles.emptyText}>No results found.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.resultCard}
              onPress={() => router.push({
                pathname: `${bibleBase}/reader` as any,
                params: {
                  bibleId: selectedBibleId!,
                  chapterId: item.chapterId,
                  bookName: item.reference.split(' ').slice(0, -1).join(' '),
                  chapterNum: item.reference.split(' ').pop()?.split(':')[0] || '',
                },
              })}
            >
              <Text style={styles.resultRef}>{item.reference}</Text>
              <Text style={styles.resultText} numberOfLines={3}>{item.text}</Text>
            </TouchableOpacity>
          )}
        />
      )}

      {!isSearching && !results && query.trim().length < 2 && (
        <View style={styles.center}>
          <Ionicons name="search-outline" size={56} color={themeColor(MUTED)} style={{ opacity: 0.4 }} />
          <Text style={styles.hint}>Type at least 2 characters to search</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  searchBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    backgroundColor: CARD, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10,
    borderWidth: 1, borderColor: BORDER,
  },
  searchInput: { flex: 1, fontSize: 15, color: TEXT, padding: 0 },
  versionHint: { fontSize: 12, color: MUTED, paddingHorizontal: 20, marginBottom: 4 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  errorText: { color: '#FF6B6B', fontSize: 14, textAlign: 'center' },
  resultCount: { fontSize: 13, color: MUTED, marginBottom: 12 },
  emptyText: { color: MUTED, fontSize: 15, marginTop: 12 },
  hint: { color: MUTED, fontSize: 14, marginTop: 12, textAlign: 'center' },
  resultCard: {
    backgroundColor: CARD, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: BORDER,
  },
  resultRef: { fontSize: 14, fontWeight: '700', color: ACCENT, marginBottom: 6 },
  resultText: { fontSize: 14, color: TEXT, lineHeight: 20 },
});
