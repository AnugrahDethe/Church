import { useTheme } from '../../../../store/theme.store';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { debitService, DebitExpense } from '../../../../services/debit.service';
import { accountService } from '../../../../services/account.service';
import { useOrganization } from '../../../../hooks/useOrganization';
import { supabase, createRealtimeChannel } from '../../../../lib/supabase';
import { useLanguageStore } from '../../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#EF4444'; // Red accent for debit/expenses
const ACCENT_BG = 'rgba(239, 68, 68, 0.12)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';

const PAYMENT_METHODS = ['ALL', 'Cash', 'UPI', 'Bank Transfer', 'Other'];

export default function DebitHistoryScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();

  const [debits, setDebits] = useState<DebitExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('ALL');

  // Modal Details
  const [selectedDebit, setSelectedDebit] = useState<DebitExpense | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);

  const [more, setMore] = useState(false);
  const [appending, setAppending] = useState(false);
  const offset = React.useRef(0);
  const generation = React.useRef(0);
  const loadDebits = useCallback(async (append = false) => {
    if (!orgId) return;
    const request = ++generation.current;
    const start = append ? offset.current : 0;
    setAppending(append);
    if (!append) setLoading(true);
    try {
      setErrorMessage(null);
      const data = await debitService.getDebits(orgId, {
        payment_method: selectedMethod !== 'ALL' ? selectedMethod : undefined,
        search: searchQuery.trim() || undefined,
        limit: 50,
        offset: start,
      });
      if (generation.current !== request) return;
      offset.current = start + data.length;
      setMore(data.length === 50);
      setDebits(existing => {
        if (!append) return data;
        const ids = new Set(existing.map(row => row.id));
        return [...existing, ...data.filter(row => !ids.has(row.id))];
      });
    } catch (err: any) {
      if (generation.current !== request) return;
      if (append) {
        Alert.alert('Unable to load more records', 'Check your connection and try again.');
        return;
      }
      console.error('Failed to load debits:', err);
      setErrorMessage(err.message || 'Failed to load debit records');
    } finally {
      if (generation.current === request) {
        setLoading(false);
        setAppending(false);
        setRefreshing(false);
      }
    }
  }, [orgId, selectedMethod, searchQuery]);

  // Auto-refresh when navigating to screen
  useFocusEffect(
    useCallback(() => {
      const timeout = setTimeout(() => loadDebits(), searchQuery.trim() ? 300 : 0);
      return () => { clearTimeout(timeout); generation.current++; };
    }, [loadDebits, searchQuery])
  );

  const loadDebitsRef = React.useRef(loadDebits);
  loadDebitsRef.current = loadDebits;

  // Real-time Supabase subscriptions for live debit expense updates
  useEffect(() => {
    if (!orgId) return;

    const channel = createRealtimeChannel(`realtime_debits_${orgId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'debit_expenses' },
        () => {
          loadDebitsRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orgId]);

  const onRefresh = () => {
    setRefreshing(true);
    loadDebits();
  };

  const handleDownloadExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      setShowExportModal(false);
      await debitService.exportExcel(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not export Excel');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCombinedExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      setShowExportModal(false);
      await accountService.exportCombinedExcel(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not export combined Excel statement');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCsv = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      setShowExportModal(false);
      await debitService.exportCsv(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not export CSV');
    } finally {
      setExporting(false);
    }
  };

  const formatCurrency = (val: number) => {
    return `₹${Number(val || 0).toLocaleString('en-IN')}`;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Aggregated totals
  const totalAmountSum = debits.reduce((acc, d) => acc + Number(d.amount || 0), 0);
  const recentDate = debits.length > 0 ? formatDate(debits[0].debit_date) : 'None';

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Debit Expenses</Text>
          <Text style={styles.headerSubtitle}>{organization?.name ?? 'Church Cash Outflow'}</Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {/* Excel / CSV Export Button */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={() => setShowExportModal(true)}
            disabled={exporting}
            activeOpacity={0.8}
          >
            {exporting ? (
              <ActivityIndicator size="small" color={themeColor(ACCENT)} />
            ) : (
              <Ionicons name="download-outline" size={20} color={themeColor(ACCENT)} />
            )}
          </TouchableOpacity>

          {/* Add Debit Button */}
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => router.push('/(admin)/accounts/debit/create')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={18} color="#FFF" />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {/* ── KPI Summary Cards ────────────────────────────────── */}
        <View style={styles.kpiContainer}>
          {/* Total Debit Amount Card */}
          <View style={styles.kpiCardLarge}>
            <View style={styles.kpiHeader}>
              <Text style={styles.kpiLabel}>{more ? 'Loaded expenses' : 'Total Expense Outflow'}</Text>
              <View style={styles.kpiIconWrapper}>
                <Ionicons name="trending-down" size={16} color={themeColor("#EF4444")} />
              </View>
            </View>
            <Text style={styles.kpiValueLarge}>{formatCurrency(totalAmountSum)}</Text>
            <Text style={styles.kpiSubtitle}>Filtered total across records</Text>
          </View>

          {/* Small KPI Grid */}
          <View style={styles.kpiRow}>
            <View style={styles.kpiCardSmall}>
              <Text style={styles.kpiLabel}>Transactions</Text>
              <Text style={styles.kpiValueSmall}>{debits.length}</Text>
            </View>
            <View style={styles.kpiCardSmall}>
              <Text style={styles.kpiLabel}>Latest Expense</Text>
              <Text style={styles.kpiValueSmallDate}>{recentDate}</Text>
            </View>
          </View>
        </View>

        {/* ── Excel Backup & Export Banner ─────────────────────── */}
        <TouchableOpacity
          style={styles.excelBanner}
          onPress={() => setShowExportModal(true)}
          disabled={exporting}
          activeOpacity={0.8}
        >
          <View style={styles.excelIconCircle}>
            <Ionicons name="document-text-outline" size={20} color={themeColor("#10B981")} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.excelBannerTitle}>Download & Share Excel Backup</Text>
            <Text style={styles.excelBannerSub}>Includes receipt download links & payment breakdown</Text>
          </View>
          <View style={styles.excelActionPill}>
            {exporting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Ionicons name="cloud-download-outline" size={16} color="#FFF" />
            )}
          </View>
        </TouchableOpacity>

        {/* ── Search Bar ───────────────────────────────────────── */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search reference, expense, or paid to..."
            placeholderTextColor={themeColor(MUTED)}
            value={searchQuery}
            onChangeText={setSearchQuery}
            keyboardAppearance="dark"
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* ── Payment Method Filter Tabs ───────────────────────── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
          {PAYMENT_METHODS.map((method) => {
            const isActive = selectedMethod === method;
            return (
              <TouchableOpacity
                key={method}
                style={[styles.filterChip, isActive && styles.filterChipActive]}
                onPress={() => setSelectedMethod(method)}
              >
                <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                  {method === 'ALL' ? 'All Methods' : method}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ── Debits List ──────────────────────────────────────── */}
        {loading && !refreshing ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loaderText}>Loading debit records...</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.emptyBox}>
            <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
            <Text style={[styles.emptyTitle, { color: themeColor('#FF6B6B') }]}>Failed to load debits</Text>
            <Text style={styles.emptySubtitle}>{errorMessage}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadDebits()}>
              <Ionicons name="refresh" size={16} color="#FFF" />
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : debits.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={48} color={themeColor(MUTED)} />
            <Text style={styles.emptyTitle}>No debit expenses found</Text>
            <Text style={styles.emptySubtitle}>
              Tap the "+ Add" button above to record a new church expense or bill payment.
            </Text>
          </View>
        ) : (
          <View style={styles.listContainer}>
            {debits.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={styles.debitCard}
                onPress={() => setSelectedDebit(item)}
                activeOpacity={0.8}
              >
                <View style={styles.cardHeaderRow}>
                  <View style={styles.refBadge}>
                    <Ionicons name="barcode-outline" size={13} color={themeColor(ACCENT)} />
                    <Text style={styles.refText}>{item.debit_reference}</Text>
                  </View>
                  <Text style={styles.dateText}>{formatDate(item.debit_date)}</Text>
                </View>

                {/* Expense Title */}
                <Text style={styles.expenseTitle}>{item.expense}</Text>
                {item.description ? (
                  <Text style={styles.expenseDesc} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}

                {/* Bottom Row */}
                <View style={styles.cardBottomRow}>
                  <View style={styles.tagGroup}>
                    <View style={styles.methodTag}>
                      <Text style={styles.methodTagText}>{item.payment_method}</Text>
                    </View>
                    {item.paid_to ? (
                      <View style={styles.paidToTag}>
                        <Text style={styles.paidToTagText}>To: {item.paid_to}</Text>
                      </View>
                    ) : null}
                    {item.has_receipt ? (
                      <View style={styles.receiptPill}>
                        <Ionicons name="image" size={11} color={themeColor("#10B981")} />
                        <Text style={styles.receiptPillText}>Receipt</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.amountValue}>{formatCurrency(item.amount)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {more && !loading && !errorMessage && (
          <TouchableOpacity style={styles.retryBtn} disabled={appending} onPress={() => loadDebits(true)}>
            <Text style={{color: themeColor(TEXT), fontWeight: '700'}}>{appending ? 'Loading...' : 'Load more records'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* ── Debit Details Modal ───────────────────────────────── */}
      <Modal
        visible={selectedDebit !== null}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedDebit(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Debit Expense Details</Text>
                <Text style={styles.modalSub}>{selectedDebit?.debit_reference}</Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseIcon}
                onPress={() => setSelectedDebit(null)}
              >
                <Ionicons name="close" size={20} color={themeColor(TEXT)} />
              </TouchableOpacity>
            </View>

            {selectedDebit ? (
              <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
                {/* Amount Hero Card */}
                <View style={styles.modalHeroCard}>
                  <Text style={styles.modalHeroLabel}>Expense Amount</Text>
                  <Text style={styles.modalHeroAmount}>
                    {formatCurrency(selectedDebit.amount)}
                  </Text>
                  <View style={styles.modalHeroMethodBadge}>
                    <Ionicons name="card-outline" size={14} color={themeColor("#EF4444")} />
                    <Text style={styles.modalHeroMethodText}>
                      Paid via {selectedDebit.payment_method}
                    </Text>
                  </View>
                </View>

                {/* Details Breakdown */}
                <View style={styles.modalDetailsGroup}>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalDetailLabel}>Expense Name</Text>
                    <Text style={styles.modalDetailValueBold}>{selectedDebit.expense}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalDetailLabel}>Date</Text>
                    <Text style={styles.modalDetailValue}>
                      {formatDate(selectedDebit.debit_date)}
                    </Text>
                  </View>
                  {selectedDebit.paid_to ? (
                    <View style={styles.modalDetailRow}>
                      <Text style={styles.modalDetailLabel}>Paid To</Text>
                      <Text style={styles.modalDetailValue}>{selectedDebit.paid_to}</Text>
                    </View>
                  ) : null}
                  {selectedDebit.description ? (
                    <View style={[styles.modalDetailRow, { flexDirection: 'column', gap: 4 }]}>
                      <Text style={styles.modalDetailLabel}>Description / Notes</Text>
                      <Text style={styles.modalDetailValueDesc}>{selectedDebit.description}</Text>
                    </View>
                  ) : null}
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalDetailLabel}>Receipt / Bill</Text>
                    <Text
                      style={[
                        styles.modalDetailValue,
                        { color: themeColor(selectedDebit.has_receipt ? GREEN : MUTED) },
                      ]}
                    >
                      {selectedDebit.has_receipt
                        ? 'Download link in Excel'
                        : 'No Receipt Image'}
                    </Text>
                  </View>
                </View>

                {/* Metadata */}
                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    Recorded by: {selectedDebit.profiles?.full_name || 'Admin'}
                  </Text>
                  <Text style={styles.metaText}>
                    Created: {new Date(selectedDebit.created_at).toLocaleString()}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setSelectedDebit(null)}
                >
                  <Text style={styles.modalCloseBtnText}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* ── Export Format Picker Modal ───────────────────────── */}
      <Modal
        visible={showExportModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowExportModal(false)}
      >
        <View style={styles.exportModalOverlay}>
          <View style={styles.exportModalCard}>
            <View style={styles.exportModalHeader}>
              <View style={styles.exportHeaderIcon}>
                <Ionicons name="cloud-download-outline" size={24} color={themeColor("#10B981")} />
              </View>
              <Text style={styles.exportModalTitle}>Download Debit Expenses Backup</Text>
              <Text style={styles.exportModalSubtitle}>
                Export all debit records with receipt download links directly to your device
              </Text>
            </View>

            {/* Excel Download Option */}
            <TouchableOpacity
              style={styles.exportOptionCard}
              onPress={handleDownloadExcel}
              activeOpacity={0.8}
            >
              <View style={[styles.exportOptionIconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <Ionicons name="document-text" size={24} color={themeColor("#10B981")} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.exportOptionTitle}>Excel Spreadsheet</Text>
                  <View style={styles.recommendedBadge}>
                    <Text style={styles.recommendedBadgeText}>RECOMMENDED</Text>
                  </View>
                </View>
                <Text style={styles.exportOptionDesc}>
                  Formatted .xlsx with Summary, records & receipt links
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>

            {/* Combined Credit & Debit Statement Option */}
            <TouchableOpacity
              style={styles.exportOptionCard}
              onPress={handleDownloadCombinedExcel}
              activeOpacity={0.8}
            >
              <View style={[styles.exportOptionIconBox, { backgroundColor: 'rgba(123, 92, 246, 0.15)' }]}>
                <Ionicons name="swap-horizontal" size={24} color={themeColor("#7B5CF6")} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.exportOptionTitle}>Combined Cash Statement</Text>
                  <View style={[styles.recommendedBadge, { backgroundColor: 'rgba(123, 92, 246, 0.2)' }]}>
                    <Text style={[styles.recommendedBadgeText, { color: themeColor('#7B5CF6') }]}>CREDIT + DEBIT</Text>
                  </View>
                </View>
                <Text style={styles.exportOptionDesc}>
                  Side-by-side Credit (Offerings) vs Debit (Expenses) in one Excel
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>

            {/* CSV Download Option */}
            <TouchableOpacity
              style={styles.exportOptionCard}
              onPress={handleDownloadCsv}
              activeOpacity={0.8}
            >
              <View style={[styles.exportOptionIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.15)' }]}>
                <Ionicons name="list" size={24} color={themeColor("#EF4444")} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportOptionTitle}>Standard CSV File</Text>
                <Text style={styles.exportOptionDesc}>
                  Lightweight .csv tabular file for reporting and accounting
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>

            {/* Cancel Button */}
            <TouchableOpacity
              style={styles.exportCancelBtn}
              onPress={() => setShowExportModal(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.exportCancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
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
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 4,
  },
  addBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  content: { padding: 16 },

  // KPI Section
  kpiContainer: { gap: 10, marginBottom: 14 },
  kpiCardLarge: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  kpiHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase', letterSpacing: 0.6 },
  kpiIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kpiValueLarge: { fontSize: 28, fontWeight: 'bold', color: '#EF4444', marginVertical: 4 },
  kpiSubtitle: { fontSize: 12, color: MUTED },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCardSmall: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  kpiValueSmall: { fontSize: 20, fontWeight: 'bold', color: TEXT, marginTop: 4 },
  kpiValueSmallDate: { fontSize: 13, fontWeight: 'bold', color: TEXT, marginTop: 6 },

  // Excel Banner
  excelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    marginBottom: 14,
    gap: 12,
  },
  excelIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  excelBannerTitle: { fontSize: 13, fontWeight: 'bold', color: TEXT },
  excelBannerSub: { fontSize: 11, color: MUTED, marginTop: 1 },
  excelActionPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Search Bar
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  searchInput: { flex: 1, color: TEXT, fontSize: 14 },

  // Filter Row
  filterRow: { marginBottom: 14 },
  filterChip: {
    backgroundColor: CARD,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  filterChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  filterChipText: { color: MUTED, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: '#FFF', fontWeight: 'bold' },

  // List Container
  listContainer: { gap: 10, paddingBottom: 50 },
  debitCard: {
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 6,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: ACCENT_BG,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  refText: { color: ACCENT, fontSize: 11, fontWeight: 'bold' },
  dateText: { color: MUTED, fontSize: 12 },
  expenseTitle: { color: TEXT, fontSize: 16, fontWeight: 'bold', marginTop: 2 },
  expenseDesc: { color: MUTED, fontSize: 12, lineHeight: 16 },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  tagGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  methodTag: {
    backgroundColor: CARD_ALT,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  methodTagText: { color: MUTED, fontSize: 11, fontWeight: '600' },
  paidToTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  paidToTagText: { color: TEXT, fontSize: 11 },
  receiptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  receiptPillText: { color: '#10B981', fontSize: 10, fontWeight: '700' },
  amountValue: { color: '#EF4444', fontSize: 16, fontWeight: 'bold' },

  // Empty / Loader
  loaderBox: { padding: 40, alignItems: 'center', justifyContent: 'center' },
  loaderText: { color: MUTED, marginTop: 10, fontSize: 13 },
  emptyBox: { padding: 40, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: TEXT, fontSize: 16, fontWeight: 'bold', marginTop: 12 },
  emptySubtitle: { color: MUTED, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 16,
    gap: 6,
  },
  retryBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: CARD,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: TEXT },
  modalSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  modalCloseIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: CARD_ALT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: { paddingBottom: 20 },
  modalHeroCard: {
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
    marginBottom: 16,
  },
  modalHeroLabel: { fontSize: 11, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  modalHeroAmount: { fontSize: 30, fontWeight: 'bold', color: '#EF4444', marginVertical: 4 },
  modalHeroMethodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: CARD,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 4,
  },
  modalHeroMethodText: { fontSize: 12, color: TEXT, fontWeight: '600' },
  modalDetailsGroup: {
    backgroundColor: CARD_ALT,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    marginBottom: 16,
  },
  modalDetailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalDetailLabel: { fontSize: 13, color: MUTED },
  modalDetailValue: { fontSize: 13, color: TEXT, fontWeight: '600' },
  modalDetailValueBold: { fontSize: 14, color: TEXT, fontWeight: 'bold' },
  modalDetailValueDesc: { fontSize: 13, color: TEXT, lineHeight: 18, marginTop: 2 },
  metaRow: { gap: 3, marginBottom: 16 },
  metaText: { fontSize: 11, color: MUTED },
  modalCloseBtn: {
    backgroundColor: '#272A45',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  modalCloseBtnText: { color: TEXT, fontSize: 14, fontWeight: 'bold' },

  // Export Format Picker Modal
  exportModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  exportModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
  },
  exportModalHeader: {
    alignItems: 'center',
    marginBottom: 8,
  },
  exportHeaderIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  exportModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: TEXT,
    textAlign: 'center',
  },
  exportModalSubtitle: {
    fontSize: 12,
    color: MUTED,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  exportOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD_ALT,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  exportOptionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  exportOptionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: TEXT,
  },
  exportOptionDesc: {
    fontSize: 11,
    color: MUTED,
    marginTop: 2,
  },
  recommendedBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  recommendedBadgeText: {
    color: '#10B981',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  exportCancelBtn: {
    backgroundColor: '#1E2238',
    borderRadius: 12,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  exportCancelBtnText: {
    color: MUTED,
    fontSize: 14,
    fontWeight: '600',
  },
});
