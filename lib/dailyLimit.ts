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
  return false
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
export async function syncHardLimitStatus(_force = false): Promise<HardLimitState> {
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
 * Records today's solved question_id for daily goal tracking.
 * Under the new freemium policy, AI solutions in QuestionViewer / Daily Practice /
 * Adaptive Practice / Bookmarks are unlimited for all users (no 3-question cap).
 */
export function checkAndConsumeDailySolutionQuota(
  questionId: string,
  _hasPass: boolean
): {
  restricted: boolean
  isNewConsume: boolean
  usedCount: number
  justHitLimit: boolean
} {
  const unlockedQids = getStoredUnlockedQids()
  const storedCount = getStoredTodayAttempts()
  const alreadyIn = Boolean(questionId && unlockedQids.includes(questionId))
  const nextQids = alreadyIn || !questionId ? unlockedQids : [...unlockedQids, questionId]
  const nextCount = alreadyIn ? Math.max(storedCount, nextQids.length) : Math.max(storedCount + 1, nextQids.length)

  if (!alreadyIn && typeof window !== 'undefined') {
    writeStringArray(getSolvedQidsKey(), nextQids)
    localStorage.setItem(getTodayAttemptsKey(), String(nextCount))
    localStorage.setItem('questionsWeek', String((parseInt(localStorage.getItem('questionsWeek') || '0', 10) + 1)))
    localStorage.setItem('questionsMonth', String((parseInt(localStorage.getItem('questionsMonth') || '0', 10) + 1)))
    broadcastLimitUpdate(nextCount, nextQids)
  }

  return { restricted: false, isNewConsume: !alreadyIn, usedCount: nextCount, justHitLimit: false }
}

/**
 * Pure read check: always false now that AI solutions in QuestionViewer are unlimited.
 */
export function isDailySolutionRestricted(_hasPass: boolean | null, _questionId?: string): boolean {
  return false
}

/**
 * Hard-limit 3 Q/day cap is retired under the new 5-active-day trial + free tier model.
 */
export function isHardLimitReached(_hasPass: boolean | null, _questionId?: string): boolean {
  return false
}

/**
 * React hook that keeps daily used count synced across tabs/focus.
 */
export function useHardLimitStatus(_hasPass: boolean | null = null) {
  const [usedCount, setUsedCount] = React.useState<number>(() => getStoredTodayAttempts())
  const [unlockedQids, setUnlockedQids] = React.useState<string[]>(() => getStoredUnlockedQids())

  React.useEffect(() => {
    let mounted = true
    const unsubDaily = subscribeDailyLimitUpdates((cnt, qids) => {
      if (!mounted) return
      setUsedCount(cnt)
      setUnlockedQids(qids)
    })
    return () => {
      mounted = false
      unsubDaily()
    }
  }, [])

  return {
    hardLimitEnabled: false,
    dailyLimit: FREE_DAILY_SOLUTIONS_LIMIT,
    enabledAt: null,
    usedCount: Math.max(usedCount, unlockedQids.length),
    unlockedQids,
    isHardBlocked: false,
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
