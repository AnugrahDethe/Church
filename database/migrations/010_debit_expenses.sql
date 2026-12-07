-- ============================================================
-- 010_debit_expenses.sql
-- Cash Debit / Expense Collections Table with RLS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.debit_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    debit_reference VARCHAR(64) NOT NULL UNIQUE,
    debit_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expense VARCHAR(255) NOT NULL,
    description TEXT,
    paid_to VARCHAR(255),
    payment_method VARCHAR(50) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices for fast tenant queries and ordering
CREATE INDEX IF NOT EXISTS idx_debit_expenses_org_id ON public.debit_expenses(organization_id);
CREATE INDEX IF NOT EXISTS idx_debit_expenses_date ON public.debit_expenses(debit_date);
CREATE INDEX IF NOT EXISTS idx_debit_expenses_ref ON public.debit_expenses(debit_reference);

-- Enable Row Level Security (RLS)
ALTER TABLE public.debit_expenses ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view debit expenses of their active organizations"
    ON public.debit_expenses
    FOR SELECT
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can insert debit expenses for their active organizations"
    ON public.debit_expenses
    FOR INSERT
    WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can update debit expenses of their active organizations"
    ON public.debit_expenses
    FOR UPDATE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

CREATE POLICY "Users can delete debit expenses of their active organizations"
    ON public.debit_expenses
    FOR DELETE
    USING (
        organization_id IN (
            SELECT organization_id FROM public.memberships 
            WHERE user_id = auth.uid() AND status = 'active'
        )
    );

COMMENT ON TABLE public.debit_expenses IS 'Records of cash/bank debit and expense payments made by the church organization.';
