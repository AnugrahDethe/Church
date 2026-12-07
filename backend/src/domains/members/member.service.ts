import { supabaseAdmin } from '../../config/supabase';
import { notFound } from '../../utils/errors';

export class MemberService {
  async getMembers(orgId: string) {
    // 1. Fetch memberships + roles for the organization
    const { data: memberships, error: memError } = await supabaseAdmin
      .from('memberships')
      .select(`
        id,
        user_id,
        status,
        created_at,
        roles ( id, name, display_name )
      `)
      .eq('organization_id', orgId);

    if (memError) {
      console.error('Error fetching memberships:', memError);
      throw new Error('Failed to fetch members: ' + memError.message);
    }

    if (!memberships || memberships.length === 0) {
      return [];
    }

    // 2. Fetch profiles for all member user_ids
    const userIds = [...new Set(memberships.map((m: any) => m.user_id).filter(Boolean))];
    let profilesMap = new Map<string, any>();

    if (userIds.length > 0) {
      const { data: profiles, error: profError } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url, phone')
        .in('id', userIds);

      if (!profError && profiles) {
        profiles.forEach((p: any) => profilesMap.set(p.id, p));
      } else if (profError) {
        console.warn('Error fetching member profiles:', profError);
      }
    }

    // 3. Merge profiles and format response
    return memberships.map((m: any) => ({
      id: m.id,
      user_id: m.user_id,
      status: m.status || 'active',
      title: m.title || null,
      joined_at: m.joined_at || m.created_at || new Date().toISOString(),
      profiles: profilesMap.get(m.user_id) || null,
      roles: m.roles || null,
    }));
  }

  async getMemberById(orgId: string, memberId: string) {
    const { data: membership, error: memError } = await supabaseAdmin
      .from('memberships')
      .select(`
        id,
        user_id,
        status,
        created_at,
        roles ( id, name, display_name )
      `)
      .eq('organization_id', orgId)
      .eq('id', memberId)
      .single();

    if (memError || !membership) throw notFound('Member not found');

    let profile = null;
    if (membership.user_id) {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url, phone')
        .eq('id', membership.user_id)
        .single();
      profile = prof || null;
    }

    return {
      id: membership.id,
      user_id: membership.user_id,
      status: membership.status || 'active',
      title: (membership as any).title || null,
      joined_at: (membership as any).joined_at || membership.created_at || new Date().toISOString(),
      profiles: profile,
      roles: membership.roles || null,
    };
  }

  async updateMemberRole(orgId: string, memberId: string, roleName: string) {
    // 1. Check membership exists
    const { data: membership, error: memErr } = await supabaseAdmin
      .from('memberships')
      .select('id, user_id, role_id')
      .eq('organization_id', orgId)
      .eq('id', memberId)
      .single();

    if (memErr || !membership) {
      throw notFound('Member not found in this organization');
    }

    // 2. Find target role
    let { data: role } = await supabaseAdmin
      .from('roles')
      .select('id, name, display_name')
      .eq('organization_id', orgId)
      .ilike('name', roleName)
      .maybeSingle();

    if (!role) {
      const { data: sysRole } = await supabaseAdmin
        .from('roles')
        .select('id, name, display_name')
        .is('organization_id', null)
        .ilike('name', roleName)
        .maybeSingle();
      role = sysRole;
    }

    if (!role && (roleName.toUpperCase() === 'ADMIN' || roleName.toUpperCase() === 'ADMINISTRATOR')) {
      const { data: fallbackRole } = await supabaseAdmin
        .from('roles')
        .select('id, name, display_name')
        .eq('organization_id', orgId)
        .in('name', ['PASTOR', 'SECRETARY', 'CHURCH_OWNER'])
        .limit(1)
        .maybeSingle();
      role = fallbackRole;
    }

    if (!role) {
      throw notFound(`Role '${roleName}' not found`);
    }

    // 3. Update membership role_id
    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('memberships')
      .update({ role_id: role.id })
      .eq('id', memberId)
      .eq('organization_id', orgId)
      .select(`
        id,
        user_id,
        status,
        created_at,
        roles ( id, name, display_name )
      `)
      .single();

    if (updateErr) {
      console.error('Error updating member role:', updateErr);
      throw new Error('Failed to update member role: ' + updateErr.message);
    }

    // 4. Fetch profile
    let profile = null;
    if (updated.user_id) {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, avatar_url, phone')
        .eq('id', updated.user_id)
        .single();
      profile = prof || null;
    }

    return {
      id: updated.id,
      user_id: updated.user_id,
      status: updated.status || 'active',
      title: (updated as any).title || null,
      joined_at: (updated as any).joined_at || updated.created_at || new Date().toISOString(),
      profiles: profile,
      roles: updated.roles || null,
    };
  }
}

export const memberService = new MemberService();
