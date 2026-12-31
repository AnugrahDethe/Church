import { useTheme } from '../../store/theme.store';
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../../constants/colors';
import { supabase } from '../../lib/supabase';
import { CONFIG } from '../../constants/config';
import { useState } from 'react';

export default function VerifyEmailScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function resend() {
    if (!email || loading) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup', email, options: { emailRedirectTo: CONFIG.EMAIL_REDIRECT_URL },
      });
      setMessage(error ? 'Could not resend. Wait a minute and try again.' : 'Check your inbox for the latest link.');
    } catch {
      setMessage('Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: themeColor(COLORS.background, 'backgroundColor') }} contentContainerStyle={styles.container}>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={styles.card}>
        <Text style={styles.icon}>✉️</Text>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          Open the verification link in your email. Once your email is confirmed, come back here to sign in.
        </Text>
        <TouchableOpacity style={styles.button} onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.buttonText}>Continue to sign in</Text>
        </TouchableOpacity>
        {!!email && <TouchableOpacity style={styles.backLink} onPress={resend} disabled={loading}>
          {loading ? <ActivityIndicator color={themeColor(COLORS.primary)} /> : <Text style={styles.backText}>Resend verification email</Text>}
        </TouchableOpacity>}
        {!!message && <Text accessibilityRole="alert" style={styles.subtitle}>{message}</Text>}
      </View>
    </ScrollView>
  );
}

const baseStyles = StyleSheet.create({
  container: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: COLORS.background, justifyContent: 'center', padding: SPACING.lg },
  card: { backgroundColor: COLORS.surface, padding: SPACING.xl, borderRadius: 24, alignItems: 'center' },
  icon: { fontSize: 48, marginBottom: SPACING.md },
  title: { fontSize: 24, fontWeight: 'bold', color: COLORS.text, marginBottom: SPACING.sm },
  subtitle: { fontSize: 16, color: COLORS.textMuted, textAlign: 'center', marginBottom: SPACING.xl, lineHeight: 24 },
  button: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  backLink: { padding: SPACING.sm },
  backText: { color: COLORS.primaryLight, fontSize: 14 }
});
