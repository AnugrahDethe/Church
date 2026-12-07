import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { useSidebarStore } from '../../store/sidebar.store';
import { useAuth } from '../../hooks/useAuth';
import { useOrganization } from '../../hooks/useOrganization';
import { supabase } from '../../lib/supabase';

export default function AdminLayout() {
  const { isAdminSidebarOpen, closeAdminSidebar } = useSidebarStore();
  const { profile, signOut } = useAuth();
  const { organization } = useOrganization();
  const [userEmail, setUserEmail] = useState<string | undefined>();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserEmail(session?.user?.email);
    });
  }, []);

  const firstName = profile?.full_name?.split(' ')[0] || 'Admin';
  const initial = (profile?.full_name?.charAt(0) ?? 'A').toUpperCase();

  const handleLogout = async () => {
    closeAdminSidebar();
    setTimeout(async () => {
      await signOut();
    }, 180);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0D0F1E' }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#0D0F1E' },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
      </Stack>

      <AdminSidebar
        visible={isAdminSidebarOpen}
        onClose={closeAdminSidebar}
        name={profile?.full_name ?? firstName}
        email={userEmail}
        initial={initial}
        churchName={organization?.name}
        role="Church Administrator"
        onLogout={handleLogout}
      />
    </View>
  );
}
