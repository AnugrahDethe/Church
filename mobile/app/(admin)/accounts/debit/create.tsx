import { useTheme } from '../../../../store/theme.store';
import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  Image,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { debitService, DebitExpense } from '../../../../services/debit.service';
import { useOrganization } from '../../../../hooks/useOrganization';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#EF4444'; // Red for debit
const ACCENT_BG = 'rgba(239, 68, 68, 0.12)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';

const EXPENSE_OPTIONS = [
  { label: 'Electricity Bill', value: 'Electricity Bill', icon: 'flash-outline' as const },
  { label: 'Travel', value: 'Travel', icon: 'car-outline' as const },
  { label: 'Food', value: 'Food', icon: 'restaurant-outline' as const },
  { label: 'Other', value: 'Other', icon: 'create-outline' as const },
];

const PAYMENT_METHODS: ('Cash' | 'UPI' | 'Bank Transfer' | 'Other')[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Other',
];

export default function AddDebitScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();

  const [debitDate, setDebitDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState('Electricity Bill');
  const [customExpense, setCustomExpense] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('Cash');
  const [amount, setAmount] = useState('');

  // Receipt image preview and base64
  const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
  const [receiptPreviewUri, setReceiptPreviewUri] = useState<string | null>(null);
  const [isFullImageModalOpen, setIsFullImageModalOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [successDebit, setSuccessDebit] = useState<DebitExpense | null>(null);

  // Success modal animation refs
  const modalScale = useRef(new Animated.Value(0.7)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(1)).current;
  const [countdown, setCountdown] = useState(5);
  const redirectTimerRef = useRef<any>(null);

  useEffect(() => {
    if (successDebit) {
      modalScale.setValue(0.7);
      modalOpacity.setValue(0);
      checkScale.setValue(0);
      progressAnim.setValue(1);
      setCountdown(5);

      Animated.parallel([
        Animated.timing(modalOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: false,
        }),
        Animated.spring(modalScale, {
          toValue: 1,
          friction: 6,
          tension: 80,
          useNativeDriver: false,
        }),
        Animated.sequence([
          Animated.delay(100),
          Animated.spring(checkScale, {
            toValue: 1,
            friction: 4,
            tension: 100,
            useNativeDriver: false,
          }),
        ]),
        Animated.timing(progressAnim, {
          toValue: 0,
          duration: 5000,
          useNativeDriver: false,
        }),
      ]).start();

      // Countdown interval and auto-redirect after 5 seconds
      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      redirectTimerRef.current = setTimeout(() => {
        clearInterval(interval);
        handleDoneSuccess();
      }, 5000);

      return () => {
        clearInterval(interval);
        if (redirectTimerRef.current) {
          clearTimeout(redirectTimerRef.current);
        }
      };
    }
  }, [successDebit]);

  const handleDownloadExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      await debitService.exportExcel(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not download Excel file');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCsv = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      await debitService.exportCsv(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not download CSV file');
    } finally {
      setExporting(false);
    }
  };

  const handlePickImage = () => {
    if (Platform.OS === 'web') {
      // Web: use native file input
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e: any) => {
        const file = e.target?.files?.[0];
        if (file) {
          const reader = new FileReader();
          const showReadError = () => {
            Alert.alert('Receipt Image', 'Could not read this image. Choose a JPEG or PNG receipt.');
          };
          reader.onerror = showReadError;
          reader.onload = () => {
            const source = reader.result as string;
            if (/^data:image\/(jpeg|png);base64,/i.test(source)) {
              setReceiptBase64(source);
              setReceiptPreviewUri(source);
              return;
            }

            const image = document.createElement('img');
            image.onerror = showReadError;
            image.onload = () => {
              const canvas = document.createElement('canvas');
              const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
              canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
              canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
              const context = canvas.getContext('2d');
              if (!context) {
                showReadError();
                return;
              }
              context.fillStyle = '#ffffff';
              context.fillRect(0, 0, canvas.width, canvas.height);
              context.drawImage(image, 0, 0, canvas.width, canvas.height);
              const receipt = canvas.toDataURL('image/jpeg', 0.85);
              setReceiptBase64(receipt);
              setReceiptPreviewUri(receipt);
            };
            image.src = source;
          };
          reader.readAsDataURL(file);
        }
      };
      input.click();
      return;
    }

    // Native: show action sheet — Camera or Gallery
    Alert.alert(
      'Attach Receipt',
      'Choose how to attach your receipt image.',
      [
        {
          text: 'Take Photo',
          onPress: async () => {
            const { status } = await ImagePicker.requestCameraPermissionsAsync();
            if (status !== 'granted') {
              Alert.alert(
                'Camera Permission Required',
                'Please enable camera access in Settings → Church Management → Camera to take receipt photos.',
                [{ text: 'OK' }]
              );
              return;
            }
            const result = await ImagePicker.launchCameraAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              quality: 0.75,
              base64: true,
            });
            if (!result.canceled && result.assets[0]?.base64) {
              const asset = result.assets[0];
              const b64 = `data:image/jpeg;base64,${asset.base64}`;
              setReceiptBase64(b64);
              setReceiptPreviewUri(asset.uri);
            }
          },
        },
        {
          text: 'Choose from Gallery',
          onPress: async () => {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
              Alert.alert(
                'Photo Library Permission Required',
                'Please enable photo library access in Settings → Church Management → Photos to attach receipt images.',
                [{ text: 'OK' }]
              );
              return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              quality: 0.75,
              base64: true,
            });
            if (!result.canceled && result.assets[0]?.base64) {
              const asset = result.assets[0];
              const b64 = `data:image/jpeg;base64,${asset.base64}`;
              setReceiptBase64(b64);
              setReceiptPreviewUri(asset.uri);
            }
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const handleRemoveReceipt = () => {
    setReceiptBase64(null);
    setReceiptPreviewUri(null);
  };

  const handleSave = async () => {
    if (!orgId) {
      Alert.alert('Error', 'Organization context is missing');
      return;
    }

    const finalExpense =
      selectedExpenseCategory === 'Other' ? customExpense.trim() : selectedExpenseCategory;

    if (!finalExpense) {
      Alert.alert(
        'Validation Error',
        selectedExpenseCategory === 'Other'
          ? 'Please specify the custom expense name'
          : 'Please select an expense item'
      );
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid amount greater than 0');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        debit_date: debitDate,
        expense: finalExpense,
        description: description.trim() || undefined,
        paid_to: paidTo.trim() || undefined,
        payment_method: paymentMethod,
        amount: numAmount,
        receipt_image: receiptBase64 || undefined,
      };

      const result = await debitService.createDebit(orgId, payload);
      setSuccessDebit(result);
    } catch (error: any) {
      console.error('Debit save error:', error);
      Alert.alert('Save Failed', error.message || 'Failed to record debit expense');
    } finally {
      setSaving(false);
    }
  };

  const resetFormState = useCallback(() => {
    setDebitDate(new Date().toISOString().split('T')[0]);
    setSelectedExpenseCategory('Electricity Bill');
    setCustomExpense('');
    setIsDropdownOpen(false);
    setDescription('');
    setPaidTo('');
    setPaymentMethod('Cash');
    setAmount('');
    setReceiptBase64(null);
    setReceiptPreviewUri(null);
    setSuccessDebit(null);
  }, []);

  // Reset form whenever screen gains focus
  useFocusEffect(
    useCallback(() => {
      resetFormState();
    }, [resetFormState])
  );

  const handleDoneSuccess = () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
    }
    resetFormState();
    router.replace('/(admin)/accounts/debit');
  };

  const formatCurrency = (val: number) => {
    return `₹${Number(val || 0).toLocaleString('en-IN')}`;
  };

  const currentOption = EXPENSE_OPTIONS.find((o) => o.value === selectedExpenseCategory) || EXPENSE_OPTIONS[0];

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts/debit')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Add Debit Expense</Text>
          <Text style={styles.headerSubtitle}>Record Cash Outflow & Bills</Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Section 1: Expense Information ────────────────────── */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>1. Expense Information</Text>

          {/* Date */}
          <Text style={styles.fieldLabel}>Date of Expense *</Text>
          <View style={styles.inputBox}>
            <Ionicons name="calendar-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.textInput}
              value={debitDate}
              onChangeText={setDebitDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={themeColor(MUTED)}
              keyboardAppearance="dark"
            />
          </View>

          {/* Expense Dropdown Selector */}
          <Text style={styles.fieldLabel}>Expense Type *</Text>
          <TouchableOpacity
            style={[styles.dropdownTrigger, isDropdownOpen && styles.dropdownTriggerActive]}
            onPress={() => setIsDropdownOpen(!isDropdownOpen)}
            activeOpacity={0.8}
          >
            <View style={styles.dropdownLeft}>
              <View style={styles.dropdownIconCircle}>
                <Ionicons name={currentOption.icon} size={18} color={themeColor(ACCENT)} />
              </View>
              <Text style={styles.dropdownSelectedText}>{currentOption.label}</Text>
            </View>
            <Ionicons
              name={isDropdownOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={themeColor(MUTED)}
            />
          </TouchableOpacity>

          {/* Dropdown Options List */}
          {isDropdownOpen && (
            <View style={styles.dropdownMenu}>
              {EXPENSE_OPTIONS.map((opt) => {
                const isSelected = selectedExpenseCategory === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.dropdownItem, isSelected && styles.dropdownItemActive]}
                    onPress={() => {
                      setSelectedExpenseCategory(opt.value);
                      setIsDropdownOpen(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.dropdownItemLeft}>
                      <Ionicons
                        name={opt.icon}
                        size={16}
                        color={themeColor(isSelected ? ACCENT : MUTED)}
                        style={{ marginRight: 10 }}
                      />
                      <Text
                        style={[
                          styles.dropdownItemText,
                          isSelected && styles.dropdownItemTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </View>
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={18} color={themeColor(ACCENT)} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Custom Expense Input (Visible when "Other" is selected) */}
          {selectedExpenseCategory === 'Other' && (
            <View style={styles.customExpenseContainer}>
              <Text style={styles.fieldLabel}>Specify Other Expense *</Text>
              <View style={[styles.inputBox, styles.customExpenseInputBox]}>
                <Ionicons name="pencil-outline" size={18} color={themeColor(ACCENT)} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.textInput}
                  value={customExpense}
                  onChangeText={setCustomExpense}
                  placeholder="e.g. Sound System, Printing, Repairs, Rent..."
                  placeholderTextColor={themeColor(MUTED)}
                  keyboardAppearance="dark"
                  autoFocus={true}
                />
              </View>
            </View>
          )}

          {/* Paid To */}
          <Text style={styles.fieldLabel}>Paid To / Vendor (Optional)</Text>
          <View style={styles.inputBox}>
            <Ionicons name="business-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.textInput}
              value={paidTo}
              onChangeText={setPaidTo}
              placeholder="e.g. MSEDCL, Hardware Store, Driver"
              placeholderTextColor={themeColor(MUTED)}
              keyboardAppearance="dark"
            />
          </View>

          {/* Description */}
          <Text style={styles.fieldLabel}>Description / Notes (Optional)</Text>
          <View style={[styles.inputBox, { height: 75, alignItems: 'flex-start', paddingTop: 8 }]}>
            <TextInput
              style={[styles.textInput, { height: '100%' }]}
              value={description}
              onChangeText={setDescription}
              placeholder="Add details, invoice numbers, or payment purpose..."
              placeholderTextColor={themeColor(MUTED)}
              multiline
              keyboardAppearance="dark"
            />
          </View>
        </View>

        {/* ── Section 2: Payment Details ────────────────────────── */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>2. Payment & Amount</Text>

          {/* Payment Method Selector */}
          <Text style={styles.fieldLabel}>Payment Method *</Text>
          <View style={styles.methodGrid}>
            {PAYMENT_METHODS.map((m) => {
              const isSelected = paymentMethod === m;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.methodBtn, isSelected && styles.methodBtnActive]}
                  onPress={() => setPaymentMethod(m)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={
                      m === 'Cash'
                        ? 'cash-outline'
                        : m === 'UPI'
                        ? 'phone-portrait-outline'
                        : m === 'Bank Transfer'
                        ? 'card-outline'
                        : 'ellipsis-horizontal-outline'
                    }
                    size={16}
                    color={themeColor(isSelected ? '#FFF' : MUTED)}
                  />
                  <Text style={[styles.methodBtnText, isSelected && styles.methodBtnTextActive]}>
                    {m}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Amount */}
          <Text style={styles.fieldLabel}>Expense Amount (₹) *</Text>
          <View style={[styles.inputBox, styles.amountInputBox]}>
            <Text style={styles.currencyPrefix}>₹</Text>
            <TextInput
              style={[styles.textInput, styles.amountInput]}
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              placeholderTextColor={themeColor(MUTED)}
              keyboardType="numeric"
              keyboardAppearance="dark"
            />
          </View>
        </View>

        {/* ── Section 3: Receipt / Bill (Optional) ──────────────── */}
        <View style={styles.sectionCard}>
          <View style={styles.receiptHeaderRow}>
            <Text style={styles.sectionTitle}>3. Bill / Receipt (Optional)</Text>
            <Text style={styles.receiptNotice}>Download link in Excel</Text>
          </View>

          {receiptPreviewUri ? (
            <View style={styles.receiptPreviewContainer}>
              <TouchableOpacity
                onPress={() => setIsFullImageModalOpen(true)}
                activeOpacity={0.9}
                style={{ width: '100%' }}
              >
                <Image source={{ uri: receiptPreviewUri }} style={styles.receiptImage} />
              </TouchableOpacity>
              <View style={styles.receiptOverlay}>
                <TouchableOpacity
                  onPress={() => setIsFullImageModalOpen(true)}
                  style={{ flexDirection: 'row', alignItems: 'center' }}
                >
                  <Ionicons name="expand-outline" size={14} color="#FFF" style={{ marginRight: 4 }} />
                  <Text style={styles.receiptAttachedText}>Tap to View Full Size</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.removeReceiptBtn}
                  onPress={handleRemoveReceipt}
                  activeOpacity={0.8}
                >
                  <Ionicons name="trash-outline" size={14} color="#FFF" />
                  <Text style={styles.removeReceiptText}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.uploadBtn}
              onPress={handlePickImage}
              activeOpacity={0.8}
            >
              <Ionicons name="camera-outline" size={24} color={themeColor(MUTED)} />
              <Text style={styles.uploadBtnText}>Attach Bill / Receipt Photo</Text>
              <Text style={styles.uploadBtnSub}>
                Use the link in Excel to download this receipt
              </Text>
            </TouchableOpacity>
          )}

          {/* Full-Screen Receipt Preview Modal */}
          <Modal
            visible={isFullImageModalOpen}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setIsFullImageModalOpen(false)}
          >
            <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
              <TouchableOpacity
                style={{ position: 'absolute', top: 40, right: 20, zIndex: 10, padding: 8, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 20 }}
                onPress={() => setIsFullImageModalOpen(false)}
              >
                <Ionicons name="close" size={26} color="#FFF" />
              </TouchableOpacity>
              {receiptPreviewUri && (
                <Image
                  source={{ uri: receiptPreviewUri }}
                  style={{ width: '100%', height: '80%', resizeMode: 'contain' }}
                />
              )}
            </View>
          </Modal>
        </View>

        {/* ── Save Action Button ───────────────────────────────── */}
        <TouchableOpacity
          style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" />
              <Text style={styles.saveBtnText}>Save & Record Debit</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* ── Success Confirmation Modal ────────────────────────── */}
      <Modal
        visible={successDebit !== null}
        animationType="fade"
        transparent={true}
        onRequestClose={handleDoneSuccess}
      >
        <View style={styles.successOverlay}>
          <Animated.View
            style={[
              styles.successCard,
              {
                opacity: modalOpacity,
                transform: [{ scale: modalScale }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.successIconCircle,
                {
                  transform: [{ scale: checkScale }],
                },
              ]}
            >
              <Ionicons name="checkmark" size={32} color="#FFF" />
            </Animated.View>
            <Text style={styles.successTitle}>Debit Recorded Successfully!</Text>
            <Text style={styles.successSubtitle}>
              Expense has been recorded in the database & added to the Excel backup.
            </Text>

            {/* Quick Summary Pill */}
            <View style={styles.successSummaryBox}>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Reference:</Text>
                <Text style={styles.successRefText}>{successDebit?.debit_reference}</Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Expense:</Text>
                <Text style={styles.successValueText}>{successDebit?.expense}</Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Method:</Text>
                <Text style={styles.successValueText}>{successDebit?.payment_method}</Text>
              </View>
              <View
                style={[
                  styles.successRow,
                  { borderTopWidth: 1, borderTopColor: themeColor(BORDER, 'borderTopColor'), paddingTop: 10, marginTop: 4 },
                ]}
              >
                <Text style={styles.successLabelBold}>Amount Paid:</Text>
                <Text style={styles.successTotalText}>
                  {formatCurrency(successDebit?.amount || 0)}
                </Text>
              </View>
            </View>

            {/* Download & Share Excel Backup Button */}
            <TouchableOpacity
              style={styles.successShareBtn}
              onPress={handleDownloadExcel}
              disabled={exporting}
              activeOpacity={0.8}
            >
              {exporting ? (
                <ActivityIndicator size="small" color={themeColor("#10B981")} />
              ) : (
                <>
                  <Ionicons name="document-text" size={16} color={themeColor("#10B981")} />
                  <Text style={styles.successShareBtnText}>Download Excel Spreadsheet (.xlsx)</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Optional CSV Button */}
            <TouchableOpacity
              style={styles.successCsvBtn}
              onPress={handleDownloadCsv}
              disabled={exporting}
              activeOpacity={0.8}
            >
              <Ionicons name="list" size={14} color={themeColor(MUTED)} />
              <Text style={styles.successCsvBtnText}>Download CSV (.csv)</Text>
            </TouchableOpacity>

            {/* 5-second Auto-Redirect Progress Bar */}
            <View style={styles.progressBarTrack}>
              <Animated.View
                style={[
                  styles.progressBarFill,
                  {
                    width: progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              />
            </View>

            <TouchableOpacity style={styles.successDoneBtn} onPress={handleDoneSuccess} activeOpacity={0.85}>
              <Text style={styles.successDoneBtnText}>
                View in Debit History {countdown > 0 ? `(${countdown}s)` : ''}
              </Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: CARD,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT },
  headerSubtitle: { fontSize: 12, color: MUTED, marginTop: 1 },
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 50 },

  // Sections
  sectionCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 16,
    gap: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: TEXT, marginBottom: 4 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: MUTED, marginTop: 6 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD_ALT,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 48,
    borderWidth: 1,
    borderColor: BORDER,
  },
  textInput: { flex: 1, color: TEXT, fontSize: 14 },

  // Dropdown
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: CARD_ALT,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 48,
    borderWidth: 1,
    borderColor: BORDER,
  },
  dropdownTriggerActive: {
    borderColor: ACCENT,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  dropdownLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dropdownIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dropdownSelectedText: {
    flexShrink: 1,
    color: TEXT,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownMenu: {
    backgroundColor: CARD_ALT,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: BORDER,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'hidden',
    marginTop: -1,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  dropdownItemActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  dropdownItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownItemText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '500',
  },
  dropdownItemTextActive: {
    color: TEXT,
    fontWeight: 'bold',
  },

  // Custom Expense Input
  customExpenseContainer: {
    marginTop: 4,
    gap: 2,
  },
  customExpenseInputBox: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
    backgroundColor: '#1E1929',
  },

  // Payment Methods
  methodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  methodBtn: {
    flex: 1,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CARD_ALT,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: BORDER,
  },
  methodBtnActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  methodBtnText: { flexShrink: 1, textAlign: 'center', color: MUTED, fontSize: 12, fontWeight: '600' },
  methodBtnTextActive: { color: '#FFF', fontWeight: 'bold' },

  // Amount
  amountInputBox: { minHeight: 50, borderColor: 'rgba(239, 68, 68, 0.4)' },
  currencyPrefix: { color: '#EF4444', fontSize: 20, fontWeight: 'bold', marginRight: 8 },
  amountInput: { fontSize: 20, fontWeight: 'bold', color: '#EF4444' },

  // Receipt
  receiptHeaderRow: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  receiptNotice: { fontSize: 11, color: MUTED, fontStyle: 'italic' },
  uploadBtn: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BORDER,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.02)',
    marginTop: 6,
  },
  uploadBtnText: { color: TEXT, fontSize: 13, fontWeight: '600' },
  uploadBtnSub: { color: MUTED, fontSize: 11, textAlign: 'center' },
  receiptPreviewContainer: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 6,
  },
  receiptImage: { width: '100%', height: 160, resizeMode: 'cover' },
  receiptOverlay: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.85)',
    padding: 10,
  },
  receiptAttachedText: { color: GREEN, fontSize: 12, fontWeight: 'bold' },
  removeReceiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  removeReceiptText: { color: '#FFF', fontSize: 11, fontWeight: 'bold' },

  // Save Button
  saveBtn: {
    flexDirection: 'row',
    backgroundColor: ACCENT,
    borderRadius: 14,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },

  // Success Modal
  successOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  successCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  successIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT, textAlign: 'center' },
  successSubtitle: {
    fontSize: 12,
    color: MUTED,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  successSummaryBox: {
    width: '100%',
    backgroundColor: CARD_ALT,
    borderRadius: 12,
    padding: 14,
    marginVertical: 16,
    gap: 8,
  },
  successRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  successLabel: { fontSize: 12, color: MUTED },
  successLabelBold: { fontSize: 13, color: TEXT, fontWeight: 'bold' },
  successRefText: { fontSize: 12, color: ACCENT, fontWeight: 'bold' },
  successValueText: { fontSize: 12, color: TEXT, fontWeight: '600' },
  successTotalText: { fontSize: 16, color: '#EF4444', fontWeight: 'bold' },
  successShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 12,
    minHeight: 48,
    width: '100%',
    gap: 6,
    marginBottom: 8,
  },
  successShareBtnText: { color: GREEN, fontSize: 13, fontWeight: 'bold' },
  successCsvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CARD_ALT,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    height: 38,
    width: '100%',
    gap: 6,
    marginBottom: 12,
  },
  successCsvBtnText: { color: MUTED, fontSize: 12, fontWeight: '600' },
  progressBarTrack: {
    height: 4,
    backgroundColor: '#161932',
    width: '100%',
    borderRadius: 2,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: ACCENT,
    borderRadius: 2,
  },
  successDoneBtn: {
    backgroundColor: '#272A45',
    borderRadius: 12,
    minHeight: 48,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successDoneBtnText: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
});
