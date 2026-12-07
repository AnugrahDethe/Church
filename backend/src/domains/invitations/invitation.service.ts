// restart-trigger: 2026-09-19T12:45
import { supabaseAdmin } from '../../config/supabase';
import { badRequest, internal, notFound } from '../../utils/errors';

export class InvitationService {
  /**
   * Admin generates a new invite code for their church
   */
  async generateInvite(orgId: string, createdBy: string, roleId?: string, note?: string) {
    const { data: codeData, error: codeErr } = await supabaseAdmin.rpc('generate_church_code');
    if (codeErr) throw internal('Failed to generate invite code');

    const { data: invite, error: inviteErr } = await supabaseAdmin
      .from('invitations')
      .insert({
        organization_id: orgId,
        code: codeData,
        created_by: createdBy,
        role_id: roleId,
        note
      })
      .select()
      .single();

    if (inviteErr || !invite) throw badRequest('Failed to create invitation');
    
    // Log audit
    await supabaseAdmin.from('audit_logs').insert({
      organization_id: orgId,
      user_id: createdBy,
      action: 'invitation.created',
      entity_type: 'invitation',
      entity_id: invite.id
    });

    return invite;
  }

  /**
   * Validate a code (public, before user is logged in, shows church name)
   * Accepts both invitation codes AND church codes (e.g. LXY492)
   */
  async validateCode(code: string) {
    // First try as an invitation code
    const { data: inviteData, error: inviteErr } = await supabaseAdmin
      .from('invitations')
      .select(`
        id, 
        is_active, 
        expires_at, 
        max_uses, 
        use_count,
        organizations ( id, name, logo_url )
      `)
      .eq('code', code)
      .single();

    if (!inviteErr && inviteData) {
      if (!inviteData.is_active) throw badRequest('This invite code is no longer active');
      if (inviteData.expires_at && new Date(inviteData.expires_at) < new Date()) throw badRequest('This invite code has expired');
      if (inviteData.max_uses !== null && inviteData.use_count >= inviteData.max_uses) throw badRequest('This invite code has reached its usage limit');
      return {
        organization: inviteData.organizations,
        invitationId: inviteData.id,
        type: 'invitation' as const
      };
    }

    // Fall back to church code lookup
    const { data: org, error: orgErr } = await supabaseAdmin
      .from('organizations')
      .select('id, name, logo_url')
      .eq('church_code', code)
      .eq('is_active', true)
      .single();

    if (orgErr || !org) throw notFound('Invalid invite code. Please check the code and try again.');

    return {
      organization: org,
      invitationId: null,
      type: 'church_code' as const
    };
  }

  /**
   * Logged in user joins church using code (invitation code OR church code)
   */
  async joinWithCode(userId: string, code: string) {
    let organizationId: string;
    let assignedRoleId: string | undefined;
    let invitationId: string | undefined;
    let joinedVia = 'invitation';

    // 1. Try as invitation code first
    const { data: invite } = await supabaseAdmin
      .from('invitations')
      .select('id, organization_id, role_id, is_active, expires_at, max_uses, use_count')
      .eq('code', code)
      .single();

    if (invite) {
      if (!invite.is_active) throw badRequest('This invite code is no longer active');
      if (invite.expires_at && new Date(invite.expires_at) < new Date()) throw badRequest('This invite code has expired');
      if (invite.max_uses !== null && invite.use_count >= invite.max_uses) throw badRequest('This invite code has reached its usage limit');
      organizationId = invite.organization_id;
      assignedRoleId = invite.role_id;
      invitationId = invite.id;
    } else {
      // 2. Try as church code
      const { data: org, error: orgErr } = await supabaseAdmin
        .from('organizations')
        .select('id')
        .eq('church_code', code)
        .eq('is_active', true)
        .single();

      if (orgErr || !org) throw notFound('Invalid code. Please check and try again.');
      organizationId = org.id;
      joinedVia = 'invitation'; // 'church_code' is not a valid DB enum value; use 'invitation'
    }

    // 3. Check if already a member — return gracefully instead of error
    const { data: existingMember } = await supabaseAdmin
      .from('memberships')
      .select('*')
      .eq('user_id', userId)
      .eq('organization_id', organizationId)
      .single();

    if (existingMember) {
      return existingMember; // Already a member — just return their existing membership
    }

    // 4. Resolve role — use invite role, fallback to MEMBER
    if (!assignedRoleId) {
      const { data: memberRole } = await supabaseAdmin
        .from('roles')
        .select('id')
        .eq('organization_id', organizationId)
        .eq('name', 'MEMBER')
        .single();
      assignedRoleId = memberRole?.id;
    }

    // 5. Create membership
    const { data: membership, error: joinErr } = await supabaseAdmin
      .from('memberships')
      .insert({
        user_id: userId,
        organization_id: organizationId,
        role_id: assignedRoleId,
        status: 'active',
        joined_via: joinedVia,
        invitation_id: invitationId || null
      })
      .select()
      .single();

    if (joinErr || !membership) throw internal('Failed to join church');

    // 6. Update invite use count (only for invitation codes)
    if (invite) {
      await supabaseAdmin
        .from('invitations')
        .update({ use_count: invite.use_count + 1 })
        .eq('id', invite.id);
    }

    // 7. Log audit
    await supabaseAdmin.from('audit_logs').insert({
      organization_id: organizationId,
      user_id: userId,
      action: 'membership.created_via_invite',
      entity_type: 'membership',
      entity_id: membership.id,
      metadata: { code }
    });

    return membership;
  }
}

export const invitationService = new InvitationService();
