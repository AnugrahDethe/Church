-- ============================================================
-- 008_rls_policies.sql
-- Additional cross-table RLS and verification
-- Run AFTER all other migrations
-- ============================================================

-- ============================================================
-- Verify all tables have RLS enabled
-- ============================================================
DO $$
DECLARE
  tbl TEXT;
  tbl_names TEXT[] := ARRAY[
    'profiles', 'organizations', 'organization_settings',
    'permissions', 'roles', 'role_permissions',
    'memberships', 'invitations', 'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tbl_names LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = tbl
        AND c.relrowsecurity = TRUE
    ) THEN
      RAISE EXCEPTION 'RLS NOT ENABLED on table: %', tbl;
    END IF;
  END LOOP;
  RAISE NOTICE 'All tables have RLS enabled ✓';
END;
$$;

-- ============================================================
-- Grant schema usage to authenticated users
-- ============================================================
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO anon;

-- Tables: authenticated users can interact (RLS enforces actual access)
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.organizations TO authenticated;
GRANT UPDATE ON public.organizations TO authenticated;
GRANT SELECT ON public.organization_settings TO authenticated;
GRANT SELECT ON public.permissions TO authenticated;
GRANT SELECT ON public.roles TO authenticated;
GRANT SELECT ON public.role_permissions TO authenticated;
GRANT SELECT ON public.memberships TO authenticated;
GRANT UPDATE ON public.memberships TO authenticated;
GRANT SELECT ON public.invitations TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

-- Sequences
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ============================================================
-- Profiles: allow members in same org to read basic info
-- (for directory functionality — Phase 4)
-- Currently restricted to own profile only
-- ============================================================

-- Member profile visibility in same org (Phase 4 will refine this with privacy_level)
-- Placeholder — enabled only for members with members.read permission
-- DO NOT enable until Phase 4 with privacy controls
-- CREATE POLICY "profiles_select_org_members" ...

-- ============================================================
-- Row-level security test helper views
-- These help write automated RLS tests
-- ============================================================

-- View: current user's organization IDs (for debugging)
CREATE OR REPLACE VIEW public.my_org_ids AS
  SELECT public.get_my_org_ids() AS org_ids;

-- View: current user's memberships with role info
CREATE OR REPLACE VIEW public.my_memberships AS
  SELECT
    m.id,
    m.organization_id,
    m.status,
    m.joined_at,
    r.name AS role_name,
    r.display_name AS role_display_name,
    o.name AS org_name,
    o.church_code
  FROM public.memberships m
  JOIN public.organizations o ON o.id = m.organization_id
  LEFT JOIN public.roles r ON r.id = m.role_id
  WHERE m.user_id = auth.uid();

GRANT SELECT ON public.my_org_ids TO authenticated;
GRANT SELECT ON public.my_memberships TO authenticated;

COMMENT ON VIEW public.my_memberships IS 'Current user''s memberships with org and role info. Safe to query from mobile.';
