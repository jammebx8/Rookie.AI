import * as React from 'react'
import { supabase } from '@/public/src/utils/supabase'

export const FREE_DAILY_SOLUTIONS_LIMIT = 3

const DAILY_LIMIT_EVENT = 'rookieDailyLimitUpdated'
const HARD_LIMIT_EVENT = 'rookieHardLimitUpdated'
const HARD_LIMIT_CACHE_KEY = 'rookie_hard_limit_state'
const HARD_LIMIT_TTL_MS = 20 * 1000

export interface HardLimitState {
  hardLimitEnabled: boolean
  dailyLimit: number
  enabledAt: string | null
  fetchedAt: number
  userId: string | null
}

let _memoryHardLimit: HardLimitState = {
  hardLimitEnabled: false,
  dailyLimit: FREE_DAILY_SOLUTIONS_LIMIT,
  enabledAt: null,
  fetchedAt: 0,
  userId: null,
}

function getTodayDateStr(): string {
  return new Date().toDateString()
}

function getSolvedQidsKey(dateStr = getTodayDateStr()): string {
  return `rookie_daily_sol_qids_${dateStr}`
}

export function getTodayAttemptsKey(dateStr = getTodayDateStr()): string {
  return `questionsToday_${dateStr}`
}

function readStringArray(key: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0) : []
  } catch {
    return []
  }
}

function writeStringArray(key: string, values: string[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(values))
  } catch {}
}

export function getStoredUnlockedQids(): string[] {
  return readStringArray(getSolvedQidsKey())
}

export function getStoredTodayAttempts(): number {
  if (typeof window === 'undefined') return 0
  try {
    const raw = localStorage.getItem(getTodayAttemptsKey())
    const count = raw ? parseInt(raw, 10) || 0 : 0
    return Math.max(count, getStoredUnlockedQids().length)
  } catch {
    return 0
  }
}

function broadcastLimitUpdate(count: number, qids: string[]) {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new CustomEvent(DAILY_LIMIT_EVENT, { detail: { count, qids } }))
  } catch {}
}

function broadcastHardLimitUpdate(state: HardLimitState) {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new CustomEvent(HARD_LIMIT_EVENT, { detail: state }))
  } catch {}
}

function readHardLimitCache(): HardLimitState {
  if (typeof window === 'undefined') return _memoryHardLimit
  try {
    const raw = sessionStorage.getItem(HARD_LIMIT_CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as HardLimitState
      if (parsed && typeof parsed.hardLimitEnabled === 'boolean') {
        _memoryHardLimit = parsed
        return parsed
      }
    }
  } catch {}
  return _memoryHardLimit
}

function writeHardLimitCache(state: HardLimitState) {
  _memoryHardLimit = state
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem(HARD_LIMIT_CACHE_KEY, JSON.stringify(state))
  } catch {}
}

export function getCachedHardLimitStatus(): HardLimitState {
  return readHardLimitCache()
}

export function isHardLimitActive(): boolean {
  return Boolean(readHardLimitCache().hardLimitEnabled)
}

/**
 * Subscribe to cross-component daily limit updates in the same tab or other tabs.
 */
export function subscribeDailyLimitUpdates(cb: (count: number, qids: string[]) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onCustom = () => cb(getStoredTodayAttempts(), getStoredUnlockedQids())
  const onStorage = (e: StorageEvent) => {
    if (e.key === getTodayAttemptsKey() || e.key === getSolvedQidsKey()) {
      cb(getStoredTodayAttempts(), getStoredUnlockedQids())
    }
  }
  window.addEventListener(DAILY_LIMIT_EVENT, onCustom)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(DAILY_LIMIT_EVENT, onCustom)
    window.removeEventListener('storage', onStorage)
  }
}

let _hardLimitInFlight: Promise<HardLimitState> | null = null

/**
 * Fetches whether the currently logged-in user is in the admin-selected
 * 3-question/day hard-limit cohort, and merges server-side today usage.
 */
