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
