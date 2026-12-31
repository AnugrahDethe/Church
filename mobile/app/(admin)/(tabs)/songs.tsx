import { useTheme } from '../../../store/theme.store';
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import SongBooksDirectory from '../../../components/songbook/SongBooksDirectory';
import SongsList from '../../../components/songbook/SongsList';
import SongDetail from '../../../components/songbook/SongDetail';
import { useSongbookStore } from '../../../store/songbook.store';

export default function AdminSongsScreen() {
  const { styles } = useTheme(baseStyles);
  const router = useRouter();
  const {
    selectedBookId,
    selectedBookTitle,
    selectedBookSubtitle,
    selectedSongNumber,
    setSelectedBook,
    setSelectedBookId,
    setSelectedSongNumber,
  } = useSongbookStore();

  return (
    <View style={styles.container}>
      {selectedSongNumber !== null ? (
        <SongDetail 
          bookId={selectedBookId ?? undefined}
          songNumber={selectedSongNumber}
          onGoBack={() => setSelectedSongNumber(null)}
          onSelectSong={(num) => setSelectedSongNumber(num)}
        />
      ) : selectedBookId !== null ? (
        <SongsList 
          bookId={selectedBookId}
          onSongPress={(songNumber) => setSelectedSongNumber(songNumber)}
          onBackToBooks={() => setSelectedBookId(null)}
          bookTitle={selectedBookTitle}
          bookSubtitle={selectedBookSubtitle}
        />
      ) : (
        <SongBooksDirectory 
          isAdmin
          onSelectBook={(book) => setSelectedBook(book)}
        />
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D1521' }
});

