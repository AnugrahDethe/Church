import { useAuthStore } from '../store/auth.store';

export function useOrganization() {
  const activeOrganizationId = useAuthStore(state => state.activeOrganizationId);
  const memberships = useAuthStore(state => state.memberships);
  const activeMembership = useAuthStore(state => state.activeMembership());
  const hasPermission = useAuthStore(state => state.hasPermission);
  
  const currentMembership = activeMembership || (memberships && memberships.length > 0 ? memberships[0] : null);
  
  return {
    organization: currentMembership?.organization || null,
    orgId: currentMembership?.organization?.id || activeOrganizationId || null,
    role: currentMembership?.role || null,
    status: currentMembership?.status || null,
    hasPermission,
    isPlatformAdmin: useAuthStore(state => state.profile?.is_platform_admin || false)
  };
}