export async function syncHardLimitStatus(force = false): Promise<HardLimitState> {
  const cached = readHardLimitCache()
  if (!force && cached.fetchedAt > 0 && Date.now() - cached.fetchedAt < HARD_LIMIT_TTL_MS) {
    return cached
  }
  if (_hardLimitInFlight && !force) return _hardLimitInFlight

  _hardLimitInFlight = (async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        const empty: HardLimitState = {
          hardLimitEnabled: false,
          dailyLimit: FREE_DAILY_SOLUTIONS_LIMIT,
          enabledAt: null,
          fetchedAt: Date.now(),
          userId: null,
        }
        writeHardLimitCache(empty)
        return empty
      }

      const res = await fetch('/api/user/hard-limit', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      })
      if (!res.ok) return cached

      const json = (await res.json()) as {
        hardLimitEnabled?: boolean
        dailyLimit?: number
        enabledAt?: string | null
        usedTodayCount?: number
        usedQids?: string[]
      }

      const nextState: HardLimitState = {
        hardLimitEnabled: Boolean(json.hardLimitEnabled),
        dailyLimit: Number(json.dailyLimit) || FREE_DAILY_SOLUTIONS_LIMIT,
        enabledAt: json.enabledAt ?? null,
        fetchedAt: Date.now(),
        userId: session.user.id,
      }

      const prev = readHardLimitCache()
      writeHardLimitCache(nextState)

      // Merge server usedQids / usedTodayCount into today's local tracking
      const localQids = getStoredUnlockedQids()
      const localCount = getStoredTodayAttempts()
      const serverQids = Array.isArray(json.usedQids) ? json.usedQids : []
      const merged = Array.from(new Set([...localQids, ...serverQids]))
      const limitCap = nextState.dailyLimit
      const cappedUnlocked =
        localQids.length > 0
          ? Array.from(new Set([...localQids, ...serverQids.slice(0, limitCap)])).slice(
              0,
              Math.max(localQids.length, limitCap)
            )
          : merged.slice(0, limitCap)
      const highestCount = Math.max(localCount, Number(json.usedTodayCount) || 0, serverQids.length, cappedUnlocked.length)

      if (highestCount > localCount || cappedUnlocked.length > localQids.length) {
        writeStringArray(getSolvedQidsKey(), cappedUnlocked)
        if (typeof window !== 'undefined') {
          localStorage.setItem(getTodayAttemptsKey(), String(highestCount))
        }
        broadcastLimitUpdate(highestCount, cappedUnlocked)
      }

      if (prev.hardLimitEnabled !== nextState.hardLimitEnabled || prev.dailyLimit !== nextState.dailyLimit) {
        broadcastHardLimitUpdate(nextState)
      }

      return nextState
    } catch {
      return cached
    } finally {
      _hardLimitInFlight = null
    }
  })()

  return _hardLimitInFlight
}

/**
 * Sync today's shared daily usage from Supabase (`attempts`, `user_activity`,
 * and `test_answers`) plus hard-limit cohort status.
 */
export async function syncDailyLimitFromDB(userId: string): Promise<{ count: number; qids: string[] }> {
  const localQids = getStoredUnlockedQids()
  const localCount = getStoredTodayAttempts()
  if (!userId) return { count: localCount, qids: localQids }

  try {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const sinceISO = todayStart.toISOString()

    const [attemptsRes, activityRes, testsRes] = await Promise.all([
      supabase
        .from('attempts')
        .select('question_id, created_at')
        .eq('student_id', userId)
        .gte('created_at', sinceISO)
        .order('created_at', { ascending: true })
        .limit(50),
      supabase
        .from('user_activity')
        .select('question_id, answered_at')
        .eq('user_id', userId)
        .gte('answered_at', sinceISO)
        .order('answered_at', { ascending: true })
        .limit(50),
      supabase
        .from('test_attempts')
        .select('id')
        .eq('user_id', userId)
        .limit(20),
      syncHardLimitStatus(false),
    ])

    const timeline: { qid: string; ts: string }[] = []
    for (const row of (attemptsRes.data ?? []) as Array<{ question_id?: string | null; created_at?: string | null }>) {
      if (row?.question_id) {
        timeline.push({ qid: String(row.question_id), ts: row.created_at ?? sinceISO })
      }
    }
    for (const row of (activityRes.data ?? []) as Array<{ question_id?: string | null; answered_at?: string | null }>) {
      if (row?.question_id) {
        timeline.push({ qid: String(row.question_id), ts: row.answered_at ?? sinceISO })
      }
    }

    const attemptIds = ((testsRes.data ?? []) as Array<{ id: string }>).map((t) => t.id).filter(Boolean)
    if (attemptIds.length > 0) {
      const { data: testAnsRows } = await supabase
        .from('test_answers')
        .select('question_id, updated_at, q_status')
        .in('attempt_id', attemptIds)
        .in('q_status', ['answered', 'marked_answered'])
        .gte('updated_at', sinceISO)
        .order('updated_at', { ascending: true })
        .limit(100)
      for (const row of (testAnsRows ?? []) as Array<{ question_id?: string | null; updated_at?: string | null }>) {
        if (row?.question_id) {
          timeline.push({ qid: String(row.question_id), ts: row.updated_at ?? sinceISO })
        }
      }
    }

    timeline.sort((a, b) => a.ts.localeCompare(b.ts))

    const dbDistinctQids: string[] = []
    const seen = new Set<string>()
    for (const item of timeline) {
      if (!seen.has(item.qid)) {
        seen.add(item.qid)
        dbDistinctQids.push(item.qid)
      }
    }

    const mergedUnlocked: string[] = []
    const mergedSet = new Set<string>()
    for (const qid of [...localQids, ...dbDistinctQids]) {
      if (!mergedSet.has(qid)) {
        mergedSet.add(qid)
        mergedUnlocked.push(qid)
      }
    }

    const cappedUnlocked =
      localQids.length > 0
        ? Array.from(new Set([...localQids, ...dbDistinctQids.slice(0, FREE_DAILY_SOLUTIONS_LIMIT)])).slice(
            0,
            Math.max(localQids.length, FREE_DAILY_SOLUTIONS_LIMIT)
          )
        : mergedUnlocked.slice(0, FREE_DAILY_SOLUTIONS_LIMIT)

    const highestCount = Math.max(localCount, dbDistinctQids.length, cappedUnlocked.length)

    writeStringArray(getSolvedQidsKey(), cappedUnlocked)
    if (typeof window !== 'undefined') {
      localStorage.setItem(getTodayAttemptsKey(), String(highestCount))
    }
    broadcastLimitUpdate(highestCount, cappedUnlocked)

    return { count: highestCount, qids: cappedUnlocked }
  } catch {
    return { count: localCount, qids: localQids }
  }
}

