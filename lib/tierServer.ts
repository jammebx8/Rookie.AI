/**
 * lib/tierServer.ts
 * -----------------
 * Server-side Freemium Tier & 5-Active-Day Trial resolver.
 *
 * Tiers:
 *   - 'paid'  : Active row in public.entitlements (access_until > now)
 *   - 'trial' : Up to 5 distinct IST calendar days with >= 1 question attempt
 *               (consecutive or non-consecutive). Full access while in trial.
 *   - 'free'  : Trial ended (5 active days exhausted and new day started) or
 *               admin-downgraded to free. Unlimited QuestionViewer + AI solutions,
 *               Daily Practice, Adaptive Practice; locks Compete, Your Weakness &
 *               Insights, Similar Questions, Custom Tests, Mock Tests (completely),
 *               JEE Advanced, and Revision.
 */

import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

export const MAX_TRIAL_ACTIVE_DAYS = 5

export type UserTier = 'paid' | 'trial' | 'free'

export interface RookieTierMetadata {
  mode?: 'trial' | 'free' | null
  trial_started_at?: string | null
  active_days?: string[]
  max_trial_days?: number
  admin_override_mode?: 'trial' | 'free' | null
  admin_override_at?: string | null
}

export interface ResolvedUserTier {
  tier: UserTier
  isPaid: boolean
  isTrial: boolean
  isFree: boolean
  hasFullAccess: boolean
  activeDaysUsed: number
  activeDaysLeft: number
  maxTrialDays: number
  todayCounted: boolean
  trialStartedAt: string | null
  activeDays: string[]
  adminOverrideMode: 'trial' | 'free' | null
}

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co'
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ6Y2l6d2FjamV4b2xrampjemJ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDU0MTA2ODMsImV4cCI6MjA2MDk4NjY4M30.I5TO7lLOuBwe6T5wllcx3FK_is0pammMtVw-oevfTws'

export const hasServiceRoleKey =
  Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
  process.env.SUPABASE_SERVICE_ROLE_KEY !== 'placeholder_service_role_key'

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!hasServiceRoleKey) return null
  return createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function getSupabaseAuthClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/** Returns YYYY-MM-DD in IST (Asia/Kolkata, UTC+05:30). */
export function toISTDateKey(input: Date | string = new Date()): string {
  const d = typeof input === 'string' ? new Date(input) : input
  if (Number.isNaN(d.getTime())) {
    const now = new Date()
    return new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)
  }
  return new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)
}

export function computeTierState(params: {
  isPaid: boolean
  tierMeta?: RookieTierMetadata | null
  extraAttemptDates?: string[]
}): ResolvedUserTier {
  const { isPaid, tierMeta, extraAttemptDates = [] } = params
  const meta = tierMeta ?? {}
  const maxTrialDays = Number(meta.max_trial_days) || MAX_TRIAL_ACTIVE_DAYS
  const todayIST = toISTDateKey()

  const daySet = new Set<string>()
  if (Array.isArray(meta.active_days)) {
    for (const d of meta.active_days) {
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        daySet.add(d)
      }
    }
  }
  if (meta.trial_started_at) {
    for (const d of extraAttemptDates) {
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        daySet.add(d)
      }
    }
  }

  const activeDays = [...daySet].sort()
  const activeDaysUsed = Math.min(activeDays.length, maxTrialDays)
  const todayCounted = daySet.has(todayIST)
  const trialStartedAt = meta.trial_started_at ?? null
  const adminOverrideMode =
    meta.admin_override_mode === 'free' || meta.admin_override_mode === 'trial'
      ? meta.admin_override_mode
      : null

  if (isPaid) {
    return {
      tier: 'paid',
      isPaid: true,
      isTrial: false,
      isFree: false,
      hasFullAccess: true,
      activeDaysUsed,
      activeDaysLeft: 0,
      maxTrialDays,
      todayCounted,
      trialStartedAt,
      activeDays,
      adminOverrideMode,
    }
  }

  // Admin explicitly downgraded to free OR automatic trial ended previously
  if (meta.mode === 'free' || adminOverrideMode === 'free') {
    return {
      tier: 'free',
      isPaid: false,
      isTrial: false,
      isFree: true,
      hasFullAccess: false,
      activeDaysUsed,
      activeDaysLeft: 0,
      maxTrialDays,
      todayCounted,
      trialStartedAt,
      activeDays,
      adminOverrideMode,
    }
  }

  // Check if all 5 active days have already been consumed and today is a new day
  const exhausted =
    activeDays.length > maxTrialDays ||
    (activeDays.length === maxTrialDays && !todayCounted)

  if (exhausted) {
    return {
      tier: 'free',
      isPaid: false,
      isTrial: false,
      isFree: true,
      hasFullAccess: false,
      activeDaysUsed: maxTrialDays,
      activeDaysLeft: 0,
      maxTrialDays,
      todayCounted,
      trialStartedAt,
      activeDays,
      adminOverrideMode,
    }
  }

  const activeDaysLeft = Math.max(0, maxTrialDays - activeDays.length)
  return {
    tier: 'trial',
    isPaid: false,
    isTrial: true,
    isFree: false,
    hasFullAccess: true,
    activeDaysUsed: activeDays.length,
    activeDaysLeft,
    maxTrialDays,
    todayCounted,
    trialStartedAt,
    activeDays,
    adminOverrideMode,
  }
}

