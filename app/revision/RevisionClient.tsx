'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowRight, Bookmark, BookmarkCheck, BrainCircuit, Check, ChevronLeft,
  CircleCheck, CircleX, Lock, RotateCcw, Smile, Sparkles, Target, Timer, X, ZoomIn,
} from 'lucide-react';
import 'katex/dist/katex.min.css';
import { supabase } from '@/public/src/utils/supabase';
import { renderContent } from '@/app/components/renderContent';
import { updateStreak } from '@/public/src/utils/streakUtils';
import { AI_BUDDIES, type Question } from '@/app/QuestionViewer/QuestionViewerClient';
import { track, startSolutionTimer, trackSessionStart, trackSessionEnd } from '@/lib/analytics';
import { getOrGenerateBuddySolution } from '@/lib/buddySolutions';
import { checkAndConsumeDailySolutionQuota } from '@/lib/dailyLimit';
import { recordTrialActiveDay, bustTierCache } from '@/lib/userTier';
import { bustPassCache } from '@/lib/rookiePass';
import { competeAudio } from '@/lib/competeAudio';
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Bar, Card, EmptyState, ListRow, Meta, OmrOption, Skeleton, Tag,
} from '@/components/rookie/ui';
import { useIsDark } from '@/components/rookie/theme';
import { useConfetti } from '@/components/rookie/stage';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { BuddySelectorModal, ImageModal, Spinner } from '@/app/practice/_parts';
import type { RevisionPlanResponse, RevisionQuestionItem } from '@/lib/spacedRepetition';

const API_BASE = 'https://rookie-backend.vercel.app';
const BOOKMARKS_KEY = 'bookmarkedQuestions';
const DEFAULT_BUDDY = '4';

const normalizeOpt = (v: string | null | undefined) =>
  v?.replace(/option_?/gi, '').replace(/[^a-dA-D]/g, '').slice(0, 1).toLowerCase() ?? '';

function getTagTone(tag: string): 'wrong' | 'warning' | 'blue' | 'neutral' | 'right' {
  const lower = tag.toLowerCase();
  if (lower.includes('wrong')) return 'wrong';
  if (lower.includes('slow') || lower.includes('24h') || lower.includes('72h') || lower.includes('immediate')) return 'warning';
  if (lower.includes('similar') || lower.includes('compete')) return 'blue';
  if (lower.includes('forgetting')) return 'neutral';
  return 'neutral';
}

