import { useTheme } from '../../../../store/theme.store';
﻿import { SafeAreaView } from 'react-native-safe-area-context';
// Bible versions for a selected language — dynamically from API.Bible
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../../../store/bible.store';
import { BibleVersion } from '../../../../types/bible.types';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';

export default function VersionsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { languageId, languageName } = useLocalSearchParams<{ languageId: string; languageName: string }>();
  const { bibles, loadBiblesByLanguage, selectBible, selectedBibleId, isLoading, error } = useBibleStore();

  useEffect(() => {
    if (languageId) loadBiblesByLanguage(languageId);
  }, [languageId]);

  const handleSelect = async (bible: BibleVersion) => {
    await selectBible(bible);
    // Replace the whole stack back to Bible home — books are already loaded
    router.replace('/(member)/bible');
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.replace('/(member)/bible/languages')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{languageName || 'Select Bible'}</Text>
          <Text style={styles.subtitle}>Choose a version</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {isLoading && (
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} size="large" />
          <Text style={styles.loadingText}>Loading versions...</Text>
        </View>
      )}

      {error && !isLoading && (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
          <Text style={styles.errorText}>Unable to load Bible versions.</Text>
        </View>
      )}

      {!isLoading && !error && (
        <FlatList
          data={bibles}
          keyExtractor={item => item.id}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>No Bible versions available for this language.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSelected = item.id === selectedBibleId;
            return (
              <TouchableOpacity
                style={[styles.row, isSelected && styles.rowSelected]}
                onPress={() => handleSelect(item)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTop}>
                    <Text style={styles.abbr}>{item.abbreviation}</Text>
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={18} color={themeColor(ACCENT)} />
                    )}
                  </View>
                  <Text style={styles.versionName}>{item.name}</Text>
                  {item.copyright && (
                    <Text style={styles.copyright} numberOfLines={2}>{item.copyright}</Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingTop: 12 },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: 'bold', color: TEXT },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 2 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: MUTED, marginTop: 12, fontSize: 14 },
  errorText: { color: '#FF6B6B', fontSize: 15, textAlign: 'center', marginTop: 12 },
  emptyText: { color: MUTED, fontSize: 15, textAlign: 'center' },
  row: {
    backgroundColor: CARD, borderRadius: 12, padding: 16, marginBottom: 10,
    borderWidth: 1, borderColor: BORDER,
  },
  rowSelected: { borderColor: ACCENT },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  abbr: { fontSize: 16, fontWeight: 'bold', color: ACCENT },
  versionName: { fontSize: 14, color: TEXT, marginBottom: 4 },
  copyright: { fontSize: 11, color: MUTED, lineHeight: 16 },
});
