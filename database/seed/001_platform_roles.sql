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
