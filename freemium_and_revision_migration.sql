-- ═══════════════════════════════════════════════════════════════════════════
-- Rookie.AI — Freemium 5-Active-Day Trial & ₹299/yr Pricing Migration
-- Run once in the Supabase SQL Editor.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Update Rookie Pass yearly plan base price to ₹299/year (29900 paise)
INSERT INTO public.plans (id, display_name, price_paise, duration_days, currency, active)
VALUES ('rookie_pass_yearly', 'Rookie Pass — Annual', 29900, 365, 'INR', true)
ON CONFLICT (id) DO UPDATE
  SET price_paise = 29900,
      display_name = 'Rookie Pass — Annual',
      active = true;

-- 2. Optional mirror table for user_trial_state (primary authoritative store is
--    auth.users.app_metadata.rookie_tier, synced automatically via /api/user/tier).
CREATE TABLE IF NOT EXISTS public.user_trial_state (
  user_id            uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier_override      text CHECK (tier_override IN ('trial', 'free')),
  trial_started_at   timestamptz,
  active_days        text[] NOT NULL DEFAULT '{}',
  max_trial_days     integer NOT NULL DEFAULT 5,
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_trial_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_trial_state_own_read" ON public.user_trial_state;
CREATE POLICY "user_trial_state_own_read"
  ON public.user_trial_state FOR SELECT
  USING (auth.uid() = user_id);

GRANT SELECT ON public.user_trial_state TO authenticated;
GRANT ALL ON public.user_trial_state TO service_role;

-- 3. Helpful index for spaced repetition / forgetting curve cross-feature queries
CREATE INDEX IF NOT EXISTS attempts_student_created_idx
  ON public.attempts (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS user_activity_user_answered_idx
  ON public.user_activity (user_id, answered_at DESC);
