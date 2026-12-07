import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface QuickTileProps {
  iconName: string;
  IconComponent: any;
  label: string;
  color: string;
  bg: string;
  iconColor: string;
  onPress?: () => void;
}

export default function QuickTile({ iconName, IconComponent, label, color, bg, iconColor, onPress }: QuickTileProps) {
  return (
    <TouchableOpacity style={styles.tile} activeOpacity={0.75} onPress={onPress}>
      <View style={[styles.tileIconWrap, { backgroundColor: bg }]}>
        <IconComponent name={iconName} size={22} color={iconColor} />
      </View>
      <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit={true} minimumFontScale={0.7}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: '48%',
    backgroundColor: '#13192B', // CARD
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#1E2A3A',
  },
  tileIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileLabel: { fontSize: 15, fontWeight: '600', color: '#F0F4FF', flex: 1 },
});
