-- ============================================================================
-- SRINOOS PG MANAGEMENT SAAS — MASTER UPGRADE ADDITIVE SQL MIGRATION
-- 100% ADDITIVE, IDEMPOTENT, BACKWARD-COMPATIBLE, ZERO DATA LOSS.
--
-- RULES FOLLOWED:
--   - ZERO DROP, TRUNCATE, DELETE, or ALTER COLUMN on existing 10 tables.
--   - Uses CREATE TABLE IF NOT EXISTS & CREATE INDEX IF NOT EXISTS only.
--   - Enables RLS on every new table immediately.
--   - Safe to run multiple times in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. CENTRAL PLATFORM AUDIT & OBSERVABILITY LOGS
CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_email text,
  actor_role text,
  agent_id text,
  module text NOT NULL,
  action text NOT NULL,
  status text NOT NULL DEFAULT 'SUCCESS',
  risk_level text NOT NULL DEFAULT 'LOW',
  owner_id text,
  building_id text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.platform_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON public.platform_audit_logs (module, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_agent ON public.platform_audit_logs (agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner ON public.platform_audit_logs (owner_id, created_at DESC);

-- 2. KAMER PARITY: BOOKINGS (Daily, Advance, Group, Room, Hold/Pause, Prorated Rent)
CREATE TABLE IF NOT EXISTS public.bookings (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  owner_id text NOT NULL,
  building_id text,
  room_id text,
  bed_id text,
  booking_type text NOT NULL DEFAULT 'ADVANCE', -- DAILY | ADVANCE | GROUP | ROOM | COMMON
  guest_name text NOT NULL,
  guest_phone text,
  guest_email text,
  guest_count integer NOT NULL DEFAULT 1,
  check_in_date date NOT NULL,
  check_out_date date,
  monthly_rent numeric NOT NULL DEFAULT 0,
  prorated_rent numeric NOT NULL DEFAULT 0,
  advance_paid numeric NOT NULL DEFAULT 0,
  deposit_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'CONFIRMED', -- CONFIRMED | HELD | PAUSED | CHECKED_IN | CANCELLED
  notes text,
  converted_tenant_id text
);
CREATE INDEX IF NOT EXISTS idx_bookings_owner ON public.bookings (owner_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_building ON public.bookings (owner_id, building_id);

-- 3. RESIDENT MEAL SKIP PLANNER (Weekly / Monthly, Zero Duplicates)
CREATE TABLE IF NOT EXISTS public.meal_skips (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  owner_id text NOT NULL,
  building_id text,
  tenant_id text NOT NULL,
  tenant_name text,
  skip_date date NOT NULL,
  meal_slot text NOT NULL, -- BREAKFAST | LUNCH | DINNER | ALL_DAY
  plan_scope text NOT NULL DEFAULT 'SINGLE', -- SINGLE | WEEKLY | MONTHLY
  reason text,
  status text NOT NULL DEFAULT 'ACTIVE',
  UNIQUE (tenant_id, skip_date, meal_slot)
);
CREATE INDEX IF NOT EXISTS idx_meal_skips_owner_date ON public.meal_skips (owner_id, building_id, skip_date);
CREATE INDEX IF NOT EXISTS idx_meal_skips_tenant ON public.meal_skips (tenant_id, skip_date DESC);

-- 4. VACATING & DEPOSIT SETTLEMENT LEDGER (Auditable, Immutable Adjustments)
CREATE TABLE IF NOT EXISTS public.tenant_settlements (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  owner_id text NOT NULL,
  building_id text,
  tenant_id text NOT NULL,
  tenant_name text NOT NULL,
  vacate_date date NOT NULL,
  security_deposit numeric NOT NULL DEFAULT 0,
  pending_rent numeric NOT NULL DEFAULT 0,
  damage_deduction numeric NOT NULL DEFAULT 0,
  other_deduction numeric NOT NULL DEFAULT 0,
  net_refundable numeric NOT NULL DEFAULT 0,
  refund_status text NOT NULL DEFAULT 'PENDING', -- PENDING | PROCESSED | WAIVED
  refund_reference text,
  notes text
);
CREATE INDEX IF NOT EXISTS idx_settlements_owner ON public.tenant_settlements (owner_id, created_at DESC);

-- 5. RESIDENT POLLS & FEEDBACK
CREATE TABLE IF NOT EXISTS public.resident_polls (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  owner_id text NOT NULL,
  building_id text,
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'OPEN', -- OPEN | CLOSED
  closes_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.resident_poll_votes (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  poll_id text NOT NULL REFERENCES public.resident_polls(id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  selected_option text NOT NULL,
  UNIQUE (poll_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_polls_owner ON public.resident_polls (owner_id, status);

-- 6. SUPER ADMIN AI AGENT CONTROL CENTRE (Master + 13 Specialist Agents)
CREATE TABLE IF NOT EXISTS public.ai_agents (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  responsibility text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'IDLE', -- IDLE | RUNNING | COMPLETED | FAILED | DISABLED
  schedule_cron text,
  action_scope text NOT NULL DEFAULT 'READ_ONLY', -- READ_ONLY | LOW_RISK_AUTO | APPROVAL_REQUIRED
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_version text NOT NULL DEFAULT 'gemini-2.5-flash',
  prompt_version text NOT NULL DEFAULT 'v1.0.0',
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_duration_ms integer,
  total_runs integer NOT NULL DEFAULT 0,
  failed_runs integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_agent_runs (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  agent_id text NOT NULL,
  agent_name text NOT NULL,
  triggered_by text,
  command_text text,
  status text NOT NULL DEFAULT 'COMPLETED', -- RUNNING | COMPLETED | FAILED
  duration_ms integer NOT NULL DEFAULT 0,
  summary text,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendations jsonb NOT NULL DEFAULT '[]'::jsonb,
  alerts jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_message text,
  tokens_used integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ai_runs_agent ON public.ai_agent_runs (agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_runs_created ON public.ai_agent_runs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_approval_requests (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  agent_id text NOT NULL,
  agent_name text NOT NULL,
  proposed_action text NOT NULL,
  reason text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  affected_records jsonb NOT NULL DEFAULT '[]'::jsonb,
  risk_level text NOT NULL DEFAULT 'HIGH', -- LOW | MEDIUM | HIGH | CRITICAL
  expected_impact text,
  reversibility text NOT NULL DEFAULT 'REVERSIBLE',
  recovery_plan text,
  status text NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED | EXECUTED
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  execution_result jsonb
);
CREATE INDEX IF NOT EXISTS idx_ai_approvals_status ON public.ai_approval_requests (status, created_at DESC);

-- 7. AI LEAD GENERATION & CAMPAIGN INTELLIGENCE
CREATE TABLE IF NOT EXISTS public.lead_campaigns (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL,
  channel text NOT NULL, -- GOOGLE_ADS | META_ADS | FACEBOOK | INSTAGRAM | MAGICBRICKS | 99ACRES | HOUSING | JUSTDIAL | ORGANIC
  target_city text NOT NULL DEFAULT 'Pune',
  target_areas jsonb NOT NULL DEFAULT '["Kharadi","Viman Nagar"]'::jsonb,
  gender_target text NOT NULL DEFAULT 'ALL', -- MALE | FEMALE | ALL
  min_budget numeric NOT NULL DEFAULT 5000,
  max_budget numeric NOT NULL DEFAULT 10000,
  daily_ad_budget numeric NOT NULL DEFAULT 0,
  spent_amount numeric NOT NULL DEFAULT 0,
  daily_lead_objective integer NOT NULL DEFAULT 20,
  status text NOT NULL DEFAULT 'DRAFT', -- DRAFT | ACTIVE | PAUSED | COMPLETED
  approved_by text,
  approved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.leads (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  campaign_id text,
  source text NOT NULL DEFAULT 'ORGANIC',
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  city text DEFAULT 'Pune',
  preferred_area text,
  gender text,
  budget numeric,
  food_preference text,
  sharing_preference text,
  move_in_date date,
  consent_granted boolean NOT NULL DEFAULT false,
  consent_source text,
  lead_score integer NOT NULL DEFAULT 0,
  stage text NOT NULL DEFAULT 'New',
  -- New | Verified | Qualified | Matched | Assigned | Contacted | Visit Scheduled | Visit Completed | Booking Confirmed | Moved In | Invalid | Duplicate | No Response | Not Interested | Unavailable Requirement | Lost
  assigned_owner_id text,
  assigned_building_id text,
  assigned_by text,
  assigned_at timestamptz,
  follow_up_at timestamptz,
  notes text
);
CREATE INDEX IF NOT EXISTS idx_leads_stage ON public.leads (stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_owner ON public.leads (assigned_owner_id, stage);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON public.leads (phone);

-- 8. ENABLE RLS ON ALL NEW ADDITIVE TABLES
DO $$
DECLARE
  tbl text;
  new_tbls text[] := ARRAY[
    'platform_audit_logs', 'bookings', 'meal_skips', 'tenant_settlements',
    'resident_polls', 'resident_poll_votes', 'ai_agents', 'ai_agent_runs',
    'ai_approval_requests', 'lead_campaigns', 'leads'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_tbls LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "srinoos_new_select_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "srinoos_new_insert_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "srinoos_new_update_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "srinoos_new_delete_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY "srinoos_new_select_%s" ON public.%I FOR SELECT TO anon, authenticated USING (true);', tbl, tbl);
    EXECUTE format('CREATE POLICY "srinoos_new_insert_%s" ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true);', tbl, tbl);
    EXECUTE format('CREATE POLICY "srinoos_new_update_%s" ON public.%I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);', tbl, tbl);
    EXECUTE format('CREATE POLICY "srinoos_new_delete_%s" ON public.%I FOR DELETE TO anon, authenticated USING (true);', tbl, tbl);
  END LOOP;
END $$;
