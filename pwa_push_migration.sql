-- ═══════════════════════════════════════════════════════════════════════════
-- Rookie.AI — PWA Push Subscriptions & Notification Attribution Migration
-- Run once in Supabase SQL Editor.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Web Push Subscriptions ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.pwa_push_subscriptions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint         text NOT NULL UNIQUE,
  p256dh           text NOT NULL,
  auth             text NOT NULL,
  platform         text NOT NULL DEFAULT 'desktop', -- 'android' | 'ios' | 'desktop'
  is_standalone    boolean NOT NULL DEFAULT false,
  buddy_id         text NOT NULL DEFAULT '4',
  user_agent       text,
  active           boolean NOT NULL DEFAULT true,
  last_notified_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pwa_push_subs_user_idx   ON public.pwa_push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS pwa_push_subs_active_idx ON public.pwa_push_subscriptions (active) WHERE active = true;

ALTER TABLE public.pwa_push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pwa_push_subs_own_all" ON public.pwa_push_subscriptions;
CREATE POLICY "pwa_push_subs_own_all"
  ON public.pwa_push_subscriptions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pwa_push_subscriptions TO authenticated;

-- ── 2. Push Notification Log & Return Attribution ───────────────────────────
CREATE TABLE IF NOT EXISTS public.pwa_notifications_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.pwa_push_subscriptions(id) ON DELETE SET NULL,
  trigger_type    text NOT NULL,       -- inactive_24h | inactive_48h | inactive_72h | inactive_5d | inactive_7d | daily_mission | new_mock_test | accuracy_improvement | unfinished_test
  variant_index   integer NOT NULL DEFAULT 0,
  buddy_id        text NOT NULL DEFAULT '4',
  buddy_name      text NOT NULL DEFAULT 'Ritu',
  title           text NOT NULL,
  body            text NOT NULL,
  target_url      text NOT NULL DEFAULT '/home',
  status          text NOT NULL DEFAULT 'sent', -- 'sent' | 'failed' | 'clicked'
  error_msg       text,
  sent_day_ist    date NOT NULL,
  sent_at         timestamptz NOT NULL DEFAULT now(),
  clicked_at      timestamptz,
  returned_at     timestamptz,
  practiced_at    timestamptz
);

-- Strictly enforce max 1 successful/attempted notification per user per IST day
CREATE UNIQUE INDEX IF NOT EXISTS pwa_notif_one_per_day_idx
  ON public.pwa_notifications_log (user_id, sent_day_ist)
  WHERE status IN ('sent', 'clicked');

CREATE INDEX IF NOT EXISTS pwa_notif_user_sent_idx ON public.pwa_notifications_log (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS pwa_notif_trigger_idx   ON public.pwa_notifications_log (trigger_type);
CREATE INDEX IF NOT EXISTS pwa_notif_sent_day_idx  ON public.pwa_notifications_log (sent_day_ist DESC);

-- Admin-only log (accessed via service role in API routes)
ALTER TABLE public.pwa_notifications_log DISABLE ROW LEVEL SECURITY;
