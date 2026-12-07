import { Stack } from 'expo-router';

export default function BibleLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0D1521' },
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
      }}
    >
      <Stack.Screen name="languages" />
      <Stack.Screen name="versions" />
      <Stack.Screen name="chapters" />
      <Stack.Screen name="reader" />
      <Stack.Screen name="search" />
    </Stack>
  );
}
