import { useTheme } from '../../store/theme.store';
import { StyleSheet, Text } from 'react-native';
import { COLORS } from '../../constants/colors';

export const DEVELOPER_NAME = 'Vivern Lab';

export default function DeveloperCredit() {
  const { styles } = useTheme(baseStyles);
  return (
    <Text style={styles.credit}>
      Developed by <Text style={styles.name}>{DEVELOPER_NAME}</Text>
    </Text>
  );
}

const baseStyles = StyleSheet.create({
  credit: { textAlign: 'center', marginTop: 20, color: COLORS.textMuted, fontSize: 13 },
  name: { color: '#c4b5fd', fontWeight: '700' },
});
