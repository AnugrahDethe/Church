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
