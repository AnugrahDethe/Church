import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import SongDetail from '../../../components/songbook/SongDetail';
import { View, StyleSheet } from 'react-native';
import { useSongbookStore } from '../../../store/songbook.store';

export default function MemberSongDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const songNumber = parseInt(id as string, 10);
  const { selectedBookId, setSelectedSongNumber, setSelectedBookId } = useSongbookStore();
  
  const handleGoBack = () => {
    setSelectedSongNumber(null);
    setSelectedBookId('sionachi-gite');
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D1521' }
});

