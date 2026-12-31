import { useTheme } from '../../store/theme.store';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator, PanResponder, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { HINDI_SONGBOOK_ID, BUILTIN_SONGBOOK_ID, SongbookService, Song } from '../../services/songbook.service';
import { useOrganization } from '../../hooks/useOrganization';

const BG = '#0D1521';
const CARD = '#13192B';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const ACCENT = '#F66B5B';
const BORDER = '#1E293B';

interface SongsListProps {
  bookId?: string;
  onSongPress: (songNumber: number) => void;
  onBackToBooks?: () => void;
  bookTitle?: string;
  bookSubtitle?: string;
}

export default function SongsList({ 
  bookId = BUILTIN_SONGBOOK_ID,
  onSongPress, 
  onBackToBooks,
  bookTitle = "सीयोनाची गीते 2025",
  bookSubtitle = "मराठी (140 Songs)"
}: SongsListProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { orgId } = useOrganization();
  const [songs, setSongs] = useState<Song[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSongs('');
  }, [bookId, orgId]);

  const loadSongs = async (searchQuery: string) => {
    setLoading(true);
    const results = await SongbookService.searchSongs(searchQuery, bookId, orgId ?? undefined);
    setSongs(results);
    setLoading(false);
  };

  const handleSearch = (text: string) => {
    setQuery(text);
    loadSongs(text);
  };

  const handleBack = () => {
    if (onBackToBooks) {
      onBackToBooks();
    } else {
      router.back();
    }
  };

  // PanResponder to handle horizontal swipe gestures (Swipe Right -> Back to books)
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return gestureState.dx > 35 && gestureState.dx > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 60) {
          handleBack();
        }
      },
    })
  ).current;

  const topPadding = Math.max(insets.top, Platform.OS === 'ios' ? 44 : 16);

  const renderItem = ({ item }: { item: Song }) => (
    <TouchableOpacity 
      style={styles.card} 
      onPress={() => onSongPress(item.song_number)}
      activeOpacity={0.7}
    >
      <View style={styles.numberBadge}>
        <Text style={styles.numberText}>{item.song_number}</Text>
      </View>
      <View style={styles.cardContent}>
        <Text style={styles.titleText}>{item.title}</Text>
        <Text style={styles.sectionText}>
          {item.section}{item.printed_page ? ` • पृष्ठ ${item.printed_page}` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={themeColor(MUTED)} />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.safe, { paddingTop: topPadding }]} {...panResponder.panHandlers}>
      <View style={styles.container}>
        {/* Book Navigation Header */}
        <View style={styles.topHeader}>
          <TouchableOpacity 
            onPress={handleBack} 
            style={styles.backBtn} 
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
            <Text style={styles.backBtnText}>{bookId === HINDI_SONGBOOK_ID ? 'पुस्तकें' : 'पुस्तके'}</Text>
          </TouchableOpacity>
          <View style={styles.bookTitleBox}>
            <Text style={styles.mainBookTitle} numberOfLines={1}>{bookTitle}</Text>
            <Text style={styles.mainBookSubtitle} numberOfLines={1}>{bookSubtitle}</Text>
          </View>
        </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color={themeColor(MUTED)} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={bookId === HINDI_SONGBOOK_ID ? 'गीत संख्या या शब्द खोजें' : 'Search by number or text...'}
          placeholderTextColor={themeColor(MUTED)}
          value={query}
          onChangeText={handleSearch}
          keyboardAppearance="dark"
        />
        {query.length > 0 ? (
          <TouchableOpacity onPress={() => handleSearch('')} style={styles.clearBtn}>
            <Ionicons name="close-circle" size={20} color={themeColor(MUTED)} />
          </TouchableOpacity>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={themeColor(ACCENT)} style={styles.loader} />
      ) : (
        <FlatList
          data={songs}
          keyExtractor={(item) => item.song_number.toString()}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="musical-notes-outline" size={48} color={themeColor(BORDER)} />
              <Text style={styles.emptyText}>No songs found</Text>
            </View>
          }
        />
      )}
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  container: {
    flex: 1,
    backgroundColor: BG,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginRight: 10,
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  backBtnText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  bookTitleBox: {
    flex: 1,
  },
  mainBookTitle: {
    color: TEXT,
    fontSize: 20,
    fontWeight: 'bold',
  },
  mainBookSubtitle: {
    color: MUTED,
    fontSize: 12,
    marginTop: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: TEXT,
    fontSize: 15,
    paddingVertical: 10,
  },
  clearBtn: {
    padding: 4,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  numberBadge: {
    minWidth: 42,
    minHeight: 42,
    paddingHorizontal: 5,
    borderRadius: 19,
    backgroundColor: BORDER,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  numberText: {
    color: TEXT,
    fontSize: 15,
    fontWeight: 'bold',
  },
  cardContent: {
    flex: 1,
  },
  titleText: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  sectionText: {
    color: ACCENT,
    fontSize: 12,
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    color: MUTED,
    marginTop: 12,
    fontSize: 16,
  },
});
