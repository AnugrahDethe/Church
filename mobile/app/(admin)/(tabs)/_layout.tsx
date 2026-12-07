import { Tabs } from 'expo-router';
import AdminTabBar from '../../../components/admin/AdminTabBar';

export default function AdminTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: '#0D0F1E' },
      }}
      tabBar={props => <AdminTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="bible" options={{ title: 'Bible' }} />
      <Tabs.Screen name="songs" options={{ title: 'Songs' }} />
      <Tabs.Screen name="prayer" options={{ title: 'Prayer' }} />
      <Tabs.Screen name="announcements" options={{ title: 'Updates' }} />
    </Tabs>
  );
}
