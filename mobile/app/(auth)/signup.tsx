import { CONFIG } from '../../constants/config';
import { useTheme } from '../../store/theme.store';
import { authStyles as baseStyles } from '../../constants/authStyles';
import DeveloperCredit from '../../components/shared/DeveloperCredit';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

export default function SignupScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { width, height, fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState('');
  const compact = width < 380 || fontScale > 1.2;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const validate = () => {
    if (!fullName || !email || !password || !confirmPassword) {
      setError('Please fill in all fields');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return false;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return false;
    }
    return true;
  };

  const handleSignup = async () => {
    if (loading) return;
    if (!validate()) return;
    setError('');
    setLoading(true);
    
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: CONFIG.EMAIL_REDIRECT_URL,
          data: {
            full_name: fullName,
          },
        },
      });

      if (error?.code === 'user_already_exists' || error?.code === 'email_exists' ||
          (!error && data.user?.identities?.length === 0)) {
        setError('This email is already registered. Sign in or reset your password.');
        return;
      }
      if (error) throw error;
      if (!data.session) router.replace({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
    } catch (err: any) {
      setError(err.message || 'Failed to sign up');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={styles.container}>
        <KeyboardAvoidingView
          style={styles.keyboardView}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingHorizontal: compact ? 20 : 28, paddingVertical: height < 720 ? 16 : 36 }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>Create your account</Text>

              {/* Error */}
              {error ? (
                <View accessibilityRole="alert" style={styles.errorBox}>
                  <Ionicons name="warning-outline" size={16} color={themeColor("#fca5a5")} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              {/* Full Name */}
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Full name</Text>
                <View style={[styles.inputWrapper, focused === 'Full name' && styles.focused]}>
                  <TextInput
                    accessibilityLabel="Full name"
                    onFocus={() => setFocused('Full name')}
                    onBlur={() => setFocused('')}
                    style={styles.input}
                    placeholder="Your full name"
                    placeholderTextColor={themeColor("#94a3b8")}
                    value={fullName}
                    onChangeText={setFullName}
                    autoCapitalize="words"
                    returnKeyType="next"
                  />
                </View>
              </View>

              {/* Email */}
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Email address</Text>
                <View style={[styles.inputWrapper, focused === 'Email address' && styles.focused]}>
                  <TextInput
                    accessibilityLabel="Email address"
                    onFocus={() => setFocused('Email address')}
                    onBlur={() => setFocused('')}
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor={themeColor("#94a3b8")}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="next"
                  />
                </View>
              </View>

              {/* Password */}
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Password</Text>
                <View style={[styles.inputWrapper, focused === 'Password' && styles.focused]}>
                  <TextInput
                    accessibilityLabel="Password"
                    onFocus={() => setFocused('Password')}
                    onBlur={() => setFocused('')}
                    style={styles.input}
                    placeholder="At least 6 characters"
                    placeholderTextColor={themeColor("#94a3b8")}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    returnKeyType="next"
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    style={styles.eyeButton}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={themeColor("#94a3b8")}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Confirm Password */}
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Confirm password</Text>
                <View style={[styles.inputWrapper, focused === 'Confirm password' && styles.focused]}>
                  <TextInput
                    accessibilityLabel="Confirm password"
                    onFocus={() => setFocused('Confirm password')}
                    onBlur={() => setFocused('')}
                    style={styles.input}
                    placeholder="Re-enter password"
                    placeholderTextColor={themeColor("#94a3b8")}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showConfirmPassword}
                    returnKeyType="done"
                    onSubmitEditing={handleSignup}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={styles.eyeButton}
                    accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    <Ionicons
                      name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={themeColor("#94a3b8")}
                    />
                  </TouchableOpacity>
                </View>
              </View>


              {/* Create Account Button */}
              <TouchableOpacity
                style={[styles.button, loading && styles.buttonDisabled]}
                onPress={handleSignup}
                disabled={loading}
                accessibilityLabel="Create account button"
                accessibilityRole="button"
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.buttonText}>Create account</Text>
                )}
              </TouchableOpacity>

              {/* Login Link */}
              <View style={styles.switchRow}>
                <Text style={styles.prompt}>Already have an account? </Text>
                <Link href="/(auth)/login" asChild>
                  <TouchableOpacity accessibilityLabel="Sign in">
                    <Text style={styles.link}>Sign in</Text>
                  </TouchableOpacity>
                </Link>
              </View>
            </View>

            {/* Footer */}
            <Text style={styles.footer}>
              By creating an account, you agree to our Terms of Service
            </Text>
            <DeveloperCredit />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </>
  );
}
