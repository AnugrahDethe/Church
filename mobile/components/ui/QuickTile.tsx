import { useTheme } from '../../store/theme.store';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface QuickTileProps {
  width: number | '100%';
  iconName: string;
  IconComponent: any;
  label: string;
  color: string;
  bg: string;
  iconColor: string;
  onPress?: () => void;
}

export default function QuickTile({ width, iconName, IconComponent, label, color, bg, iconColor, onPress }: QuickTileProps) {
  const { styles, themeColor } = useTheme(baseStyles);
  return (
    <TouchableOpacity style={[styles.tile, { width }, typeof width === 'number' && width < 220 && styles.compact]} activeOpacity={0.75} onPress={onPress}>
      <View style={[styles.tileIconWrap, { backgroundColor: themeColor(bg, 'backgroundColor') }]}>
        <IconComponent name={iconName} size={22} color={themeColor(iconColor)} />
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  tile: {
    backgroundColor: '#13192B', // CARD
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#1E2A3A',
  },
  compact: { flexDirection: 'column', alignItems: 'flex-start', padding: 12, gap: 8 },
  tileIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileLabel: { fontSize: 15, fontWeight: '600', color: '#F0F4FF', flexShrink: 1 },
});
