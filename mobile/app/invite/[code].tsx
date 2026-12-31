import { useTheme } from '../../store/theme.store';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useEffect } from 'react';
import { COLORS, SPACING } from '../../constants/colors';
import { useAuthStore } from '../../store/auth.store';
import { invitationService } from '../../services/invitation.service';

export default function InviteDeepLink() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { code } = useLocalSearchParams();
  const isAuthenticated = useAuthStore(state => state.isAuthenticated);

  useEffect(() => {
    async function processInvite() {
      if (!code || typeof code !== 'string') {
        router.replace('/');
        return;
      }

      try {
        // Validate the code just to be sure it's real
        await invitationService.validateCode(code.toUpperCase());
        
        if (isAuthenticated) {
          // If authenticated, we could auto-join here, or just send to join screen with code pre-filled
          // For now, let's just send them to join screen (we need to pass the code, but we don't have a param for that yet)
          // We can just rely on them copying it or we can pass it as a param in the future
          router.replace('/(onboarding)/join-church');
        } else {
          // If not authenticated, send to signup
          router.replace('/(auth)/signup');
        }
      } catch (err) {
        // Invalid code
        alert('Invalid or expired invite link');
        router.replace('/');
      }
    }

    processInvite();
  }, [code, isAuthenticated]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={themeColor(COLORS.primary)} />
      <Text style={styles.text}>Processing invite...</Text>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    color: COLORS.textMuted,
    marginTop: SPACING.md,
    fontSize: 16,
  }
});
