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
