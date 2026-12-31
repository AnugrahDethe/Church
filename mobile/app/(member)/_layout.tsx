import { useTheme } from '../../store/theme.store';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import MemberSidebar from '../../components/member/MemberSidebar';
import { useSidebarStore } from '../../store/sidebar.store';
import { useAuth } from '../../hooks/useAuth';
import { useOrganization } from '../../hooks/useOrganization';
import { supabase } from '../../lib/supabase';

export default function MemberLayout() {
  const { themeColor } = useTheme();
  const { isMemberSidebarOpen, closeMemberSidebar } = useSidebarStore();
  const { profile, signOut } = useAuth();
  const { organization } = useOrganization();
  const [userEmail, setUserEmail] = useState<string | undefined>();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserEmail(session?.user?.email);
    });
  }, []);

  const firstName = profile?.full_name?.split(' ')[0] || 'Friend';
  const initial = firstName.charAt(0).toUpperCase();

  const handleLogout = async () => {
    closeMemberSidebar();
    setTimeout(async () => {
      await signOut();
    }, 180);
  };

  return (
    <View style={{ flex: 1, backgroundColor: themeColor('#0D1521', 'backgroundColor') }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: themeColor('#0D1521', 'backgroundColor') },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
      </Stack>

      <MemberSidebar
        visible={isMemberSidebarOpen}
        onClose={closeMemberSidebar}
        name={profile?.full_name || firstName}
        email={userEmail}
        initial={initial}
        churchName={organization?.name}
        churchCode={organization?.church_code}
        onLogout={handleLogout}
      />
    </View>
  );
}
