/**
 * lib/analytics.ts
 * ─────────────────
 * Fire-and-forget analytics event logger for Rookie.AI.
 *
 * Writes to public.analytics_events in Supabase.
 * All calls are non-blocking — a failure never breaks the UI.
 *
 * Usage:
 *   import { track } from '@/lib/analytics'
 *   track('question_answered', { question_id: q.question_id, feature: 'practice', subject: 'Physics' })
 */

import { supabase } from '../public/src/utils/supabase'

// ─── Types ────────────────────────────────────────────────────────────────────

export type EventName =
  | 'session_started'
  | 'session_ended'
  | 'website_visit'
  | 'page_leave'
  | 'rookie_pass_modal_viewed'
  | 'rookie_pass_modal_dismissed'
  | 'hard_limit_blocked'
  | 'checkout_opened'
  | 'question_opened'
  | 'question_attempted'
  | 'question_answered'
  | 'question_skipped'
  | 'question_correct'
  | 'question_incorrect'
  | 'solution_viewed'
  | 'solution_read'
  | 'similar_shown'
  | 'similar_attempted'
  | 'recommendation_shown'
  | 'recommendation_attempted'
  | 'test_created'
  | 'test_started'
  | 'test_completed'
  | 'test_abandoned'
  | 'daily_practice_started'
  | 'daily_practice_completed'
  | 'revision_started'
  | 'revision_completed'
  | 'revision_question_answered'
  | 'insights_page_viewed'
  | 'insights_cta_clicked'
  | 'insights_drill_started'
  | 'insights_filter_used'
  | 'insights_refreshed'
  | 'insights_question_answered'
  | 'compete_button_clicked'
  | 'compete_matchmaking_started'
  | 'compete_match_made'
  | 'compete_match_started'
  | 'compete_question_answered'
  | 'compete_match_completed'
  | 'compete_rematch_clicked'
  | 'pwa_install_clicked'
  | 'pwa_installed'
  | 'pwa_app_opened'
  | 'pwa_push_subscribed'
  | 'pwa_push_unsubscribed'
  | 'pwa_push_denied'
  | 'pwa_notification_clicked'
  // catch-all for future events
  | (string & Record<never, never>)

export type Feature =
  | 'practice'
  | 'question_viewer'
  | 'daily_practice'
  | 'custom_test'
  | 'mock_test'
  | 'recommendation'
  | 'similar'
  | 'home'
  | 'website'
  | 'landing'
  | 'compete'
  | 'revision'
  | 'insights'

export interface TrackPayload {
  question_id?:  string
  test_id?:      string
  feature?:      Feature | string
  subject?:      string
  chapter?:      string
  difficulty?:   number
  /** Milliseconds — e.g. time spent reading a solution */
  duration_ms?:  number
  metadata?:     Record<string, unknown>
}

// ─── Device Detection Helper ──────────────────────────────────────────────────
export function getDeviceType(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  if (/Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return 'mobile'
  }
  if (typeof window.innerWidth === 'number' && window.innerWidth <= 768) {
    return 'mobile'
  }
  return 'desktop'
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    )
  } catch {
    return false
  }
}

// ─── Session ID ───────────────────────────────────────────────────────────────
// One random ID per browser tab session, generated once and reused.

let _sessionId: string | null = null
function getSessionId(): string {
  if (_sessionId) return _sessionId
  try {
    const stored = sessionStorage.getItem('_rookie_session_id')
    if (stored) { _sessionId = stored; return stored }
    const id = crypto.randomUUID()
    sessionStorage.setItem('_rookie_session_id', id)
    _sessionId = id
    return id
  } catch {
    _sessionId = Math.random().toString(36).slice(2)
    return _sessionId
  }
}

// ─── User ID & Access Token cache ─────────────────────────────────────────────
let _userId: string | null = null
let _accessToken: string | null = null

async function getUserId(): Promise<string | null> {
  if (_userId) return _userId
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user?.id) {
      _userId = session.user.id
      _accessToken = session.access_token ?? null
      return _userId
    }
    const { data: { user } } = await supabase.auth.getUser()
    _userId = user?.id ?? null
    return _userId
  } catch {
    return null
  }
}

export function getCachedAuthInfo(): { userId: string | null; accessToken: string | null } {
  if (!_userId && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('@user')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed?.id) _userId = String(parsed.id)
      }
    } catch {}
  }
  return { userId: _userId, accessToken: _accessToken }
}

if (typeof window !== 'undefined') {
  supabase.auth.getSession().then(({ data: { session } }) => {
    if (session?.user?.id) {
      _userId = session.user.id
      _accessToken = session.access_token ?? null
    }
  }).catch(() => {})
}

// Invalidate cache on auth state changes
supabase.auth.onAuthStateChange((_, session) => {
  _userId = session?.user?.id ?? null
  _accessToken = session?.access_token ?? null
})

