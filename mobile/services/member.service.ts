import { authenticatedFetch } from '../lib/supabase';
import { CONFIG } from '../constants/config';

export interface MemberProfile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
}

export interface MemberRole {
  id: string;
  name: string;
  display_name: string | null;
}

export interface ChurchMember {
  id: string;
  status: 'active' | 'pending' | 'suspended' | 'inactive';
  title: string | null;
  joined_at: string;
  profiles: MemberProfile | null;
  roles: MemberRole | null;
}

export class MemberService {
  /**
   * Fetch all members for the specified organization
   */
  async getMembers(orgId: string): Promise<ChurchMember[]> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/members`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch church members');
    }

    return (json.data || []) as ChurchMember[];
  }

  /**
   * Fetch a single member's full profile by membership ID
   */
  async getMemberById(orgId: string, memberId: string): Promise<ChurchMember> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/members/${memberId}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to fetch member details');
    }

    return json.data as ChurchMember;
  }

  /**
   * Update member role (e.g., promote to ADMIN / PASTOR / SECRETARY or set to MEMBER)
   */
  async updateMemberRole(
    orgId: string,
    memberId: string,
    roleName: string
  ): Promise<ChurchMember> {
    const response = await authenticatedFetch(
      `${CONFIG.API_URL}/members/${memberId}/role`,
      {
        method: 'PATCH',
        headers: { Accept: 'application/json' },
        body: JSON.stringify({ role: roleName }),
      },
      orgId
    );

    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.message || 'Failed to update member role');
    }

    return json.data as ChurchMember;
  }
}

export const memberService = new MemberService();
