import { supabase } from '@/public/src/utils/supabase'

export const FREE_DAILY_SOLUTIONS_LIMIT = 3

const DAILY_LIMIT_EVENT = 'rookieDailyLimitUpdated'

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

/**
 * Sync today's shared daily usage from Supabase (`attempts` and `user_activity`)
 * so the 3/day cap works across QuestionViewer, Daily Practice, Adaptive Practice,
 * Bookmarks, and Similar Questions even across reloads or devices.
 *
 * Only the first 3 distinct question_ids of the day (chronological) are treated
 * as unlocked so answering a 4th question elsewhere (e.g. Home preview card)
 * cannot unlock its solution in Practice/Viewer.
 */
export async function syncDailyLimitFromDB(userId: string): Promise<{ count: number; qids: string[] }> {
  const localQids = getStoredUnlockedQids()
  const localCount = getStoredTodayAttempts()
  if (!userId) return { count: localCount, qids: localQids }

  try {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const sinceISO = todayStart.toISOString()

    const [attemptsRes, activityRes] = await Promise.all([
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
    timeline.sort((a, b) => a.ts.localeCompare(b.ts))

    const dbDistinctQids: string[] = []
    const seen = new Set<string>()
    for (const item of timeline) {
      if (!seen.has(item.qid)) {
        seen.add(item.qid)
        dbDistinctQids.push(item.qid)
      }
    }

    // Merge local unlocked qids + earliest DB qids up to keeping chronological order
    const mergedUnlocked: string[] = []
    const mergedSet = new Set<string>()
    for (const qid of [...localQids, ...dbDistinctQids]) {
      if (!mergedSet.has(qid)) {
        mergedSet.add(qid)
        mergedUnlocked.push(qid)
      }
    }

    // Cap unlocked list to the first FREE_DAILY_SOLUTIONS_LIMIT if DB had extra non-solution attempts (e.g. Home card)
    const cappedUnlocked =
      localQids.length > 0
        ? Array.from(new Set([...localQids, ...dbDistinctQids.slice(0, FREE_DAILY_SOLUTIONS_LIMIT)])).slice(0, Math.max(localQids.length, FREE_DAILY_SOLUTIONS_LIMIT))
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

  if (hasPass) {
    // Still bump today's solved counters for streak/daily goal tracking without restricting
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
  if (effectiveUsed >= FREE_DAILY_SOLUTIONS_LIMIT) {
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
    justHitLimit: nextCount === FREE_DAILY_SOLUTIONS_LIMIT,
  }
}

/**
 * Pure read check: whether a user is currently at or over the free daily limit.
 */
export function isDailySolutionRestricted(hasPass: boolean | null, questionId?: string): boolean {
  if (hasPass === true) return false
  const unlocked = getStoredUnlockedQids()
  if (questionId && unlocked.includes(questionId)) return false
  const effectiveUsed = Math.max(getStoredTodayAttempts(), unlocked.length)
  return effectiveUsed >= FREE_DAILY_SOLUTIONS_LIMIT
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
