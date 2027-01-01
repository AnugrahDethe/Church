import { useTheme } from '../../../../store/theme.store';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { offeringService, OfferingCollection } from '../../../../services/offering.service';
import { accountService } from '../../../../services/account.service';
import { useOrganization } from '../../../../hooks/useOrganization';
import { useAuth } from '../../../../hooks/useAuth';
import { supabase, createRealtimeChannel } from '../../../../lib/supabase';
import { useLanguageStore } from '../../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACTION = '#5841C6';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';
const GREEN_BG = 'rgba(16, 185, 129, 0.12)';

export default function OfferingHistoryScreen() {
  const { styles, themeColor, dark } = useTheme(baseStyles);
  const router = useRouter();
  const { organization, orgId } = useOrganization();

  const [offerings, setOfferings] = useState<OfferingCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<'ALL' | 'Offering' | 'Donation'>('ALL');
  const [selectedOffering, setSelectedOffering] = useState<OfferingCollection | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Dynamically extract unique locations from the church's existing records
  const availableLocations = React.useMemo(() => {
    const unique = Array.from(new Set(offerings.map((o) => o.location?.trim()).filter(Boolean)));
    return ['ALL', ...unique];
  }, [offerings]);

  const [more, setMore] = useState(false);
  const [appending, setAppending] = useState(false);
  const offset = React.useRef(0);
  const generation = React.useRef(0);
  const loadOfferings = useCallback(async (append = false) => {
    if (!orgId) return;
    const request = ++generation.current;
    const start = append ? offset.current : 0;
    setAppending(append);
    if (!append) setLoading(true);
    try {
      setErrorMessage(null);
      const data = await offeringService.getOfferings(orgId, {
        location: selectedLocation === 'ALL' ? undefined : selectedLocation,
        search: searchQuery.trim() || undefined,
        limit: 50,
        offset: start,
      });
      if (generation.current !== request) return;
      offset.current = start + data.length;
      setMore(data.length === 50);
      setOfferings(existing => {
        if (!append) return data;
        const ids = new Set(existing.map(row => row.id));
        return [...existing, ...data.filter(row => !ids.has(row.id))];
      });
    } catch (error: any) {
      if (generation.current !== request) return;
      if (append) {
        Alert.alert('Unable to load more records', 'Check your connection and try again.');
        return;
      }
      console.error('Failed to load offerings:', error);
      setErrorMessage(error.message || 'Failed to load offering records');
    } finally {
      if (generation.current === request) {
        setLoading(false);
        setAppending(false);
        setRefreshing(false);
      }
    }
  }, [orgId, selectedLocation, searchQuery]);

  // Auto-refresh when navigating to screen
  useFocusEffect(
    useCallback(() => {
      const timeout = setTimeout(() => loadOfferings(), searchQuery.trim() ? 300 : 0);
      return () => { clearTimeout(timeout); generation.current++; };
    }, [loadOfferings, searchQuery])
  );

  const loadOfferingsRef = React.useRef(loadOfferings);
  loadOfferingsRef.current = loadOfferings;

  // Real-time Supabase subscriptions for live offering & donation updates
  useEffect(() => {
    if (!orgId) return;

    const channel = createRealtimeChannel(`realtime_offerings_${orgId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'offering_collections' },
        () => {
          loadOfferingsRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [orgId]);

  const onRefresh = () => {
    setRefreshing(true);
    loadOfferings();
  };

  const handleDownloadExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      setShowExportModal(false);
      await offeringService.exportExcel(orgId);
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
      await offeringService.exportCsv(orgId);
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

  // Filter offerings by category (Offering vs Donation)
  const filteredOfferings = offerings.filter((item) => {
    if (selectedType === 'Offering') return !item.collection_reference?.startsWith('DON');
    if (selectedType === 'Donation') return item.collection_reference?.startsWith('DON');
    return true;
  });

  // Aggregated totals
  const totalAmountSum = filteredOfferings.reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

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
          <Text style={styles.headerTitle}>Offerings & Donations</Text>
          <Text style={styles.headerSubtitle}>{organization?.name ?? 'Physical Cash Box'}</Text>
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

          {/* Add Offering/Donation Button */}
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => router.push('/(admin)/accounts/offering/create')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={18} color="#FFF" />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {/* ── Summary Stats Cards ──────────────────────────────── */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: themeColor(GREEN) }]}>{formatCurrency(totalAmountSum)}</Text>
            <Text style={styles.statLabel}>{more ? 'Loaded total' : 'Total Collected'}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{filteredOfferings.length}</Text>
            <Text style={styles.statLabel}>Collections</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: themeColor(ACCENT) }]}>
              {filteredOfferings.length > 0 ? filteredOfferings[0].location : '—'}
            </Text>
            <Text style={styles.statLabel}>Recent Location</Text>
          </View>
        </View>

        {/* ── Excel Backup & Export Banner ─────────────────────── */}
        <TouchableOpacity 
          style={[styles.excelBanner, !dark && { backgroundColor: '#E9F8F2' }]}
          onPress={() => setShowExportModal(true)}
          disabled={exporting}
          activeOpacity={0.8}
        >
          <View style={styles.excelIconCircle}>
            <Ionicons name="document-text-outline" size={20} color={themeColor("#10B981")} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.excelBannerTitle}>Excel backup</Text>
            <Text style={styles.excelBannerSub}>Includes denomination totals</Text>
          </View>
          <View style={styles.excelActionPill}>
            {exporting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <Ionicons name="cloud-download-outline" size={14} color="#FFF" />
                <Text style={styles.excelActionText}>Export</Text>
              </>
            )}
          </View>
        </TouchableOpacity>

        {/* ── Category Filter Tabs (Offering vs Donation) ──────── */}
        <View style={styles.typeFilterRow}>
          <TouchableOpacity
            style={[styles.typeFilterBtn, selectedType === 'ALL' && styles.typeFilterBtnActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedType === 'ALL' }}
            onPress={() => setSelectedType('ALL')}
            activeOpacity={0.8}
          >
            <Text style={[styles.typeFilterText, selectedType === 'ALL' && styles.typeFilterTextActive]}>
              All
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.typeFilterBtn,
              selectedType === 'Offering' && styles.typeFilterBtnActive,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedType === 'Offering' }}
            onPress={() => setSelectedType('Offering')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="heart"
              size={13}
              color={themeColor(selectedType === 'Offering' ? '#FFF' : MUTED)}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[
                styles.typeFilterText,
                selectedType === 'Offering' && styles.typeFilterTextActive,
              ]}
            >
              Offerings
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.typeFilterBtn,
              selectedType === 'Donation' && styles.typeFilterBtnActive,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedType === 'Donation' }}
            onPress={() => setSelectedType('Donation')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="gift"
              size={13}
              color={themeColor(selectedType === 'Donation' ? '#FFF' : MUTED)}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[
                styles.typeFilterText,
                selectedType === 'Donation' && styles.typeFilterTextActive,
              ]}
            >
              Donations
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by collection reference"
            placeholderTextColor={themeColor(MUTED)}
            value={searchQuery}
            onChangeText={setSearchQuery}
            keyboardAppearance={dark ? "dark" : "light"}
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={themeColor(MUTED)} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* ── Location Filter Tabs (Shown dynamically if church has recorded locations) ── */}
        {availableLocations.length > 2 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {availableLocations.map((loc) => {
              const isActive = selectedLocation === loc;
              return (
                <TouchableOpacity
                  key={loc}
                  style={[styles.filterChip, isActive && styles.filterChipActive]}
                  onPress={() => setSelectedLocation(loc)}
                >
                  <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                    {loc === 'ALL' ? 'All Locations' : loc}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* ── Offerings List ───────────────────────────────────── */}
        {loading && !refreshing ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loaderText}>Loading collections...</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.emptyBox}>
            <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
            <Text style={[styles.emptyTitle, { color: themeColor('#FF6B6B') }]}>Failed to load records</Text>
            <Text style={styles.emptySubtitle}>{errorMessage}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadOfferings()}>
              <Ionicons name="refresh" size={16} color="#FFF" />
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : filteredOfferings.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="wallet-outline" size={48} color={themeColor(MUTED)} />
            <Text style={styles.emptyTitle}>No collections found</Text>
            <Text style={styles.emptySubtitle}>
              Tap the "+ Add" button above to record a new physical cash offering or donation.
            </Text>
          </View>
        ) : (
          <View style={styles.listContainer}>
            {filteredOfferings.map((item) => {
              const isDonation = item.collection_reference?.startsWith('DON');
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.offeringCard}
                  onPress={() => setSelectedOffering(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.cardLeft}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={[styles.refBadge, isDonation && styles.donationRefBadge]}>
                        <Ionicons
                          name={isDonation ? 'gift-outline' : 'heart-outline'}
                          size={13}
                          color={themeColor(isDonation ? '#F59E0B' : ACCENT)}
                        />
                        <Text
                          style={[
                            styles.refBadgeText,
                            isDonation && { color: themeColor('#F59E0B') },
                          ]}
                        >
                          {item.collection_reference}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.typePill,
                          isDonation ? styles.donationPill : styles.offeringPill,
                        ]}
                      >
                        <Text
                          style={[
                            styles.typePillText,
                            isDonation ? styles.donationPillText : styles.offeringPillText,
                          ]}
                        >
                          {isDonation ? 'DONATION' : 'OFFERING'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.dateLocRow}>
                      <Ionicons name="calendar-outline" size={13} color={themeColor(MUTED)} />
                      <Text style={styles.dateText}>{formatDate(item.collection_date)}</Text>
                      <Text style={styles.dotSeparator}>•</Text>
                      <Ionicons name="location-outline" size={13} color={themeColor(MUTED)} />
                      <Text style={styles.locationText}>{item.location}</Text>
                    </View>

                    {item.profiles?.full_name ? (
                      <Text style={styles.creatorText}>Recorded by {item.profiles.full_name}</Text>
                    ) : null}
                  </View>

                  <View style={styles.cardRight}>
                    <Text style={styles.amountText}>{formatCurrency(item.total_amount)}</Text>
                    <Ionicons name="chevron-forward" size={16} color={themeColor(MUTED)} style={{ marginTop: 4 }} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {more && !loading && !errorMessage && (
          <TouchableOpacity style={styles.retryBtn} disabled={appending} onPress={() => loadOfferings(true)}>
            <Text style={{color: themeColor(TEXT), fontWeight: '700'}}>{appending ? 'Loading...' : 'Load more records'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* ── Offering Details Modal ───────────────────────────────── */}
      <Modal
        visible={Boolean(selectedOffering)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedOffering(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalHeaderTitle}>Offering Details</Text>
                <Text style={styles.modalHeaderRef}>{selectedOffering?.collection_reference}</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedOffering(null)}>
                <Ionicons name="close" size={24} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            {selectedOffering ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Location & Date Bar */}
                <View style={styles.modalInfoBar}>
                  <View style={styles.modalInfoItem}>
                    <Text style={styles.modalInfoLabel}>Collection Date</Text>
                    <Text style={styles.modalInfoValue}>{formatDate(selectedOffering.collection_date)}</Text>
                  </View>
                  <View style={styles.modalInfoItem}>
                    <Text style={styles.modalInfoLabel}>Type</Text>
                    <Text style={[styles.modalInfoValue, selectedOffering.collection_reference?.startsWith('DON') && { color: themeColor('#F59E0B') }]}>
                      {selectedOffering.collection_reference?.startsWith('DON') ? 'Donation' : 'Offering'}
                    </Text>
                  </View>
                  <View style={styles.modalInfoItem}>
                    <Text style={styles.modalInfoLabel}>Location</Text>
                    <Text style={styles.modalInfoValue}>{selectedOffering.location}</Text>
                  </View>
                </View>

                {selectedOffering.collection_reference?.startsWith('DON') ? (
                  <View style={[styles.modalTotalCard, { backgroundColor: themeColor('#1E1B15', 'backgroundColor'), borderColor: 'rgba(245, 158, 11, 0.4)', marginVertical: 14 }]}>
                    <Text style={[styles.modalTotalLabel, { color: themeColor('#F59E0B') }]}>Total Donation Amount</Text>
                    <Text style={[styles.modalTotalAmount, { color: themeColor('#F59E0B'), fontSize: 26 }]}>
                      {formatCurrency(selectedOffering.total_amount)}
                    </Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.denominationsHeading}>Denomination Breakdown</Text>

                    {/* Denomination Table */}
                    <View style={styles.denomTable}>
                      {[
                        { label: '₹1', qty: selectedOffering.qty_1, val: 1 },
                        { label: '₹2', qty: selectedOffering.qty_2, val: 2 },
                        { label: '₹5', qty: selectedOffering.qty_5, val: 5 },
                        { label: '₹10', qty: selectedOffering.qty_10, val: 10 },
                        { label: '₹20', qty: selectedOffering.qty_20, val: 20 },
                        { label: '₹50', qty: selectedOffering.qty_50, val: 50 },
                        { label: '₹100', qty: selectedOffering.qty_100, val: 100 },
                        { label: '₹200', qty: selectedOffering.qty_200, val: 200 },
                        { label: '₹500', qty: selectedOffering.qty_500, val: 500 },
                      ].map((row, idx) => (
                        <View
                          key={row.label}
                          style={[styles.denomRow, idx % 2 === 1 && styles.denomRowEven]}
                        >
                          <Text style={styles.denomLabel}>{row.label}</Text>
                          <Text style={styles.denomQty}>× {row.qty || 0}</Text>
                          <Text style={styles.denomSubtotal}>
                            {formatCurrency((row.qty || 0) * row.val)}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {/* Total Summary Row */}
                    <View style={styles.modalTotalCard}>
                      <Text style={styles.modalTotalLabel}>Total Offering Amount</Text>
                      <Text style={styles.modalTotalAmount}>
                        {formatCurrency(selectedOffering.total_amount)}
                      </Text>
                    </View>
                  </>
                )}

                {/* Metadata */}
                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    Recorded by: {selectedOffering.profiles?.full_name || 'Admin'}
                  </Text>
                  <Text style={styles.metaText}>
                    Created: {new Date(selectedOffering.created_at).toLocaleString()}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setSelectedOffering(null)}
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
              <Text style={styles.exportModalTitle}>Download Offering Backup</Text>
              <Text style={styles.exportModalSubtitle}>
                Export complete offering data with denomination tallies directly to your device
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
                  Formatted .xlsx workbook with Summary sheet & breakdown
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
              <View style={[styles.exportOptionIconBox, { backgroundColor: 'rgba(108, 99, 255, 0.15)' }]}>
                <Ionicons name="list" size={24} color={themeColor("#6C63FF")} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportOptionTitle}>Standard CSV File</Text>
                <Text style={styles.exportOptionDesc}>
                  Lightweight .csv tabular text file for imports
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
    backgroundColor: ACTION,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    gap: 4,
  },
  addBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  scrollContent: { padding: 16, paddingBottom: 40 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statCard: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
  },
  statNumber: { textAlign: 'center', fontSize: 17, fontWeight: 'bold', color: TEXT },
  statLabel: { textAlign: 'center', fontSize: 12, color: MUTED, marginTop: 3 },
  excelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#12232B',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    gap: 12,
    marginBottom: 16,
  },
  excelIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  excelBannerTitle: { color: TEXT, fontSize: 15, fontWeight: 'bold' },
  excelBannerSub: { color: MUTED, fontSize: 12, marginTop: 3 },
  excelActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#067259',
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  excelActionText: { color: '#FFF', fontSize: 13, fontWeight: 'bold' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  // Category Filter Row
  typeFilterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  typeFilterBtn: {
    minHeight: 44,
    paddingHorizontal: 4,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CARD,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  typeFilterBtnActive: { backgroundColor: ACTION, borderColor: ACTION },
  typeFilterText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
  },
  typeFilterTextActive: {
    color: '#FFF',
    fontWeight: 'bold',
  },

  searchInput: { flex: 1, color: TEXT, fontSize: 14 },
  filterRow: { flexDirection: 'row', marginBottom: 16 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: ACCENT_BG, borderColor: ACCENT },
  filterChipText: { color: MUTED, fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: ACCENT, fontWeight: '700' },
  listContainer: { gap: 10 },
  offeringCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardLeft: { flex: 1, gap: 4 },
  refBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ACCENT_BG,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  donationRefBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
  },
  refBadgeText: { color: ACCENT, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  typePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  offeringPill: {
    backgroundColor: 'rgba(123, 92, 246, 0.12)',
  },
  donationPill: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
  },
  typePillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  offeringPillText: {
    color: ACCENT,
  },
  donationPillText: {
    color: '#F59E0B',
  },
  dateLocRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  dateText: { color: TEXT, fontSize: 13, fontWeight: '500' },
  dotSeparator: { color: MUTED, marginHorizontal: 2 },
  locationText: { color: MUTED, fontSize: 13 },
  creatorText: { color: MUTED, fontSize: 11, marginTop: 2 },
  cardRight: { alignItems: 'flex-end', marginLeft: 12 },
  amountText: { fontSize: 17, fontWeight: 'bold', color: GREEN },
  loaderBox: { padding: 40, alignItems: 'center' },
  loaderText: { color: MUTED, fontSize: 14, marginTop: 12 },
  emptyBox: { padding: 40, alignItems: 'center' },
  emptyTitle: { color: TEXT, fontSize: 16, fontWeight: 'bold', marginTop: 12 },
  emptySubtitle: { color: MUTED, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ACCENT,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 14,
  },
  retryBtnText: { color: '#FFF', fontSize: 13, fontWeight: 'bold' },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxHeight: '85%',
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalHeaderTitle: { color: TEXT, fontSize: 18, fontWeight: 'bold' },
  modalHeaderRef: { color: ACCENT, fontSize: 13, fontWeight: '700', marginTop: 2 },
  modalInfoBar: {
    flexDirection: 'row',
    backgroundColor: '#161932',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalInfoItem: { flex: 1 },
  modalInfoLabel: { color: MUTED, fontSize: 11, textTransform: 'uppercase' },
  modalInfoValue: { color: TEXT, fontSize: 14, fontWeight: 'bold', marginTop: 2 },
  denominationsHeading: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  denomTable: {
    backgroundColor: '#101223',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 16,
  },
  denomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  denomRowEven: { backgroundColor: '#14172E' },
  denomLabel: { width: 50, color: TEXT, fontSize: 14, fontWeight: '700' },
  denomQty: { width: 80, color: MUTED, fontSize: 13, textAlign: 'center' },
  denomSubtotal: { flex: 1, color: TEXT, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  modalTotalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#162238',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    marginBottom: 16,
  },
  modalTotalLabel: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
  modalTotalAmount: { color: GREEN, fontSize: 20, fontWeight: '900' },
  metaRow: { marginBottom: 16, gap: 4 },
  metaText: { color: MUTED, fontSize: 11 },
  modalCloseBtn: {
    backgroundColor: '#232A42',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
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
