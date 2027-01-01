import { useTheme } from '../../../../store/theme.store';
import { useCardGrid } from '../../../../hooks/useCardGrid';
import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useOrganization } from '../../../../hooks/useOrganization';
import { useLanguageStore } from '../../../../store/language.store';
import {
  mobileReportsService,
  FinancialSummary,
  YearlyFinancialItem,
  FinancialYearItem,
  MonthlyTrendItem,
  LocationBreakdownItem,
  PaymentMethodBreakdownItem,
  ExpenseBreakdownItem,
  AvailableFiltersResponse,
  PeriodType,
  ReportFilterQuery,
} from '../../../../services/reports.service';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';
const GREEN_BG = 'rgba(16, 185, 129, 0.14)';
const RED = '#EF4444';
const RED_BG = 'rgba(239, 68, 68, 0.14)';
const AMBER = '#F59E0B';

export default function AccountsReportsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const grid = useCardGrid(2);
  const router = useRouter();
  const { organization, orgId } = useOrganization();
  const { t } = useLanguageStore();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Filters State
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodType>('ALL_TIME');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedFy, setSelectedFy] = useState<string>('');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [failure, setFailure] = useState('');
  const sequence = useRef(0);

  function applyDates() {
    const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    if (!valid(draftStart) || !valid(draftEnd) || draftEnd < draftStart) {
      Alert.alert('Check dates', 'Use YYYY-MM-DD and choose an end date on or after the start.');
      return;
    }
    setCustomStartDate(draftStart);
    setCustomEndDate(draftEnd);
    setSelectedYear('');
    setSelectedFy('');
    setSelectedPeriod('CUSTOM');
    setCustomOpen(false);
  }

  // Data States
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [yearly, setYearly] = useState<YearlyFinancialItem[]>([]);
  const [financialYears, setFinancialYears] = useState<FinancialYearItem[]>([]);
  const [monthly, setMonthly] = useState<MonthlyTrendItem[]>([]);
  const [locations, setLocations] = useState<LocationBreakdownItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodBreakdownItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseBreakdownItem[]>([]);
  const [availableFilters, setAvailableFilters] = useState<AvailableFiltersResponse>({
    calendar_years: [],
    financial_years: [],
  });

  const getActiveFilterQuery = useCallback((): ReportFilterQuery => {
    if (selectedYear) {
      return { year: selectedYear };
    }
    if (selectedFy) {
      return { financialYear: selectedFy };
    }
    if (selectedPeriod === 'CUSTOM' && customStartDate && customEndDate) {
      return { period: 'CUSTOM', startDate: customStartDate, endDate: customEndDate };
    }
    return { period: selectedPeriod };
  }, [selectedPeriod, selectedYear, selectedFy, customStartDate, customEndDate]);

  const loadAllReportData = useCallback(async () => {
    const requestId = ++sequence.current;
    setFailure('');
    try {
      setLoading(true);
      if (!orgId) throw new Error('Select a church to view reports.');
      const data = await mobileReportsService.dashboard(orgId, getActiveFilterQuery());
      if (requestId !== sequence.current) return;
      setSummary(data.summary);
      setYearly(data.yearly);
      setFinancialYears(data['financial-years']);
      setMonthly(data.monthly);
      setLocations(data.locations);
      setPaymentMethods(data['payment-methods']);
      setExpenses(data.expenses);
      setAvailableFilters(data['available-years']);
    } catch (err: any) {
      if (requestId === sequence.current) {
        setSummary(null);
        setFailure(err.message || 'Could not load reports.');
      }
    } finally {
      if (requestId === sequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [orgId, getActiveFilterQuery]);

  useFocusEffect(
    useCallback(() => {
      loadAllReportData();
      return () => { sequence.current++; };
    }, [loadAllReportData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadAllReportData();
  };

  const handleExportExcel = async () => {
    if (!orgId) return;
    try {
      setExporting(true);
      const query = getActiveFilterQuery();
      await mobileReportsService.exportExcel(orgId, query);
    } catch (err: any) {
      Alert.alert('Export Error', err.message || 'Failed to export financial report');
    } finally {
      setExporting(false);
    }
  };

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null) return '₹0';
    const isNeg = val < 0;
    const absVal = Math.abs(val);
    const formatted = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(absVal);
    return isNeg ? `-₹${formatted}` : `₹${formatted}`;
  };

  // Calculate chart bounds for Yearly Offering vs Debit chart
  const maxYearVal = Math.max(
    1,
    ...yearly.map((y) => Math.max(y.offering, y.debit))
  );

  // Calculate chart bounds for Net Movement chart
  const maxNetAbs = Math.max(
    1,
    ...yearly.map((y) => Math.abs(y.net_movement))
  );

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.headerTitle}>{t('reports_title')}</Text>
          <Text style={styles.headerSub}>{organization?.name ?? 'Accounts Module'}</Text>
        </View>

        <TouchableOpacity
          style={styles.exportBtn}
          onPress={handleExportExcel}
          disabled={exporting || loading || !summary}
          activeOpacity={0.8}
        >
          {exporting ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <>
              <Ionicons name="document-text-outline" size={16} color="#FFF" />
              <Text style={styles.exportBtnText}>Excel</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {/* Period Filter Buttons */}
        <View style={styles.filterSection}>
          <Text style={styles.filterSectionLabel}>TIME PERIOD FILTER</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.periodPillsScroll}>
            {[
              { key: 'ALL_TIME', label: 'All Time' },
              { key: 'THIS_YEAR', label: 'This Year' },
              { key: 'THIS_FY', label: 'This FY (Apr-Mar)' },
              { key: 'PREVIOUS_FY', label: 'Prev FY' },
              { key: 'THIS_MONTH', label: 'This Month' },
              { key: 'LAST_3_MONTHS', label: 'Last 3 M' },
              { key: 'LAST_6_MONTHS', label: 'Last 6 M' },
              { key: 'LAST_12_MONTHS', label: 'Last 12 M' },
            ].map((p) => {
              const isActive = selectedPeriod === p.key && !selectedYear && !selectedFy;
              return (
                <TouchableOpacity
                  key={p.key}
                  style={[styles.pill, isActive && styles.pillActive]}
                  onPress={() => {
                    setSelectedYear('');
                    setSelectedFy('');
                    setCustomOpen(false);
                    setSelectedPeriod(p.key as PeriodType);
                  }}
                >
                  <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{p.label}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity style={[styles.pill, selectedPeriod === 'CUSTOM' && !selectedYear && !selectedFy && styles.pillActive]}
              onPress={() => setCustomOpen(!customOpen)}>
              <Text style={[styles.pillText, selectedPeriod === 'CUSTOM' && !selectedYear && !selectedFy && styles.pillTextActive]}>Custom dates</Text>
            </TouchableOpacity>
          </ScrollView>
          {customOpen && <View style={styles.selectorsRow}>
            {['From', 'To'].map((label, idx) => <View key={label} style={{ flex: 1, marginRight: 6 }}>
              <Text style={styles.selectorLabel}>{label}</Text>
              <TextInput accessibilityLabel={label} value={idx ? draftEnd : draftStart} maxLength={10}
                onChangeText={idx ? setDraftEnd : setDraftStart} placeholder="YYYY-MM-DD"
                placeholderTextColor={themeColor(MUTED)} style={{ color: themeColor(TEXT), borderColor: themeColor(BORDER),
                  borderWidth: 1, borderRadius: 8, padding: 8, fontSize: 13 }} />
            </View>)}
            <TouchableOpacity style={[styles.exportBtn, { alignSelf: 'flex-end' }]} onPress={applyDates}>
              <Text style={styles.exportBtnText}>Apply</Text>
            </TouchableOpacity>
          </View>}

          {/* Dynamic Selectors for Calendar Year & Financial Year */}
          <View style={styles.selectorsRow}>
            {/* Calendar Year Selector */}
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.selectorLabel}>Calendar Year</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity
                  style={[styles.selectorChip, !selectedYear && styles.selectorChipActive]}
                  onPress={() => { setSelectedYear(''); setSelectedFy(''); setSelectedPeriod('ALL_TIME'); }}
                >
                  <Text style={[styles.selectorChipText, !selectedYear && styles.selectorChipTextActive]}>All</Text>
                </TouchableOpacity>
                {availableFilters.calendar_years.map((y) => (
                  <TouchableOpacity
                    key={y}
                    style={[styles.selectorChip, selectedYear === String(y) && styles.selectorChipActive]}
                    onPress={() => {
                      setSelectedFy('');
                      setSelectedYear(String(y));
                    }}
                  >
                    <Text style={[styles.selectorChipText, selectedYear === String(y) && styles.selectorChipTextActive]}>
                      {y}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Financial Year Selector */}
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.selectorLabel}>Financial Year (India)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity
                  style={[styles.selectorChip, !selectedFy && styles.selectorChipActive]}
                  onPress={() => { setSelectedYear(''); setSelectedFy(''); setSelectedPeriod('ALL_TIME'); }}
                >
                  <Text style={[styles.selectorChipText, !selectedFy && styles.selectorChipTextActive]}>All</Text>
                </TouchableOpacity>
                {availableFilters.financial_years.map((fy) => (
                  <TouchableOpacity
                    key={fy.code}
                    style={[styles.selectorChip, selectedFy === fy.code && styles.selectorChipActive]}
                    onPress={() => {
                      setSelectedYear('');
                      setSelectedFy(fy.code);
                    }}
                  >
                    <Text style={[styles.selectorChipText, selectedFy === fy.code && styles.selectorChipTextActive]}>
                      {fy.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>
        </View>

        {failure ? (
          <View style={styles.centerLoading}>
            <Text accessibilityRole="alert" style={styles.loadingText}>{failure}</Text>
            <TouchableOpacity style={styles.exportBtn} onPress={loadAllReportData}>
              <Text style={styles.exportBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : loading ? (
          <View style={styles.centerLoading}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loadingText}>Calculating financial metrics...</Text>
          </View>
        ) : (
          <>
            {/* Active Range Banner */}
            <View style={styles.rangeBanner}>
              <Ionicons name="calendar-outline" size={16} color={themeColor(ACCENT)} />
              <Text style={styles.rangeBannerText}>
                Active Range: <Text style={{ color: themeColor(TEXT), fontWeight: '700' }}>{summary?.period_label}</Text> ({summary?.date_range.from} — {summary?.date_range.to})
              </Text>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Ledger balance</Text>
              {[
                ['Opening balance', formatCurrency(summary?.opening_balance)],
                ['Net movement', formatCurrency(summary?.net_movement)],
                ['Closing balance', formatCurrency(summary?.closing_balance)],
              ].map(([label, amount]) => (
                <View key={label} style={styles.tableRow}>
                  <Text style={[styles.tableTd, { flex: 1 }]}>{label}</Text>
                  <Text style={[styles.tableTd, { flexShrink: 1, fontWeight: '700' }]}>{amount}</Text>
                </View>
              ))}
              <Text style={styles.loadingText}>Based on recorded collections and expenses. Opening balance includes earlier entries.</Text>
            </View>
            {/* Top KPI Cards */}
            <View style={styles.kpiGrid} onLayout={grid.onLayout}>
              {/* Total Offering Card */}
              <View style={[styles.kpiCard, { width: grid.itemWidth }]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiTitle}>OFFERINGS + DONATIONS</Text>
                  <View style={[styles.kpiIconWrap, { backgroundColor: themeColor(GREEN_BG, 'backgroundColor') }]}>
                    <Ionicons name="arrow-down-circle-outline" size={18} color={themeColor(GREEN)} />
                  </View>
                </View>
                <Text style={[styles.kpiAmount, { color: themeColor(GREEN) }]}>
                  {formatCurrency(summary?.total_offering)}
                </Text>
                <Text style={styles.kpiSub}>
                  {summary?.offering_count} collections • Avg {formatCurrency(summary?.avg_offering)}
                </Text>
              </View>

              {/* Total Debit Card */}
              <View style={[styles.kpiCard, { width: grid.itemWidth }]}>
                <View style={styles.kpiCardHeader}>
                  <Text style={styles.kpiTitle}>EXPENSES</Text>
                  <View style={[styles.kpiIconWrap, { backgroundColor: themeColor(RED_BG, 'backgroundColor') }]}>
                    <Ionicons name="arrow-up-circle-outline" size={18} color={themeColor(RED)} />
                  </View>
                </View>
                <Text style={[styles.kpiAmount, { color: themeColor(RED) }]}>
                  {formatCurrency(summary?.total_debit)}
                </Text>
                <Text style={styles.kpiSub}>
                  {summary?.debit_count} expenses • Avg {formatCurrency(summary?.avg_debit)}
                </Text>
              </View>

              {/* Net Movement Card */}
              <View style={[styles.kpiCard, { width: '100%' }]}>
                <View style={styles.kpiCardHeader}>
                  <View>
                    <Text style={styles.kpiTitle}>NET MOVEMENT</Text>
                    <Text style={styles.kpiSubtitle}>Offering Collections minus Debit Expenses</Text>
                  </View>
                  <View
                    style={[
                      styles.kpiIconWrap,
                      { backgroundColor: themeColor((summary?.net_movement || 0) >= 0 ? GREEN_BG : RED_BG, 'backgroundColor') },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={(summary?.net_movement || 0) >= 0 ? 'chart-line-variant' : 'chart-timeline-variant'}
                      size={20}
                      color={themeColor((summary?.net_movement || 0) >= 0 ? GREEN : RED)}
                    />
                  </View>
                </View>
                <Text
                  style={[
                    styles.kpiAmountLarge,
                    { color: themeColor((summary?.net_movement || 0) >= 0 ? GREEN : RED) },
                  ]}
                >
                  {formatCurrency(summary?.net_movement)}
                </Text>
              </View>
            </View>

            {monthly.length === 0 ? (
              <Text style={styles.noDataText}>No transactions in this period.</Text>
            ) : [ {title: 'Monthly breakdown', entries: monthly.map(r => ({ ...r, label: r.month_label }))},
                  {title: 'Financial years within selection', entries: financialYears.map(r => ({ ...r, label: r.fy }))} ]
              .map(({title, entries}) => (
                <View key={title} style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>{title}</Text>
                  {entries.map(r => <View key={r.label} style={{paddingVertical: 10, borderBottomWidth: 1, borderColor: themeColor(BORDER)}}>
                    <View style={{flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap'}}>
                      <Text style={[styles.tableTd, {fontWeight:'700'}]}>{r.label}</Text>
                      <Text style={[styles.tableTd, {color: themeColor(r.net_movement < 0 ? RED : GREEN)}]}>Net {formatCurrency(r.net_movement)}</Text>
                    </View>
                    <Text style={styles.loadingText}>In {formatCurrency(r.offering)}   /   Out {formatCurrency(r.debit)}</Text>
                  </View>)}
                </View>
              ))}
            {/* Yearly Financial Comparison Graph */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="chart-bar" size={20} color={themeColor(ACCENT)} />
                <Text style={styles.sectionTitle}>Year-to-Year Comparison</Text>
              </View>

              {yearly.length === 0 ? (
                <Text style={styles.noDataText}>No yearly data recorded yet.</Text>
              ) : (
                <View style={styles.chartWrap}>
                  <View style={styles.legendRow}>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: themeColor(GREEN, 'backgroundColor') }]} />
                      <Text style={styles.legendLabel}>Offering</Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: themeColor(RED, 'backgroundColor') }]} />
                      <Text style={styles.legendLabel}>Debit</Text>
                    </View>
                  </View>

                  {yearly.map((item) => {
                    const offH = (item.offering / maxYearVal) * 100;
                    const debH = (item.debit / maxYearVal) * 100;

                    return (
                      <View key={item.year} style={styles.chartBarGroup}>
                        <View style={styles.chartBarRow}>
                          <View style={styles.barCol}>
                            <View style={[styles.barFill, { height: `${offH}%`, backgroundColor: themeColor(GREEN, 'backgroundColor') }]} />
                          </View>
                          <View style={styles.barCol}>
                            <View style={[styles.barFill, { height: `${debH}%`, backgroundColor: themeColor(RED, 'backgroundColor') }]} />
                          </View>
                        </View>
                        <Text style={styles.chartXLabel}>{item.year}</Text>
                        <Text style={styles.chartNetSub}>{formatCurrency(item.net_movement)}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Net Movement Trend Graph */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="trending-up" size={20} color={themeColor(ACCENT)} />
                <Text style={styles.sectionTitle}>Net Movement Trend</Text>
              </View>

              {yearly.length === 0 ? (
                <Text style={styles.noDataText}>No transaction records available.</Text>
              ) : (
                <View style={styles.netChartWrap}>
                  {yearly.map((item) => {
                    const pct = Math.min(100, Math.round((Math.abs(item.net_movement) / maxNetAbs) * 100));
                    const isPositive = item.net_movement >= 0;

                    return (
                      <View key={item.year} style={styles.netRow}>
                        <Text style={styles.netYearText}>{item.year}</Text>
                        <View style={styles.netTrack}>
                          <View
                            style={[
                              styles.netFill,
                              {
                                width: `${pct}%`,
                                backgroundColor: themeColor(isPositive ? GREEN : RED, 'backgroundColor'),
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            styles.netValText,
                            { color: themeColor(isPositive ? GREEN : RED) },
                          ]}
                        >
                          {formatCurrency(item.net_movement)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Yearly Financial Summary Table */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="grid-outline" size={20} color={themeColor(ACCENT)} />
                <Text style={styles.sectionTitle}>Yearly Summary Table</Text>
              </View>

              <View style={styles.tableHeaderRow}>
                <Text style={[styles.tableTh, { flex: 1 }]}>Year</Text>
                <Text style={[styles.tableTh, { flex: 1.5, textAlign: 'right' }]}>Offering</Text>
                <Text style={[styles.tableTh, { flex: 1.5, textAlign: 'right' }]}>Debit</Text>
                <Text style={[styles.tableTh, { flex: 1.8, textAlign: 'right' }]}>Net Movement</Text>
              </View>

              {yearly.map((y) => (
                <View key={y.year} style={styles.tableRow}>
                  <Text style={[styles.tableTd, { flex: 1, fontWeight: '700' }]}>{y.year}</Text>
                  <Text style={[styles.tableTd, { flex: 1.5, textAlign: 'right', color: themeColor(GREEN) }]}>
                    {formatCurrency(y.offering)}
                  </Text>
                  <Text style={[styles.tableTd, { flex: 1.5, textAlign: 'right', color: themeColor(RED) }]}>
                    {formatCurrency(y.debit)}
                  </Text>
                  <Text
                    style={[
                      styles.tableTd,
                      { flex: 1.8, textAlign: 'right', fontWeight: '700', color: themeColor(y.net_movement >= 0 ? GREEN : RED) },
                    ]}
                  >
                    {formatCurrency(y.net_movement)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Location-wise Offering Breakdown */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="location-outline" size={20} color={themeColor(GREEN)} />
                <Text style={styles.sectionTitle}>Offering Analysis by Location</Text>
              </View>

              {locations.length === 0 ? (
                <Text style={styles.noDataText}>No location breakdown available for selected range.</Text>
              ) : (
                locations.map((loc) => (
                  <View key={loc.location} style={styles.breakdownRow}>
                    <View style={styles.breakdownLabelRow}>
                      <Text style={styles.breakdownName}>{loc.location}</Text>
                      <Text style={[styles.breakdownVal, { color: themeColor(GREEN) }]}>
                        {formatCurrency(loc.total_amount)} ({loc.percentage}%)
                      </Text>
                    </View>
                    <View style={styles.breakdownTrack}>
                      <View
                        style={[
                          styles.breakdownFill,
                          { width: `${Math.min(100, loc.percentage)}%`, backgroundColor: themeColor(GREEN, 'backgroundColor') },
                        ]}
                      />
                    </View>
                    <Text style={styles.breakdownSub}>{loc.collection_count} collections</Text>
                  </View>
                ))
              )}
            </View>

            {/* Expense Breakdown */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="receipt-outline" size={20} color={themeColor(RED)} />
                <Text style={styles.sectionTitle}>Debit Expense Breakdown</Text>
              </View>

              {expenses.length === 0 ? (
                <Text style={styles.noDataText}>No debit expenses recorded for selected range.</Text>
              ) : (
                expenses.map((exp) => (
                  <View key={exp.expense} style={styles.breakdownRow}>
                    <View style={styles.breakdownLabelRow}>
                      <Text style={styles.breakdownName}>{exp.expense}</Text>
                      <Text style={[styles.breakdownVal, { color: themeColor(RED) }]}>
                        {formatCurrency(exp.total_amount)} ({exp.percentage}%)
                      </Text>
                    </View>
                    <View style={styles.breakdownTrack}>
                      <View
                        style={[
                          styles.breakdownFill,
                          { width: `${Math.min(100, exp.percentage)}%`, backgroundColor: themeColor(RED, 'backgroundColor') },
                        ]}
                      />
                    </View>
                    <Text style={styles.breakdownSub}>{exp.transaction_count} payments</Text>
                  </View>
                ))
              )}
            </View>

            {/* Payment Method Breakdown */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="card-outline" size={20} color={themeColor(ACCENT)} />
                <Text style={styles.sectionTitle}>Debit by Payment Method</Text>
              </View>

              {paymentMethods.length === 0 ? (
                <Text style={styles.noDataText}>No payment method data available.</Text>
              ) : (
                paymentMethods.map((pm) => (
                  <View key={pm.payment_method} style={styles.breakdownRow}>
                    <View style={styles.breakdownLabelRow}>
                      <Text style={styles.breakdownName}>{pm.payment_method}</Text>
                      <Text style={[styles.breakdownVal, { color: themeColor(TEXT) }]}>
                        {formatCurrency(pm.total_amount)} ({pm.percentage}%)
                      </Text>
                    </View>
                    <View style={styles.breakdownTrack}>
                      <View
                        style={[
                          styles.breakdownFill,
                          { width: `${Math.min(100, pm.percentage)}%`, backgroundColor: themeColor(ACCENT, 'backgroundColor') },
                        ]}
                      />
                    </View>
                    <Text style={styles.breakdownSub}>{pm.transaction_count} transactions</Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    color: MUTED,
    fontSize: 12,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  exportBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  filterSection: {
    marginBottom: 16,
  },
  filterSectionLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  periodPillsScroll: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: CARD,
    marginRight: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  pillActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  pillText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
  },
  pillTextActive: {
    color: '#FFF',
  },
  selectorsRow: {
    flexDirection: 'row',
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  selectorLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  selectorChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: BG,
    marginRight: 6,
    borderWidth: 1,
    borderColor: BORDER,
  },
  selectorChipActive: {
    backgroundColor: ACCENT_BG,
    borderColor: ACCENT,
  },
  selectorChipText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '600',
  },
  selectorChipTextActive: {
    color: ACCENT,
  },
  centerLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  loadingText: {
    color: MUTED,
    fontSize: 14,
    marginTop: 12,
  },
  rangeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ACCENT_BG,
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: ACCENT + '33',
    gap: 8,
  },
  rangeBannerText: {
    color: MUTED,
    fontSize: 13,
    flex: 1,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  kpiCard: {
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  kpiCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  kpiTitle: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  kpiSubtitle: {
    color: MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  kpiIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kpiAmount: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
  },
  kpiAmountLarge: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 6,
  },
  kpiSub: {
    color: MUTED,
    fontSize: 11,
  },
  sectionCard: {
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  sectionTitle: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '700',
  },
  noDataText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 20,
  },
  chartWrap: {
    marginTop: 8,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginBottom: 16,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '600',
  },
  chartBarGroup: {
    marginBottom: 16,
  },
  chartBarRow: {
    flexDirection: 'row',
    height: 80,
    alignItems: 'flex-end',
    gap: 8,
  },
  barCol: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    backgroundColor: BG,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  chartXLabel: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
  },
  chartNetSub: {
    color: MUTED,
    fontSize: 11,
  },
  netChartWrap: {
    gap: 12,
  },
  netRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  netYearText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
    width: 44,
  },
  netTrack: {
    flex: 1,
    height: 12,
    backgroundColor: BG,
    borderRadius: 6,
    overflow: 'hidden',
  },
  netFill: {
    height: '100%',
    borderRadius: 6,
  },
  netValText: {
    fontSize: 13,
    fontWeight: '700',
    width: 90,
    textAlign: 'right',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: BG,
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
  },
  tableTh: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    alignItems: 'center',
  },
  tableTd: {
    color: TEXT,
    fontSize: 13,
  },
  breakdownRow: {
    marginBottom: 14,
  },
  breakdownLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  breakdownName: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '600',
  },
  breakdownVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  breakdownTrack: {
    height: 8,
    backgroundColor: BG,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 4,
  },
  breakdownFill: {
    height: '100%',
    borderRadius: 4,
  },
  breakdownSub: {
    color: MUTED,
    fontSize: 11,
  },
});
