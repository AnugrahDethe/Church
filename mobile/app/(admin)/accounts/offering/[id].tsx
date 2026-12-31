import { useTheme } from '../../../../store/theme.store';
import React, { useState, useEffect } from 'react';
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
import { offeringService, OfferingCollection } from '../../../../services/offering.service';
import { useOrganization } from '../../../../hooks/useOrganization';
import { useAuth } from '../../../../hooks/useAuth';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.14)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const GREEN = '#10B981';

export default function OfferingDetailsScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { organization } = useOrganization();
  const { activeMembership } = useAuth();

  const [offering, setOffering] = useState<OfferingCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const orgId = organization?.id || activeMembership()?.organization?.id;

  useEffect(() => {
    if (!orgId || !id) return;
    setLoading(true);
    offeringService
      .getOfferingById(orgId, id)
      .then((data) => {
        setOffering(data);
        setError(null);
      })
      .catch((err) => {
        setError(err.message || 'Failed to load offering details');
      })
      .finally(() => setLoading(false));
  }, [orgId, id]);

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
      {/* ── Header ────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.replace('/(admin)/accounts/offering')}
        >
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Offering Record</Text>
          <Text style={styles.headerSubtitle}>{offering?.collection_reference || 'Details'}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loaderBox}>
          <ActivityIndicator size="large" color={themeColor(ACCENT)} />
          <Text style={styles.loaderText}>Loading offering collection...</Text>
        </View>
      ) : error || !offering ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
          <Text style={styles.errorTitle}>{error || 'Offering not found'}</Text>
          <TouchableOpacity
            style={styles.backHomeBtn}
            onPress={() => router.replace('/(admin)/accounts/offering')}
          >
            <Text style={styles.backHomeBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Header Card */}
          <View style={styles.card}>
            <View style={styles.refRow}>
              <View style={styles.refBadge}>
                <Ionicons name="receipt-outline" size={16} color={themeColor(ACCENT)} />
                <Text style={styles.refText}>{offering.collection_reference}</Text>
              </View>
              <View style={styles.locationBadge}>
                <Ionicons name="location-outline" size={14} color={themeColor(GREEN)} />
                <Text style={styles.locationText}>{offering.location}</Text>
              </View>
            </View>

            <Text style={styles.dateText}>Collection Date: {formatDate(offering.collection_date)}</Text>
          </View>

          {/* Breakdown Table */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Denomination Breakdown</Text>
            <View style={styles.denomTable}>
              {[
                { label: '₹1', qty: offering.qty_1, val: 1 },
                { label: '₹2', qty: offering.qty_2, val: 2 },
                { label: '₹5', qty: offering.qty_5, val: 5 },
                { label: '₹10', qty: offering.qty_10, val: 10 },
                { label: '₹20', qty: offering.qty_20, val: 20 },
                { label: '₹50', qty: offering.qty_50, val: 50 },
                { label: '₹100', qty: offering.qty_100, val: 100 },
                { label: '₹200', qty: offering.qty_200, val: 200 },
                { label: '₹500', qty: offering.qty_500, val: 500 },
              ].map((row, idx) => (
                <View
                  key={row.label}
                  style={[styles.denomRow, idx % 2 === 1 && styles.denomRowAlt]}
                >
                  <Text style={styles.denomLabel}>{row.label}</Text>
                  <Text style={styles.denomQty}>× {row.qty || 0}</Text>
                  <Text style={styles.denomSubtotal}>
                    {formatCurrency((row.qty || 0) * row.val)}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Total Amount */}
          <View style={styles.totalCard}>
            <Text style={styles.totalLabel}>Total Offering Amount</Text>
            <Text style={styles.totalAmount}>{formatCurrency(offering.total_amount)}</Text>
          </View>

          {/* Audit / Creator metadata */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Audit & Verification</Text>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Recorded By:</Text>
              <Text style={styles.metaValue}>{offering.profiles?.full_name || 'Admin'}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Created At:</Text>
              <Text style={styles.metaValue}>{new Date(offering.created_at).toLocaleString()}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Record ID:</Text>
              <Text style={[styles.metaValue, { fontSize: 11 }]}>{offering.id}</Text>
            </View>
          </View>

          <View style={{ height: 30 }} />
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
  loaderBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loaderText: { color: MUTED, fontSize: 14, marginTop: 12 },
  errorBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errorTitle: { color: '#FF6B6B', fontSize: 16, fontWeight: 'bold', marginTop: 12 },
  backHomeBtn: {
    backgroundColor: CARD,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
  },
  backHomeBtnText: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
  card: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 14,
  },
  refRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  refBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ACCENT_BG,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  refText: { color: ACCENT, fontSize: 14, fontWeight: 'bold' },
  locationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  locationText: { color: GREEN, fontSize: 13, fontWeight: 'bold' },
  dateText: { color: MUTED, fontSize: 13 },
  cardHeading: { color: TEXT, fontSize: 15, fontWeight: 'bold', marginBottom: 12 },
  denomTable: {
    backgroundColor: '#101223',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
  },
  denomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  denomRowAlt: { backgroundColor: '#14172E' },
  denomLabel: { width: 50, color: TEXT, fontSize: 14, fontWeight: 'bold' },
  denomQty: { width: 80, color: MUTED, fontSize: 13, textAlign: 'center' },
  denomSubtotal: { flex: 1, color: TEXT, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  totalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#142238',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    marginBottom: 14,
  },
  totalLabel: { color: TEXT, fontSize: 15, fontWeight: 'bold' },
  totalAmount: { color: GREEN, fontSize: 22, fontWeight: '900' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  metaLabel: { color: MUTED, fontSize: 12 },
  metaValue: { color: TEXT, fontSize: 12, fontWeight: '600' },
});
