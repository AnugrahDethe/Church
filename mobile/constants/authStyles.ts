import { StyleSheet } from 'react-native';
import { COLORS } from './colors';

const accent = '#c4b5fd';

export const authStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  keyboardView: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  card: { width: '100%', maxWidth: 400 },
  title: { fontSize: 31, fontWeight: '700', letterSpacing: -0.8, color: '#F0F4FF', marginBottom: 24 },
  errorBox: {
    flexDirection: 'row', gap: 10, padding: 14, backgroundColor: '#412332',
    marginBottom: 18, borderRadius: 12,
  },
  errorText: { flex: 1, color: '#fecaca', fontSize: 14 },
  inputGroup: { marginBottom: 18 },
  label: { color: COLORS.text, fontSize: 15, fontWeight: '500', marginBottom: 8 },
  inputWrapper: {
    flexDirection: 'row', alignItems: 'center', paddingLeft: 15,
    backgroundColor: COLORS.surface, borderRadius: 12, borderWidth: 1, borderColor: '#475569',
  },
  focused: { borderColor: accent },
  input: { flex: 1, minHeight: 52, paddingVertical: 12, paddingRight: 10, color: '#F0F4FF', fontSize: 16 },
  eyeButton: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  forgotRow: { alignSelf: 'flex-end', marginTop: -14, minHeight: 44, justifyContent: 'center', marginBottom: 12 },
  forgotText: { color: accent, fontSize: 14, fontWeight: '600' },
  button: {
    backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, minHeight: 54, padding: 14, marginTop: 4,
  },
  buttonDisabled: { opacity: 0.65 },
  buttonText: { fontWeight: '700', fontSize: 17, color: '#fff' },
  switchRow: {
    marginTop: 16, flexDirection: 'row', flexWrap: 'wrap',
    alignItems: 'center', justifyContent: 'center',
  },
  prompt: { color: '#cbd5e1', fontSize: 15 },
  link: { color: accent, fontSize: 15, fontWeight: '700', paddingVertical: 13 },
  footer: { textAlign: 'center', color: COLORS.textMuted, fontSize: 12, marginTop: 12 },
});
