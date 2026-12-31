import { useTheme } from '../../../../store/theme.store';
﻿import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, PanResponder, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useMemo, useRef } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBibleStore } from '../../../../store/bible.store';

const BG = '#0D1521';
const CARD = '#13192B';
const ACCENT = '#5B8EFF';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2A3A';

export default function ReaderScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const insets = useSafeAreaInsets();
  const { bibleId, chapterId, bookName, chapterNum } = useLocalSearchParams<{
    bibleId: string; chapterId: string; bookName: string; chapterNum: string;
  }>();

  const { currentChapter, loadChapter, isLoading, error } = useBibleStore();

  useEffect(() => {
    if (bibleId && chapterId) loadChapter(bibleId, chapterId);
  }, [bibleId, chapterId]);

  const goToChapter = (chId: string, bookN: string, chNum: string) => {
    router.replace({
      pathname: '/(member)/bible/reader',
      params: { bibleId, chapterId: chId, bookName: bookN, chapterNum: chNum },
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dx) > 35 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dx > 60) {
          // Swipe Right -> Previous chapter or back
          if (currentChapter?.previous) {
            goToChapter(currentChapter.previous.id, bookName, currentChapter.previous.number);
          } else {
            router.back();
          }
        } else if (gestureState.dx < -60) {
          // Swipe Left -> Next chapter
          if (currentChapter?.next) {
            goToChapter(currentChapter.next.id, bookName, currentChapter.next.number);
          }
        }
      },
    })
  ).current;

  const parsedContent = useMemo(() => {
    if (!currentChapter?.content) return null;
    try {
      return JSON.parse(currentChapter.content);
    } catch (e) {
      return null;
    }
  }, [currentChapter?.content]);

  const renderContentNode = (node: any, idx: number) => {
    if (typeof node === 'string') {
      return <Text key={idx}>{node}</Text>;
    }
    if (node.text) {
      return <Text key={idx} style={node.poem ? { paddingLeft: node.poem * 10, fontStyle: 'italic' } : {}}>{node.text}</Text>;
    }
    if (node.noteId !== undefined) {
      return <Text key={idx} style={styles.footnoteMarker}>[{node.noteId}]</Text>;
    }
    if (node.lineBreak) {
      return <Text key={idx}>{'\n'}</Text>;
    }
    return null;
  };

  const renderBlock = (block: any, idx: number) => {
    if (block.type === 'heading') {
      return (
        <Text key={idx} style={styles.heading}>
          {block.content?.map(renderContentNode)}
        </Text>
      );
    }
    if (block.type === 'line_break') {
      return <Text key={idx} style={styles.lineBreak}>{'\n'}</Text>;
    }
    if (block.type === 'verse') {
      return (
        <Text key={idx} style={styles.verseBlock}>
          <Text style={styles.verseNumber}>{block.number} </Text>
          {block.content?.map((node: any, nIdx: number) => renderContentNode(node, nIdx))}
        </Text>
      );
    }
    return null;
  };

  const topPadding = Math.max(insets.top, Platform.OS === 'ios' ? 44 : 16);

  return (
    <View style={[styles.safe, { paddingTop: topPadding }]} {...panResponder.panHandlers}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="chevron-back" size={24} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{bookName} {chapterNum}</Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading && (
        <View style={styles.center}>
          <ActivityIndicator color={themeColor(ACCENT)} size="large" />
          <Text style={styles.loadingText}>Loading chapter...</Text>
        </View>
      )}

      {error && !isLoading && (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
          <Text style={styles.errorText}>Unable to load this chapter.</Text>
          <TouchableOpacity onPress={() => bibleId && chapterId && loadChapter(bibleId, chapterId)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isLoading && !error && currentChapter && parsedContent && (
        <>
          <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent} showsVerticalScrollIndicator={false}>
            <Text style={styles.readerTextGroup}>
              {parsedContent.map((block: any, idx: number) => renderBlock(block, idx))}
            </Text>
          </ScrollView>

          {/* Copyright attribution */}
          {currentChapter.copyright && (
            <View style={styles.copyrightBar}>
              <Text style={styles.copyrightText} numberOfLines={2}>
                {currentChapter.copyright}
              </Text>
            </View>
          )}

          {/* Prev / Next navigation */}
          <View style={styles.navBar}>
            <TouchableOpacity
              style={[styles.navBtn, !currentChapter.previous && styles.navBtnDisabled]}
              disabled={!currentChapter.previous}
              onPress={() => {
                const prev = currentChapter.previous!;
                goToChapter(prev.id, bookName, prev.number);
              }}
            >
              <Ionicons name="chevron-back" size={20} color={themeColor(currentChapter.previous ? TEXT : MUTED)} />
              <Text style={[styles.navText, !currentChapter.previous && { color: themeColor(MUTED) }]}>Previous</Text>
            </TouchableOpacity>

            <Text style={styles.chapterRef}>{currentChapter.reference}</Text>

            <TouchableOpacity
              style={[styles.navBtn, styles.navBtnRight, !currentChapter.next && styles.navBtnDisabled]}
              disabled={!currentChapter.next}
              onPress={() => {
                const next = currentChapter.next!;
                goToChapter(next.id, bookName, next.number);
              }}
            >
              <Text style={[styles.navText, !currentChapter.next && { color: themeColor(MUTED) }]}>Next</Text>
              <Ionicons name="chevron-forward" size={20} color={themeColor(currentChapter.next ? TEXT : MUTED)} />
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingTop: 12, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: 'bold', color: TEXT },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  loadingText: { color: MUTED, marginTop: 12, fontSize: 14 },
  errorText: { color: '#FF6B6B', fontSize: 15, textAlign: 'center', marginTop: 12 },
  retryBtn: { marginTop: 16, backgroundColor: ACCENT, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10 },
  retryText: { color: '#fff', fontWeight: '600' },
  
  readerScroll: { flex: 1, backgroundColor: BG },
  readerContent: { padding: 16, paddingBottom: 40 },
  readerTextGroup: { color: TEXT, fontSize: 18, lineHeight: 28, fontFamily: 'Georgia' },
  heading: { color: MUTED, fontSize: 14, fontWeight: 'bold', marginTop: 24, marginBottom: 8, letterSpacing: 1 },
  verseBlock: { marginBottom: 12 },
  verseNumber: { color: ACCENT, fontSize: 12, fontWeight: 'bold', lineHeight: 28 },
  lineBreak: { height: 16 },
  footnoteMarker: { color: ACCENT, fontSize: 12, lineHeight: 18 },

  copyrightBar: { paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: BORDER, backgroundColor: CARD },
  copyrightText: { fontSize: 10, color: MUTED, textAlign: 'center', lineHeight: 14 },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderTopWidth: 1, borderTopColor: BORDER, backgroundColor: CARD },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  navBtnRight: {},
  navBtnDisabled: { opacity: 0.35 },
  navText: { fontSize: 14, color: TEXT, fontWeight: '500' },
  chapterRef: { fontSize: 14, color: MUTED, fontWeight: '600' },
});