export function normalizePageGroup(rawPath: string, search = ''): string {
  const path = (rawPath || '/').split('?')[0] || '/'
  if (path === '/') return 'Landing (/)'
  if (path === '/home') return 'Home (/home)'
  if (path === '/explore') return 'Explore (/explore)'
  if (path === '/chapterpage') return 'Chapters (/chapterpage)'
  if (path.startsWith('/QuestionViewer')) {
    return search.includes('mode=daily')
      ? 'Daily Practice (/QuestionViewer?mode=daily)'
      : 'Question Viewer (/QuestionViewer)'
  }
  if (path.startsWith('/practice')) return 'Recommendation / Practice (/practice)'
  if (path === '/tests') return 'Tests Hub (/tests)'
  if (path.startsWith('/tests/') && path.endsWith('/result')) return 'Test Result (/tests/[id]/result)'
  if (path.startsWith('/tests/')) return 'Test Engine (/tests/[id])'
  if (path.startsWith('/compete')) return 'Compete 1v1 (/compete)'
  if (path.startsWith('/bookmark')) return 'Bookmarks (/bookmark)'
  if (path.startsWith('/insights/practice')) return 'Insights Practice (/insights/practice)'
  if (path.startsWith('/insights')) return 'Insights (/insights)'
  if (path.startsWith('/leaderboard')) return 'Leaderboard (/leaderboard)'
  if (path.startsWith('/profile')) return 'Profile (/profile)'
  if (path.startsWith('/design-system')) return 'Design System (/design-system)'
  return path
}

export interface BeaconEventInput {
  event_name: EventName
  feature?: Feature | string | null
  question_id?: string | null
  test_id?: string | null
  duration_ms?: number | null
  metadata?: Record<string, unknown>
}

export function sendAnalyticsBeacon(events: BeaconEventInput[]): void {
  if (typeof window === 'undefined' || events.length === 0) return
  try {
    const { userId, accessToken } = getCachedAuthInfo()
    const sessionId = getSessionId()
    const device = getDeviceType()
    const isPwa = isPwaStandalone()

    const payload = JSON.stringify({
      access_token: accessToken,
      events: events.map((e) => ({
        event_name: e.event_name,
        session_id: sessionId,
        student_id: userId,
        feature: e.feature ?? null,
        question_id: e.question_id ?? null,
        test_id: e.test_id ?? null,
        duration_ms: e.duration_ms ?? null,
        metadata: {
          device,
          is_pwa: isPwa,
          display_mode: isPwa ? 'standalone' : 'browser',
          ...(e.metadata ?? {}),
        },
      })),
    })

    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' })
      const queued = navigator.sendBeacon('/api/analytics/beacon', blob)
      if (queued) return
    }

    void fetch('/api/analytics/beacon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {})
  } catch {
    // swallow
  }
}

// ─── Main track function ──────────────────────────────────────────────────────

export async function track(event: EventName, payload: TrackPayload = {}): Promise<void> {
  // Completely non-blocking — wrap everything and swallow errors
  try {
    const userId    = await getUserId()
    const sessionId = getSessionId()
    const device    = getDeviceType()
    const isPwa     = isPwaStandalone()

    const { question_id, test_id, feature, subject, chapter, difficulty, duration_ms, metadata } = payload

    const enrichedMetadata = {
      device,
      is_pwa: isPwa,
      display_mode: isPwa ? 'standalone' : 'browser',
      ...(metadata ?? {}),
    }

    await supabase.from('analytics_events').insert({
      student_id:  userId,
      session_id:  sessionId,
      event_name:  event,
      question_id: question_id ?? null,
      test_id:     test_id     ?? null,
      feature:     feature     ?? null,
      subject:     subject     ?? null,
      chapter:     chapter     ?? null,
      difficulty:  difficulty  ?? null,
      duration_ms: duration_ms ?? null,
      metadata:    enrichedMetadata,
    })
  } catch {
    // Silently swallow — analytics must never break the product
  }
}

/**
 * Tracks a website page visit / view across any route in the application.
 * Ensures users who don't enter the question viewer are also captured.
 */
export async function trackPageView(path?: string, feature = 'website'): Promise<void> {
  if (typeof window === 'undefined') return
  const currentPath = path || window.location.pathname || '/'
  const search = window.location.search || ''
  const pageGroup = normalizePageGroup(currentPath, search)
  const device = getDeviceType()
  await track('website_visit', {
    feature,
    metadata: {
      path: currentPath,
      page_group: pageGroup,
      search: search || null,
      device,
      referrer: document.referrer || null,
      screen_width: window.innerWidth,
      screen_height: window.innerHeight,
    },
  })
}

// ─── Solution read timer ──────────────────────────────────────────────────────
// Usage:
//   const timer = startSolutionTimer()
//   // when user navigates away / closes solution:
//   timer.stop({ question_id, feature, subject, chapter })

export function startSolutionTimer() {
  const openedAt = Date.now()
  return {
    stop(payload: Omit<TrackPayload, 'duration_ms'> = {}) {
      const duration_ms = Date.now() - openedAt
      // Only log if they spent at least 1 second (filters accidental opens)
      if (duration_ms >= 1000) {
        track('solution_read', { ...payload, duration_ms })
      }
    },
  }
}

// ─── Session lifecycle helpers ────────────────────────────────────────────────

/** Call once when the app mounts. */
export function trackSessionStart(feature?: Feature | string): void {
  track('session_started', { feature })
}

/** Wire to beforeunload or component unmount. */
export function trackSessionEnd(feature?: Feature | string): void {
  sendAnalyticsBeacon([{ event_name: 'session_ended', feature: feature ?? null }])
}
