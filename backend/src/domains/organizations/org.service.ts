import { supabaseAdmin } from '../../config/supabase';
import { AppError, internal, badRequest } from '../../utils/errors';

export interface CreateOrgDTO {
  name: string;
  country: string;
  userId: string;
}

export class OrgService {
  // Generate a unique 6-char church code (3 letters + 3 digits) in JS as a fallback
  private async generateChurchCode(): Promise<string> {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const digits = '23456789';
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 3; i++) code += letters[Math.floor(Math.random() * letters.length)];
      for (let i = 0; i < 3; i++) code += digits[Math.floor(Math.random() * digits.length)];
      // Try DB function first, fall back to uniqueness check
      const { data: existing } = await supabaseAdmin.from('organizations').select('id').eq('church_code', code).single();
      if (!existing) return code;
    }
    throw new Error('Could not generate unique church code');
  }

  private async generateSlug(name: string): Promise<string> {
    const base = name.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
    let slug = base;
    let counter = 0;
    while (true) {
      const { data: existing } = await supabaseAdmin.from('organizations').select('id').eq('slug', slug).single();
      if (!existing) return slug;
      counter++;
      slug = `${base}-${counter}`;
    }
  }

  /**
   * Creates a new organization, copies system roles, and assigns the user as CHURCH_OWNER
   */
  async createOrganization(data: CreateOrgDTO) {
    // Step 1: Try DB functions first, fall back to JS generators
    let churchCode: string;
    let slug: string;

    const { data: codeData, error: codeErr } = await supabaseAdmin.rpc('generate_church_code');
    const { data: slugData, error: slugErr } = await supabaseAdmin.rpc('generate_org_slug', { org_name: data.name });

    if (codeErr || !codeData) {
      churchCode = await this.generateChurchCode();
    } else {
      churchCode = codeData;
    }

    if (slugErr || !slugData) {
      slug = await this.generateSlug(data.name);
    } else {
      slug = slugData;
    }

    // Step 2: Insert Organization
    const { data: org, error: orgErr } = await supabaseAdmin
      .from('organizations')
      .insert({
        name: data.name,
        slug,
        church_code: churchCode,
        country: data.country,
        owner_id: data.userId
      })
      .select()
      .single();

    if (orgErr || !org) {
      throw badRequest('Failed to create organization');
    }

    try {
      // Step 3: Copy system roles to this org
      // First fetch system roles
      const { data: systemRoles } = await supabaseAdmin
        .from('roles')
        .select('id, name, display_name, description')
        .is('organization_id', null);

      if (systemRoles && systemRoles.length > 0) {
        const newRoles = systemRoles.map(sr => ({
          organization_id: org.id,
          name: sr.name,
          display_name: sr.display_name,
          description: sr.description,
          is_system: true, // Mark as system (cannot be deleted)
          is_custom: false
        }));

        const { data: insertedRoles } = await supabaseAdmin
          .from('roles')
          .insert(newRoles)
          .select();

        // Step 4: Copy permissions for each role
        if (insertedRoles) {
          for (const newRole of insertedRoles) {
            // Find the original system role ID
            const originalRole = systemRoles.find(sr => sr.name === newRole.name);
            if (originalRole) {
              const { data: sysRolePerms } = await supabaseAdmin
                .from('role_permissions')
                .select('permission_id, granted')
                .eq('role_id', originalRole.id);

              if (sysRolePerms && sysRolePerms.length > 0) {
                const newRolePerms = sysRolePerms.map(srp => ({
                  role_id: newRole.id,
                  permission_id: srp.permission_id,
                  granted: srp.granted
                }));
                
                await supabaseAdmin.from('role_permissions').insert(newRolePerms);
              }
            }
          }
        }

        // Step 5: Assign the user as CHURCH_OWNER
        const ownerRole = insertedRoles?.find(r => r.name === 'CHURCH_OWNER');
        if (ownerRole) {
          await supabaseAdmin
            .from('memberships')
            .insert({
              user_id: data.userId,
              organization_id: org.id,
              role_id: ownerRole.id,
              status: 'active',
              joined_via: 'created_org'
            });
        }
      }

      // Step 6: Log audit event
      await supabaseAdmin.from('audit_logs').insert({
        organization_id: org.id,
        user_id: data.userId,
        action: 'organization.created',
        entity_type: 'organization',
        entity_id: org.id
      });

      return org;
    } catch (error) {
      // Cleanup on failure (manual rollback)
      await supabaseAdmin.from('organizations').delete().eq('id', org.id);
      throw internal('Failed to initialize organization structure. Rolled back.');
    }
  }
}

export const orgService = new OrgService();
