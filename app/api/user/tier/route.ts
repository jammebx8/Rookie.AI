import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import {
  computeTierState,
  getSupabaseAdminClient,
  getSupabaseAuthClient,
  MAX_TRIAL_ACTIVE_DAYS,
  resolveUserTierServer,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  toISTDateKey,
  type RookieTierMetadata,
} from '@/lib/tierServer'

export const dynamic = 'force-dynamic'

function getBearerToken(req: NextRequest): string {
  const auth = req.headers.get('authorization') ?? ''
  return auth.replace('Bearer ', '').trim()
}

export async function GET(req: NextRequest) {
  try {
    const token = getBearerToken(req)
    if (!token) {
      return NextResponse.json(computeTierState({ isPaid: false }))
    }

    const sbAuth = getSupabaseAuthClient()
    const { data: authData, error: authErr } = await sbAuth.auth.getUser(token)
    if (authErr || !authData.user) {
      return NextResponse.json(computeTierState({ isPaid: false }))
    }

    const admin = getSupabaseAdminClient()
    const dbClient =
      admin ??
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      })

    // Read freshest user record via admin if available so app_metadata reflects admin changes immediately
    let user = authData.user
    if (admin) {
      try {
        const { data: fresh } = await admin.auth.admin.getUserById(authData.user.id)
        if (fresh?.user) user = fresh.user
      } catch {}
    }

    const state = await resolveUserTierServer(dbClient, user)

    // If trial has auto-expired on a new day, persist mode='free' cleanly in metadata
    if (admin && !state.isPaid && state.tier === 'free') {
      const existingMeta = (user.app_metadata as Record<string, unknown>) ?? {}
      const prevTier = (existingMeta.rookie_tier ?? {}) as RookieTierMetadata
      if (prevTier.mode !== 'free') {
        try {
          await admin.auth.admin.updateUserById(user.id, {
            app_metadata: {
              ...existingMeta,
              rookie_tier: {
                ...prevTier,
                mode: 'free',
                active_days: state.activeDays,
              },
            },
          })
        } catch {}
      }
    }

    return NextResponse.json(state)
  } catch (err) {
    console.error('[api/user/tier GET]', err)
    return NextResponse.json(computeTierState({ isPaid: false }), { status: 200 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = getBearerToken(req)
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const sbAuth = getSupabaseAuthClient()
    const { data: authData, error: authErr } = await sbAuth.auth.getUser(token)
    if (authErr || !authData.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const action = (body as { action?: string }).action
    if (action !== 'record_attempt') {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    const admin = getSupabaseAdminClient()
    const dbClient =
      admin ??
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      })

    let user = authData.user
    if (admin) {
      try {
        const { data: fresh } = await admin.auth.admin.getUserById(authData.user.id)
        if (fresh?.user) user = fresh.user
      } catch {}
    }

    const current = await resolveUserTierServer(dbClient, user)
    if (current.isPaid || current.isFree) {
      return NextResponse.json(current)
    }

    const todayIST = toISTDateKey()
    const existingMeta = (user.app_metadata as Record<string, unknown>) ?? {}
    const prevTier = (existingMeta.rookie_tier ?? {}) as RookieTierMetadata
    const maxTrialDays = Number(prevTier.max_trial_days) || MAX_TRIAL_ACTIVE_DAYS
    const trialStartedAt = prevTier.trial_started_at || new Date().toISOString()

    const daySet = new Set<string>(current.activeDays)
    if (daySet.size >= maxTrialDays && !daySet.has(todayIST)) {
      // Exhausted 5 active days -> downgrade to free
      const nextMeta: RookieTierMetadata = {
        ...prevTier,
        mode: 'free',
        trial_started_at: trialStartedAt,
        active_days: [...daySet].sort(),
        max_trial_days: maxTrialDays,
      }
      if (admin) {
        await admin.auth.admin.updateUserById(user.id, {
          app_metadata: { ...existingMeta, rookie_tier: nextMeta },
        })
      }
      return NextResponse.json(computeTierState({ isPaid: false, tierMeta: nextMeta }))
    }

    daySet.add(todayIST)
    const nextDays = [...daySet].sort()
    const nextMeta: RookieTierMetadata = {
      ...prevTier,
      mode: 'trial',
      trial_started_at: trialStartedAt,
      active_days: nextDays,
      max_trial_days: maxTrialDays,
      // Clear manual override tag once active trial resumes naturally
      admin_override_mode: prevTier.admin_override_mode === 'trial' ? 'trial' : null,
    }

    if (admin) {
      await admin.auth.admin.updateUserById(user.id, {
        app_metadata: { ...existingMeta, rookie_tier: nextMeta },
      })
      try {
        await admin.from('user_trial_state').upsert({
          user_id: user.id,
          tier_override: 'trial',
          trial_started_at: trialStartedAt,
          active_days: nextDays,
          max_trial_days: maxTrialDays,
          updated_at: new Date().toISOString(),
        })
      } catch {
        // optional table may not be migrated yet
      }
    }

    return NextResponse.json(computeTierState({ isPaid: false, tierMeta: nextMeta }))
  } catch (err) {
    console.error('[api/user/tier POST]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
