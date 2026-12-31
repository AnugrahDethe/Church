import { useTheme } from '../../../../store/theme.store';
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { offeringService, OfferingCollection } from '../../../../services/offering.service';
import { useOrganization } from '../../../../hooks/useOrganization';
import { useAuth } from '../../../../hooks/useAuth';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';
const AMBER = '#F59E0B';
const AMBER_BG = 'rgba(245, 158, 11, 0.12)';

const DEFAULT_CHURCH_PRESETS = ['Panvel', 'Rasayani', 'Karjat'] as const;

const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000, 25000];

const DONATION_PURPOSES = [
  'General Donation',
  'Tithe',
  'Thanksgiving',
  'Building Fund',
  'Charity / Welfare',
  'Special Gift',
] as const;

interface DenominationConfig {
  key: 'qty_1' | 'qty_2' | 'qty_5' | 'qty_10' | 'qty_20' | 'qty_50' | 'qty_100' | 'qty_200' | 'qty_500';
  label: string;
  value: number;
}

const DENOMINATIONS: DenominationConfig[] = [
  { key: 'qty_1', label: '₹1', value: 1 },
  { key: 'qty_2', label: '₹2', value: 2 },
  { key: 'qty_5', label: '₹5', value: 5 },
  { key: 'qty_10', label: '₹10', value: 10 },
  { key: 'qty_20', label: '₹20', value: 20 },
  { key: 'qty_50', label: '₹50', value: 50 },
  { key: 'qty_100', label: '₹100', value: 100 },
  { key: 'qty_200', label: '₹200', value: 200 },
  { key: 'qty_500', label: '₹500', value: 500 },
];

function decomposeAmountToDenominations(amount: number) {
  let rem = Math.max(0, Math.floor(amount));
  const qty_500 = Math.floor(rem / 500); rem %= 500;
  const qty_200 = Math.floor(rem / 200); rem %= 200;
  const qty_100 = Math.floor(rem / 100); rem %= 100;
  const qty_50 = Math.floor(rem / 50); rem %= 50;
  const qty_2 = Math.floor(rem / 2); rem %= 2;
  const qty_10 = Math.floor(rem / 10); rem %= 10;
  const qty_5 = Math.floor(rem / 5); rem %= 5;
  const qty_20 = Math.floor(rem / 20); rem %= 20;
  const qty_1 = rem;

  return {
    qty_500,
    qty_200,
    qty_100,
    qty_50,
    qty_20,
    qty_10,
    qty_5,
    qty_2,
    qty_1,
  };
}

