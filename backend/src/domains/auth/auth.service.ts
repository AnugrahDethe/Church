import { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../config/supabase';
import { AppError, badRequest } from '../../utils/errors';

export class AuthService {
  /**
   * Fetches the user's profile and memberships to bootstrap the application state.
   */
  async getSessionBootstrap(userId: string) {
    // Fetch profile and active memberships in parallel
    const [
      { data: existingProfile, error: profileError },
      { data: memberships, error: memberError },
    ] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, full_name, display_name, avatar_url, preferred_language, is_platform_admin, onboarding_completed')
        .eq('id', userId)
        .single(),
      supabaseAdmin
        .from('memberships')
        .select(`
          id,
          organization_id,
          status,
          title,
          organizations ( id, name, slug, church_code, logo_url ),
          roles (
            id, name, display_name,
            role_permissions (
              permissions ( key )
            )
          )
        `)
        .eq('user_id', userId)
        .eq('status', 'active'),
    ]);

    let profile = existingProfile;

    // Auto-create profile if missing (e.g. user signed up before migrations ran)
    if (profileError || !profile) {
      const { data: { user: authUser } } = await supabaseAdmin.auth.admin.getUserById(userId);
      const fullName = authUser?.user_metadata?.full_name || authUser?.email?.split('@')[0] || '';

      const { data: newProfile, error: createError } = await supabaseAdmin
        .from('profiles')
        .insert({ id: userId, full_name: fullName })
        .select('id, full_name, display_name, avatar_url, preferred_language, is_platform_admin, onboarding_completed')
        .single();

      if (createError || !newProfile) {
        throw badRequest('Could not find or create user profile');
      }
      profile = newProfile;
    }

    if (memberError) {
      throw new AppError('Failed to fetch memberships', 500);
    }

    // Format permissions to a flat array for the frontend
    const formattedMemberships = memberships?.map((m: any) => ({
      membershipId: m.id,
      organization: m.organizations,
      status: m.status,
      title: m.title,
      role: m.roles ? {
        id: m.roles.id,
        name: m.roles.name,
        displayName: m.roles.display_name,
        permissions: m.roles.role_permissions
          ?.map((rp: any) => rp.permissions?.key)
          .filter(Boolean) || []
      } : null
    })) || [];

    return {
      profile,
      memberships: formattedMemberships
    };
  }
}

export const authService = new AuthService();
