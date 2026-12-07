-- ============================================================
-- 011_announcements.sql
-- Announcements table with Row Level Security (RLS) & 7-Day Expiration
-- ============================================================

CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);

-- Indices for organization queries, expiration filtering, and ordering
CREATE INDEX IF NOT EXISTS idx_announcements_org_id ON public.announcements(organization_id);
CREATE INDEX IF NOT EXISTS idx_announcements_expires_at ON public.announcements(expires_at);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements(created_at);

-- Updated_at trigger
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'handle_updated_at') THEN
        CREATE TRIGGER announcements_updated_at
            BEFORE UPDATE ON public.announcements
            FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
    END IF;
END $$;

-- Enable Row Level Security (RLS)
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- 1. SELECT: Active members of the church can view active (unexpired) announcements
CREATE POLICY "Users can view active announcements of their active organizations"
    ON public.announcements
    FOR SELECT
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
        AND expires_at > NOW()
    );

-- 2. INSERT: Active members/admins can insert announcements for their organization
CREATE POLICY "Users can insert announcements for their active organizations"
    ON public.announcements
    FOR INSERT
    WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

-- 3. UPDATE: Active members/admins can update announcements for their organization
CREATE POLICY "Users can update announcements of their active organizations"
    ON public.announcements
    FOR UPDATE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

-- 4. DELETE: Active members/admins can delete announcements for their organization
CREATE POLICY "Users can delete announcements of their active organizations"
    ON public.announcements
    FOR DELETE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

-- Table level Data API grants for Supabase
GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT ALL ON public.announcements TO service_role;

-- Ensure atomic permission keys exist in public.permissions
INSERT INTO public.permissions (key, description, module) VALUES
  ('announcements.read',   'View active announcements',   'announcements'),
  ('announcements.create', 'Create new announcements',    'announcements'),
  ('announcements.update', 'Edit announcements',          'announcements'),
  ('announcements.delete', 'Delete announcements',        'announcements'),
  ('announcement.view',    'View active announcements',   'announcements'),
  ('announcement.create',  'Create new announcements',    'announcements'),
  ('announcement.edit',    'Edit announcements',          'announcements'),
  ('announcement.delete',  'Delete announcements',        'announcements')
ON CONFLICT (key) DO NOTHING;

COMMENT ON TABLE public.announcements IS 'Organization-scoped announcements with automatic 7-day expiration.';