/**
 * Checks whether a free user is restricted for a given question_id, and if allowed,
 * consumes 1 slot of today's shared 3-question allowance (idempotent per question_id).
 */
export function checkAndConsumeDailySolutionQuota(
  questionId: string,
  hasPass: boolean
): {
  restricted: boolean
  isNewConsume: boolean
  usedCount: number
  justHitLimit: boolean
} {
  const unlockedQids = getStoredUnlockedQids()
  const storedCount = getStoredTodayAttempts()
  const limit = readHardLimitCache().dailyLimit || FREE_DAILY_SOLUTIONS_LIMIT

  if (hasPass) {
    const alreadyIn = unlockedQids.includes(questionId)
    const nextQids = alreadyIn || !questionId ? unlockedQids : [...unlockedQids, questionId]
    const nextCount = alreadyIn ? storedCount : storedCount + 1
    if (!alreadyIn && typeof window !== 'undefined') {
      writeStringArray(getSolvedQidsKey(), nextQids)
      localStorage.setItem(getTodayAttemptsKey(), String(nextCount))
      localStorage.setItem('questionsWeek', String((parseInt(localStorage.getItem('questionsWeek') || '0', 10) + 1)))
      localStorage.setItem('questionsMonth', String((parseInt(localStorage.getItem('questionsMonth') || '0', 10) + 1)))
      broadcastLimitUpdate(nextCount, nextQids)
    }
    return { restricted: false, isNewConsume: !alreadyIn, usedCount: nextCount, justHitLimit: false }
  }

  // Already unlocked this exact question today → allow without double-charging
  if (questionId && unlockedQids.includes(questionId)) {
    return {
      restricted: false,
      isNewConsume: false,
      usedCount: Math.max(storedCount, unlockedQids.length),
      justHitLimit: false,
    }
  }

  const effectiveUsed = Math.max(storedCount, unlockedQids.length)
  if (effectiveUsed >= limit) {
    return {
      restricted: true,
      isNewConsume: false,
      usedCount: effectiveUsed,
      justHitLimit: false,
    }
  }

  // Consume 1 slot
  const nextQids = questionId ? [...unlockedQids, questionId] : unlockedQids
  const nextCount = Math.max(effectiveUsed + 1, nextQids.length)

  if (typeof window !== 'undefined') {
    writeStringArray(getSolvedQidsKey(), nextQids)
    localStorage.setItem(getTodayAttemptsKey(), String(nextCount))
    localStorage.setItem('questionsWeek', String((parseInt(localStorage.getItem('questionsWeek') || '0', 10) + 1)))
    localStorage.setItem('questionsMonth', String((parseInt(localStorage.getItem('questionsMonth') || '0', 10) + 1)))
    broadcastLimitUpdate(nextCount, nextQids)
  }

  return {
    restricted: false,
    isNewConsume: true,
    usedCount: nextCount,
    justHitLimit: nextCount === limit,
  }
}

