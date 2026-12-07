-- ============================================================
-- 012_prayer_requests.sql
-- Prayer Requests table with Row Level Security (RLS) & Multi-Tenant Security
-- ============================================================

CREATE TABLE IF NOT EXISTS public.prayer_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    request TEXT NOT NULL,
    visibility VARCHAR(30) NOT NULL DEFAULT 'PRAYER_TEAM' CHECK (visibility IN ('PRIVATE', 'PRAYER_TEAM', 'CHURCH')),
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ANSWERED', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    answered_at TIMESTAMPTZ NULL,
    answered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- Indices for queries, filtering, and ordering
CREATE INDEX IF NOT EXISTS idx_prayer_requests_org_id ON public.prayer_requests(organization_id);
CREATE INDEX IF NOT EXISTS idx_prayer_requests_user_id ON public.prayer_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_prayer_requests_status ON public.prayer_requests(status);
CREATE INDEX IF NOT EXISTS idx_prayer_requests_visibility ON public.prayer_requests(visibility);
CREATE INDEX IF NOT EXISTS idx_prayer_requests_created_at ON public.prayer_requests(created_at);

-- Updated_at trigger
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'handle_updated_at') THEN
        CREATE TRIGGER prayer_requests_updated_at
            BEFORE UPDATE ON public.prayer_requests
            FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
END $$;

-- Enable Row Level Security (RLS)
ALTER TABLE public.prayer_requests ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- 1. SELECT:
--    a) Creator can see their own requests
--    b) Active org members can see 'CHURCH' visibility requests of their org
--    c) Authorized admins / prayer team members can see 'PRAYER_TEAM' & 'PRIVATE' requests
CREATE POLICY "Users can view prayer requests according to visibility & organization"
    ON public.prayer_requests
    FOR SELECT
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
        AND (
            user_id = auth.uid()
            OR visibility = 'CHURCH'
            OR (
                visibility IN ('PRAYER_TEAM', 'PRIVATE')
                AND EXISTS (
                    SELECT 1 FROM public.memberships m
                    JOIN public.roles r ON m.role_id = r.id
                    WHERE m.user_id = auth.uid()
                      AND m.organization_id = prayer_requests.organization_id
                      AND m.status = 'active'
                      AND (r.name IN ('CHURCH_OWNER', 'ADMIN', 'OWNER', 'ADMINISTRATOR', 'PASTOR', 'PRAYER_TEAM'))
                )
            )
        )
    );

-- 2. INSERT: Active members can create prayer requests for their active org as themselves
CREATE POLICY "Users can insert prayer requests for their active organizations"
    ON public.prayer_requests
    FOR INSERT
    WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
        AND user_id = auth.uid()
    );

-- 3. UPDATE: Creator or authorized admins / prayer team can update prayer requests
CREATE POLICY "Users can update prayer requests according to ownership & role"
    ON public.prayer_requests
    FOR UPDATE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
        AND (
            user_id = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.memberships m
                JOIN public.roles r ON m.role_id = r.id
                WHERE m.user_id = auth.uid()
                  AND m.organization_id = prayer_requests.organization_id
                  AND m.status = 'active'
                  AND (r.name IN ('CHURCH_OWNER', 'ADMIN', 'OWNER', 'ADMINISTRATOR', 'PASTOR', 'PRAYER_TEAM'))
            )
        )
    );

-- 4. DELETE: Creator or authorized admins / prayer team can delete prayer requests
CREATE POLICY "Users can delete prayer requests according to ownership & role"
    ON public.prayer_requests
    FOR DELETE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
        AND (
            user_id = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.memberships m
                JOIN public.roles r ON m.role_id = r.id
                WHERE m.user_id = auth.uid()
                  AND m.organization_id = prayer_requests.organization_id
                  AND m.status = 'active'
                  AND (r.name IN ('CHURCH_OWNER', 'ADMIN', 'OWNER', 'ADMINISTRATOR', 'PASTOR', 'PRAYER_TEAM'))
            )
        )
    );

-- Table level Data API grants for Supabase
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prayer_requests TO authenticated;
GRANT ALL ON public.prayer_requests TO service_role;

-- Ensure atomic permission keys exist in public.permissions
INSERT INTO public.permissions (key, description, module) VALUES
  ('prayer.read',          'View prayer requests',                  'prayer'),
  ('prayer.view',          'View prayer requests',                  'prayer'),
  ('prayer.create',        'Submit prayer requests',                'prayer'),
  ('prayer.update',        'Update prayer request status',          'prayer'),
  ('prayer.edit',          'Edit prayer requests',                  'prayer'),
  ('prayer.read_private',  'View private/confidential requests',    'prayer'),
  ('prayer.delete',        'Delete prayer requests',                'prayer'),
  ('prayer.manage',        'Manage and archive prayer requests',    'prayer')
ON CONFLICT (key) DO NOTHING;

COMMENT ON TABLE public.prayer_requests IS 'Organization-scoped prayer requests with visibility and status controls.';
