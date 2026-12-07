import { Stack } from 'expo-router';

export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="create-church" />
      <Stack.Screen name="join-church" />
    </Stack>
  );
}
