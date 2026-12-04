-- Srinoos PG Management SaaS — Supabase Pro Performance Indexes
-- 100% Safe, Non-Destructive, Reversible (CREATE INDEX IF NOT EXISTS only)
-- Run optionally in Supabase Dashboard → SQL Editor to speed up queries at 10,000+ tenants.

CREATE INDEX IF NOT EXISTS idx_expenses_owner_id ON public.expenses (owner_id);
CREATE INDEX IF NOT EXISTS idx_expenses_owner_date ON public.expenses (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rooms_owner_id ON public.rooms (owner_id);
CREATE INDEX IF NOT EXISTS idx_rooms_building ON public.rooms (owner_id, building);

CREATE INDEX IF NOT EXISTS idx_staff_owner_id ON public.staff (owner_id);

CREATE INDEX IF NOT EXISTS idx_notices_owner_id ON public.notices (owner_id);
CREATE INDEX IF NOT EXISTS idx_notices_created_at ON public.notices (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_created_at ON public.documents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_tenant_name ON public.documents (tenant_name);

CREATE INDEX IF NOT EXISTS idx_tenants_email ON public.tenants (email);
CREATE INDEX IF NOT EXISTS idx_tenants_created_at ON public.tenants (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_accounts_role ON public.accounts (role);
CREATE INDEX IF NOT EXISTS idx_accounts_email ON public.accounts (email);
