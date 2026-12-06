'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { AlertCircle, LayoutGrid, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { EmptyState } from '@/components/rookie/ui'
import { supabase } from '../../../public/src/utils/supabase'
import { TestHeader }      from '../../../features/tests/TestHeader'
import { QuestionPanel }   from '../../../features/tests/QuestionPanel'
import { QuestionPalette } from '../../../features/tests/QuestionPalette'
import { SubmitDialog }    from '../../../features/tests/SubmitDialog'
import { useEngineStore }  from '../../../features/tests/useTestStore'
import type { TestQuestion, AnswerMap, TestAttemptRow } from '../../../features/tests/types'
import { track } from '../../../lib/analytics'
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate'
import { checkUserPaidDirectFromDB } from '../../../lib/rookiePass'
import {
  checkAndConsumeDailySolutionQuota,
  isHardLimitReached,
  syncDailyLimitFromDB,
  useHardLimitStatus,
} from '../../../lib/dailyLimit'
import RookiePassModal from '@/components/rookie/RookiePassModal'
import { HardLimitGateCard } from '@/components/rookie/HardLimitGateCard'
import 'katex/dist/katex.min.css'

// ─── Q_SELECT (no correct_option / solution — hidden until submit) ─────────────
const Q_SELECT = [
  'question_id','question_text',
  'option_a','option_b','option_c','option_d',
  'option_a_img','option_b_img','option_c_img','option_d_img',
  'question_img_url','subject','chapter','exam_shift',
].join(',')

// ─── Resolve which DB table to query ─────────────────────────────────────────
function resolveTable(config: Record<string, unknown> | null | undefined): string {
  if (config?.dbTable === 'jee_adv') return 'jee_adv'
  return 'jee_mains'
}

// ─── Autosave debounce (ms) ────────────────────────────────────────────────────
const AUTOSAVE_MS = 1500

