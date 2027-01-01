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


export default function LoginScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { width, height, fontScale } = useWindowDimensions();
  const [focused, setFocused] = useState('');
  const compact = width < 380 || fontScale > 1.2;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (loading) return;
    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }
    setError('');
    setLoading(true);
    
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error?.code === 'email_not_confirmed') {
        router.push({ pathname: '/(auth)/verify-email', params: { email: email.trim() } });
        return;
      }
      if (error) throw error;
      
      // Routing is handled automatically by AuthGuard in _layout.tsx
    } catch (err: any) {
      setError(err.message || 'Failed to sign in');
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
              <Text accessibilityRole="header" style={styles.title}>Welcome back</Text>

              {/* Error */}
              {error ? (
                <View accessibilityRole="alert" style={styles.errorBox}>
                  <Ionicons name="warning-outline" size={16} color={themeColor("#fca5a5")} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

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
                    placeholder="Enter your password"
                    placeholderTextColor={themeColor("#94a3b8")}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    returnKeyType="done"
                    onSubmitEditing={handleLogin}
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

              {/* Forgot Password */}
              <TouchableOpacity style={styles.forgotRow} onPress={() => router.push('/(auth)/forgot-password')}>
                <Text style={styles.forgotText}>Forgot password?</Text>
              </TouchableOpacity>

              {/* Login Button */}
              <TouchableOpacity
                style={[styles.button, loading && styles.buttonDisabled]}
                onPress={handleLogin}
                disabled={loading}
                accessibilityLabel="Sign in button"
                accessibilityRole="button"
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.buttonText}>Sign in</Text>
                )}
              </TouchableOpacity>

              {/* Sign Up Link */}
              <View style={styles.switchRow}>
                <Text style={styles.prompt}>Don't have an account? </Text>
                <Link href="/(auth)/signup" asChild>
                  <TouchableOpacity accessibilityLabel="Create an account">
                    <Text style={styles.link}>Create account</Text>
                  </TouchableOpacity>
                </Link>
              </View>
            </View>

            <DeveloperCredit />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </>
  );
}
