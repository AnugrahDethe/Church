import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { Stack } from 'expo-router';

export default function OnboardingLayout() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.background }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="create-church" />
        <Stack.Screen name="join-church" />
      </Stack>
    </SafeAreaView>
  );
}
