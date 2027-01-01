import { useTheme } from '../../store/theme.store';
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../../constants/colors';
import { supabase } from '../../lib/supabase';
import { useEffect, useRef, useState } from 'react';

export default function VerifyEmailScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { email, sent } = useLocalSearchParams<{ email?: string; sent?: string }>();
  const [code, setCode] = useState('');
  const [seconds, setSeconds] = useState(sent === '1' ? 60 : 0);
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function submit(resend = false) {
    if (!email || busy.current || (resend && seconds > 0)) return;
    if (!resend && !/^\d{6,10}$/.test(code)) {
      setMessage('Enter the numeric code from your email.');
      return;
    }
    busy.current = true;
    setMessage('');
    setLoading(true);
    try {
      if (resend) {
        const { error } = await supabase.auth.resend({ type: 'signup', email });
        if (error) {
          setMessage('Could not send a code. Wait a minute and try again.');
          return;
        }
        setCode('');
        setSeconds(60);
        setMessage('Check your inbox for the latest code.');
        return;
      }
      // The main auth listener routes the verified session to onboarding.
      const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error || !data.session) {
        setMessage(error?.status === 429 ? 'Too many attempts. Try again later.'
          : 'Invalid or expired code. Check your latest email or request another code.');
      }
    } catch {
      setMessage('Check your connection and try again.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: themeColor(COLORS.background, 'backgroundColor') }} contentContainerStyle={styles.container}>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={styles.card}>
        <Text style={styles.icon}>✉️</Text>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          {email ? 'Enter the verification code sent to ' + email + '. Check your spam folder too.' : 'Sign in again to request a code.'}
        </Text>
        {!!email && <>
          <TextInput accessibilityLabel="Email verification code" value={code} style={styles.input}
            keyboardType="number-pad" autoComplete="one-time-code" maxLength={10} editable={!loading}
            onChangeText={value => setCode(value.trim())} placeholder="Email code"
            placeholderTextColor={themeColor(COLORS.textMuted)} />
          <TouchableOpacity style={styles.button} onPress={() => submit()} disabled={loading}>
            {loading ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Verify and continue</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.backLink} onPress={() => submit(true)} disabled={loading || seconds > 0}>
            <Text style={styles.backText}>{seconds ? 'Resend in ' + seconds + 's' : 'Resend code'}</Text>
          </TouchableOpacity>
        </>}
        <TouchableOpacity style={styles.backLink} disabled={loading} onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.backText}>Back to login</Text>
        </TouchableOpacity>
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
  input: { width: '100%', fontSize: 20, textAlign: 'center', color: COLORS.text, backgroundColor: COLORS.background,
    padding: 14, borderRadius: 12, borderWidth: 1, borderColor: COLORS.surfaceLight, marginBottom: 16 },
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
