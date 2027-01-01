/**
 * Centralized role-based routing helper.
 * These are the ONLY roles that get access to the Admin Portal.
 * All others (MEMBER, GROUP_LEADER, PRAYER_TEAM, etc.) go to Member Portal.
 *
 * Source of truth: role name as returned by the backend /auth/session-bootstrap endpoint.
 * The frontend NEVER assigns or decides roles — it only reads what the backend returns.
 */
export const ADMIN_ROLES = new Set([
  'CHURCH_OWNER',
  'PASTOR',
  'SECRETARY',
  'TREASURER',
  'WORSHIP_ADMIN',
  'ADMIN',
  'ADMINISTRATOR',
]);

/**
 * Returns true if the given role name qualifies for the Admin Portal.
 * Returns false for MEMBER, GROUP_LEADER, PRAYER_TEAM, and any unknown roles.
 */
export function isAdminRole(roleName: string | null | undefined): boolean {
  if (!roleName) return false;
  return ADMIN_ROLES.has(roleName);
}

// Keep the creator's permission key separate from the title shown in the app.
export function roleTitleForDisplay(role?: {
  name?: string | null;
  display_name?: string | null;
  displayName?: string | null;
} | null): string {
  const label = role?.displayName || role?.display_name || role?.name || '';
  const creator = /^(church[ _])?owner$/i;
  return creator.test(role?.name || '') || creator.test(label) ? 'Admin' : label;
}
