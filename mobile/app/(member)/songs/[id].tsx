import { useTheme } from '../../../store/theme.store';
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import SongDetail from '../../../components/songbook/SongDetail';
import { View, StyleSheet } from 'react-native';
import { useSongbookStore } from '../../../store/songbook.store';

export default function MemberSongDetailScreen() {
  const { styles } = useTheme(baseStyles);
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const songNumber = parseInt(id as string, 10);
  const { selectedBookId, setSelectedSongNumber } = useSongbookStore();
  
  const handleGoBack = () => {
    setSelectedSongNumber(null);
    router.replace('/(member)/songs');
  };

  return (
    <View style={styles.container}>
      <SongDetail 
        bookId={selectedBookId ?? undefined}
        songNumber={songNumber} 
        onGoBack={handleGoBack}
        onSelectSong={(num) => router.replace(`/(member)/songs/${num}`)}
      />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D1521' }
});