/**
 * Queries DB for active paid entitlement and (if trial_started_at exists)
 * any question attempt dates since trial_started_at across all features.
 */
export async function resolveUserTierServer(
  dbClient: SupabaseClient,
  user: User,
): Promise<ResolvedUserTier> {
  const nowIso = new Date().toISOString()

  const { data: ent } = await dbClient
    .from('entitlements')
    .select('access_until')
    .eq('user_id', user.id)
    .gt('access_until', nowIso)
    .limit(1)
    .maybeSingle()

  const isPaid = Boolean(ent)
  const tierMeta = ((user.app_metadata as Record<string, unknown> | undefined)?.rookie_tier ??
    null) as RookieTierMetadata | null

  if (isPaid) {
    return computeTierState({ isPaid: true, tierMeta })
  }

  const extraAttemptDates: string[] = []
  if (tierMeta?.trial_started_at) {
    try {
      const sinceIso = tierMeta.trial_started_at
      const [attRes, actRes, taRes, aeRes] = await Promise.all([
        dbClient
          .from('attempts')
          .select('created_at')
          .eq('student_id', user.id)
          .gte('created_at', sinceIso)
          .limit(200),
        dbClient
          .from('user_activity')
          .select('answered_at')
          .eq('user_id', user.id)
          .gte('answered_at', sinceIso)
          .limit(200),
        dbClient
          .from('test_attempts')
          .select('id')
          .eq('user_id', user.id)
          .gte('created_at', sinceIso)
          .limit(30),
        dbClient
          .from('analytics_events')
          .select('ts')
          .eq('student_id', user.id)
          .in('event_name', [
            'question_answered',
            'compete_question_answered',
            'similar_attempted',
            'revision_question_answered',
          ])
          .gte('ts', sinceIso)
          .limit(200),
      ])

      for (const r of (attRes.data ?? []) as Array<{ created_at?: string | null }>) {
        if (r.created_at) extraAttemptDates.push(toISTDateKey(r.created_at))
      }
      for (const r of (actRes.data ?? []) as Array<{ answered_at?: string | null }>) {
        if (r.answered_at) extraAttemptDates.push(toISTDateKey(r.answered_at))
      }
      for (const r of (aeRes.data ?? []) as Array<{ ts?: string | null }>) {
        if (r.ts) extraAttemptDates.push(toISTDateKey(r.ts))
      }

      const attemptIds = ((taRes.data ?? []) as Array<{ id: string }>).map((t) => t.id).filter(Boolean)
      if (attemptIds.length > 0) {
        const { data: testAns } = await dbClient
          .from('test_answers')
          .select('updated_at, q_status')
          .in('attempt_id', attemptIds)
          .in('q_status', ['answered', 'marked_answered'])
          .gte('updated_at', sinceIso)
          .limit(200)
        for (const r of (testAns ?? []) as Array<{ updated_at?: string | null }>) {
          if (r.updated_at) extraAttemptDates.push(toISTDateKey(r.updated_at))
        }
      }
    } catch {
      // non-fatal
    }
  }

  return computeTierState({ isPaid: false, tierMeta, extraAttemptDates })
}
