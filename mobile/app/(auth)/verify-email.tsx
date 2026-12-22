import { ScrollView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../../constants/colors';
import { useAuth } from '../../hooks/useAuth';
import { useState } from 'react';

export default function VerifyEmailScreen() {
  const { refreshBootstrap } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleCheckVerified = async () => {
    setLoading(true);
    await refreshBootstrap();
    setLoading(false);
    // Note: If they are verified, AuthGuard will automatically push them to onboarding or dashboard
  };

  return (
    <ScrollView style={{ backgroundColor: COLORS.background }} contentContainerStyle={styles.container}>
      <StatusBar style="light" />
      <View style={styles.card}>
        <Text style={styles.icon}>✉️</Text>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          We've sent a verification link to your email address. Please click the link to activate your account.
        </Text>
        
        <TouchableOpacity style={styles.button} onPress={handleCheckVerified} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>I've verified my email</Text>}
        </TouchableOpacity>

        <TouchableOpacity style={styles.backLink} onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.backText}>Return to Login</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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
