-- Migration: 003_create_offering_collections.sql
-- Description: Creates the physical cash offering collections table with tenant isolation and RLS

CREATE TABLE IF NOT EXISTS public.offering_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    collection_reference VARCHAR(64) NOT NULL UNIQUE,
    collection_date DATE NOT NULL DEFAULT CURRENT_DATE,
    location VARCHAR(100) NOT NULL,
    qty_1 INTEGER NOT NULL DEFAULT 0 CHECK (qty_1 >= 0),
    qty_2 INTEGER NOT NULL DEFAULT 0 CHECK (qty_2 >= 0),
    qty_5 INTEGER NOT NULL DEFAULT 0 CHECK (qty_5 >= 0),
    qty_10 INTEGER NOT NULL DEFAULT 0 CHECK (qty_10 >= 0),
    qty_20 INTEGER NOT NULL DEFAULT 0 CHECK (qty_20 >= 0),
    qty_50 INTEGER NOT NULL DEFAULT 0 CHECK (qty_50 >= 0),
    qty_100 INTEGER NOT NULL DEFAULT 0 CHECK (qty_100 >= 0),
    qty_200 INTEGER NOT NULL DEFAULT 0 CHECK (qty_200 >= 0),
    qty_500 INTEGER NOT NULL DEFAULT 0 CHECK (qty_500 >= 0),
    total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices for performance and tenant isolation
CREATE INDEX IF NOT EXISTS idx_offering_collections_org_id ON public.offering_collections(organization_id);
CREATE INDEX IF NOT EXISTS idx_offering_collections_date ON public.offering_collections(collection_date);
CREATE INDEX IF NOT EXISTS idx_offering_collections_ref ON public.offering_collections(collection_reference);

-- Enable Row Level Security (RLS)
ALTER TABLE public.offering_collections ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Only active members of the organization with appropriate permissions/roles can access
CREATE POLICY "Users can view offering collections of their active organizations"
    ON public.offering_collections
    FOR SELECT
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can insert offering collections for their active organizations"
    ON public.offering_collections
    FOR INSERT
    WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can update offering collections of their active organizations"
    ON public.offering_collections
    FOR UPDATE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can delete offering collections of their active organizations"
    ON public.offering_collections
    FOR DELETE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );
