-- ============================================================
-- 001_extensions.sql
-- Enable required PostgreSQL extensions
-- Run this FIRST in Supabase SQL editor
-- ============================================================

-- UUID generation (Supabase may already have this)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Cryptographic functions (for secure code generation)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Full-text search (used later for member/song search)
CREATE EXTENSION IF NOT EXISTS "unaccent";
-- ============================================================
-- 002_profiles.sql
-- User profiles table extending Supabase auth.users
-- One profile per platform user (not per church)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name     TEXT NOT NULL DEFAULT '',
  display_name  TEXT,
  avatar_url    TEXT,
  phone         TEXT,
  date_of_birth DATE,
  gender        TEXT CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  preferred_language TEXT NOT NULL DEFAULT 'en',
  timezone      TEXT NOT NULL DEFAULT 'Asia/Kolkata',

  -- Platform-level metadata
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,

  -- Timestamps
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for common lookups
CREATE INDEX IF NOT EXISTS idx_profiles_full_name ON public.profiles(full_name);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Auto-create profile on user signup (Supabase Auth trigger)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, preferred_language)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'en')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop and recreate to ensure latest version
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Platform admins can read all profiles
CREATE POLICY "profiles_select_platform_admin"
  ON public.profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_platform_admin = TRUE
    )
  );

COMMENT ON TABLE public.profiles IS 'Platform-level user profile. One per user, separate from org membership.';
-- ============================================================
-- 003_organizations.sql
-- Church / organization and settings tables
-- This is the core multi-tenant anchor
-- ============================================================

CREATE TABLE IF NOT EXISTS public.organizations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            TEXT NOT NULL,
  slug            TEXT UNIQUE NOT NULL, -- human-friendly URL slug e.g. "grace-church-mumbai"
  church_code     TEXT UNIQUE NOT NULL, -- 6-char invite code e.g. "ABC123"

  -- Contact
  email           TEXT,
  phone           TEXT,
  website         TEXT,

  -- Location
  country         TEXT NOT NULL DEFAULT 'IN',
  state           TEXT,
  city            TEXT,
  address         TEXT,

  -- Branding
  logo_url        TEXT,
  denomination    TEXT,

  -- Localization
  timezone        TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency        TEXT NOT NULL DEFAULT 'INR',
  language        TEXT NOT NULL DEFAULT 'en',

  -- Subscription
  plan            TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'standard', 'pro', 'enterprise')),
  subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('active', 'trialing', 'past_due', 'canceled')),
  subscription_expires_at TIMESTAMPTZ,

  -- Status
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at     TIMESTAMPTZ,

  -- Ownership
  owner_id        UUID NOT NULL REFERENCES auth.users(id),

  -- Timestamps
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_owner ON public.organizations(owner_id);
CREATE INDEX IF NOT EXISTS idx_organizations_church_code ON public.organizations(church_code);
CREATE INDEX IF NOT EXISTS idx_organizations_slug ON public.organizations(slug);

