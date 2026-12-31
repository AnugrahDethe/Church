import { useTheme } from '../../store/theme.store';
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../../constants/colors';
import { organizationService } from '../../services/organization.service';
import { useAuth } from '../../hooks/useAuth';

export default function CreateChurchScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const { refreshBootstrap, signOut } = useAuth();
  const [name, setName] = useState('');
  const [country, setCountry] = useState('IN');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async () => {
    if (name.length < 3) {
      setError('Church name must be at least 3 characters');
      return;
    }
    setError('');
    setLoading(true);

    try {
      await organizationService.createOrganization(name, country);
      // Refresh bootstrap to get the new org and role.
      // The AuthGuard will route to /(admin) because createOrganization
      // assigns CHURCH_OWNER role — determined by the backend, not us.
      await refreshBootstrap();
    } catch (err: any) {
      setError(err.message || 'Failed to create church');
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style={dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Create your Church</Text>
          <Text style={styles.subtitle}>Set up a new workspace for your congregation</Text>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠ {error}</Text>
          </View>
        ) : null}

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Church Name</Text>
          <TextInput
            style={styles.input}
            placeholder="Grace Community Church"
            placeholderTextColor={themeColor(COLORS.textMuted)}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
        </View>

        <TouchableOpacity style={styles.button} onPress={handleCreate} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create Church</Text>}
        </TouchableOpacity>

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or</Text>
          <View style={styles.dividerLine} />
        </View>

        <TouchableOpacity style={styles.secondaryButton} onPress={() => router.push('/(onboarding)/join-church')}>
          <Text style={styles.secondaryButtonText}>Join an existing church</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.logoutLink} onPress={signOut}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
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
  input: {
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.surfaceLight,
    borderRadius: 12,
    padding: SPACING.md,
    fontSize: 16,
  },
  button: {
    backgroundColor: COLORS.primary,
    padding: SPACING.md,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.primary,
    padding: SPACING.md,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryButtonText: { color: COLORS.primaryLight, fontSize: 16, fontWeight: 'bold' },
  errorBox: { backgroundColor: COLORS.errorBackground, padding: SPACING.md, borderRadius: 8, marginBottom: SPACING.lg },
  errorText: { color: COLORS.errorText },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: SPACING.xl },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.surfaceLight },
  dividerText: { color: COLORS.textMuted, paddingHorizontal: SPACING.md },
  logoutLink: { marginTop: SPACING.xxl, alignItems: 'center' },
  logoutText: { color: COLORS.textDark, fontSize: 14 }
});
