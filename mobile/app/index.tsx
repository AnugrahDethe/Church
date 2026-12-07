import { View, ActivityIndicator } from 'react-native';
import { COLORS } from '../constants/colors';

// The routing is handled by the AuthGuard in _layout.tsx
// This screen just shows a spinner while the initial routing happens
export default function Index() {
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator size="large" color={COLORS.primary} />
    </View>
  );
}
