import { useTheme } from '../../store/theme.store';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguageStore } from '../../store/language.store';
import { previewFinance, resetFinance, type FinancePreview } from '../../services/reset-finance';

export default function ResetFinance({ orgId, name, onReset }: { orgId: string; name: string; onReset: () => Promise<void> }) {
  const { styles: s, themeColor } = useTheme(baseStyles);
  const hi = useLanguageStore(s => s.language === 'hi');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [preview, setPreview] = useState<FinancePreview | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const disabled = !password || busy;
  const label = hi ? 'सभी वित्तीय रिकॉर्ड हटाएँ' : 'Delete all financial records';
  const errors: Record<string, string> = {
    owner: hi ? 'केवल चर्च बनाने वाला एडमिन रिकॉर्ड हटा सकता है।' : 'Only the admin who created this church can delete these records.',
    password: hi ? 'पासवर्ड सही नहीं है।' : 'Incorrect password. Try again.',
    partial: hi ? 'कुछ रिकॉर्ड हट गए होंगे। बाकी रिकॉर्ड जाँचें।' : 'Some records may have been deleted. Reopen to review the remaining records.',
    changed: hi ? 'रिकॉर्ड बदल गए हैं। फिर से खोलकर जाँचें।' : 'The records changed. Close and reopen to review the new totals.',
    failed: hi ? 'स्थिति की पुष्टि नहीं हुई। दोबारा प्रयास करने से पहले रिकॉर्ड जाँचें।' : 'Could not confirm the result. Check your records before trying again.',
  };
  function close() {
    if (pending.current) return;
    setVisible(false);
    setPassword('');
    setPreview(null);
    setError('');
    setDone(false);
  }
  async function run(remove: boolean) {
    if (pending.current || (remove && (disabled || !preview))) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setVisible(true);
    try {
      if (remove && preview) {
        await resetFinance(orgId, preview, password);
        setDone(true);
        void onReset();
      } else setPreview(await previewFinance(orgId));
    } catch (e) {
      const code = e instanceof Error ? e.message : 'failed';
      if (remove && code !== 'password') void onReset();
      if (code !== 'password') setPreview(null);
      setError(errors[code] || errors.failed);
    } finally {
      setPassword('');
      pending.current = false;
      setBusy(false);
    }
  }
  const hasEntries = preview && preview.credits + preview.debits + preview.receipts > 0;
  return (
    <>
      <Pressable accessibilityRole="button" style={s.link} onPress={() => void run(false)}>
        <Ionicons name="trash-outline" size={19} color={themeColor("#ff9099")} />
        <Text style={s.linkText}>{label}</Text>
      </Pressable>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
            <View style={s.panel}>
              <Ionicons name={done ? 'checkmark-circle-outline' : 'warning-outline'} color={themeColor(done ? '#34d399' : '#ff9099')} size={32} />
              <Text accessibilityRole="header" style={s.title}>{done ? (hi ? 'रिकॉर्ड हटा दिए गए' : 'Financial records deleted') : label}</Text>
              <Text style={s.label}>{name}</Text>
              {!done && <>
                <Text style={s.body}>{hi
                  ? 'इस चर्च के सभी वर्षों के दान, चढ़ावे, खर्च और रसीद की फ़ाइलें हमेशा के लिए हट जाएँगे। स्टेटमेंट और बैलेंस शून्य हो जाएँगे। इसे वापस नहीं किया जा सकता।'
                  : 'This permanently deletes all offerings, donations, expenses and stored receipt images for this church, across all dates. Statements and balances will reset to zero. This cannot be undone.'}</Text>
                <Text style={s.body}>{hi
                  ? 'पहले रसीदें और रिपोर्ट डाउनलोड करें। खाते, सदस्य और ऑडिट लॉग बने रहेंगे।'
                  : 'Save reports and receipt images first. Receipt links will stop working. Members, audit logs and downloaded copies will remain.'}</Text>
                {!preview && busy && <ActivityIndicator color="white" />}
                {preview && !hasEntries && <Text style={s.body}>{hi ? 'कोई रिकॉर्ड नहीं है।' : 'There are no records to delete.'}</Text>}
                {preview && hasEntries && <>
                  <Text style={s.label}>{hi ? 'जमा' : 'Credits'} ({preview.credits})  ₹{preview.inflow}</Text>
                  <Text style={s.label}>{hi ? 'खर्च' : 'Debits'} ({preview.debits})  ₹{preview.outflow}</Text>
                  <Text style={s.label}>{hi ? 'रसीदें' : 'Receipts'} ({preview.receipts})</Text>
                  <Text style={s.label}>{hi ? 'वर्तमान पासवर्ड' : 'Current password'}</Text>
                  <TextInput style={s.input} accessibilityLabel={hi ? 'वर्तमान पासवर्ड' : 'Current password'}
                    editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false}
                    value={password} onChangeText={setPassword} />
                  <Pressable accessibilityRole="button" disabled={disabled} onPress={() => void run(true)} style={[s.remove, disabled && s.disabled]}>
                    {busy ? <ActivityIndicator color="white" /> : <Text style={[s.label, { color: 'white' }]}>{hi ? 'हमेशा के लिए हटाएँ' : 'Delete records'}</Text>}
                  </Pressable>
                </>}
                {!!error && <Text accessibilityRole="alert" style={s.linkText}>{error}</Text>}
              </>}
              <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={s.link}>
                <Text style={s.label}>{done ? (hi ? 'ठीक है' : 'Done') : (hi ? 'रद्द करें' : 'Cancel')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const baseStyles = StyleSheet.create({
  link: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  linkText: { color: '#ff9099', fontWeight: '600', fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(4,6,16,0.86)' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 48 },
  panel: { width: '100%', maxWidth: 440, backgroundColor: '#161b34', borderRadius: 22, padding: 22, gap: 12 },
  title: { color: '#F0F4FF', fontSize: 22, fontWeight: '700' },
  body: { color: '#ced5ee', lineHeight: 21, fontSize: 15 },
  label: { color: '#F0F4FF', fontWeight: '600', fontSize: 15 },
  input: { color: '#F0F4FF', fontSize: 16, backgroundColor: '#0d1021', borderColor: '#434d71', borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 48 },
  remove: { backgroundColor: '#b4233c', borderRadius: 12, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
