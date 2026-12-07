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
