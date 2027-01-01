import { useTheme } from '../../../store/theme.store';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  ScrollView,
  Share,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { memberService, ChurchMember } from '../../../services/member.service';
import { useOrganization } from '../../../hooks/useOrganization';
import { useAuth } from '../../../hooks/useAuth';
import { isAdminRole, roleTitleForDisplay } from '../../../utils/roles';
import { useSidebarStore } from '../../../store/sidebar.store';
import { useLanguageStore } from '../../../store/language.store';

const BG = '#0D0F1E';
const CARD = '#13152A';
const ACCENT = '#7B5CF6';
const ACCENT_BG = 'rgba(123, 92, 246, 0.12)';
const TEXT = '#F0F4FF';
const MUTED = '#8A9BC4';
const BORDER = '#1E2040';
const SUCCESS = '#10B981';
const WARNING = '#F59E0B';

export default function AdminMembersScreen() {
  const { styles, themeColor } = useTheme(baseStyles);
  const router = useRouter();
  const { organization } = useOrganization();
  const { activeMembership } = useAuth();
  const { t, language } = useLanguageStore();
  
  const [members, setMembers] = useState<ChurchMember[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<ChurchMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'leaders' | 'members' | 'pending'>('all');
  const [selectedMember, setSelectedMember] = useState<ChurchMember | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  const orgId = organization?.id || activeMembership()?.organization?.id;

  const loadMembers = useCallback(async () => {
    if (!orgId) return;
    try {
      setLoading(true);
      setErrorMessage(null);
      const data = await memberService.getMembers(orgId);
      setMembers(data);
    } catch (error: any) {
      console.error('Failed to load members:', error);
      setErrorMessage(error.message || 'Failed to load church members');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handlePromoteToAdmin = (member: ChurchMember) => {
    if (!orgId) return;
    const name = member.profiles?.full_name || 'this member';

    Alert.alert(
      'Make Admin',
      `Promote ${name} to Admin? Select the admin role to assign:`,
      [
        {
          text: 'Make Pastor / Admin',
          onPress: () => executeRoleUpdate(member, 'PASTOR', 'Pastor / Admin'),
        },
        {
          text: 'Make Secretary',
          onPress: () => executeRoleUpdate(member, 'SECRETARY', 'Secretary'),
        },
        {
          text: 'Make Treasurer',
          onPress: () => executeRoleUpdate(member, 'TREASURER', 'Treasurer'),
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const handleDemoteToMember = (member: ChurchMember) => {
    if (!orgId) return;
    const name = member.profiles?.full_name || 'this member';

    Alert.alert(
      'Revoke Admin Role',
      `Are you sure you want to remove Admin privileges from ${name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Admin Access',
          style: 'destructive',
          onPress: () => executeRoleUpdate(member, 'MEMBER', 'Standard Member'),
        },
      ]
    );
  };

  const executeRoleUpdate = async (member: ChurchMember, targetRole: string, roleTitle: string) => {
    if (!orgId) return;
    const name = member.profiles?.full_name || 'Member';

    try {
      setUpdatingRole(true);
      const updated = await memberService.updateMemberRole(orgId, member.id, targetRole);
      
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setSelectedMember(updated);
      Alert.alert('Success', `${name}'s role has been updated to ${roleTitleForDisplay(updated.roles) || roleTitle}!`);
    } catch (err: any) {
      console.error('Failed to update role:', err);
      Alert.alert('Error', err.message || 'Failed to update member role');
    } finally {
      setUpdatingRole(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadMembers();
  };

  // Filter & Search logic
  useEffect(() => {
    let list = [...members];

    // Filter chip
    if (selectedFilter === 'leaders') {
      list = list.filter((m) => {
        const role = (roleTitleForDisplay({ name: m.roles?.name })).toLowerCase();
        return role.includes('admin') || role.includes('pastor') || role.includes('leader') || role.includes('elder') || role.includes('secretary') || role.includes('treasurer');
      });
    } else if (selectedFilter === 'members') {
      list = list.filter((m) => {
        const role = (roleTitleForDisplay({ name: m.roles?.name })).toLowerCase();
        return !role.includes('admin') && !role.includes('pastor') && !role.includes('leader') && !role.includes('elder') && !role.includes('secretary') && !role.includes('treasurer');
      });
    } else if (selectedFilter === 'pending') {
      list = list.filter((m) => m.status === 'pending');
    }

    // Search query
    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((m) => {
        const name = (m.profiles?.full_name || '').toLowerCase();
        const phone = (m.profiles?.phone || '').toLowerCase();
        const role = (roleTitleForDisplay(m.roles)).toLowerCase();
        const title = (m.title || '').toLowerCase();
        return name.includes(q) || phone.includes(q) || role.includes(q) || title.includes(q);
      });
    }

    setFilteredMembers(list);
  }, [members, searchQuery, selectedFilter]);

  const handleShareInvite = async () => {
    if (!organization?.church_code) return;
    try {
      await Share.share({
        message: `Join our church "${organization.name}" with invite code: ${organization.church_code}`,
      });
    } catch (e) {
      console.error(e);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const activeCount = members.filter(m => m.status === 'active').length;
  const leaderCount = members.filter(m => {
    const role = (roleTitleForDisplay({ name: m.roles?.name })).toLowerCase();
    return role.includes('admin') || role.includes('pastor') || role.includes('leader') || role.includes('elder') || role.includes('secretary') || role.includes('treasurer');
  }).length;

  const renderMemberCard = ({ item }: { item: ChurchMember }) => {
    const name = item.profiles?.full_name || 'Member';
    const initial = (name.charAt(0) || 'M').toUpperCase();
    const roleName = roleTitleForDisplay(item.roles) || 'Member';
    const isLeader = isAdminRole(item.roles?.name);
    const isActive = item.status === 'active';

    return (
      <TouchableOpacity
        style={styles.memberCard}
        onPress={() => setSelectedMember(item)}
        activeOpacity={0.8}
      >
        <View style={styles.cardLeft}>
          <View style={[styles.avatar, isLeader && styles.leaderAvatar]}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
        </View>

        <View style={styles.cardMid}>
          <View style={styles.nameRow}>
            <Text style={styles.memberName} numberOfLines={1}>
              {name}
            </Text>
            {item.title ? (
              <Text style={styles.memberTitle}> • {item.title}</Text>
            ) : null}
          </View>

          <View style={styles.roleRow}>
            <View style={[styles.roleBadge, isLeader && styles.leaderRoleBadge]}>
              <Text style={[styles.roleText, isLeader && styles.leaderRoleText]}>
                {roleName}
              </Text>
            </View>

            <View style={[styles.statusDot, { backgroundColor: themeColor(isActive ? SUCCESS : WARNING, 'backgroundColor') }]} />
            <Text style={styles.joinedText}>Joined {formatDate(item.joined_at)}</Text>
          </View>

          {item.profiles?.phone ? (
            <View style={styles.phoneRow}>
              <Ionicons name="call-outline" size={12} color={themeColor(MUTED)} />
              <Text style={styles.phoneText}>{item.profiles.phone}</Text>
            </View>
          ) : null}
        </View>

        <Ionicons name="chevron-forward" size={18} color={themeColor(MUTED)} />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* ── Header ────────────────────────────────────────────── */}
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
          <Ionicons name="arrow-back" size={22} color={themeColor(TEXT)} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>{t('members_title')}</Text>
          <Text style={styles.headerSubtitle}>{organization?.name ?? 'Church'}</Text>
        </View>
        <TouchableOpacity style={styles.shareIconBtn} onPress={handleShareInvite}>
          <Ionicons name="share-social-outline" size={20} color={themeColor(ACCENT)} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColor(ACCENT)} />
        }
      >
        {/* ── Invite Code Card ─────────────────────────────────── */}
        {organization?.church_code ? (
          <View style={styles.inviteCard}>
            <View style={styles.inviteLeft}>
              <View style={styles.inviteIconCircle}>
                <Ionicons name="qr-code-outline" size={22} color={themeColor(ACCENT)} />
              </View>
              <View>
                <Text style={styles.inviteTitle}>Church Invite Code</Text>
                <Text style={styles.inviteCodeText}>{organization.church_code}</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.inviteBtn} onPress={handleShareInvite} activeOpacity={0.8}>
              <Ionicons name="copy-outline" size={15} color="#FFF" />
              <Text style={styles.inviteBtnText}>Share Code</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* ── Stats Row ────────────────────────────────────────── */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{members.length}</Text>
            <Text style={styles.statLabel}>Total Members</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: themeColor(SUCCESS) }]}>{activeCount}</Text>
            <Text style={styles.statLabel}>Active</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNumber, { color: themeColor(ACCENT) }]}>{leaderCount}</Text>
            <Text style={styles.statLabel}>Leaders</Text>
          </View>
        </View>

        {/* ── Search Bar ───────────────────────────────────────── */}
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={themeColor(MUTED)} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, phone or role..."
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

        {/* ── Filter Tabs ──────────────────────────────────────── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'all' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('all')}
          >
            <Text style={[styles.filterChipText, selectedFilter === 'all' && styles.filterChipTextActive]}>
              All ({members.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'leaders' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('leaders')}
          >
            <Text style={[styles.filterChipText, selectedFilter === 'leaders' && styles.filterChipTextActive]}>
              Leaders ({leaderCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'members' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('members')}
          >
            <Text style={[styles.filterChipText, selectedFilter === 'members' && styles.filterChipTextActive]}>
              Members ({members.length - leaderCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'pending' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('pending')}
          >
            <Text style={[styles.filterChipText, selectedFilter === 'pending' && styles.filterChipTextActive]}>
              Pending ({members.filter(m => m.status === 'pending').length})
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* ── Members List ─────────────────────────────────────── */}
        {loading && !refreshing ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={themeColor(ACCENT)} />
            <Text style={styles.loaderText}>Loading church members...</Text>
          </View>
        ) : errorMessage ? (
          <View style={styles.emptyBox}>
            <Ionicons name="alert-circle-outline" size={48} color={themeColor("#FF6B6B")} />
            <Text style={[styles.emptyTitle, { color: themeColor('#FF6B6B') }]}>Failed to load members</Text>
            <Text style={styles.emptySubtitle}>{errorMessage}</Text>
            <TouchableOpacity 
              style={[styles.inviteBtn, { marginTop: 16 }]} 
              onPress={loadMembers}
            >
              <Ionicons name="refresh" size={16} color="#FFF" />
              <Text style={styles.inviteBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : filteredMembers.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={48} color={themeColor(MUTED)} />
            <Text style={styles.emptyTitle}>No members found</Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery ? 'Try changing your search query' : 'Share the invite code to let members join your church.'}
            </Text>
          </View>
        ) : (
          <View style={styles.listContainer}>
            {filteredMembers.map((item) => (
              <React.Fragment key={item.id}>
                {renderMemberCard({ item })}
              </React.Fragment>
            ))}
          </View>
        )}
      </ScrollView>

      {/* ── Member Details Modal ───────────────────────────────── */}
      <Modal
        visible={Boolean(selectedMember)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMember(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalHeaderTitle}>Member Details</Text>
              <TouchableOpacity onPress={() => setSelectedMember(null)}>
                <Ionicons name="close" size={22} color={themeColor(MUTED)} />
              </TouchableOpacity>
            </View>

            {selectedMember ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.modalProfileRow}>
                  <View style={styles.modalAvatar}>
                    <Text style={styles.modalAvatarText}>
                      {((selectedMember.profiles?.full_name || 'M').charAt(0)).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalName}>{selectedMember.profiles?.full_name || 'Member'}</Text>
                    <Text style={styles.modalRoleText}>
                      {roleTitleForDisplay(selectedMember.roles) || 'Member'}
                    </Text>
                    <View style={styles.modalStatusPill}>
                      <View 
                        style={[
                          styles.statusDot, 
                          { backgroundColor: themeColor(selectedMember.status === 'active' ? SUCCESS : WARNING, 'backgroundColor') }
                        ]} 
                      />
                      <Text style={styles.modalStatusText}>
                        {selectedMember.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.modalDivider} />

                <View style={styles.detailRow}>
                  <Ionicons name="calendar-outline" size={18} color={themeColor(MUTED)} style={styles.detailIcon} />
                  <View>
                    <Text style={styles.detailLabel}>Joined Church</Text>
                    <Text style={styles.detailValue}>{formatDate(selectedMember.joined_at)}</Text>
                  </View>
                </View>

                {selectedMember.profiles?.phone ? (
                  <View style={styles.detailRow}>
                    <Ionicons name="call-outline" size={18} color={themeColor(MUTED)} style={styles.detailIcon} />
                    <View>
                      <Text style={styles.detailLabel}>Phone Number</Text>
                      <Text style={styles.detailValue}>{selectedMember.profiles.phone}</Text>
                    </View>
                  </View>
                ) : null}

                {selectedMember.profiles?.gender ? (
                  <View style={styles.detailRow}>
                    <Ionicons name="person-outline" size={18} color={themeColor(MUTED)} style={styles.detailIcon} />
                    <View>
                      <Text style={styles.detailLabel}>Gender</Text>
                      <Text style={styles.detailValue}>{selectedMember.profiles.gender}</Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.detailRow}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={themeColor(MUTED)} style={styles.detailIcon} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailLabel}>Role Level</Text>
                    <Text style={styles.detailValue}>
                      {roleTitleForDisplay(selectedMember.roles) || (isAdminRole(selectedMember.roles?.name) ? 'Administrator' : 'Standard Member')}
                    </Text>
                  </View>
                </View>

                {/* Role Action Button */}
                <View style={styles.roleActionBox}>
                  {isAdminRole(selectedMember.roles?.name) ? (
                    <TouchableOpacity
                      style={[styles.roleActionBtn, styles.demoteBtn]}
                      onPress={() => handleDemoteToMember(selectedMember)}
                      disabled={updatingRole}
                      activeOpacity={0.8}
                    >
                      {updatingRole ? (
                        <ActivityIndicator size="small" color={themeColor("#FF6B6B")} />
                      ) : (
                        <>
                          <Ionicons name="shield-outline" size={18} color={themeColor("#FF6B6B")} />
                          <Text style={styles.demoteBtnText}>Revoke Admin Access</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.roleActionBtn, styles.promoteBtn]}
                      onPress={() => handlePromoteToAdmin(selectedMember)}
                      disabled={updatingRole}
                      activeOpacity={0.8}
                    >
                      {updatingRole ? (
                        <ActivityIndicator size="small" color="#FFF" />
                      ) : (
                        <>
                          <Ionicons name="shield-checkmark" size={18} color="#FFF" />
                          <Text style={styles.promoteBtnText}>Make Admin (Grant Access)</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity 
                  style={styles.modalCloseBtn}
                  onPress={() => setSelectedMember(null)}
                >
                  <Text style={styles.modalCloseBtnText}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : null}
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
  shareIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#16132D',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(123, 92, 246, 0.35)',
  },
  inviteLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  inviteIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ACCENT_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inviteTitle: { color: MUTED, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  inviteCodeText: { color: TEXT, fontSize: 18, fontWeight: 'bold', letterSpacing: 1.5, marginTop: 2 },
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ACCENT,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  inviteBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
  },
  statNumber: { fontSize: 22, fontWeight: 'bold', color: TEXT },
  statLabel: { fontSize: 11, color: MUTED, marginTop: 2 },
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
  searchInput: { flex: 1, color: TEXT, fontSize: 14 },
  filterRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: ACCENT_BG,
    borderColor: ACCENT,
  },
  filterChipText: { color: MUTED, fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: ACCENT, fontWeight: '700' },
  listContainer: { gap: 10 },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardLeft: { marginRight: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#232A42',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#374151',
  },
  leaderAvatar: {
    backgroundColor: '#3A2A6A',
    borderColor: ACCENT,
  },
  avatarText: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  cardMid: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  memberName: { color: TEXT, fontSize: 16, fontWeight: '700' },
  memberTitle: { color: MUTED, fontSize: 13 },
  roleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 6 },
  roleBadge: {
    backgroundColor: '#1E2538',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  leaderRoleBadge: {
    backgroundColor: ACCENT_BG,
  },
  roleText: { color: MUTED, fontSize: 11, fontWeight: '600' },
  leaderRoleText: { color: ACCENT, fontWeight: '700' },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  joinedText: { color: MUTED, fontSize: 11 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  phoneText: { color: MUTED, fontSize: 12 },
  loaderBox: { padding: 40, alignItems: 'center' },
  loaderText: { color: MUTED, fontSize: 14, marginTop: 12 },
  emptyBox: { padding: 40, alignItems: 'center' },
  emptyTitle: { color: TEXT, fontSize: 16, fontWeight: 'bold', marginTop: 12 },
  emptySubtitle: { color: MUTED, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalHeaderTitle: { color: TEXT, fontSize: 17, fontWeight: 'bold' },
  modalProfileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  modalAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#3A2A6A',
    borderWidth: 2,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalAvatarText: { color: '#FFF', fontSize: 24, fontWeight: 'bold' },
  modalName: { color: TEXT, fontSize: 18, fontWeight: 'bold' },
  modalRoleText: { color: MUTED, fontSize: 13, marginTop: 2 },
  modalStatusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  modalStatusText: { color: SUCCESS, fontSize: 11, fontWeight: '700' },
  modalDivider: { height: 1, backgroundColor: BORDER, marginVertical: 16 },
  detailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  detailIcon: { width: 28 },
  detailLabel: { color: MUTED, fontSize: 11 },
  detailValue: { color: TEXT, fontSize: 14, fontWeight: '600', marginTop: 1 },
  roleActionBox: {
    marginVertical: 10,
  },
  roleActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  promoteBtn: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  demoteBtn: {
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  promoteBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  demoteBtnText: {
    color: '#FF6B6B',
    fontSize: 14,
    fontWeight: '700',
  },
  modalCloseBtn: {
    backgroundColor: '#232A42',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  modalCloseBtnText: { color: TEXT, fontSize: 14, fontWeight: 'bold' },
});