/**
 * Pure read check: whether a user is currently at or over the free daily limit.
 */
export function isDailySolutionRestricted(hasPass: boolean | null, questionId?: string): boolean {
  if (hasPass === true) return false
  const unlocked = getStoredUnlockedQids()
  if (questionId && unlocked.includes(questionId)) return false
  const limit = readHardLimitCache().dailyLimit || FREE_DAILY_SOLUTIONS_LIMIT
  const effectiveUsed = Math.max(getStoredTodayAttempts(), unlocked.length)
  return effectiveUsed >= limit
}

/**
 * Returns true ONLY if the user is in the admin-selected Hard Limit group,
 * does NOT have an active Rookie Pass, and has already reached their daily cap
 * (and, if `questionId` is provided, that question wasn't one of today's unlocked 3).
 */
export function isHardLimitReached(hasPass: boolean | null, questionId?: string): boolean {
  if (hasPass === true) return false
  const hl = readHardLimitCache()
  if (!hl.hardLimitEnabled) return false
  const unlocked = getStoredUnlockedQids()
  if (questionId && unlocked.includes(questionId)) return false
  const effectiveUsed = Math.max(getStoredTodayAttempts(), unlocked.length)
  return effectiveUsed >= (hl.dailyLimit || FREE_DAILY_SOLUTIONS_LIMIT)
}

/**
 * React hook that keeps hard-limit status and daily used count synced across tabs/focus.
 */
export function useHardLimitStatus(hasPass: boolean | null = null) {
  const [hlState, setHlState] = React.useState<HardLimitState>(() => readHardLimitCache())
  const [usedCount, setUsedCount] = React.useState<number>(() => getStoredTodayAttempts())
  const [unlockedQids, setUnlockedQids] = React.useState<string[]>(() => getStoredUnlockedQids())

  React.useEffect(() => {
    let mounted = true

    const refresh = async (force = false) => {
      const next = await syncHardLimitStatus(force)
      if (!mounted) return
      setHlState(next)
      setUsedCount(getStoredTodayAttempts())
      setUnlockedQids(getStoredUnlockedQids())
    }

    void refresh(true)

    const unsubDaily = subscribeDailyLimitUpdates((cnt, qids) => {
      if (!mounted) return
      setUsedCount(cnt)
      setUnlockedQids(qids)
    })

    const onHardLimit = (e: Event) => {
      if (!mounted) return
      const detail = (e as CustomEvent<HardLimitState>).detail
      setHlState(detail ?? readHardLimitCache())
    }

    const onFocus = () => {
      void refresh(true)
    }

    window.addEventListener(HARD_LIMIT_EVENT, onHardLimit)
    window.addEventListener('focus', onFocus)

    return () => {
      mounted = false
      unsubDaily()
      window.removeEventListener(HARD_LIMIT_EVENT, onHardLimit)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const isHardBlocked =
    hasPass !== true &&
    hlState.hardLimitEnabled &&
    Math.max(usedCount, unlockedQids.length) >= (hlState.dailyLimit || FREE_DAILY_SOLUTIONS_LIMIT)

  return {
    hardLimitEnabled: hlState.hardLimitEnabled,
    dailyLimit: hlState.dailyLimit || FREE_DAILY_SOLUTIONS_LIMIT,
    enabledAt: hlState.enabledAt,
    usedCount: Math.max(usedCount, unlockedQids.length),
    unlockedQids,
    isHardBlocked,
    refreshHardLimit: () => syncHardLimitStatus(true),
  }
}

// ─── One-time daily pass modal tracker ───────────────────────────────────────
function getPassModalShownKey(uid?: string | null): string {
  let id = uid
  if (!id && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('@user')
      if (raw) id = JSON.parse(raw)?.id
    } catch {}
  }
  const prefix = id ? `${id}_` : ''
  return `rookie_pass_modal_shown_${prefix}${getTodayDateStr()}`
}

export function hasPassModalShownToday(uid?: string | null): boolean {
  if (typeof window === 'undefined') return false
  try {
    return localStorage.getItem(getPassModalShownKey(uid)) === '1'
  } catch {
    return false
  }
}

export function markPassModalShownToday(uid?: string | null): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(getPassModalShownKey(uid), '1')
  } catch {}
}
