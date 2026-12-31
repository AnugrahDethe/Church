import { useTheme } from '../../../../store/theme.store';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { debitService, DebitExpense } from '../../../../services/debit.service';
import { useOrganization } from '../../../../hooks/useOrganization';

const BG = '#0D0F1E';
const CARD = '#13152A';
const CARD_ALT = '#171B35';
const ACCENT = '#EF4444';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';

export default function DebitDetailsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { organization } = useOrganization();
  const orgId = organization?.id;

  const [debit, setDebit] = useState<DebitExpense | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const debitId = Array.isArray(id) ? id[0] : (id as string);

  useEffect(() => {
    async function fetchDetails() {
      if (!orgId || !debitId) return;
      try {
        setLoading(true);
        const data = await debitService.getDebitById(orgId, debitId);
        setDebit(data);
      } catch (err: any) {
        setErrorMessage(err.message || 'Failed to load debit record');
      } finally {
        setLoading(false);
      }
    }
    fetchDetails();
  }, [orgId, debitId]);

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

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts/debit')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Debit Record</Text>
          <Text style={styles.headerSubtitle}>{debit?.debit_reference || 'Details'}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={themeColor(ACCENT)} />
          <Text style={styles.centerText}>Loading debit record...</Text>
        </View>
      ) : errorMessage || !debit ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#EF4444")} />
          <Text style={[styles.centerTitle, { color: themeColor('#EF4444') }]}>Not Found</Text>
          <Text style={styles.centerText}>{errorMessage || 'Could not find debit details'}</Text>
        </View>
      ) : (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Hero Amount Card */}
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>Total Expense</Text>
            <Text style={styles.heroAmount}>{formatCurrency(debit.amount)}</Text>
            <View style={styles.heroBadge}>
              <Ionicons name="card-outline" size={14} color={themeColor("#EF4444")} />
              <Text style={styles.heroBadgeText}>{debit.payment_method}</Text>
            </View>
          </View>

          {/* Details Card */}
          <View style={styles.detailsCard}>
            <Text style={styles.sectionHeading}>Transaction Information</Text>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Reference ID</Text>
              <Text style={styles.detailValueBold}>{debit.debit_reference}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Expense Title</Text>
              <Text style={styles.detailValueBold}>{debit.expense}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Date</Text>
              <Text style={styles.detailValue}>{formatDate(debit.debit_date)}</Text>
            </View>

            {debit.paid_to ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Paid To</Text>
                <Text style={styles.detailValue}>{debit.paid_to}</Text>
              </View>
            ) : null}

            {debit.description ? (
              <View style={[styles.detailRow, { flexDirection: 'column', alignItems: 'flex-start', gap: 4 }]}>
                <Text style={styles.detailLabel}>Description / Notes</Text>
                <Text style={styles.detailValueDesc}>{debit.description}</Text>
              </View>
            ) : null}

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Receipt Image</Text>
              <Text style={[styles.detailValue, { color: themeColor(debit.has_receipt ? GREEN : MUTED) }]}>
                {debit.has_receipt ? 'Download link in Excel' : 'None Attached'}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Recorded By</Text>
              <Text style={styles.detailValue}>{debit.profiles?.full_name || 'Admin'}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Created At</Text>
              <Text style={styles.detailValue}>{new Date(debit.created_at).toLocaleString()}</Text>
            </View>
          </View>
        </ScrollView>
      )}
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
  content: { padding: 16 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  centerTitle: { fontSize: 18, fontWeight: 'bold', marginTop: 10 },
  centerText: { fontSize: 13, color: MUTED, marginTop: 6, textAlign: 'center' },

  heroCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    marginBottom: 16,
  },
  heroLabel: { fontSize: 12, color: MUTED, textTransform: 'uppercase', fontWeight: '700' },
  heroAmount: { fontSize: 32, fontWeight: 'bold', color: '#EF4444', marginVertical: 6 },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: CARD_ALT,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  heroBadgeText: { color: TEXT, fontSize: 12, fontWeight: '600' },

  detailsCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
  },
  sectionHeading: { fontSize: 14, fontWeight: 'bold', color: TEXT, marginBottom: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { fontSize: 13, color: MUTED },
  detailValue: { fontSize: 13, color: TEXT, fontWeight: '600' },
  detailValueBold: { fontSize: 14, color: TEXT, fontWeight: 'bold' },
  detailValueDesc: { fontSize: 13, color: TEXT, lineHeight: 18 },
});
