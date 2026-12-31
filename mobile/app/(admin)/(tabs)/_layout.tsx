import { useTheme } from '../../../store/theme.store';
import { Tabs } from 'expo-router';
import AdminTabBar from '../../../components/admin/AdminTabBar';

export default function AdminTabsLayout() {
  const { themeColor } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: themeColor('#0D0F1E', 'backgroundColor') },
      }}
      tabBar={props => <AdminTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="meetings" options={{ title: 'Meetings' }} />
      <Tabs.Screen name="bible" options={{ href: null }} />
      <Tabs.Screen name="songs" options={{ title: 'Songs' }} />
      <Tabs.Screen name="prayer" options={{ title: 'Prayer' }} />
      <Tabs.Screen name="announcements" options={{ title: 'Updates' }} />
    </Tabs>
  );
}
