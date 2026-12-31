import { useTheme } from '../../store/theme.store';
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../../constants/colors';
import { invitationService, ValidateCodeResponse } from '../../services/invitation.service';
import { useAuth } from '../../hooks/useAuth';

export default function JoinChurchScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { refreshBootstrap, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [churchPreview, setChurchPreview] = useState<ValidateCodeResponse | null>(null);

  // Always force a fresh check when landing here in case they just created a church
  // but got stuck
  useEffect(() => {
    refreshBootstrap();
  }, []);

  const handleValidate = async () => {
    if (code.length < 6) {
      setError('Please enter a valid 6-character code');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const data = await invitationService.validateCode(code.toUpperCase());
      setChurchPreview(data);
    } catch (err: any) {
      setError(err.message || 'Invalid invite code');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    setError('');
    setLoading(true);

    try {
      await invitationService.joinWithCode(code.toUpperCase());
      // Refresh bootstrap — this returns the user's ACTUAL role from the backend.
      // The AuthGuard in _layout.tsx will then route to the correct portal
      // based on that role (admin or member). We never decide the portal here.
      await refreshBootstrap();
      // AuthGuard will handle the redirect — no hardcoded portal here
    } catch (err: any) {
      setError(err.message || 'Failed to join church');
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style={dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Join a Church</Text>
          <Text style={styles.subtitle}>Enter the invite code provided by your church leader</Text>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠ {error}</Text>
          </View>
        ) : null}

        {!churchPreview ? (
          <>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Invite Code</Text>
              <TextInput
                style={styles.inputCode}
                placeholder="ABC123"
                placeholderTextColor={themeColor(COLORS.textMuted)}
                value={code}
                onChangeText={setCode}
                autoCapitalize="characters"
                maxLength={10}
              />
            </View>

            <TouchableOpacity style={styles.button} onPress={handleValidate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Find Church</Text>}
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.previewCard}>
            <View style={styles.previewHeader}>
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>{churchPreview.organization.name.substring(0, 2).toUpperCase()}</Text>
              </View>
              <Text style={styles.previewName}>{churchPreview.organization.name}</Text>
            </View>
            <TouchableOpacity style={styles.button} onPress={handleJoin} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Join {churchPreview.organization.name}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelButton} onPress={() => setChurchPreview(null)} disabled={loading}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {!churchPreview && (
          <TouchableOpacity style={styles.backLink} onPress={() => router.replace('/(onboarding)/create-church')}>
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const baseStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', justifyContent: 'center', padding: SPACING.lg },
  header: { marginBottom: SPACING.xl },
  title: { fontSize: 28, fontWeight: 'bold', color: COLORS.text, marginBottom: SPACING.sm },
  subtitle: { fontSize: 16, color: COLORS.textMuted },
  inputGroup: { marginBottom: SPACING.lg },
  label: { fontSize: 14, color: COLORS.textMuted, marginBottom: SPACING.xs },
  inputCode: {
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.surfaceLight,
    borderRadius: 12,
    padding: SPACING.md,
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    letterSpacing: 4,
  },
  button: {
    backgroundColor: COLORS.primary,
    padding: SPACING.md,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  errorBox: { backgroundColor: COLORS.errorBackground, padding: SPACING.md, borderRadius: 8, marginBottom: SPACING.lg },
  errorText: { color: COLORS.errorText },
  backLink: { marginTop: SPACING.xxl, alignItems: 'center' },
  backText: { color: COLORS.textDark, fontSize: 14 },
  
  previewCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.xl,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.surfaceLight,
  },
  previewHeader: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  avatarPlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  avatarText: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.primaryDark,
  },
  previewName: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text,
    textAlign: 'center',
  },
  cancelButton: {
    marginTop: SPACING.md,
    padding: SPACING.sm,
    alignItems: 'center',
  },
  cancelText: {
    color: COLORS.textMuted,
    fontSize: 16,
  }
});