CREATE TRIGGER organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- Organization settings (key-value style for extensibility)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.organization_settings (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key             TEXT NOT NULL,
  value           JSONB,
  updated_by      UUID REFERENCES auth.users(id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(organization_id, key)
);

CREATE INDEX IF NOT EXISTS idx_org_settings_org ON public.organization_settings(organization_id);

-- RLS
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;

-- Helper function: get organization IDs the current user is an active member of
CREATE OR REPLACE FUNCTION public.get_my_org_ids()
RETURNS UUID[] AS $$
  SELECT ARRAY(
    SELECT organization_id
    FROM public.memberships
    WHERE user_id = auth.uid()
      AND status = 'active'
  )
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Helper function: check if current user has a specific role in an org
CREATE OR REPLACE FUNCTION public.has_org_role(org_id UUID, role_name TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid()
      AND m.organization_id = org_id
      AND m.status = 'active'
      AND r.name = role_name
  )
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Helper function: check permission in an org
CREATE OR REPLACE FUNCTION public.has_permission(org_id UUID, permission_key TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships m
    JOIN public.role_permissions rp ON rp.role_id = m.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE m.user_id = auth.uid()
      AND m.organization_id = org_id
      AND m.status = 'active'
      AND p.key = permission_key
      AND rp.granted = TRUE
  )
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Organizations: members can see their own org
CREATE POLICY "organizations_select_members"
  ON public.organizations FOR SELECT
  USING (id = ANY(public.get_my_org_ids()));

-- Organizations: owner can update
CREATE POLICY "organizations_update_owner"
  ON public.organizations FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Organization settings: members of org can read settings
CREATE POLICY "org_settings_select_members"
  ON public.organization_settings FOR SELECT
  USING (organization_id = ANY(public.get_my_org_ids()));

-- Organization settings: only admins/owner can write
CREATE POLICY "org_settings_write_admin"
  ON public.organization_settings FOR ALL
  USING (public.has_permission(organization_id, 'settings.manage'));

COMMENT ON TABLE public.organizations IS 'Church/organization. Core multi-tenant anchor. Every org-owned record references this.';
COMMENT ON TABLE public.organization_settings IS 'Extensible key-value settings per organization.';
-- ============================================================
-- 004_roles_permissions.sql
-- RBAC: roles, permissions, role_permissions
-- Centralized, not hardcoded in controllers
-- ============================================================

-- ============================================================
-- Permissions: atomic capability keys
-- ============================================================
CREATE TABLE IF NOT EXISTS public.permissions (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  key         TEXT UNIQUE NOT NULL, -- e.g. 'members.read', 'offerings.finalize'
  description TEXT,
  module      TEXT NOT NULL,        -- e.g. 'members', 'finance', 'prayer'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_permissions_key ON public.permissions(key);
CREATE INDEX IF NOT EXISTS idx_permissions_module ON public.permissions(module);

-- ============================================================
-- Roles: named roles scoped to an organization
-- System roles have organization_id = NULL (template roles)
-- Custom org roles have a specific organization_id
-- ============================================================
CREATE TABLE IF NOT EXISTS public.roles (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,    -- e.g. 'CHURCH_OWNER', 'PASTOR', 'MEMBER'
  display_name    TEXT NOT NULL,
  description     TEXT,
  is_system       BOOLEAN NOT NULL DEFAULT FALSE, -- system roles cannot be deleted
  is_custom       BOOLEAN NOT NULL DEFAULT FALSE, -- created by church admin
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- A system role name is globally unique; org role is unique per org
  UNIQUE NULLS NOT DISTINCT (organization_id, name)
);

CREATE INDEX IF NOT EXISTS idx_roles_org ON public.roles(organization_id);
CREATE INDEX IF NOT EXISTS idx_roles_name ON public.roles(name);

CREATE TRIGGER roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- Role-Permission mapping
-- ============================================================
CREATE TABLE IF NOT EXISTS public.role_permissions (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  role_id       UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  granted       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions(role_id);

-- RLS
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- Permissions: any authenticated user can read permission definitions
CREATE POLICY "permissions_select_authenticated"
  ON public.permissions FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Roles: members can read roles of their org (and system roles)
CREATE POLICY "roles_select_members"
  ON public.roles FOR SELECT
  USING (
    organization_id IS NULL  -- system roles visible to all
    OR organization_id = ANY(public.get_my_org_ids())
  );

-- Roles: only org admins can manage org-specific roles
CREATE POLICY "roles_write_admin"
  ON public.roles FOR ALL
  USING (
    organization_id IS NOT NULL
    AND public.has_permission(organization_id, 'roles.manage')
  );

-- Role permissions: members can read
CREATE POLICY "role_permissions_select_members"
  ON public.role_permissions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.roles r
      WHERE r.id = role_id
      AND (r.organization_id IS NULL OR r.organization_id = ANY(public.get_my_org_ids()))
    )
  );

COMMENT ON TABLE public.permissions IS 'Atomic permission keys. Never hardcode permission checks — always check this table.';
COMMENT ON TABLE public.roles IS 'Named roles. System roles (organization_id IS NULL) are templates seeded at startup.';
COMMENT ON TABLE public.role_permissions IS 'Which permissions each role has.';
-- ============================================================
-- 005_memberships.sql
-- User → Organization membership
-- A single user can belong to multiple organizations
-- ============================================================

CREATE TABLE IF NOT EXISTS public.memberships (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role_id         UUID REFERENCES public.roles(id),

  -- Membership lifecycle
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('invited', 'pending', 'active', 'inactive', 'suspended', 'former')),

  -- How they joined
  joined_via      TEXT CHECK (joined_via IN ('created_org', 'invitation', 'import', 'manual')),
  invitation_id   UUID, -- FK added after invitations table is created

  -- Optional grouping (for future multi-campus)
  campus_id       UUID, -- FK added when campuses module is implemented

  -- Member-level overrides (can extend or restrict role permissions in future)
  -- For Phase 1 we rely fully on role_id

  -- Profile customization per org (what this person's role IS in the church)
  title           TEXT, -- e.g. 'Senior Pastor', 'Elder', 'Deacon'
  notes           TEXT, -- admin-only notes

  -- Timestamps
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- One membership per user per org
  UNIQUE(user_id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_org ON public.memberships(organization_id);
CREATE INDEX IF NOT EXISTS idx_memberships_status ON public.memberships(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_role ON public.memberships(role_id);

CREATE TRIGGER memberships_updated_at
  BEFORE UPDATE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- RLS
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

-- Users can see their own memberships
CREATE POLICY "memberships_select_own"
  ON public.memberships FOR SELECT
  USING (user_id = auth.uid());

-- Members with permission can read org memberships (e.g. admin listing members)
CREATE POLICY "memberships_select_org_admin"
  ON public.memberships FOR SELECT
  USING (
    organization_id = ANY(public.get_my_org_ids())
    AND public.has_permission(organization_id, 'members.read')
  );

-- Only admins can update memberships (e.g. change role, suspend)
CREATE POLICY "memberships_update_admin"
  ON public.memberships FOR UPDATE
  USING (
    organization_id = ANY(public.get_my_org_ids())
    AND public.has_permission(organization_id, 'members.update')
  );

-- Insertion is handled by backend (service role) only
-- No direct client INSERT policy — backend enforces join flow

COMMENT ON TABLE public.memberships IS 'User-to-organization membership. Many-to-many. Source of truth for roles/access within a church.';
-- ============================================================
-- 006_invitations.sql
-- Church invite links / codes / QR
-- ============================================================

CREATE TABLE IF NOT EXISTS public.invitations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

  -- The shareable code (human-friendly, uppercase alphanumeric)
  code            TEXT UNIQUE NOT NULL,

  -- Who created it
  created_by      UUID NOT NULL REFERENCES auth.users(id),

  -- Constraints
  max_uses        INTEGER,           -- NULL = unlimited
  use_count       INTEGER NOT NULL DEFAULT 0,
  expires_at      TIMESTAMPTZ,       -- NULL = never expires

  -- Target role assigned when joining via this invite
  -- NULL means default MEMBER role
  role_id         UUID REFERENCES public.roles(id),

  -- Status
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,

  -- Metadata
  note            TEXT,             -- admin label, e.g. "Easter Sunday flyers"

  -- Timestamps
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invitations_org ON public.invitations(organization_id);
CREATE INDEX IF NOT EXISTS idx_invitations_code ON public.invitations(code);

CREATE TRIGGER invitations_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Add FK from memberships to invitations
ALTER TABLE public.memberships
  ADD CONSTRAINT fk_memberships_invitation
  FOREIGN KEY (invitation_id) REFERENCES public.invitations(id)
  ON DELETE SET NULL;

-- RLS
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

-- Invitation validation is public (anyone with code can read basic info to show church details)
-- But we expose MINIMAL info via a backend endpoint (not direct RLS access)
-- Only members/admins of the org can manage invitations
CREATE POLICY "invitations_select_org_admin"
  ON public.invitations FOR SELECT
  USING (
    organization_id = ANY(public.get_my_org_ids())
    AND public.has_permission(organization_id, 'invitations.manage')
  );

CREATE POLICY "invitations_write_org_admin"
  ON public.invitations FOR ALL
  USING (
    organization_id = ANY(public.get_my_org_ids())
    AND public.has_permission(organization_id, 'invitations.manage')
  );

-- The actual invitation lookup (for joining) is done server-side with service role
-- to avoid leaking org info to unauthenticated users via RLS bypass

COMMENT ON TABLE public.invitations IS 'Invite codes/links/QR for joining a church. Validated server-side before membership creation.';
-- ============================================================
-- 007_audit_logs.sql
-- Append-only audit trail for sensitive operations
-- ============================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  user_id         UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- What happened
  action          TEXT NOT NULL,   -- e.g. 'offering.finalized', 'member.role_changed'
  entity_type     TEXT,            -- e.g. 'offering', 'membership', 'invitation'
  entity_id       UUID,            -- the ID of the affected record

  -- Context
  old_data        JSONB,           -- state before change
  new_data        JSONB,           -- state after change
  metadata        JSONB,           -- extra context (IP, device, etc.)

  -- Immutable timestamp
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()

  -- NOTE: No updated_at — audit logs are append-only, never modified
);

CREATE INDEX IF NOT EXISTS idx_audit_org ON public.audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_user ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);

-- RLS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Only admins with permission can read audit logs
CREATE POLICY "audit_logs_select_admin"
  ON public.audit_logs FOR SELECT
  USING (
    organization_id = ANY(public.get_my_org_ids())
    AND public.has_permission(organization_id, 'audit.read')
  );

-- INSERT only via service role (backend), never from client
-- No INSERT policy here — backend uses service_role key

-- CRITICAL: No UPDATE or DELETE policies — logs are append-only
-- The absence of policies means UPDATE/DELETE is denied by RLS

COMMENT ON TABLE public.audit_logs IS 'Append-only audit trail. Written by backend service role only. No client can modify or delete entries.';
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
-- ============================================================
-- seed/001_platform_roles.sql
-- Default system roles (organization_id = NULL)
-- These are templates. When a church is created, the backend
-- creates org-specific copies of these roles.
-- ============================================================

INSERT INTO public.roles (id, organization_id, name, display_name, description, is_system, is_custom)
VALUES
  (
    uuid_generate_v4(), NULL,
    'CHURCH_OWNER', 'Church Owner',
    'The founding owner of the church. Has all permissions.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'PASTOR', 'Pastor',
    'Senior pastor/leader. Has most administrative permissions.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'TREASURER', 'Treasurer',
    'Manages financial records. Has access to offerings and finance reports.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'SECRETARY', 'Secretary',
    'Manages member records, attendance, and correspondence.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'WORSHIP_ADMIN', 'Worship Administrator',
    'Manages worship services, songs, and volunteer scheduling.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'PRAYER_TEAM', 'Prayer Team',
    'Can view and respond to prayer requests.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'GROUP_LEADER', 'Group/Class Leader',
    'Manages a specific group or class.',
    TRUE, FALSE
  ),
  (
    uuid_generate_v4(), NULL,
    'MEMBER', 'Member',
    'Standard church member. Access to basic church features.',
    TRUE, FALSE
  )
ON CONFLICT (organization_id, name) DO NOTHING;

COMMENT ON TABLE public.roles IS 'System roles seeded here. Org-specific role copies are created by backend on church creation.';
-- ============================================================
-- seed/002_default_permissions.sql
-- All atomic permission keys.
-- These are seeded once and referenced by role_permissions.
-- ============================================================

INSERT INTO public.permissions (key, description, module) VALUES
  -- Members
  ('members.read',           'View member list and profiles',         'members'),
  ('members.create',         'Add new members',                       'members'),
  ('members.update',         'Update member profiles',                'members'),
  ('members.delete',         'Remove/archive members',                'members'),
  ('members.export',         'Export member data',                    'members'),
  ('members.import',         'Import member data',                    'members'),

  -- Families
  ('families.read',          'View family records',                   'families'),
  ('families.create',        'Create family records',                 'families'),
  ('families.update',        'Update family records',                 'families'),
  ('families.delete',        'Delete family records',                 'families'),

  -- Groups
  ('groups.read',            'View groups',                           'groups'),
  ('groups.create',          'Create groups',                         'groups'),
  ('groups.update',          'Update groups',                         'groups'),
  ('groups.delete',          'Delete groups',                         'groups'),
  ('groups.manage_members',  'Add/remove group members',              'groups'),

  -- Events
  ('events.read',            'View events',                           'events'),
  ('events.create',          'Create events',                         'events'),
  ('events.update',          'Update events',                         'events'),
  ('events.delete',          'Delete events',                         'events'),
  ('events.manage_attendees','Manage event attendees',                'events'),

  -- Attendance
  ('attendance.read',        'View attendance records',               'attendance'),
  ('attendance.record',      'Record attendance',                     'attendance'),
  ('attendance.export',      'Export attendance reports',             'attendance'),

  -- Prayer
  ('prayer.read',            'View prayer requests (permitted ones)', 'prayer'),
  ('prayer.create',          'Submit prayer requests',                'prayer'),
  ('prayer.update',          'Update prayer request status',          'prayer'),
  ('prayer.read_private',    'View private/confidential requests',    'prayer'),

  -- Announcements
  ('announcements.read',     'View announcements',                    'announcements'),
  ('announcements.create',   'Create announcements',                  'announcements'),
  ('announcements.update',   'Update announcements',                  'announcements'),
  ('announcements.delete',   'Delete announcements',                  'announcements'),

  -- Songs
  ('songs.read',             'View songs and lyrics',                 'songs'),
  ('songs.create',           'Add songs',                             'songs'),
  ('songs.update',           'Edit songs',                            'songs'),
  ('songs.delete',           'Delete songs',                          'songs'),

  -- Worship / Services
  ('worship.read',           'View worship service plans',            'worship'),
  ('worship.create',         'Create service plans',                  'worship'),
  ('worship.update',         'Update service plans',                  'worship'),
  ('worship.delete',         'Delete service plans',                  'worship'),

  -- Volunteers
  ('volunteers.read',        'View volunteer schedules',              'volunteers'),
  ('volunteers.manage',      'Manage volunteer assignments',          'volunteers'),

  -- Finance / Offerings
  ('offerings.read',         'View offering records',                 'finance'),
  ('offerings.create',       'Record offerings',                      'finance'),
  ('offerings.verify',       'Verify offering totals',                'finance'),
  ('offerings.finalize',     'Finalize and lock offering records',    'finance'),
  ('offerings.export',       'Export financial reports',              'finance'),
  ('funds.manage',           'Create and manage offering funds',      'finance'),
  ('finance.reports',        'View financial summary reports',        'finance'),

  -- Users / Roles
  ('users.manage',           'Manage platform user accounts',         'admin'),
  ('roles.manage',           'Create and assign roles',               'admin'),
  ('permissions.manage',     'Configure role permissions',            'admin'),

  -- Invitations
  ('invitations.manage',     'Create and manage invitation links',    'admin'),

  -- Reports
  ('reports.read',           'View reports and analytics',            'reports'),
  ('reports.export',         'Export reports',                        'reports'),

  -- Audit
  ('audit.read',             'View audit logs',                       'audit'),

  -- Settings
  ('settings.manage',        'Manage church settings',                'admin'),

  -- Notifications
  ('notifications.send',     'Send push notifications to members',    'notifications')

ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- Assign permissions to system roles
-- ============================================================

-- Helper: assign permission to system role by name
CREATE OR REPLACE FUNCTION public.seed_role_permission(role_name TEXT, permission_key TEXT)
RETURNS VOID AS $$
DECLARE
  v_role_id UUID;
  v_perm_id UUID;
BEGIN
  SELECT id INTO v_role_id FROM public.roles WHERE name = role_name AND organization_id IS NULL;
  SELECT id INTO v_perm_id FROM public.permissions WHERE key = permission_key;

  IF v_role_id IS NOT NULL AND v_perm_id IS NOT NULL THEN
    INSERT INTO public.role_permissions (role_id, permission_id, granted)
    VALUES (v_role_id, v_perm_id, TRUE)
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- CHURCH_OWNER gets ALL permissions
DO $$
DECLARE perm RECORD;
BEGIN
  FOR perm IN SELECT key FROM public.permissions LOOP
    PERFORM public.seed_role_permission('CHURCH_OWNER', perm.key);
  END LOOP;
END;
$$;

-- PASTOR
SELECT public.seed_role_permission('PASTOR', p) FROM UNNEST(ARRAY[
  'members.read','members.create','members.update','members.export',
  'families.read','families.create','families.update',
  'groups.read','groups.create','groups.update','groups.manage_members',
  'events.read','events.create','events.update','events.manage_attendees',
  'attendance.read','attendance.record','attendance.export',
  'prayer.read','prayer.create','prayer.update','prayer.read_private',
  'announcements.read','announcements.create','announcements.update',
  'songs.read','songs.create','songs.update',
  'worship.read','worship.create','worship.update',
  'volunteers.read','volunteers.manage',
  'reports.read','reports.export',
  'notifications.send',
  'invitations.manage'
]) AS p;

-- TREASURER
SELECT public.seed_role_permission('TREASURER', p) FROM UNNEST(ARRAY[
  'members.read',
  'offerings.read','offerings.create','offerings.verify','offerings.finalize','offerings.export',
  'funds.manage','finance.reports',
  'reports.read','reports.export',
  'attendance.read'
]) AS p;

-- SECRETARY
SELECT public.seed_role_permission('SECRETARY', p) FROM UNNEST(ARRAY[
  'members.read','members.create','members.update','members.export','members.import',
  'families.read','families.create','families.update',
  'groups.read',
  'events.read','events.create','events.update','events.manage_attendees',
  'attendance.read','attendance.record','attendance.export',
  'announcements.read','announcements.create',
  'reports.read',
  'invitations.manage',
  'notifications.send'
]) AS p;

-- WORSHIP_ADMIN
SELECT public.seed_role_permission('WORSHIP_ADMIN', p) FROM UNNEST(ARRAY[
  'members.read',
  'songs.read','songs.create','songs.update','songs.delete',
  'worship.read','worship.create','worship.update','worship.delete',
  'volunteers.read','volunteers.manage',
  'events.read','events.create','events.update',
  'announcements.read','announcements.create',
  'notifications.send'
]) AS p;

-- PRAYER_TEAM
SELECT public.seed_role_permission('PRAYER_TEAM', p) FROM UNNEST(ARRAY[
  'prayer.read','prayer.create','prayer.update','prayer.read_private',
  'members.read',
  'announcements.read'
]) AS p;

-- GROUP_LEADER
SELECT public.seed_role_permission('GROUP_LEADER', p) FROM UNNEST(ARRAY[
  'groups.read','groups.update','groups.manage_members',
  'members.read',
  'events.read','events.create','events.update',
  'attendance.read','attendance.record',
  'announcements.read',
  'prayer.read','prayer.create'
]) AS p;

-- MEMBER (basic access)
SELECT public.seed_role_permission('MEMBER', p) FROM UNNEST(ARRAY[
  'events.read',
  'announcements.read',
  'prayer.read','prayer.create',
  'songs.read',
  'groups.read',
  'attendance.read'
]) AS p;

-- Clean up helper function
DROP FUNCTION IF EXISTS public.seed_role_permission(TEXT, TEXT);
-- ============================================================
-- functions/generate_church_code.sql
-- Generate a unique, human-friendly 6-character church code
-- Format: 3 letters + 3 numbers, e.g. GRC123
-- ============================================================

CREATE OR REPLACE FUNCTION public.generate_church_code()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; -- No I, O to avoid confusion
  digits TEXT := '23456789';                   -- No 0, 1 to avoid confusion
  code TEXT;
  attempts INT := 0;
BEGIN
  LOOP
    -- Generate 3 random letters + 3 random digits
    code := CONCAT(
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(chars, (FLOOR(RANDOM() * LENGTH(chars)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1),
      SUBSTRING(digits, (FLOOR(RANDOM() * LENGTH(digits)) + 1)::INT, 1)
    );

    -- Check uniqueness (organizations.church_code AND invitations.code)
    IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE church_code = code)
    AND NOT EXISTS (SELECT 1 FROM public.invitations WHERE code = code) THEN
      RETURN code;
    END IF;

    attempts := attempts + 1;
    IF attempts > 100 THEN
      RAISE EXCEPTION 'Could not generate unique church code after 100 attempts';
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Generate a URL-safe slug from org name
CREATE OR REPLACE FUNCTION public.generate_org_slug(org_name TEXT)
RETURNS TEXT AS $$
DECLARE
  base_slug TEXT;
  final_slug TEXT;
  counter INT := 0;
BEGIN
  -- Convert to lowercase, replace spaces/special chars with hyphens
  base_slug := LOWER(REGEXP_REPLACE(
    REGEXP_REPLACE(unaccent(org_name), '[^a-zA-Z0-9\s-]', '', 'g'),
    '\s+', '-', 'g'
  ));

  -- Trim leading/trailing hyphens
  base_slug := TRIM(BOTH '-' FROM base_slug);

  -- Truncate to 50 chars
  base_slug := LEFT(base_slug, 50);

  final_slug := base_slug;

  -- Ensure uniqueness
  WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = final_slug) LOOP
    counter := counter + 1;
    final_slug := base_slug || '-' || counter;
  END LOOP;

  RETURN final_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.generate_church_code() IS 'Generates a unique 6-char alphanumeric church/invite code. Called by backend when creating org or invite.';
COMMENT ON FUNCTION public.generate_org_slug(TEXT) IS 'Generates a unique URL-safe slug from org name.';
