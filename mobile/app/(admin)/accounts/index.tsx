import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useOrganization } from '../../../hooks/useOrganization';
import { accountService, AccountsOverview } from '../../../services/account.service';
import { supabase, createRealtimeChannel } from '../../../lib/supabase';
import { useSidebarStore } from '../../../store/sidebar.store';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.12)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';

export default function AdminAccountsScreen() {
  const router = useRouter();
  const { organization, orgId } = useOrganization();
  const { t, language } = useLanguageStore();

  const [overview, setOverview] = useState<AccountsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!orgId) return;
    try {
      const data = await accountService.getOverview(orgId);
      setOverview(data);
    } catch (err: any) {
      console.log('Failed to fetch account overview:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId]);

  // Auto-refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadOverview();
    }, [loadOverview])
  );

  const loadOverviewRef = React.useRef(loadOverview);
  loadOverviewRef.current = loadOverview;

  // Real-time Supabase subscriptions for live accounts sync
  useEffect(() => {
    if (!orgId) return;

    const channel = createRealtimeChannel(`realtime_accounts_${orgId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'offering_collections' },
        () => {
          loadOverviewRef.current();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'debit_expenses' },
        () => {
          loadOverviewRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orgId]);

  const onRefresh = () => {
    setRefreshing(true);
    loadOverview();
  };

  const handleExportCombinedExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      await accountService.exportCombinedExcel(orgId);
    } catch (error: any) {
      Alert.alert('Export Failed', error.message || 'Could not export combined Excel statement');
    } finally {
      setExporting(false);
    }
  };

  const handleClearAllRecords = async () => {
    if (!orgId) return;
    try {
      setClearing(true);
      await accountService.clearAllRecords(orgId);
      setShowClearModal(false);
      await loadOverview();
      Alert.alert('Success', 'All cash offering and debit expense records have been cleared.');
    } catch (error: any) {
      Alert.alert('Reset Failed', error.message || 'Failed to clear records');
    } finally {
      setClearing(false);
    }
  };

  const formatCurrency = (val: number) => {
    return `₹${Number(val || 0).toLocaleString('en-IN')}`;
  };

  const netBal = overview?.net_balance || 0;

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Top Header ───────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(admin)');
            }
          }}
        >
          <Ionicons name="arrow-back" size={22} color={TEXT} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>{t('accounts_title')}</Text>
          <Text style={styles.headerSubtitle}>{organization?.name ?? 'Church Administration'}</Text>
        </View>

        <TouchableOpacity
          style={styles.trashHeaderBtn}
          onPress={() => setShowClearModal(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="trash-outline" size={18} color="#EF4444" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingBottom: 60 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCENT} />
        }
      >
        {/* ── Net Balance Hero Card ────────────────────────────── */}
        <View style={styles.netBalanceCard}>
          <View style={styles.netHeaderRow}>
            <Text style={styles.netLabel}>{t('general_cash_balance')}</Text>
            <View style={[styles.netStatusPill, netBal >= 0 ? styles.netPillGreen : styles.netPillRed]}>
              <Text style={[styles.netStatusText, { color: netBal >= 0 ? GREEN : '#EF4444' }]}>
                {netBal >= 0 ? t('surplus') : t('deficit')}
              </Text>
            </View>
          </View>
          <Text style={[styles.netAmountText, { color: netBal >= 0 ? GREEN : '#EF4444' }]}>
            {formatCurrency(netBal)}
          </Text>

          {/* Inflow vs Outflow Mini Pills */}
          <View style={styles.miniStatsRow}>
            <View style={styles.miniStat}>
              <View style={styles.miniStatDotGreen} />
              <Text style={styles.miniStatLabel}>{t('total_credit_inflow')}</Text>
              <Text style={styles.miniStatValueGreen}>
                {formatCurrency(overview?.total_credit || 0)}
              </Text>
            </View>
            <View style={styles.miniStat}>
              <View style={styles.miniStatDotRed} />
              <Text style={styles.miniStatLabel}>{t('total_debit_outflow')}</Text>
              <Text style={styles.miniStatValueRed}>
                {formatCurrency(overview?.total_debit || 0)}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Combined Excel Export Banner ─────────────────────── */}
        <TouchableOpacity
          style={styles.combinedExcelBanner}
          onPress={handleExportCombinedExcel}
          disabled={exporting}
          activeOpacity={0.8}
        >
          <View style={styles.combinedExcelIcon}>
            <Ionicons name="document-text" size={24} color="#10B981" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.combinedExcelTitle}>{t('download_combined_stmt')}</Text>
            </View>
            <Text style={styles.combinedExcelSubtitle}>
              {t('combined_stmt_sub')}
            </Text>
          </View>
          <View style={styles.combinedExcelBtn}>
            {exporting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <Ionicons name="cloud-download-outline" size={14} color="#FFF" />
                <Text style={styles.combinedExcelBtnText}>{t('export')}</Text>
              </>
            )}
          </View>
        </TouchableOpacity>

        {/* ── Section Title ────────────────────────────────────── */}
        <Text style={styles.sectionHeading}>{t('financial_modules')}</Text>

        {/* ── Offering & Donation Feature Card ─────────────────── */}
        <TouchableOpacity
          style={styles.featureCard}
          activeOpacity={0.8}
          onPress={() => router.push('/(admin)/accounts/offering')}
        >
          <View style={styles.iconCircle}>
            <Ionicons name="cash-outline" size={28} color={ACCENT} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              <Text style={styles.cardTitle}>{t('cash_offering_donation')}</Text>
              <View style={styles.statusPill}>
                <Text style={styles.statusPillText}>{t('credit')}</Text>
              </View>
            </View>
            <Text style={styles.cardDesc}>
              {t('cash_offering_desc')}
            </Text>
            <View style={styles.footerRow}>
              <Text style={styles.actionPrompt}>{t('open_collections')}</Text>
              <Ionicons name="chevron-forward" size={18} color={ACCENT} />
            </View>
          </View>
        </TouchableOpacity>

        {/* ── Debit / Expense Feature Card ─────────────────────── */}
        <TouchableOpacity
          style={[styles.featureCard, styles.debitCard]}
          activeOpacity={0.8}
          onPress={() => router.push('/(admin)/accounts/debit')}
        >
          <View style={[styles.iconCircle, styles.debitIconCircle]}>
            <Ionicons name="receipt-outline" size={28} color="#EF4444" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              <Text style={styles.cardTitle}>{t('cash_debit_expenses')}</Text>
              <View style={[styles.statusPill, styles.debitStatusPill]}>
                <Text style={[styles.statusPillText, styles.debitStatusPillText]}>{t('debit')}</Text>
              </View>
            </View>
            <Text style={styles.cardDesc}>
              {t('cash_debit_desc')}
            </Text>
            <View style={styles.footerRow}>
              <Text style={[styles.actionPrompt, { color: '#EF4444' }]}>{t('open_debit_records')}</Text>
              <Ionicons name="chevron-forward" size={18} color="#EF4444" />
            </View>
          </View>
        </TouchableOpacity>

        {/* ── Clear All Records Danger Button ──────────────────── */}
        <TouchableOpacity
          style={styles.clearAllBtn}
          onPress={() => setShowClearModal(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="trash-outline" size={16} color="#EF4444" />
          <Text style={styles.clearAllBtnText}>{t('reset_all_records')}</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ── Clear Confirmation Modal ──────────────────────────── */}
      {showClearModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.confirmModalCard}>
            <View style={styles.confirmIconCircle}>
              <Ionicons name="warning" size={32} color="#EF4444" />
            </View>
            <Text style={styles.confirmModalTitle}>{t('delete_all_records_q')}</Text>
            <Text style={styles.confirmModalSubtitle}>
              {t('delete_all_records_sub')}
            </Text>

            <View style={styles.confirmBtnRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setShowClearModal(false)}
                disabled={clearing}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelModalBtnText}>{t('cancel')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.deleteModalBtn}
                onPress={handleClearAllRecords}
                disabled={clearing}
                activeOpacity={0.8}
              >
                {clearing ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.deleteModalBtnText}>{t('yes_delete_all')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  content: { padding: 16 },

  // Net Balance Hero Card
  netBalanceCard: {
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1.5,
    borderColor: BORDER,
    marginBottom: 16,
  },
  netHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  netLabel: {
    fontSize: 12,
    color: MUTED,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  netStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  netPillGreen: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  netPillRed: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  netStatusText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  netAmountText: {
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 6,
  },
  miniStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  miniStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniStatDotGreen: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GREEN,
  },
  miniStatDotRed: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  miniStatLabel: {
    fontSize: 12,
    color: MUTED,
  },
  miniStatValueGreen: {
    fontSize: 12,
    color: GREEN,
    fontWeight: 'bold',
  },
  miniStatValueRed: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: 'bold',
  },

  // Combined Excel Export Banner
  combinedExcelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    marginBottom: 20,
    gap: 12,
  },
  combinedExcelIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  combinedExcelTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#10B981',
  },
  combinedExcelSubtitle: {
    fontSize: 11,
    color: MUTED,
    marginTop: 2,
    lineHeight: 16,
  },
  combinedExcelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 4,
  },
  combinedExcelBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },

  sectionHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  featureCard: {
    flexDirection: 'row',
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(123, 92, 246, 0.3)',
    gap: 14,
    marginBottom: 16,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4 
  },
  cardTitle: { fontSize: 15, fontWeight: 'bold', color: TEXT, flexShrink: 1 },
  statusPill: {
    backgroundColor: 'rgba(123, 92, 246, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  statusPillText: { color: ACCENT, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  cardDesc: { fontSize: 13, color: MUTED, lineHeight: 18, marginTop: 2 },
  footerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 4 },
  actionPrompt: { color: ACCENT, fontSize: 13, fontWeight: '700' },
  noticeCard: {
    flexDirection: 'row',
    backgroundColor: '#121927',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E2D44',
    gap: 12,
    alignItems: 'center',
  },
  noticeIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  noticeTitle: { fontSize: 13, fontWeight: '700', color: TEXT },
  noticeDesc: { fontSize: 12, color: MUTED, marginTop: 2 },
  debitCard: {
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  debitIconCircle: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  debitStatusPill: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
  },
  debitStatusPillText: {
    color: '#EF4444',
  },

  // Header Trash Button & Clear All Button
  trashHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    gap: 8,
    marginTop: 8,
    marginBottom: 24,
  },
  clearAllBtnText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: 'bold',
  },

  // Confirmation Modal
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 9999,
  },
  confirmModalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    alignItems: 'center',
  },
  confirmIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  confirmModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  confirmModalSubtitle: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  cancelModalBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  cancelModalBtnText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '600',
  },
  deleteModalBtn: {
    flex: 1,
    backgroundColor: '#EF4444',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  deleteModalBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
});