export default function CreateOfferingScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 460 || fontScale > 1.2;
  const router = useRouter();
  const { organization, orgId } = useOrganization();

  // Check if current church is the user's church (Local Church Panvel / Karad / Anugrah)
  const isDefaultPresetChurch = useMemo(() => {
    const name = (organization?.name || '').toLowerCase();
    return (
      name.includes('panvel') ||
      name.includes('karad') ||
      name.includes('local church') ||
      name.includes('anugrah')
    );
  }, [organization?.name]);

  const todayStr = new Date().toISOString().split('T')[0];
  const [category, setCategory] = useState<'Offering' | 'Donation'>('Offering');
  const [collectionDate, setCollectionDate] = useState<string>(todayStr);
  const [location, setLocation] = useState<string>(isDefaultPresetChurch ? 'Panvel' : '');

  useEffect(() => {
    if (isDefaultPresetChurch && !location) {
      setLocation('Panvel');
    }
  }, [isDefaultPresetChurch]);

  // Offering denominations state
  const [quantities, setQuantities] = useState<Record<string, string>>({
    qty_1: '',
    qty_2: '',
    qty_5: '',
    qty_10: '',
    qty_20: '',
    qty_50: '',
    qty_100: '',
    qty_200: '',
    qty_500: '',
  });

  // Donation specific state
  const [donationAmount, setDonationAmount] = useState<string>('');
  const [donorName, setDonorName] = useState<string>('');
  const [donationPurpose, setDonationPurpose] = useState<string>('General Donation');
  const [donationNotes, setDonationNotes] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [successOffering, setSuccessOffering] = useState<OfferingCollection | null>(null);

  // Success modal pop-in & checkmark animation
  const modalScale = useRef(new Animated.Value(0.7)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(1)).current;
  const [countdown, setCountdown] = useState(5);
  const redirectTimerRef = useRef<any>(null);

  useEffect(() => {
    if (successOffering) {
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
  }, [successOffering]);

  // Reset all form fields every time this screen is focused (prevents stale values)
  useFocusEffect(
    useCallback(() => {
      setCategory('Offering');
      setCollectionDate(new Date().toISOString().split('T')[0]);
      setLocation(isDefaultPresetChurch ? 'Panvel' : '');
      setQuantities({
        qty_1: '',
        qty_2: '',
        qty_5: '',
        qty_10: '',
        qty_20: '',
        qty_50: '',
        qty_100: '',
        qty_200: '',
        qty_500: '',
      });
      setDonationAmount('');
      setDonorName('');
      setDonationPurpose('General Donation');
      setDonationNotes('');
      setSuccessOffering(null);
    }, [isDefaultPresetChurch])
  );

  const handleDownloadExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      await offeringService.exportExcel(orgId);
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
      await offeringService.exportCsv(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not download CSV file');
    } finally {
      setExporting(false);
    }
  };

  // Handle denomination quantity change (Offering mode)
  const handleQtyChange = (key: string, text: string) => {
    const cleanText = text.replace(/[^0-9]/g, '');
    setQuantities((prev) => ({
      ...prev,
      [key]: cleanText,
    }));
  };

  const stepQuantity = (key: string, delta: number) => {
    const current = parseInt(quantities[key] || '0', 10);
    const updated = Math.max(0, current + delta);
    setQuantities((prev) => ({
      ...prev,
      [key]: updated === 0 ? '' : String(updated),
    }));
  };

  // Handle quick amount add for Donation
  const handleAddQuickAmount = (val: number) => {
    const current = parseInt(donationAmount || '0', 10);
    setDonationAmount(String(current + val));
  };

  // Real-time automatic total calculation
  const totalAmount = useMemo(() => {
    if (category === 'Donation') {
      return parseInt(donationAmount || '0', 10) || 0;
    }
    return DENOMINATIONS.reduce((sum, denom) => {
      const qty = parseInt(quantities[denom.key] || '0', 10);
      return sum + qty * denom.value;
    }, 0);
  }, [category, donationAmount, quantities]);

  const formatCurrency = (val: number) => {
    return `₹${Number(val || 0).toLocaleString('en-IN')}`;
  };

  const handleSave = async () => {
    if (!orgId) {
      Alert.alert('Error', 'Organization context missing. Please re-login.');
      return;
    }

    if (!location.trim()) {
      Alert.alert('Validation', 'Please enter a collection location or branch');
      return;
    }

    if (!collectionDate) {
      Alert.alert('Validation', 'Please enter a valid collection date');
      return;
    }

    if (totalAmount <= 0) {
      Alert.alert(
        'Validation Error',
        category === 'Donation'
          ? 'Please enter a valid donation amount greater than 0.'
          : 'Please enter at least one denomination quantity greater than 0.'
      );
      return;
    }

    try {
      setSaving(true);
      let payload: any;

      if (category === 'Donation') {
        const combinedNotes = [
          donationPurpose,
          donorName ? `Donor: ${donorName}` : '',
          donationNotes,
        ]
          .filter(Boolean)
          .join(' • ');

        const denomBreakdown = decomposeAmountToDenominations(totalAmount);

        payload = {
          category: 'Donation',
          amount: totalAmount,
          total_amount: totalAmount,
          donor_name: donorName.trim() || undefined,
          collection_date: collectionDate,
          location: location.trim(),
          notes: combinedNotes || undefined,
          ...denomBreakdown,
        };
      } else {
        payload = {
          category: 'Offering',
          collection_date: collectionDate,
          location: location.trim(),
          qty_1: parseInt(quantities.qty_1 || '0', 10),
          qty_2: parseInt(quantities.qty_2 || '0', 10),
          qty_5: parseInt(quantities.qty_5 || '0', 10),
          qty_10: parseInt(quantities.qty_10 || '0', 10),
          qty_20: parseInt(quantities.qty_20 || '0', 10),
          qty_50: parseInt(quantities.qty_50 || '0', 10),
          qty_100: parseInt(quantities.qty_100 || '0', 10),
          qty_200: parseInt(quantities.qty_200 || '0', 10),
          qty_500: parseInt(quantities.qty_500 || '0', 10),
        };
      }

      const result = await offeringService.createOffering(orgId, payload);
      setSuccessOffering(result);
    } catch (error: any) {
      console.error('Save error:', error);
      Alert.alert('Save Failed', error.message || `Failed to record ${category.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDoneSuccess = () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
    }
    // Reset all form fields so the next entry starts fresh
    setSuccessOffering(null);
    setCategory('Offering');
    setCollectionDate(new Date().toISOString().split('T')[0]);
    setLocation(isDefaultPresetChurch ? 'Panvel' : '');
    setQuantities({
      qty_1: '',
      qty_2: '',
      qty_5: '',
      qty_10: '',
      qty_20: '',
      qty_50: '',
      qty_100: '',
      qty_200: '',
      qty_500: '',
    });
    setDonationAmount('');
    setDonorName('');
    setDonationPurpose('General Donation');
    setDonationNotes('');
    router.replace('/(admin)/accounts/offering');
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts/offering')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>
            {category === 'Donation' ? 'Record Donation' : 'Add Cash Offering'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {category === 'Donation' ? 'Direct Total Donation Entry' : 'Physical Box Collection Tally'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Top Info Section: Category, Date & Location ──────── */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>1. Collection Information</Text>

          {/* Collection Type Selector: Offering vs Donation */}
          <Text style={styles.fieldLabel}>Collection Type *</Text>
          <View style={styles.categoryRow}>
            <TouchableOpacity
              style={[
                styles.categoryBtn,
                category === 'Offering' && styles.categoryBtnActiveOffering,
              ]}
              onPress={() => setCategory('Offering')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="heart"
                size={16}
                color={themeColor(category === 'Offering' ? '#FFF' : MUTED)}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.categoryBtnText,
                  category === 'Offering' && styles.categoryBtnTextActive,
                ]}
              >
                Offering
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.categoryBtn,
                category === 'Donation' && styles.categoryBtnActiveDonation,
              ]}
              onPress={() => setCategory('Donation')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="gift"
                size={16}
                color={themeColor(category === 'Donation' ? '#FFF' : MUTED)}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.categoryBtnText,
                  category === 'Donation' && styles.categoryBtnTextActive,
                ]}
              >
                Donation
              </Text>
            </TouchableOpacity>
          </View>

          {/* Location Field */}
          <Text style={styles.fieldLabel}>Collection Location / Branch *</Text>
          <View style={styles.locationInputRow}>
            <Ionicons name="location-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.locationInput}
              value={location}
              onChangeText={setLocation}
              placeholder={isDefaultPresetChurch ? "e.g. Panvel, Rasayani, Karjat" : "Enter location / branch name"}
              placeholderTextColor={themeColor(MUTED)}
              keyboardAppearance="dark"
              autoCapitalize="words"
            />
            {location.length > 0 && (
              <TouchableOpacity onPress={() => setLocation('')} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={16} color={themeColor(MUTED)} />
              </TouchableOpacity>
            )}
          </View>

          {/* Quick preset chips only for user's church */}
          {isDefaultPresetChurch && (
            <View style={styles.presetChipsRow}>
              {DEFAULT_CHURCH_PRESETS.map((preset) => {
                const isSelected = location.toLowerCase() === preset.toLowerCase();
                return (
                  <TouchableOpacity
                    key={preset}
                    style={[
                      styles.presetChip,
                      isSelected && (category === 'Donation' ? styles.presetChipActiveDonation : styles.presetChipActive),
                    ]}
                    onPress={() => setLocation(preset)}
                    activeOpacity={0.75}
                  >
                    <Ionicons
                      name="location"
                      size={12}
                      color={themeColor(isSelected ? '#FFF' : MUTED)}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Date Field */}
          <Text style={styles.fieldLabel}>Collection Date (YYYY-MM-DD) *</Text>
          <View style={styles.dateInputRow}>
            <Ionicons name="calendar-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.dateInput}
              value={collectionDate}
              onChangeText={setCollectionDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={themeColor(MUTED)}
              keyboardAppearance="dark"
            />
            {collectionDate !== todayStr ? (
              <TouchableOpacity
                onPress={() => setCollectionDate(todayStr)}
                style={[styles.todayPill, category === 'Donation' && { backgroundColor: themeColor(AMBER_BG, 'backgroundColor') }]}
              >
                <Text style={[styles.todayPillText, category === 'Donation' && { color: themeColor(AMBER) }]}>
                  Today
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* ── Section 2: Conditional based on Offering vs Donation ── */}
        {category === 'Donation' ? (
          /* ══════════════════════════════════════════════════════════
             DONATION MODE: Direct Total Amount Entry (Professional)
             ══════════════════════════════════════════════════════════ */
          <View style={[styles.sectionCard, { borderColor: 'rgba(245, 158, 11, 0.35)' }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.donationIconBox}>
                <Ionicons name="cash" size={20} color={themeColor(AMBER)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>2. Donation Details</Text>
                <Text style={styles.denomHint}>Enter total donation amount &amp; details</Text>
              </View>
            </View>

            {/* Total Amount Input */}
            <Text style={styles.fieldLabel}>Donation Amount (₹) *</Text>
            <View style={styles.donationAmountBox}>
              <Text style={styles.donationCurrencySymbol}>₹</Text>
              <TextInput
                style={styles.donationAmountInput}
                keyboardType="number-pad"
                keyboardAppearance="dark"
                placeholder="0"
                placeholderTextColor={themeColor("#4A5568")}
                value={donationAmount}
                onChangeText={(t) => setDonationAmount(t.replace(/[^0-9]/g, ''))}
              />
              {donationAmount ? (
                <TouchableOpacity
                  onPress={() => setDonationAmount('')}
                  style={styles.amountClearBtn}
                >
                  <Ionicons name="close-circle" size={20} color={themeColor(MUTED)} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Quick Amount Selector Chips */}
            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Quick Add Amount</Text>
            <View style={styles.quickAmountsGrid}>
              {QUICK_AMOUNTS.map((amt) => (
                <TouchableOpacity
                  key={amt}
                  style={styles.quickAmountChip}
                  onPress={() => handleAddQuickAmount(amt)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.quickAmountChipText}>+₹{amt.toLocaleString('en-IN')}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Donation Purpose / Category */}
            <Text style={styles.fieldLabel}>Donation Purpose</Text>
            <View style={styles.purposeGrid}>
              {DONATION_PURPOSES.map((purp) => {
                const isSelected = donationPurpose === purp;
                return (
                  <TouchableOpacity
                    key={purp}
                    style={[styles.purposeChip, isSelected && styles.purposeChipActive]}
                    onPress={() => setDonationPurpose(purp)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.purposeChipText,
                        isSelected && styles.purposeChipTextActive,
                      ]}
                    >
                      {purp}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Donor Name (Optional) */}
            <Text style={styles.fieldLabel}>Donor Name / Contributor (Optional)</Text>
            <View style={styles.donorInputRow}>
              <Ionicons name="person-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.textInputField}
                placeholder="e.g. Bro. David, Sister Mary, Anonymous"
                placeholderTextColor={themeColor(MUTED)}
                value={donorName}
                onChangeText={setDonorName}
                keyboardAppearance="dark"
              />
            </View>

            {/* Additional Remarks / Notes */}
            <Text style={styles.fieldLabel}>Notes / Remarks (Optional)</Text>
            <View style={styles.notesInputRow}>
              <Ionicons name="document-text-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8, marginTop: 2 }} />
              <TextInput
                style={[styles.textInputField, { minHeight: 40 }]}
                placeholder="Additional notes or payment reference..."
                placeholderTextColor={themeColor(MUTED)}
                value={donationNotes}
                onChangeText={setDonationNotes}
                keyboardAppearance="dark"
                multiline
              />
            </View>
          </View>
        ) : (
          /* ══════════════════════════════════════════════════════════
             OFFERING MODE: Physical Cash Denomination Tally Counter
             ══════════════════════════════════════════════════════════ */
          <View style={styles.sectionCard}>
            <View style={styles.denomHeaderRow}>
              <Text style={styles.sectionTitle}>2. Denomination Quantities</Text>
              <Text style={styles.denomHint}>Enter count of each note/coin</Text>
            </View>

            <View style={styles.denomTable}>
              <View style={[styles.tableHeaderRow, compact && { display: 'none' }]}>
                <Text style={styles.thDenom}>Denomination</Text>
                <Text style={styles.thQty}>Quantity</Text>
                <Text style={styles.thSubtotal}>Subtotal</Text>
              </View>

              {DENOMINATIONS.map((item, idx) => {
                const qtyNum = parseInt(quantities[item.key] || '0', 10);
                const subtotal = qtyNum * item.value;

                return (
                  <View
                    key={item.key}
                    style={[styles.denomTableRow, compact && styles.compactRow, idx % 2 === 1 && styles.denomTableRowAlt]}
                  >
                    {/* Denomination badge */}
                    <View style={[styles.denomBadge, compact && { width: 'auto' }]}>
                      <Text style={styles.denomBadgeText}>{item.label}</Text>
                    </View>

                    {/* Quantity Input with increment buttons */}
                    <View style={[styles.qtyControlRow, compact && styles.compactControls]}>
                      <TouchableOpacity
                        style={styles.stepBtn}
                        accessibilityLabel={`Decrease quantity of ${item.label}`}
                        onPress={() => stepQuantity(item.key, -1)}
                        disabled={qtyNum <= 0}
                      >
                        <Ionicons name="remove" size={16} color={themeColor(qtyNum > 0 ? TEXT : MUTED)} />
                      </TouchableOpacity>

                      <TextInput
                        accessibilityLabel={`Quantity of ${item.label}`}
                        style={styles.qtyInput}
                        keyboardType="number-pad"
                        keyboardAppearance="dark"
                        placeholder="0"
                        placeholderTextColor={themeColor(MUTED)}
                        value={quantities[item.key]}
                        onChangeText={(t) => handleQtyChange(item.key, t)}
                      />

                      <TouchableOpacity
                        style={styles.stepBtn}
                        accessibilityLabel={`Increase quantity of ${item.label}`}
                        onPress={() => stepQuantity(item.key, 1)}
                      >
                        <Ionicons name="add" size={16} color={themeColor(TEXT)} />
                      </TouchableOpacity>
                    </View>

                    {/* Subtotal */}
                    <Text style={[styles.subtotalText, compact && { width: '100%' }, subtotal > 0 && styles.subtotalTextActive]}>
                      {compact ? 'Subtotal  ' : ''}{formatCurrency(subtotal)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* ── Dynamic Live Total Banner (Read-only) ──────────────── */}
        <View
          style={[
            styles.totalBanner,
            category === 'Donation' && {
              backgroundColor: themeColor('#1C1B17', 'backgroundColor'),
              borderColor: 'rgba(245, 158, 11, 0.45)',
            },
          ]}
        >
          <View>
            <Text style={styles.totalBannerLabel}>
              {category === 'Donation' ? 'Total Donation' : 'Total Offering Amount'}
            </Text>
            <Text style={styles.totalBannerSub}>
              {category === 'Donation'
                ? donationPurpose || 'Direct Donation'
                : 'Auto-calculated from denominations'}
            </Text>
          </View>
          <Text
            style={[
              styles.totalBannerAmount,
              category === 'Donation' && { color: themeColor(AMBER) },
            ]}
          >
            {formatCurrency(totalAmount)}
          </Text>
        </View>

        {/* ── Save Button ───────────────────────────────────────── */}
        <TouchableOpacity
          style={[
            styles.saveBtn,
            category === 'Donation' && { backgroundColor: themeColor('#D97706', 'backgroundColor') },
            totalAmount <= 0 && styles.saveBtnDisabled,
          ]}
          onPress={handleSave}
          disabled={saving || totalAmount <= 0}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" />
              <Text style={styles.saveBtnText}>
                {category === 'Donation'
                  ? `Save Donation (${formatCurrency(totalAmount)})`
                  : 'Save Offering Collection'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* ── Success Confirmation Modal ──────────────────────────── */}
      <Modal visible={Boolean(successOffering)} transparent animationType="fade">
        <View style={styles.modalOverlay}>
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
                category === 'Donation' && { backgroundColor: themeColor('#D97706', 'backgroundColor') },
                {
                  transform: [{ scale: checkScale }],
                },
              ]}
            >
              <Ionicons name="checkmark" size={36} color="#FFF" />
            </Animated.View>

            <Text style={styles.successTitle}>{category} Saved Successfully!</Text>
            <Text style={styles.successSubtitle}>
              {category === 'Donation'
                ? 'Church donation record has been saved and added to accounts.'
                : 'Physical cash box collection has been recorded and verified.'}
            </Text>

            <View style={styles.successDetailsBox}>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Reference:</Text>
                <Text style={styles.successRefText}>{successOffering?.collection_reference}</Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Category:</Text>
                <Text style={[styles.successValueText, category === 'Donation' && { color: themeColor(AMBER), fontWeight: 'bold' }]}>
                  {category}
                </Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Location:</Text>
                <Text style={styles.successValueText}>{successOffering?.location}</Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>Date:</Text>
                <Text style={styles.successValueText}>{successOffering?.collection_date}</Text>
              </View>
              <View
                style={[
                  styles.successRow,
                  { borderTopWidth: 1, borderTopColor: themeColor(BORDER, 'borderTopColor'), paddingTop: 10, marginTop: 4 },
                ]}
              >
                <Text style={styles.successLabelBold}>Total Amount:</Text>
                <Text
                  style={[
                    styles.successTotalText,
                    category === 'Donation' && { color: themeColor(AMBER) },
                  ]}
                >
                  {formatCurrency(successOffering?.total_amount || 0)}
                </Text>
              </View>
            </View>

            {/* Download Excel File Button */}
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
                  category === 'Donation' && { backgroundColor: themeColor(AMBER, 'backgroundColor') },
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
                View in Collection History {countdown > 0 ? `(${countdown}s)` : ''}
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
  container: { flex: 1, width: '100%' },
  scrollContent: { padding: 14, paddingBottom: 60, width: '100%', maxWidth: 480, alignSelf: 'center' },
  sectionCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 14,
    width: '100%',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  donationIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: AMBER_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: TEXT },
  fieldLabel: { fontSize: 12, color: MUTED, marginTop: 12, marginBottom: 6, fontWeight: '600' },
  categoryRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 8, width: '100%' },
  categoryBtn: {
    minWidth: 124,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#161932',
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  categoryBtnActiveOffering: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  categoryBtnActiveDonation: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
  categoryBtnText: { flexShrink: 1, textAlign: 'center', color: MUTED, fontSize: 13, fontWeight: '600' },
  categoryBtnTextActive: { color: '#FFF', fontWeight: 'bold' },
  locationInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161932',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  locationInput: { flex: 1, color: TEXT, fontSize: 14 },
  presetChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#161932',
    borderWidth: 1,
    borderColor: BORDER,
  },
  presetChipActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  presetChipActiveDonation: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
  presetChipText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: '#FFF',
    fontWeight: '700',
  },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161932',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  dateInput: { flex: 1, color: TEXT, fontSize: 14 },
  todayPill: {
    backgroundColor: ACCENT_BG,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  todayPillText: { color: ACCENT, fontSize: 11, fontWeight: '700' },

  // Donation Amount Box Styles
  donationAmountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#101223',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  donationCurrencySymbol: {
    fontSize: 28,
    fontWeight: '900',
    color: AMBER,
    marginRight: 8,
  },
  donationAmountInput: {
    flex: 1,
    fontSize: 28,
    fontWeight: '900',
    color: '#F0F4FF',
  },
  amountClearBtn: {
    padding: 4,
  },
  quickAmountsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    width: '100%',
  },
  quickAmountChip: {
    backgroundColor: '#161932',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  quickAmountChipText: {
    color: AMBER,
    fontSize: 11,
    fontWeight: '700',
  },
  purposeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    width: '100%',
  },
  purposeChip: {
    backgroundColor: '#161932',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  purposeChipActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderColor: AMBER,
  },
  purposeChipText: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '600',
  },
  purposeChipTextActive: {
    color: AMBER,
    fontWeight: 'bold',
  },
  donorInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161932',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  notesInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#161932',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  textInputField: {
    flex: 1,
    color: TEXT,
    fontSize: 14,
  },

  // Denominations Table Styles
  denomHeaderRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  denomHint: { color: MUTED, fontSize: 11 },
  denomTable: {
    backgroundColor: '#101223',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161932',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  thDenom: { width: 90, color: MUTED, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  thQty: { flex: 1, color: MUTED, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', textAlign: 'center' },
  thSubtotal: { width: 90, color: MUTED, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', textAlign: 'right' },
  denomTableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  compactRow: { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6 },
  compactControls: { flexGrow: 1, flexBasis: 168, marginHorizontal: 0, justifyContent: 'flex-end' },
  denomTableRowAlt: { backgroundColor: '#13162C' },
  denomBadge: {
    width: 65,
    backgroundColor: '#1C1F3D',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
  },
  denomBadgeText: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
  qtyControlRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1C1F3D',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: BORDER,
  },
  qtyInput: {
    width: 60,
    minHeight: 48,
    backgroundColor: '#0D0F1E',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    color: TEXT,
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'center',
    marginHorizontal: 6,
  },
  subtotalText: {
    width: 85,
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  subtotalTextActive: { color: TEXT, fontWeight: 'bold' },

  // Live Total Banner
  totalBanner: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#132338',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    marginBottom: 20,
  },
  totalBannerLabel: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
  totalBannerSub: { color: MUTED, fontSize: 11, marginTop: 2 },
  totalBannerAmount: { color: GREEN, fontSize: 24, fontWeight: '900' },

  saveBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ACCENT,
    paddingVertical: 15,
    borderRadius: 14,
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#FFF', fontSize: 15, fontWeight: 'bold' },

  // Success Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  successCard: {
    width: '100%',
    backgroundColor: CARD,
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.5)',
  },
  successIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: GREEN,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  successTitle: { fontSize: 19, fontWeight: 'bold', color: TEXT, textAlign: 'center' },
  successSubtitle: { fontSize: 13, color: MUTED, textAlign: 'center', marginTop: 4, marginBottom: 18 },
  successDetailsBox: {
    width: '100%',
    backgroundColor: '#101223',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 20,
    gap: 8,
  },
  successRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  successLabel: { color: MUTED, fontSize: 13 },
  successLabelBold: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
  successRefText: { color: ACCENT, fontSize: 14, fontWeight: 'bold' },
  successValueText: { color: TEXT, fontSize: 13, fontWeight: '600' },
  successTotalText: { color: GREEN, fontSize: 18, fontWeight: '900' },
  successShareBtn: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#12232B',
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    marginBottom: 8,
  },
  successShareBtnText: { color: '#10B981', fontSize: 13, fontWeight: 'bold' },
  successCsvBtn: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#161932',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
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
    backgroundColor: GREEN,
    borderRadius: 2,
  },
  successDoneBtn: {
    width: '100%',
    backgroundColor: ACCENT,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  successDoneBtnText: { color: '#FFF', fontSize: 14, fontWeight: 'bold' },
});