export default function TestEnginePage() {
  const router  = useRouter()
  const params  = useParams()
  const attemptId = params.attemptId as string

  // ── Remote state ─────────────────────────────────────────────────────────────
  const [attempt,   setAttempt]   = useState<TestAttemptRow | null>(null)
  const [questions, setQuestions] = useState<TestQuestion[]>([])
  const [loading,   setLoading]   = useState(true)
  const [error,     setError]     = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [token, setToken]         = useState<string | null>(null)
  const [hasPass, setHasPass]     = useState<boolean | null>(null)
  const [showPassModal, setShowPassModal] = useState(false)
  const { hardLimitEnabled, isHardBlocked, refreshHardLimit } = useHardLimitStatus(hasPass)

  // ── Engine store ──────────────────────────────────────────────────────────────
  const {
    state, goTo, tickTime, markVisited, selectOpt, clearSel,
    toggleMark, togglePalette, openSubmit, closeSubmit, hydrate,
  } = useEngineStore()

  const { currentIndex, answers, paletteOpen, submitOpen } = state

  // ── Autosave ref ──────────────────────────────────────────────────────────────
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const answersRef    = useRef<AnswerMap>(answers)
  answersRef.current  = answers
  const testFeatureRef = useRef<'custom_test' | 'mock_test'>('custom_test')

  // ── Load attempt + questions ──────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const tok = session?.access_token ?? null
        setToken(tok)
        if (session?.user?.id) {
          void syncDailyLimitFromDB(session.user.id)
          void checkUserPaidDirectFromDB(session.user.id).then(setHasPass).catch(() => setHasPass(false))
        }

        const { data: att, error: attErr } = await supabase
          .from('test_attempts')
          .select('*')
          .eq('id', attemptId)
          .single()

        if (attErr || !att) { setError('Test not found.'); setLoading(false); return }

        // Already submitted → redirect to result
        if (att.status === 'submitted' || att.status === 'expired') {
          router.replace(`/tests/${attemptId}/result`); return
        }

        setAttempt(att as TestAttemptRow)
        const testFeature: 'custom_test' | 'mock_test' =
          (att.config as Record<string, unknown> | undefined)?.isPyq ? 'mock_test' : 'custom_test'
        testFeatureRef.current = testFeature

        // Mark as in_progress + set started_at (only on first open)
        const updates: Record<string, string> = { status: 'in_progress' }
        if (!att.started_at) {
          const now       = new Date().toISOString()
          const expiresAt = new Date(Date.now() + att.duration_seconds * 1000).toISOString()
          updates.started_at = now
          updates.expires_at = expiresAt
          // Track test started (first open only)
          track('test_started', {
            feature: testFeature,
            test_id: attemptId,
            metadata: { duration_seconds: att.duration_seconds },
          })
        }
        await supabase.from('test_attempts').update(updates).eq('id', attemptId)

        // Re-fetch with updated times
        const { data: fresh } = await supabase.from('test_attempts').select('*').eq('id', attemptId).single()
        if (fresh) setAttempt(fresh as TestAttemptRow)

        // Fetch questions (no correct_option)
        const qids: string[] = att.question_ids ?? []
        const dbTable = resolveTable(att.config as Record<string, unknown>)
        const { data: qRows } = await supabase
          .from(dbTable)
          .select(Q_SELECT)
          .in('question_id', qids)

        const qRowsSafe = (qRows ?? []) as unknown as Array<Record<string, unknown>>

        const ordered: TestQuestion[] = qids.map(qid => {
          const q = qRowsSafe.find(r => r.question_id === qid)
          if (!q) return null
          return {
            question_id:      q.question_id      as string,
            question_text:    (q.question_text    as string)       ?? '',
            option_a:         (q.option_a         as string | null) ?? null,
            option_b:         (q.option_b         as string | null) ?? null,
            option_c:         (q.option_c         as string | null) ?? null,
            option_d:         (q.option_d         as string | null) ?? null,
            option_a_img:     (q.option_a_img     as string | null) ?? null,
            option_b_img:     (q.option_b_img     as string | null) ?? null,
            option_c_img:     (q.option_c_img     as string | null) ?? null,
            option_d_img:     (q.option_d_img     as string | null) ?? null,
            question_img_url: (q.question_img_url as string | null) ?? null,
            subject:          (q.subject          as string | null) ?? null,
            chapter:          (q.chapter          as string | null) ?? null,
            exam_shift:       (q.exam_shift        as string | null) ?? null,
            is_numerical:     !q.option_a && !q.option_b && !q.option_c && !q.option_d,
          } as TestQuestion
        }).filter((q): q is TestQuestion => q !== null)

        setQuestions(ordered)

        // Hydrate saved answers from DB
        const { data: savedAnswers } = await supabase
          .from('test_answers')
          .select('question_id,selected_option,q_status,time_spent_seconds')
          .eq('attempt_id', attemptId)

        if (savedAnswers?.length) {
          const map: AnswerMap = {}
          for (const a of (savedAnswers as unknown as Array<Record<string, unknown>>)) {
            map[a.question_id as string] = {
              selected_option:    a.selected_option    as string | null,
              q_status:           (a.q_status as string) as import('../../../features/tests/types').QuestionStatus,
              time_spent_seconds: (a.time_spent_seconds as number) ?? 0,
            }
          }
          hydrate(map)
        }
      } catch {
        setError('Failed to load test.')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [attemptId, router, hydrate])

  // ── Autosave to Supabase ──────────────────────────────────────────────────────
  const autosave = useCallback(async (qid: string) => {
    const entry = answersRef.current[qid]
    if (!entry) return
    const { error: upsertErr } = await supabase.from('test_answers').upsert(
      {
        attempt_id:         attemptId,
        question_id:        qid,
        selected_option:    entry.selected_option,
        q_status:           entry.q_status,
        time_spent_seconds: entry.time_spent_seconds,
        updated_at:         new Date().toISOString(),
      },
      { onConflict: 'attempt_id,question_id' },
    )
    if (!upsertErr && (entry.q_status === 'answered' || entry.q_status === 'marked_answered') && entry.selected_option) {
      notifyAttemptRecorded()
    }
  }, [attemptId])

  const scheduleAutosave = useCallback((qid: string) => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current)
    autosaveTimer.current = setTimeout(() => autosave(qid), AUTOSAVE_MS)
  }, [autosave])

  // ── Navigation helpers ────────────────────────────────────────────────────────
  const currentQid = questions[currentIndex]?.question_id

  const handleGoto = useCallback((index: number) => {
    const targetQid = questions[index]?.question_id
    if (isHardLimitReached(hasPass, targetQid)) {
      track('hard_limit_blocked', { feature: testFeatureRef.current, test_id: attemptId, question_id: targetQid, metadata: { action: 'test_goto' } })
      setShowPassModal(true)
      return
    }
    if (currentQid) { tickTime(currentQid); autosave(currentQid) }
    goTo(index)
    if (questions[index]) markVisited(questions[index].question_id)
  }, [currentQid, tickTime, autosave, goTo, questions, markVisited, hasPass, attemptId])

  const handlePrev = useCallback(() => { if (currentIndex > 0) handleGoto(currentIndex - 1) }, [currentIndex, handleGoto])
  const handleNext = useCallback(() => { if (currentIndex < questions.length - 1) handleGoto(currentIndex + 1) }, [currentIndex, questions.length, handleGoto])

  // ── Answer actions ────────────────────────────────────────────────────────────
  const handleSelect = useCallback((option: string) => {
    if (!currentQid) return
    if (hardLimitEnabled && hasPass !== true) {
      if (isHardLimitReached(hasPass, currentQid)) {
        track('hard_limit_blocked', { feature: testFeatureRef.current, test_id: attemptId, question_id: currentQid, metadata: { action: 'test_answer' } })
        setShowPassModal(true)
        return
      }
      const quota = checkAndConsumeDailySolutionQuota(currentQid, false)
      if (quota.restricted) {
        track('hard_limit_blocked', { feature: testFeatureRef.current, test_id: attemptId, question_id: currentQid, metadata: { action: 'test_answer_quota' } })
        setShowPassModal(true)
        return
      }
    }
    selectOpt(currentQid, option)
    scheduleAutosave(currentQid)
    // Track per-question answer so custom_test appears in the breakdown alongside
    // practice / question_viewer / similar / recommendation
    const q = questions[currentIndex]
    if (q) {
      track('question_answered', {
        feature:     testFeatureRef.current,
        question_id: currentQid,
        test_id:     attemptId,
        subject:     q.subject   ?? undefined,
        chapter:     q.chapter   ?? undefined,
        metadata:    { option },
      })
    }
  }, [currentQid, selectOpt, scheduleAutosave, questions, currentIndex, attemptId, hardLimitEnabled, hasPass])

  const handleClear = useCallback(() => {
    if (!currentQid) return
    clearSel(currentQid)
    scheduleAutosave(currentQid)
  }, [currentQid, clearSel, scheduleAutosave])

  const handleMark = useCallback(() => {
    if (!currentQid) return
    toggleMark(currentQid)
    scheduleAutosave(currentQid)
  }, [currentQid, toggleMark, scheduleAutosave])

  // Mark current as visited on mount / index change
  useEffect(() => {
    if (currentQid) markVisited(currentQid)
  }, [currentIndex, currentQid, markVisited])

  // ── Keyboard shortcuts ────────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowLeft')  { handlePrev(); return }
      if (e.key === 'ArrowRight') { handleNext(); return }
      const optMap: Record<string, string> = { '1': 'a', '2': 'b', '3': 'c', '4': 'd', a: 'a', b: 'b', c: 'c', d: 'd' }
      if (optMap[e.key.toLowerCase()]) handleSelect(optMap[e.key.toLowerCase()])
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [handlePrev, handleNext, handleSelect])

  // ── Warn on tab close ─────────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
      track('test_abandoned', {
        feature: testFeatureRef.current,
        test_id: attemptId,
        metadata: { answered: Object.values(answersRef.current).filter(a => a.q_status === 'answered' || a.q_status === 'marked_answered').length },
      })
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [attemptId])

  // ── Submit ────────────────────────────────────────────────────────────────────
  const handleSubmitConfirm = useCallback(async () => {
    setSubmitting(true)
    // Flush time for current question
    if (currentQid) { tickTime(currentQid); await autosave(currentQid) }
    try {
      const res = await fetch('/api/tests/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ attemptId, answers: answersRef.current }),
      })
      if (!res.ok) throw new Error('Submit failed')
      notifyAttemptRecorded()
      // Track test completed
      track('test_completed', {
        feature: testFeatureRef.current,
        test_id: attemptId,
        metadata: {
          answered:   paletteStats.answered,
          total:      paletteStats.total,
        },
      })
      router.push(`/tests/${attemptId}/result`)
    } catch {
      setSubmitting(false)
      closeSubmit()
    }
  }, [attemptId, answers, token, currentQid, tickTime, autosave, router, closeSubmit])

  // ─── Computed palette stats ────────────────────────────────────────────────────
  const paletteStats = React.useMemo(() => {
    const answered = Object.values(answers).filter(a =>
      a.q_status === 'answered' || a.q_status === 'marked_answered'
    ).length
    return { answered, total: questions.length, unattempted: questions.length - answered }
  }, [answers, questions.length])

  const currentQ = questions[currentIndex]
  const currentEntry = answers[currentQ?.question_id]
  const currentStatus = currentEntry?.q_status ?? 'not_visited'
  const currentTestQHardBlocked = Boolean(currentQ && isHardLimitReached(hasPass, currentQ.question_id))

  useEffect(() => {
    if (!loading && currentTestQHardBlocked) {
      track('hard_limit_blocked', { feature: testFeatureRef.current, test_id: attemptId, question_id: currentQ?.question_id, metadata: { action: 'test_view' } })
      setShowPassModal(true)
    }
  }, [loading, currentTestQHardBlocked, attemptId, currentQ?.question_id])

  // ─── Loading / error states ───────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="grid min-h-svh place-items-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-6 animate-spin text-primary" />
          <p className="text-body-sm text-muted-foreground">Loading test…</p>
        </div>
      </div>
    )
  }

  if (error || !attempt || questions.length === 0) {
    return (
      <div className="grid min-h-svh place-items-center px-4">
        <div className="w-full max-w-md">
          <EmptyState
            icon={AlertCircle}
            title={error ?? 'No questions found.'}
            sub="Head back and open it again from Tests."
            action={<Button onClick={() => router.push('/tests')} className="h-10 rounded-control px-5">Back to Tests</Button>}
          />
        </div>
      </div>
    )
  }

  const expiresAt = attempt.expires_at ?? (
    attempt.started_at
      ? new Date(new Date(attempt.started_at).getTime() + attempt.duration_seconds * 1000).toISOString()
      : null
  )

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-muted">
      {/* Header */}
      <TestHeader
        title={attempt.title}
        expiresAt={expiresAt}
        durationSeconds={attempt.duration_seconds}
        onSubmit={openSubmit}
      />

      {/* Body — question + palette side by side on desktop */}
      <div className="mx-auto flex min-h-0 w-full max-w-content flex-1">

        {/* Question panel — manages its own internal scroll + fixed footer */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {currentTestQHardBlocked ? (
            <div className="mx-auto w-full max-w-2xl p-6 my-auto">
              <HardLimitGateCard
                featureName={testFeatureRef.current === 'mock_test' ? 'PYQ Mock Tests' : 'Custom Tests'}
                onUnlock={() => {
                  track('hard_limit_blocked', { feature: testFeatureRef.current, test_id: attemptId, question_id: currentQ?.question_id, metadata: { action: 'test_unlock_card' } })
                  setShowPassModal(true)
                }}
              />
            </div>
          ) : currentQ ? (
            <QuestionPanel
              question={currentQ}
              index={currentIndex}
              total={questions.length}
              entry={currentEntry}
              status={currentStatus}
              onSelect={handleSelect}
              onClear={handleClear}
              onMark={handleMark}
              onPrev={handlePrev}
              onNext={handleNext}
              footerSlot={
                <Button
                  variant="ghost"
                  onClick={togglePalette}
                  aria-label="Open question palette"
                  className="h-10 rounded-control px-3 tabular-nums lg:hidden"
                >
                  <LayoutGrid /> {paletteStats.answered}/{paletteStats.total}
                </Button>
              }
            />
          ) : null}
        </div>

        {/* Desktop palette — fills the body row height, scrolls internally */}
        <aside className="hidden w-[300px] shrink-0 py-6 pr-6 lg:flex">
          <div className="flex min-h-0 w-full flex-col overflow-hidden rounded-card bg-card ring-1 ring-black/[.05] dark:ring-white/[.06]">
            <QuestionPalette
              questions={questions}
              answers={answers}
              currentIndex={currentIndex}
              onGoto={handleGoto}
            />
          </div>
        </aside>
      </div>

      {/* Mobile palette bottom sheet */}
      <Sheet open={paletteOpen} onOpenChange={o => { if (o !== paletteOpen) togglePalette() }}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="h-[75vh] gap-0 rounded-t-[16px] border-0 bg-card p-0 lg:hidden"
        >
          <SheetTitle className="sr-only">Question palette</SheetTitle>
          <QuestionPalette
            questions={questions}
            answers={answers}
            currentIndex={currentIndex}
            onGoto={idx => { handleGoto(idx); togglePalette() }}
            onClose={togglePalette}
          />
        </SheetContent>
      </Sheet>

      {/* Submit dialog */}
      <SubmitDialog
        open={submitOpen}
        submitting={submitting}
        onConfirm={handleSubmitConfirm}
        onCancel={closeSubmit}
        stats={paletteStats}
      />

      <RookiePassModal
        isOpen={showPassModal}
        onClose={() => setShowPassModal(false)}
        feature={testFeatureRef.current}
        triggerSource={isHardBlocked ? 'hard_limit' : 'test_gate'}
        hardLimitBlocked={isHardBlocked}
        onSuccess={() => {
          setHasPass(true)
          void refreshHardLimit()
          setShowPassModal(false)
        }}
      />
    </div>
  )
}
