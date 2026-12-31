import { useTheme } from '../../../../store/theme.store';
﻿import { SafeAreaView } from 'react-native-safe-area-context';
// Languages screen — dynamically loaded from API.Bible via our backend
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useEffect } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../../../store/bible.store';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';

export default function LanguagesScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { languages, loadLanguages, selectLanguage, isLoading, error } = useBibleStore();

  useEffect(() => {
    loadLanguages();
  }, []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.replace('/(member)/bible')} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.title}>Select Language</Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading && (
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} size="large" />
          <Text style={styles.loadingText}>Loading languages...</Text>
        </View>
      )}

      {error && !isLoading && (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
          <Text style={styles.errorText}>Unable to load Bible languages.</Text>
          <TouchableOpacity onPress={loadLanguages} style={styles.retryBtn}>
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isLoading && !error && (
        <FlatList
          data={languages}
          keyExtractor={item => item.id}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>No languages available.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.row}
              onPress={() => {
                selectLanguage(item.id);
                router.push({
                  pathname: '/(member)/bible/versions',
                  params: { languageId: item.id, languageName: item.name },
                });
              }}
            >
              <View>
                <Text style={styles.langName}>{item.name}</Text>
                {item.nameLocal && item.nameLocal !== item.name && (
                  <Text style={styles.langLocal}>{item.nameLocal}</Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={16} color={themeColor(MUTED)} />
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingTop: 12 },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: 'bold', color: TEXT },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: MUTED, marginTop: 12, fontSize: 14 },
  errorText: { color: '#FF6B6B', fontSize: 15, textAlign: 'center', marginTop: 12 },
  emptyText: { color: MUTED, fontSize: 15 },
  retryBtn: { marginTop: 16, backgroundColor: ACCENT, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10 },
  retryText: { color: '#fff', fontWeight: '600' },
  row: {
    backgroundColor: CARD, borderRadius: 12, padding: 16, marginBottom: 10,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderWidth: 1, borderColor: BORDER,
  },
  langName: { fontSize: 16, color: TEXT, fontWeight: '500' },
  langLocal: { fontSize: 13, color: MUTED, marginTop: 2 },
});
