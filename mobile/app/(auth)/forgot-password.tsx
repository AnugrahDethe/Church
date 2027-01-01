import { useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { createClient } from '@supabase/supabase-js';
import { CONFIG } from '../../constants/config';
import { useTheme } from '../../store/theme.store';
import { COLORS, SPACING } from '../../constants/colors';

function recoveryClient() {
  // Never let recovery trigger the main client's signed-in navigation.
  return createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storageKey: 'mychurchly-recovery', flowType: 'implicit' },
  }).auth;
}

export default function ForgotPasswordScreen() {
  const { styles, dark } = useTheme(baseStyles);
  const [auth] = useState(recoveryClient);
  const [step, setStep] = useState<'email' | 'code' | 'password' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  useEffect(() => () => {
    void auth.signOut({ scope: 'local' }).catch(() => {});
  }, [auth]);

  async function submit(resend = false) {
    if (busy.current) return;
    const address = email.trim();
    setError('');
    busy.current = true;
    setLoading(true);
    try {
      if (step === 'email' || resend) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError('Enter a valid email address.');
        const result = await auth.resetPasswordForEmail(address);
        if (result.error) throw result.error;
        setEmail(address);
        setCode('');
        setSeconds(60);
        setStep('code');
      } else if (step === 'code') {
        if (!/^\d{6,10}$/.test(code)) return setError('Enter the numeric code from your email.');
        const result = await auth.verifyOtp({ type: 'recovery', email: address, token: code });
        if (result.error) throw result.error;
        if (!result.data.session) return setError('Request a new code and try again.');
        setCode('');
        setStep('password');
      } else if (step === 'password') {
        if (password.length < 6) return setError('Use at least 6 characters.');
        if (password !== confirm) return setError('Passwords do not match.');
        const result = await auth.updateUser({ password });
        if (result.error) throw result.error;
        setPassword('');
        setConfirm('');
        setStep('done');
        void auth.signOut({ scope: 'global' }).catch(() => {});
      }
    } catch (e: any) {
      if (e?.status === 429) setError('Too many attempts. Wait a minute and try again.');
      else if (e?.code === 'otp_expired') setError('Invalid or expired code. Check the latest email or request another.');
      else if (step === 'password' && [401, 403].includes(e?.status)) {
        setPassword('');
        setConfirm('');
        setStep('email');
        setError('Your reset session expired. Request another code.');
      } else setError(e?.message || 'Check your connection and try again.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  const title = { email: 'Forgot password?', code: 'Check your email', password: 'Choose a new password', done: 'Password updated' };
  const detail = {
    email: 'Enter the email you use for MyChurchly.',
    code: 'If an account exists for ' + email + ', we sent a reset code. Enter it below. Check your spam folder too.',
    password: 'Use at least 6 characters and choose a password you have not used before.',
    done: 'Sign in with your new password.',
  };
  const action = { email: 'Send reset code', code: 'Verify code', password: 'Save new password', done: 'Back to login' };
  const login = () => router.replace('/(auth)/login');

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.title}>{title[step]}</Text>
        <Text style={styles.subtitle}>{detail[step]}</Text>
        {step === 'email' && <>
          <Text style={styles.label}>Email address</Text>
          <TextInput style={styles.input} accessibilityLabel="Email address" value={email} onChangeText={setEmail}
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
            editable={!loading} onSubmitEditing={() => submit()} />
        </>}
        {step === 'code' && <>
          <Text style={styles.label}>Email code</Text>
          <TextInput style={styles.input} accessibilityLabel="Email code" maxLength={10} value={code} onChangeText={v => setCode(v.trim())}
            keyboardType="number-pad" autoComplete="one-time-code" editable={!loading} />
        </>}
        {step === 'password' && <>
          {['New password', 'Confirm new password'].map((label, index) => (
            <View key={label}>
              <Text style={styles.label}>{label}</Text>
              <TextInput accessibilityLabel={label} style={styles.input} value={index ? confirm : password}
                onChangeText={index ? setConfirm : setPassword} editable={!loading} autoCapitalize="none"
                secureTextEntry={!visible} autoComplete="new-password" autoCorrect={false} />
            </View>
          ))}
          <TouchableOpacity onPress={() => setVisible(!visible)}>
            <Text style={styles.link}>{visible ? 'Hide passwords' : 'Show passwords'}</Text>
          </TouchableOpacity>
        </>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <TouchableOpacity style={styles.button} disabled={loading} onPress={step === 'done' ? login : () => submit()}>
          {loading ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>{action[step]}</Text>}
        </TouchableOpacity>
        {step === 'code' && <>
          <TouchableOpacity disabled={loading || seconds > 0} onPress={() => submit(true)}>
            <Text style={styles.link}>{seconds ? 'Resend in ' + seconds + 's' : 'Resend code'}</Text>
          </TouchableOpacity>
          <TouchableOpacity disabled={loading} onPress={() => { setStep('email'); setError(''); setCode(''); }}>
            <Text style={styles.link}>Change email address</Text>
          </TouchableOpacity>
        </>}
        {step !== 'done' && <TouchableOpacity disabled={loading} onPress={login}>
          <Text style={styles.link}>Back to login</Text>
        </TouchableOpacity>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', justifyContent: 'center', padding: SPACING.lg },
  title: { fontSize: 28, fontWeight: 'bold', color: COLORS.text, marginBottom: 10 },
  subtitle: { fontSize: 16, lineHeight: 23, color: COLORS.textMuted, marginBottom: 24 },
  label: { fontSize: 15, color: COLORS.text, marginBottom: 6 },
  input: { backgroundColor: COLORS.surface, color: COLORS.text, borderWidth: 1, borderColor: COLORS.surfaceLight,
    borderRadius: 12, padding: 15, fontSize: 16, marginBottom: 16 },
  button: { backgroundColor: '#5841c6', padding: 16, borderRadius: 12, alignItems: 'center', marginVertical: 10 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  error: { color: COLORS.errorText, backgroundColor: COLORS.errorBackground, padding: 12, borderRadius: 10 },
  link: { color: COLORS.text, textAlign: 'center', fontSize: 15, paddingVertical: 13, fontWeight: '600' },
});
