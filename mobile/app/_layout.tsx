import { preloadSongbooks } from '../services/songbook-preload';
import { useTheme } from '../store/theme.store';
import { Stack, router, useSegments, Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../constants/colors';
import { isAdminRole } from '../utils/roles';
import { useNotifications } from '../hooks/useNotifications';
import NotificationBanner from '../components/ui/NotificationBanner';
import MeetingOverlay from '../components/meetings/MeetingOverlay';

function AuthGuard() {
  const { themeColor } = useTheme();
  const { isInitialized, isAuthenticated, memberships, activeMembership } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (isAuthenticated) preloadSongbooks();
  }, [isAuthenticated]);

  // Active organization id for real-time notifications
  const orgId = activeMembership()?.organization?.id;
  useNotifications(orgId);

  useEffect(() => {
    if (!isInitialized) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inOnboardingGroup = segments[0] === '(onboarding)';
    const inAdminGroup = segments[0] === '(admin)';
    const inMemberGroup = segments[0] === '(member)';
    const isInviteDeepLink = segments[0] === 'invite';

    // ── Rule 1: Not authenticated → Login ──────────────────────────────
    if (!isAuthenticated) {
      if (!inAuthGroup && !isInviteDeepLink) {
        router.replace('/(auth)/login');
      }
      return;
    }

    // ── Rule 2: Authenticated but no memberships → Onboarding ──────────
    if (memberships.length === 0) {
      if (!inOnboardingGroup) {
        router.replace('/(onboarding)/create-church');
      }
      return;
    }

    // ── Rule 3: Authenticated with membership → role-based portal ───────
    // Role comes exclusively from the backend session-bootstrap response.
    // The frontend NEVER assigns or overrides roles.
    const roleName = activeMembership()?.role?.name ?? null;
    const userIsAdmin = isAdminRole(roleName);

    // If currently on wrong portal or on an unrouted screen, redirect
    if (inAuthGroup || inOnboardingGroup) {
      // Came from login/onboarding — always redirect to correct portal
      router.replace(userIsAdmin ? '/(admin)' : '/(member)');
      return;
    }

    if (!inAdminGroup && !inMemberGroup && !isInviteDeepLink) {
      // On root or unknown path — redirect to correct portal
      router.replace(userIsAdmin ? '/(admin)' : '/(member)');
      return;
    }

    // Guard against a MEMBER manually navigating to /(admin)
    if (inAdminGroup && !userIsAdmin) {
      router.replace('/(member)');
      return;
    }

    // Guard against an admin navigating to /(member) (optional — allow it)
    // We intentionally do NOT redirect admins away from member portal in case
    // they want to preview what members see.

  }, [isInitialized, isAuthenticated, memberships, segments]);

  if (!isInitialized) {
    return (
      <View style={{ flex: 1, backgroundColor: themeColor(COLORS.background, 'backgroundColor'), justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={themeColor(COLORS.primary)} />
      </View>
    );
  }

  return (
    <>
      <NotificationBanner />
      <Slot />
      <MeetingOverlay />
    </>
  );
}

export default function RootLayout() {
  const { themeColor, dark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: themeColor(COLORS.background, 'backgroundColor') }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={{ flex: 1, width: '100%', maxWidth: 960, alignSelf: 'center' }}>
        <AuthGuard />
      </View>
    </View>
  );
}