export default function RevisionClient() {
  const isDark = useIsDark();
  const router = useRouter();
  const sp = useSearchParams();
  const chapterFilter = sp.get('chapter') || '';
  const { canvas: confettiCanvas, burst } = useConfetti();

  const [plan, setPlan] = useState<RevisionPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);

  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [integerAnswer, setIntegerAnswer] = useState('');
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [motivation, setMotivation] = useState('');
  const [motivationLoading, setMotivationLoading] = useState(false);
  const [solution, setSolution] = useState('');
  const [solutionLoading, setSolutionLoading] = useState(false);
  const [solutionRequested, setSolutionRequested] = useState(false);

  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [totalTimeSec, setTotalTimeSec] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [buddyId, setBuddyId] = useState<string>(DEFAULT_BUDDY);
  const [showBuddyModal, setShowBuddyModal] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [modalImageUrl, setModalImageUrl] = useState<string | null>(null);
  const [showPassModal, setShowPassModal] = useState(false);

  const userIdRef = useRef<string | null>(null);
  const questionStartRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());
  const solutionRef = useRef<HTMLDivElement | null>(null);
  const hasTrackedStartRef = useRef(false);

  const buddy = AI_BUDDIES[buddyId] || AI_BUDDIES[DEFAULT_BUDDY];
  const questions: RevisionQuestionItem[] = plan?.questions ?? [];
  const currentQ = questions[currentIdx] ?? null;

  useEffect(() => {
    try {
      const savedBuddy = localStorage.getItem('selectedBuddyId');
      if (savedBuddy && AI_BUDDIES[savedBuddy]) setBuddyId(savedBuddy);
      const bmRaw = localStorage.getItem(BOOKMARKS_KEY);
      if (bmRaw) {
        const arr = JSON.parse(bmRaw) as Array<{ question_id: string }>;
        setBookmarkedIds(new Set(arr.map((b) => b.question_id)));
      }
    } catch {}
  }, []);

  const fetchPlan = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.replace('/login');
        return;
      }
      userIdRef.current = session.user.id;
      const qs = chapterFilter ? `?chapter=${encodeURIComponent(chapterFilter)}` : '';
      const res = await fetch(`/api/revision/plan${qs}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as RevisionPlanResponse;
        setPlan(data);
        setCurrentIdx(0);
        setSessionDone(false);
        questionStartRef.current = Date.now();
        setElapsedSec(0);
        if (!hasTrackedStartRef.current && !data.locked && data.questions.length > 0) {
          hasTrackedStartRef.current = true;
          sessionStartRef.current = Date.now();
          trackSessionStart('revision');
          track('revision_started', {
            feature: 'revision',
            chapter: chapterFilter || undefined,
            metadata: {
              question_count: data.questions.length,
              fading_chapters: data.summary.fadingChaptersCount,
              due_count: data.summary.dueQuestionsCount,
            },
          });
        }
      }
    } catch (err) {
      console.error('[revision] failed to fetch plan:', err);
      toast.error('Could not load revision queue.');
    } finally {
      setLoading(false);
    }
  }, [chapterFilter, router]);

  useEffect(() => {
    void fetchPlan();
  }, [fetchPlan]);

  useEffect(() => {
    return () => {
      if (hasTrackedStartRef.current) {
        trackSessionEnd('revision');
      }
    };
  }, []);

  // Live per-question timer
  useEffect(() => {
    if (!currentQ || selectedOption !== null || sessionDone || plan?.locked) return;
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - questionStartRef.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [currentQ, selectedOption, sessionDone, plan?.locked]);

  const resetQuestionState = () => {
    setSelectedOption(null);
    setIntegerAnswer('');
    setIsCorrect(null);
    setMotivation('');
    setMotivationLoading(false);
    setSolution('');
    setSolutionLoading(false);
    setSolutionRequested(false);
    questionStartRef.current = Date.now();
    setElapsedSec(0);
  };

  const isIntegerQuestion = (q: RevisionQuestionItem) =>
    !q.option_a && !q.option_b && !q.option_c && !q.option_d &&
    !q.option_a_img && !q.option_b_img && !q.option_c_img && !q.option_d_img;

  const submitAnswer = async (choice: string, correct: boolean) => {
    if (!currentQ) return;
    const timeSec = Math.max(1, Math.round((Date.now() - questionStartRef.current) / 1000));
    setSelectedOption(choice);
    setIsCorrect(correct);
    setAnsweredCount((c) => c + 1);
    setTotalTimeSec((t) => t + timeSec);

    if (correct) {
      setCorrectCount((c) => c + 1);
      competeAudio.playCorrect();
      burst();
      toast.success('Locked in! Concept reinforced.');
    } else {
      competeAudio.playWrong();
      toast.error('Review the solution — it stays fresh next check.');
    }

    checkAndConsumeDailySolutionQuota(currentQ.question_id, true);
    void recordTrialActiveDay();
    void updateStreak();

    const uid = userIdRef.current;
    if (uid) {
      supabase
        .from('attempts')
        .insert({
          student_id: uid,
          question_id: currentQ.question_id,
          correct,
          time_taken_sec: timeSec,
        })
        .then(() => {
          notifyAttemptRecorded();
        });
    }

    const commonMeta = {
      correct,
      time_sec: timeSec,
      source_feature: currentQ.sourceFeature,
      source_question_id: currentQ.sourceQuestionId,
      recall_stage: currentQ.recallStage,
      is_vector_matched_similar: currentQ.isVectorMatchedSimilar,
      tags: currentQ.tags,
    };

    track('revision_question_answered', {
      feature: 'revision',
      question_id: currentQ.question_id,
      subject: currentQ.subject ?? undefined,
      chapter: currentQ.chapter ?? undefined,
      duration_ms: timeSec * 1000,
      metadata: commonMeta,
    });
    track('question_answered', {
      feature: 'revision',
      question_id: currentQ.question_id,
      subject: currentQ.subject ?? undefined,
      chapter: currentQ.chapter ?? undefined,
      duration_ms: timeSec * 1000,
      metadata: commonMeta,
    });

    setMotivationLoading(true);
    setSolutionLoading(true);
    setSolutionRequested(true);
    const stopSolTimer = startSolutionTimer();

    // Fetch buddy motivation
    try {
      const msg = correct
        ? `You are ${buddy.name}. Praise a JEE student in 1 energetic Hinglish sentence for getting a spaced-repetition revision question right.`
        : `You are ${buddy.name}. Encourage a JEE student in 1 calm Hinglish sentence after missing a revision question.`;
      const res = await axios.post(`${API_BASE}/motivation`, { message: msg });
      setMotivation(
        res.data.choices?.[0]?.message?.content ??
        (correct ? 'Memory locked! Solid recall!' : 'Good catch in revision — better here than in the exam!'),
      );
    } catch {
      setMotivation(correct ? 'Memory locked! Solid recall!' : 'Good catch in revision — learn it now!');
    } finally {
      setMotivationLoading(false);
    }

    // Fetch AI solution
    try {
      const { solution: solText } = await getOrGenerateBuddySolution({
        question: currentQ as unknown as Question,
        buddyId,
        buddy,
        confirmedAnswer: currentQ.correct_option,
      });
      setSolution(solText || currentQ.solution || '');
      stopSolTimer.stop({
        feature: 'revision',
        question_id: currentQ.question_id,
        subject: currentQ.subject ?? undefined,
        chapter: currentQ.chapter ?? undefined,
      });
    } catch {
      setSolution(currentQ.solution || '');
    } finally {
      setSolutionLoading(false);
    }

    setTimeout(() => solutionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
  };

  const handleOptionSelect = async (optKey: string) => {
    if (!currentQ || selectedOption !== null) return;
    const isRight = normalizeOpt(optKey) === normalizeOpt(currentQ.correct_option);
    await submitAnswer(optKey, isRight);
  };

  const handleIntegerSubmit = async () => {
    if (!currentQ || selectedOption !== null || !integerAnswer.trim()) return;
    const u = parseFloat(integerAnswer.trim());
    const c = parseFloat(currentQ.correct_option || '');
    const isRight =
      !Number.isNaN(u) && !Number.isNaN(c)
        ? u === c
        : integerAnswer.trim() === (currentQ.correct_option || '').trim();
    await submitAnswer('INTEGER', isRight);
  };

  const handleNext = () => {
    if (currentIdx + 1 >= questions.length) {
      setSessionDone(true);
      track('revision_completed', {
        feature: 'revision',
        chapter: chapterFilter || undefined,
        duration_ms: totalTimeSec * 1000,
        metadata: {
          answered: answeredCount,
          correct: correctCount,
          accuracy_pct: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0,
        },
      });
      return;
    }
    setCurrentIdx((i) => i + 1);
    resetQuestionState();
  };

  const toggleBookmark = () => {
    if (!currentQ) return;
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      const arr = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
      const exists = bookmarkedIds.has(currentQ.question_id);
      const next = exists
        ? arr.filter((b) => b.question_id !== currentQ.question_id)
        : [
            ...arr,
            {
              ...currentQ,
              subjectName: currentQ.subject || 'Revision',
              chapterTitle: currentQ.chapter || 'Revision',
            },
          ];
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      setBookmarkedIds(new Set(next.map((b) => String(b.question_id))));
      toast.info(exists ? 'Bookmark removed' : 'Bookmarked for later');
    } catch {}
  };

  const handleBuddySelect = (id: string) => {
    setBuddyId(id);
    try { localStorage.setItem('selectedBuddyId', id); } catch {}
    setShowBuddyModal(false);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-focus px-4 py-10">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="mt-6 h-80 w-full" />
      </div>
    );
  }

  // Day-5 Lock Teaser if trial ended & user is on Free tier
  if (plan?.locked) {
    const fadingCount = plan.summary.fadingChaptersCount;
    const dueCount = plan.summary.dueQuestionsCount;
    return (
      <div className="mx-auto max-w-focus px-4 py-8 sm:py-12">
        <Button variant="ghost" className="-ml-2 h-9 rounded-control px-2.5 text-muted-foreground" onClick={() => router.push('/home')}>
          <ChevronLeft className="size-4" /> Home
        </Button>

        <Card className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="warning">Rookie Pass Required</Tag>
            <Tag tone="wrong">{dueCount} recall questions due</Tag>
          </div>

          <h1 className="mt-4 text-title font-semibold tracking-[-0.02em] text-foreground">
            {fadingCount > 0
              ? `${fadingCount} ${fadingCount === 1 ? 'chapter is' : 'chapters are'} fading — ${dueCount} recall questions due`
              : `${dueCount} spaced-repetition recall questions waiting`}
          </h1>
          <Meta className="mt-1.5 block">
            Your 5 active trial days are complete. Unlock Rookie Pass to practice your 24h & 72h spaced-repetition queue with vector-matched similar questions.
          </Meta>

          <div className="mt-6 flex flex-col gap-2">
            {plan.chapters.slice(0, 5).map((ch) => (
              <ListRow key={ch.chapter} className="justify-between px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-body-sm font-semibold text-foreground">{ch.chapter}</span>
                    <Tag tone={ch.status === 'critical' ? 'wrong' : ch.status === 'fading' ? 'warning' : 'right'}>
                      {ch.retentionPct}%
                    </Tag>
                  </div>
                  <Meta className="mt-0.5 block">{ch.dropLabel}</Meta>
                </div>
                <div className="flex items-center gap-3 sm:w-40">
                  <Bar value={ch.retentionPct} tone={ch.status === 'critical' ? 'danger' : 'warning'} className="flex-1" />
                  <Lock className="size-4 shrink-0 text-muted-foreground" />
                </div>
              </ListRow>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button className="h-11 rounded-control px-6" onClick={() => setShowPassModal(true)}>
              <Lock className="size-4" /> Unlock Smart Revision
            </Button>
            <Button variant="ghost" className="h-11 rounded-control px-4" onClick={() => router.push('/home')}>
              Back to Home
            </Button>
          </div>
        </Card>

        <RookiePassModal
          isOpen={showPassModal}
          onClose={() => setShowPassModal(false)}
          feature="revision"
          triggerSource="revision_page_gate"
          title="Unlock Smart Revision & Recall Queue"
          description={`Lock in fading chapters with ${dueCount} targeted recall questions.`}
          onSuccess={() => {
            bustPassCache();
            bustTierCache();
            setShowPassModal(false);
            void fetchPlan();
          }}
        />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="mx-auto max-w-focus px-4 py-10">
        <Button variant="ghost" className="-ml-2 h-9 rounded-control px-2.5 text-muted-foreground" onClick={() => router.push('/home')}>
          <ChevronLeft className="size-4" /> Home
        </Button>
        <div className="mt-8">
          <EmptyState
            icon={BrainCircuit}
            title="Nothing overdue right now"
            sub="Solve a few questions in Chapter PYQs, Mock Tests, or Compete — any misses or slow solves will appear here for 24h & 72h recall."
            action={
              <Button className="h-10 rounded-control px-5" onClick={() => router.push('/explore')}>
                Go to Practice <ArrowRight className="size-4" />
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (sessionDone) {
    const acc = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    return (
      <div className="mx-auto max-w-focus px-4 py-10">
        <canvas ref={confettiCanvas} className="pointer-events-none fixed inset-0 z-50 size-full" aria-hidden />
        <Card className="p-6 sm:p-8 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-success-surface text-success">
            <Sparkles className="size-7" />
          </div>
          <h1 className="mt-4 text-title font-semibold tracking-[-0.02em] text-foreground">
            Revision round complete
          </h1>
          <Meta className="mt-1 block">
            Your forgetting curve has been updated across the chapters you reinforced.
          </Meta>

          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-control bg-muted p-3">
              <p className="text-caption text-muted-foreground">Solved</p>
              <p className="mt-1 text-heading font-semibold tabular-nums text-foreground">{answeredCount}</p>
            </div>
            <div className="rounded-control bg-muted p-3">
              <p className="text-caption text-muted-foreground">Accuracy</p>
              <p className="mt-1 text-heading font-semibold tabular-nums text-foreground">{acc}%</p>
            </div>
            <div className="rounded-control bg-muted p-3">
              <p className="text-caption text-muted-foreground">Total Time</p>
              <p className="mt-1 text-heading font-semibold tabular-nums text-foreground">{totalTimeSec}s</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button className="h-10 rounded-control px-5" onClick={() => { resetQuestionState(); void fetchPlan(); }}>
              <RotateCcw className="size-4" /> Next revision batch
            </Button>
            <Button variant="secondary" className="h-10 rounded-control px-5" onClick={() => router.push('/home')}>
              Back to Home
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const pct = Math.round(((currentIdx + 1) / questions.length) * 100);
  const integerMode = currentQ ? isIntegerQuestion(currentQ) : false;
  const corrLetter = normalizeOpt(currentQ?.correct_option);
  const isBookmarked = currentQ ? bookmarkedIds.has(currentQ.question_id) : false;

  const opts = currentQ
    ? (['a', 'b', 'c', 'd'] as const)
        .map((k) => ({
          key: k,
          text: currentQ[`option_${k}`] as string | null,
          img: currentQ[`option_${k}_img`] as string | null,
        }))
        .filter((o) => o.text || o.img)
    : [];

  return (
    <div className="mx-auto max-w-focus px-4 pb-24 pt-6 sm:pt-8">
      <canvas ref={confettiCanvas} className="pointer-events-none fixed inset-0 z-50 size-full" aria-hidden />

      {/* Top focus bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="-ml-2 h-9 rounded-control px-2.5 text-muted-foreground" onClick={() => router.push('/home')}>
            <ChevronLeft className="size-4" /> Home
          </Button>
          <Tag tone="blue" className="gap-1">
            <BrainCircuit className="size-3.5" />
            {chapterFilter ? chapterFilter : 'Smart Revision'}
          </Tag>
        </div>

        <div className="flex items-center gap-2">
          <Tag tone="neutral" className="gap-1 tabular-nums">
            <Timer className="size-3.5" /> {elapsedSec}s
          </Tag>
          <Tag tone="neutral" className="gap-1 tabular-nums">
            <Target className="size-3.5" /> {currentIdx + 1}/{questions.length}
          </Tag>
          <Button variant="ghost" size="sm" className="h-8 rounded-control px-2.5 gap-1.5" onClick={() => setShowBuddyModal(true)}>
            <Smile className="size-4 text-primary" />
            <span className="hidden sm:inline">{buddy.name}</span>
          </Button>
        </div>
      </div>

      <Bar value={pct} className="mt-4" />

      {currentQ && (
        <Card className="mt-6 md:p-8">
          {/* Provenance & forgetting-curve tags */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {currentQ.tags.map((t) => (
                <Tag key={t} tone={getTagTone(t)}>
                  {t}
                </Tag>
              ))}
              {currentQ.chapter && <Tag tone="neutral">{currentQ.chapter}</Tag>}
              {currentQ.exam_shift && (
                <Tag tone="neutral">{currentQ.exam_shift.split('_').join(' ')}</Tag>
              )}
            </div>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleBookmark}
              className="shrink-0 rounded-control"
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark'}
            >
              {isBookmarked ? <BookmarkCheck className="size-4 text-primary" /> : <Bookmark className="size-4 text-muted-foreground" />}
            </Button>
          </div>

          <Meta className="mt-2 block">{currentQ.reasonLabel}</Meta>

          {/* Question body */}
          <div className="mt-4 text-title font-medium leading-relaxed text-foreground">
            {renderContent(currentQ.question_text, isDark)}
          </div>

          {currentQ.question_img_url && (
            <button
              type="button"
              onClick={() => setModalImageUrl(currentQ.question_img_url ?? null)}
              className="group relative mt-4 inline-flex max-h-60 items-center justify-center overflow-hidden rounded-control bg-muted p-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={currentQ.question_img_url} alt="Question diagram" className="max-h-52 max-w-full object-contain" />
              <span className="absolute right-2 top-2 rounded-control bg-card/85 p-1.5 opacity-0 transition group-hover:opacity-100">
                <ZoomIn className="size-4 text-foreground" />
              </span>
            </button>
          )}

          {/* Options or Integer input */}
          {integerMode ? (
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Input
                type="text"
                value={integerAnswer}
                onChange={(e) => setIntegerAnswer(e.target.value)}
                disabled={selectedOption !== null}
                placeholder="Enter numerical value…"
                className="h-11 max-w-xs rounded-control"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleIntegerSubmit();
                }}
              />
              <Button
                className="h-11 rounded-control px-5"
                disabled={selectedOption !== null || !integerAnswer.trim()}
                onClick={() => void handleIntegerSubmit()}
              >
                Check answer
              </Button>
            </div>
          ) : (
            <div className="mt-6 grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Options">
              {opts.map((opt) => {
                const answered = selectedOption !== null;
                const isSel = selectedOption === opt.key;
                const isCorrOpt = opt.key === corrLetter;
                const state = !answered ? 'idle' : isCorrOpt ? 'right' : isSel ? 'wrong' : 'idle';
                return (
                  <OmrOption
                    key={opt.key}
                    disabled={answered}
                    state={state}
                    onClick={() => void handleOptionSelect(opt.key)}
                    letter={
                      state === 'right' ? (
                        <Check className="size-3" strokeWidth={3} />
                      ) : state === 'wrong' ? (
                        <X className="size-3" strokeWidth={3} />
                      ) : (
                        opt.key.toUpperCase()
                      )
                    }
                  >
                    {opt.img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={opt.img} alt={`Option ${opt.key}`} className="max-h-20 rounded-control" />
                    ) : (
                      <span className="text-body-sm leading-relaxed">{renderContent(opt.text, isDark)}</span>
                    )}
                  </OmrOption>
                );
              })}
            </div>
          )}

          {/* Verdict & AI Solution */}
          <AnimatePresence>
            {isCorrect !== null && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-6 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-body font-semibold text-foreground">
                    {isCorrect ? (
                      <>
                        <CircleCheck className="size-5 text-success" /> Recall verified!
                      </>
                    ) : (
                      <>
                        <CircleX className="size-5 text-danger" /> Correct answer: {(currentQ.correct_option || '').toUpperCase()}
                      </>
                    )}
                  </span>

                  <Button className="h-10 rounded-control px-5" onClick={handleNext}>
                    {currentIdx + 1 >= questions.length ? 'Finish revision' : 'Next question'}
                    <ArrowRight className="size-4" />
                  </Button>
                </div>

                {/* Motivation */}
                {motivationLoading ? (
                  <div className="flex items-center gap-3 rounded-control bg-muted px-4 py-3">
                    <Spinner />
                    <span className="text-body-sm text-muted-foreground">Checking in…</span>
                  </div>
                ) : motivation ? (
                  <div className="flex items-start gap-2.5 rounded-control bg-secondary px-4 py-3 text-secondary-foreground">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={buddy.image} alt={buddy.name} className="mt-0.5 size-5 shrink-0 rounded-full object-cover" />
                    <p className="text-body-sm font-medium leading-relaxed">{motivation}</p>
                  </div>
                ) : null}

                {/* Solution */}
                {solutionRequested && (
                  <div ref={solutionRef} className="rounded-control bg-muted p-4 sm:p-5">
                    <div className="mb-3 flex items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={buddy.image} alt={buddy.name} className="size-8 rounded-full object-cover" />
                      <div>
                        <p className="text-body-sm font-semibold text-foreground">Solution</p>
                        <p className="text-caption text-muted-foreground">Explained by {buddy.name}</p>
                      </div>
                    </div>
                    {solutionLoading ? (
                      <div className="flex items-center gap-3 py-4">
                        <Spinner />
                        <span className="text-body-sm text-muted-foreground">Generating solution…</span>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap text-body-sm leading-relaxed text-foreground/90">
                        {renderContent(solution, isDark)}
                      </div>
                    )}
                    {currentQ.solution_image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={currentQ.solution_image_url} alt="Solution diagram" className="mt-4 max-h-60 rounded-control object-contain" />
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      )}

      <BuddySelectorModal
        open={showBuddyModal}
        currentId={buddyId}
        onSelect={handleBuddySelect}
        onClose={() => setShowBuddyModal(false)}
      />
      <ImageModal src={modalImageUrl} onClose={() => setModalImageUrl(null)} />
    </div>
  );
}
