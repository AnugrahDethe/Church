export interface UserProfile {
  id: string;
  full_name: string;
  display_name?: string;
  avatar_url?: string;
  preferred_language: string;
  is_platform_admin: boolean;
  onboarding_completed: boolean;
}

export interface Role {
  id: string;
  name: string;
  displayName: string;
  permissions: string[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  church_code: string;
  logo_url?: string;
}

export interface Membership {
  membershipId: string;
  organization: Organization;
  status: 'invited' | 'pending' | 'active' | 'inactive' | 'suspended' | 'former';
  title?: string;
  role: Role | null;
}

export interface SessionBootstrapData {
  profile: UserProfile;
  memberships: Membership[];
}
