import { useTheme } from '../../store/theme.store';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { Stack } from 'expo-router';

export default function AuthLayout() {
  const { themeColor } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColor(COLORS.background, 'backgroundColor') }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="verify-email" />
      </Stack>
    </SafeAreaView>
  );
}
