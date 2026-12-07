import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/**
 * Service-role Supabase client — BACKEND ONLY.
 * Bypasses RLS. Use ONLY for operations that require elevated access:
 *   - Creating memberships on join
 *   - Validating invitations (before user is a member)
 *   - Seeding roles when creating an org
 *   - Writing audit logs
 *
 * NEVER expose this client or its key to the mobile app.
 */
export const supabaseAdmin: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Anon client for verifying user JWTs.
 * Does NOT bypass RLS.
 */
export const supabaseClient: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);
