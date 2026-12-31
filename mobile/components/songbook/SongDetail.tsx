import { useTheme } from '../../store/theme.store';
import React, { useState, useEffect, useRef } from 'react';
import { Image, View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, PanResponder, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { HINDI_SONGBOOK_ID, BUILTIN_SONGBOOK_ID, SongbookService, Song } from '../../services/songbook.service';
import { useOrganization } from '../../hooks/useOrganization';

const BG = '#0D1521';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const ACCENT = '#F66B5B';
const CARD = '#13192B';
const BORDER = '#1E293B';
const VERSE_BG = '#182035';
const VERSE_BORDER = '#2E3D60';

interface SongDetailProps {
  bookId?: string;
  songNumber: number;
  onGoBack?: () => void;
  onSelectSong?: (songNumber: number) => void;
}

interface StanzaItem {
  isChorus: boolean;
  text: string;
}

function parseLyrics(lyrics: string): StanzaItem[] {
  if (!lyrics) return [];
  const blocks = lyrics
    .split(/\n\n+/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
  return blocks.map((block, idx) => {
    const startsWithStanzaNum = /^[0-9०-९]{1,2}\s*[.),]\s+/.test(block);
    const isChorus =
      /धृ|कोरस|chorus|refrain/i.test(block) ||
      (idx === 0 && blocks.length > 1 && !startsWithStanzaNum);
    return { isChorus, text: block };
  });
}

export default function SongDetail({ bookId = BUILTIN_SONGBOOK_ID, songNumber, onGoBack, onSelectSong }: SongDetailProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { orgId } = useOrganization();
  const [showPrint, setShowPrint] = useState(false);
  const [song, setSong] = useState<Song | null>(null);
  const [songNumbers, setSongNumbers] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSong();
  }, [songNumber, bookId, orgId]);

  const loadSong = async () => {
    setLoading(true);
    const [result, allSongs] = await Promise.all([
      SongbookService.getSongByNumber(songNumber, bookId, orgId ?? undefined),
      SongbookService.getSongs(bookId, orgId ?? undefined),
    ]);
    setSong(result);
    setSongNumbers(allSongs.map((s) => s.song_number));
    setLoading(false);
  };

  const currentIndex = songNumbers.indexOf(songNumber);
  const prevSongNumber = currentIndex > 0 ? songNumbers[currentIndex - 1] : null;
  const nextSongNumber =
    currentIndex >= 0 && currentIndex < songNumbers.length - 1
      ? songNumbers[currentIndex + 1]
      : null;

  const handleBack = () => {
    if (onGoBack) {
      onGoBack();
    } else {
      router.back();
    }
  };

  const handleNext = () => {
    if (nextSongNumber !== null) {
      if (onSelectSong) {
        onSelectSong(nextSongNumber);
      } else {
        router.replace(`/(member)/songs/${nextSongNumber}`);
      }
    }
  };

  const handlePrev = () => {
    if (prevSongNumber !== null) {
      if (onSelectSong) {
        onSelectSong(prevSongNumber);
      } else {
        router.replace(`/(member)/songs/${prevSongNumber}`);
      }
    }
  };

  const navigation = useRef({ handleBack, handleNext });
  navigation.current = { handleBack, handleNext };

  // PanResponder to handle horizontal swipe gestures (Swipe Right -> Back to list, Swipe Left -> Next song)
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > 30 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 60) {
          // Swipe Right -> Back to Song List
          navigation.current.handleBack();
        } else if (gestureState.dx < -60) {
          // Swipe Left -> Next Song
          navigation.current.handleNext();
        }
      },
    })
  ).current;

  const topPadding = Math.max(insets.top, Platform.OS === 'ios' ? 44 : 16);

  if (loading) {
    return (
      <View style={[styles.safe, styles.centered, { paddingTop: topPadding }]}>
        <ActivityIndicator size="large" color={themeColor(ACCENT)} />
      </View>
    );
  }

  if (!song) {
    return (
      <View style={[styles.safe, styles.centered, { paddingTop: topPadding }]}>
        <Ionicons name="alert-circle-outline" size={48} color={themeColor(MUTED)} />
        <Text style={styles.errorText}>Song not found</Text>
        <TouchableOpacity style={[styles.backHeaderBtn, { marginTop: 16 }]} onPress={handleBack}>
          <Ionicons name="arrow-back" size={18} color={themeColor(TEXT)} />
          <Text style={styles.backBtnText}>मागे (Back)</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const hindi = bookId === HINDI_SONGBOOK_ID;
  const print = hindi && showPrint
    ? (require('../../assets/data/hindi-print') as typeof import('../../assets/data/hindi-print')).hindiPrint[song.song_number]
    : undefined;
  const stanzas = parseLyrics(song.lyrics);

  return (
    <View style={[styles.safe, { paddingTop: topPadding }]}>
      <View style={styles.container} {...panResponder.panHandlers}>
        {/* Sticky Top Header Navigation Bar with Clear Back Button */}
        <View style={styles.topNavHeader}>
          <TouchableOpacity style={styles.backHeaderBtn} onPress={handleBack} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={20} color={themeColor(TEXT)} />
            <Text style={styles.backBtnText}>{hindi ? 'गीत सूची' : 'गीते (Songs)'}</Text>
          </TouchableOpacity>

          <View style={styles.songNavGroup}>
            <TouchableOpacity 
              style={[styles.navArrow, prevSongNumber === null && styles.disabledNav]} 
              onPress={handlePrev}
              disabled={prevSongNumber === null}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-back" size={18} color={themeColor(prevSongNumber === null ? MUTED : TEXT)} />
            </TouchableOpacity>

            <Text style={styles.songNavTitle}>गीत {song.song_number}</Text>

            <TouchableOpacity 
              style={[styles.navArrow, nextSongNumber === null && styles.disabledNav]} 
              onPress={handleNext}
              disabled={nextSongNumber === null}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-forward" size={18} color={themeColor(nextSongNumber === null ? MUTED : TEXT)} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView key={songNumber} style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {hindi && (
            <View style={styles.editionRow}>
              <Text style={styles.pageNumber}>पृष्ठ {song.printed_page}</Text>
              <TouchableOpacity
                style={styles.printToggle}
                accessibilityRole="button"
                onPress={() => setShowPrint(value => !value)}
              >
                <Ionicons name={print ? 'text' : 'book-outline'} size={18} color={themeColor(ACCENT)} />
                <Text style={styles.printLabel}>{print ? 'गीत का टेक्स्ट देखें' : 'मुद्रित गीत देखें'}</Text>
              </TouchableOpacity>
            </View>
          )}
          {print ? (
            <Image
              source={print.source}
              accessibilityLabel={song.title}
              resizeMode="contain"
              style={{ width: '100%', aspectRatio: print.ratio, backgroundColor: '#fff' }}
            />
          ) : (
            <>
              {/* Simple Scripture / Psalm Reference */}
              {song.verse?.trim() ? (
                <Text style={styles.simpleVerseText}>{song.verse.trim()}</Text>
              ) : null}

              {/* Clean, Simple Lyrics Layout */}
              <View style={styles.simpleLyricsWrap}>
                {stanzas.map((stanza, idx) => {
                  const numMatch = stanza.text.match(/^([0-9०-९]{1,2}\s*[.),]+)\s*([\s\S]+)$/);
                  if (stanza.isChorus) {
                    const cleanedChorus = stanza.text.replace(/^(?:॥\s*धृ\s*॥|धृ\.?:?|chorus\s*:?|कोरस\s*:?)\s*/i, '');
                    return (
                      <View
                        key={idx}
                        style={[styles.simpleStanzaBlock, idx === stanzas.length - 1 ? styles.lastBlock : null]}
                      >
                        <Text style={styles.simpleChorusText}>
                          <Text style={styles.simpleChorusLabel}>{hindi ? 'कोरस: ' : 'Chorus: '}</Text>
                          {cleanedChorus}
                        </Text>
                      </View>
                    );
                  }

                  return (
                    <View
                      key={idx}
                      style={[styles.simpleStanzaBlock, idx === stanzas.length - 1 ? styles.lastBlock : null]}
                    >
                      {numMatch ? (
                        <Text style={styles.simpleStanzaText}>
                          <Text style={styles.simpleStanzaNumber}>{numMatch[1]} </Text>
                          {numMatch[2]}
                        </Text>
                      ) : (
                        <Text style={styles.simpleStanzaText}>{stanza.text}</Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>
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
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  topNavHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: CARD,
  },
  backHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
  },
  backBtnText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  songNavGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledNav: {
    opacity: 0.3,
  },
  songNavTitle: {
    color: ACCENT,
    fontSize: 14,
    fontWeight: '800',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 8,
  },
  numberBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: CARD,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: ACCENT,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 4,
  },
  numberText: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: 'bold',
  },
  titleText: {
    color: TEXT,
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    lineHeight: 30,
    paddingHorizontal: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionBadge: {
    backgroundColor: 'rgba(246, 107, 91, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(246, 107, 91, 0.3)',
  },
  sectionText: {
    color: ACCENT,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  pageBadge: {
    backgroundColor: CARD,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  pageText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '500',
  },
  verseBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: VERSE_BG,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: VERSE_BORDER,
  },
  verseIcon: {
    marginRight: 10,
    marginTop: 2,
  },
  verseText: {
    flex: 1,
    color: '#D1DCF0',
    fontSize: 15,
    fontStyle: 'italic',
    lineHeight: 22,
  },
  lyricsCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 20,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  chorusBlock: {
    marginBottom: 22,
    backgroundColor: 'rgba(246, 107, 91, 0.08)',
    borderLeftWidth: 3.5,
    borderLeftColor: ACCENT,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  chorusText: {
    color: '#F0F4FF',
    fontSize: 18,
    fontWeight: 'bold',
    lineHeight: 29,
    letterSpacing: 0.2,
  },
  stanzaBlock: {
    marginBottom: 22,
    paddingHorizontal: 4,
  },
  stanzaText: {
    color: '#E2E8F0',
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 29,
    letterSpacing: 0.2,
  },
  editionRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    justifyContent: 'space-between', gap: 8, marginBottom: 12,
  },
  pageNumber: { fontSize: 14, color: MUTED },
  printToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: CARD,
  },
  printLabel: { color: TEXT, fontWeight: '600', flexShrink: 1 },
  simpleVerseText: {
    color: '#60A5FA',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 16,
    lineHeight: 22,
  },
  simpleLyricsWrap: {
    paddingBottom: 24,
  },
  simpleStanzaBlock: {
    marginBottom: 22,
  },
  simpleChorusLabel: {
    color: '#F0F4FF',
    fontWeight: '800',
  },
  simpleChorusText: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 29,
  },
  simpleStanzaNumber: {
    color: '#F0F4FF',
    fontWeight: '800',
  },
  simpleStanzaText: {
    color: '#E2E8F0',
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 29,
  },
  lastBlock: {
    marginBottom: 0,
  },
  errorText: {
    color: MUTED,
    fontSize: 18,
    marginTop: 12,
  }
});
