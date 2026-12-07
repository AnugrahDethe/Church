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
