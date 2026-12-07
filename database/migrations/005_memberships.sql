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
