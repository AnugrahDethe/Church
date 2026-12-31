import { useTheme } from '../store/theme.store';
import { View, ActivityIndicator } from 'react-native';
import { COLORS } from '../constants/colors';

// The routing is handled by the AuthGuard in _layout.tsx
// This screen just shows a spinner while the initial routing happens
export default function Index() {
  const { themeColor } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: themeColor(COLORS.background, 'backgroundColor'), justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator size="large" color={themeColor(COLORS.primary)} />
    </View>
  );
}
