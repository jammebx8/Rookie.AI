'use client'
/**
 * lib/userTier.ts
 * ---------------
 * Client-side Freemium Tier & 5-Active-Day Trial manager.
 *
 * Tiers:
 *   - 'paid'  : Paid Rookie Pass holder (full access)
 *   - 'trial' : Full access for 5 distinct active days (days with >= 1 question attempt)
 *   - 'free'  : Trial ended / downgraded.
 *               Unlocked: QuestionViewer (+ unlimited AI solutions), Daily Practice,
 *                         Adaptive Practice, Bookmarks
 *               Locked:   Compete, Your Weakness & Insights, Similar Questions,
 *                         Custom Tests, Mock Tests (all shifts),
 *                         JEE Advanced, Forgetting Curve Revision
 */

import * as React from 'react'
import { supabase } from '@/public/src/utils/supabase'

export type UserTier = 'paid' | 'trial' | 'free'

export interface UserTierInfo {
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
  fetchedAt?: number
}

const CACHE_KEY = 'rookie_user_tier_v1'
const TIER_EVENT = 'rookieTierUpdated'
const CACHE_TTL_MS = 20 * 1000

const DEFAULT_TRIAL: UserTierInfo = {
  tier: 'trial',
  isPaid: false,
  isTrial: true,
  isFree: false,
  hasFullAccess: true,
  activeDaysUsed: 0,
  activeDaysLeft: 5,
  maxTrialDays: 5,
  todayCounted: false,
  trialStartedAt: null,
  activeDays: [],
  fetchedAt: 0,
}

export function getISTDateKey(d = new Date()): string {
  return new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)
}

function readLocalTierCache(userId?: string | null): UserTierInfo | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(userId ? `${CACHE_KEY}_${userId}` : CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as UserTierInfo
    if (!parsed || !parsed.tier) return null
    return parsed
  } catch {
    return null
  }
}

function writeLocalTierCache(info: UserTierInfo, userId?: string | null) {
  if (typeof window === 'undefined') return
  try {
    const payload = JSON.stringify({ ...info, fetchedAt: Date.now() })
    sessionStorage.setItem(CACHE_KEY, payload)
    if (userId) sessionStorage.setItem(`${CACHE_KEY}_${userId}`, payload)
  } catch {}
}

export function bustTierCache(userId?: string | null) {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(CACHE_KEY)
    if (userId) sessionStorage.removeItem(`${CACHE_KEY}_${userId}`)
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith(CACHE_KEY)) sessionStorage.removeItem(k)
    }
  } catch {}
}

function broadcastTier(info: UserTierInfo) {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new CustomEvent(TIER_EVENT, { detail: info }))
  } catch {}
}

let _inFlight: Promise<UserTierInfo> | null = null

export async function fetchUserTier(force = false): Promise<UserTierInfo> {
  if (typeof window === 'undefined') return DEFAULT_TRIAL
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const uid = session?.user?.id ?? null
    if (!uid || !session?.access_token) {
      return DEFAULT_TRIAL
    }

    if (!force) {
      const cached = readLocalTierCache(uid)
      if (cached && cached.fetchedAt && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return cached
      }
    }

    if (_inFlight && !force) return _inFlight

    _inFlight = (async () => {
      try {
        const res = await fetch('/api/user/tier', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        })
        if (!res.ok) return readLocalTierCache(uid) ?? DEFAULT_TRIAL
        const json = (await res.json()) as UserTierInfo
        writeLocalTierCache(json, uid)
        broadcastTier(json)
        return json
      } catch {
        return readLocalTierCache(uid) ?? DEFAULT_TRIAL
      } finally {
        _inFlight = null
      }
    })()

    return _inFlight
  } catch {
    return DEFAULT_TRIAL
  }
}

/**
 * Call ONLY when a user actually attempts/submits at least 1 question across any feature
 * (QuestionViewer, Daily Practice, Adaptive Practice, Compete, Tests, Bookmarks, Similar, Revision).
 * Opening home or viewing a solution without submitting an answer must NEVER call this.
 */
let _recordedDayKey: string | null = null
export async function recordTrialActiveDay(): Promise<UserTierInfo | null> {
  if (typeof window === 'undefined') return null
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user?.id || !session.access_token) return null

    const todayKey = `${session.user.id}::${getISTDateKey()}`
    const cached = readLocalTierCache(session.user.id)
    if (
      _recordedDayKey === todayKey ||
      (cached && (cached.isPaid || cached.isFree || (cached.todayCounted && cached.trialStartedAt)))
    ) {
      return cached
    }

    _recordedDayKey = todayKey

    const res = await fetch('/api/user/tier', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ action: 'record_attempt' }),
    })
    if (!res.ok) {
      _recordedDayKey = null
      return null
    }
    const json = (await res.json()) as UserTierInfo
    writeLocalTierCache(json, session.user.id)
    broadcastTier(json)
    return json
  } catch {
    _recordedDayKey = null
    return null
  }
}

/** React hook keeping tier state synced across tabs, focus, and pass updates. */
export function useUserTier() {
  const [info, setInfo] = React.useState<UserTierInfo>(() => readLocalTierCache() ?? DEFAULT_TRIAL)
  const [loaded, setLoaded] = React.useState<boolean>(() => Boolean(readLocalTierCache()))

  const refresh = React.useCallback(async (force = true) => {
    const next = await fetchUserTier(force)
    setInfo(next)
    setLoaded(true)
    return next
  }, [])

  React.useEffect(() => {
    let alive = true
    fetchUserTier(false).then((next) => {
      if (!alive) return
      setInfo(next)
      setLoaded(true)
    })

    const onTier = (e: Event) => {
      if (!alive) return
      const detail = (e as CustomEvent<UserTierInfo>).detail
      if (detail) {
        setInfo(detail)
        setLoaded(true)
      }
    }
    const onPass = () => {
      bustTierCache()
      void refresh(true)
    }
    const onFocus = () => {
      void refresh(false)
    }

    window.addEventListener(TIER_EVENT, onTier)
    window.addEventListener('rookiePassUpdated', onPass)
    window.addEventListener('focus', onFocus)

    return () => {
      alive = false
      window.removeEventListener(TIER_EVENT, onTier)
      window.removeEventListener('rookiePassUpdated', onPass)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh])

  return {
    ...info,
    loaded,
    refresh,
  }
}
