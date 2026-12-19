'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Clock,
  Coins,
  Layers,
  Loader2,
  Lock,
  Target,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import 'katex/dist/katex.min.css';
import { supabase } from '@/public/src/utils/supabase';
import { renderContent } from '@/app/components/renderContent';
import { updateStreak } from '@/public/src/utils/streakUtils';
import { updateAbilityVector } from '@/lib/recommendation';
import { autoBookmarkWrong } from '@/lib/adaptivePractice';
import { track } from '@/lib/analytics';
import { competeAudio } from '@/lib/competeAudio';
import { bustPassCache } from '@/lib/rookiePass';
import { bustTierCache, recordTrialActiveDay, useUserTier } from '@/lib/userTier';
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate';
import { getOrGenerateBuddySolution } from '@/lib/buddySolutions';
import { AI_BUDDIES, type Question } from '@/app/QuestionViewer/QuestionViewerClient';
import { shortTopicLabel } from '@/lib/jeeSyllabus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, EmptyState, Meta, OmrOption, Skeleton, Tag } from '@/components/rookie/ui';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { useIsDark } from '@/components/rookie/theme';
import { cn } from '@/lib/utils';

const optLetter = (v: string | null | undefined) =>
  (v ?? '').replace(/option_?/gi, '').replace(/[^a-dA-D]/g, '').slice(0, 1).toLowerCase();

export default function InsightsPracticeClient() {
  const isDark = useIsDark();
  const router = useRouter();
  const sp = useSearchParams();

  const chapter = sp.get('chapter') || '';
  const subject = sp.get('subject') || '';
  const topic = sp.get('topic') || '';
  const topicId = sp.get('topicId') || '';
  const qids = sp.get('qids') || '';

  const { hasFullAccess, loaded: tierLoaded, refresh: refreshTier } = useUserTier();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);
  const [idx, setIdx] = useState(0);

  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [integerAnswer, setIntegerAnswer] = useState('');
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [answerTimeSec, setAnswerTimeSec] = useState<number>(0);

  const [solution, setSolution] = useState('');
  const [solutionLoading, setSolutionLoading] = useState(false);

  const [timer, setTimer] = useState(0);
  const [coins, setCoins] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [done, setDone] = useState(false);

  const qStartRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const buddyId = (() => {
    try {
      const s = typeof window !== 'undefined' ? localStorage.getItem('selectedBuddy') : null;
      return s && AI_BUDDIES[s] ? s : '4';
    } catch {
      return '4';
    }
  })();
  const buddy = AI_BUDDIES[buddyId] ?? AI_BUDDIES['4'];

  const loadQuestions = useCallback(async () => {
    if (!tierLoaded) return;
    if (!hasFullAccess) {
      setLocked(true);
      setLoading(false);
      return;
    }

    setLocked(false);
    setLoading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.replace('/');
        return;
      }

      const qs = new URLSearchParams();
      if (chapter) qs.set('chapter', chapter);
      if (subject) qs.set('subject', subject);
      if (topic) qs.set('topic', topic);
      if (topicId) qs.set('topicId', topicId);
      if (qids) qs.set('qids', qids);

      const [res, userRow] = await Promise.all([
        fetch(`/api/insights/practice?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
        supabase.from('users').select('rookieCoinsEarned').eq('id', session.user.id).maybeSingle(),
      ]);

      if (userRow.data && typeof userRow.data.rookieCoinsEarned === 'number') {
        setCoins(userRow.data.rookieCoinsEarned);
      }

      if (res.status === 403) {
        setLocked(true);
        void refreshTier(true);
        return;
      }

      if (res.ok) {
        const json = (await res.json()) as { questions: Question[] };
        setQuestions(json.questions || []);
        setIdx(0);
        setDone(false);
        qStartRef.current = Date.now();
        setTimer(0);
      }
    } catch {
      toast.error('Could not load targeted questions.');
    } finally {
      setLoading(false);
    }
  }, [chapter, subject, topic, topicId, qids, router, tierLoaded, hasFullAccess, refreshTier]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (selectedOption === null && questions[idx] && !done) {
      const start = Date.now();
      qStartRef.current = start;
      setTimer(0);
      timerRef.current = setInterval(() => {
        setTimer(Math.floor((Date.now() - start) / 1000));
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [selectedOption, idx, questions, done]);

  const currentQ = questions[idx] ?? null;
  const isIntegerQ = (q: Question) =>
    !q.option_a &&
    !q.option_b &&
    !q.option_c &&
    !q.option_d &&
    !q.option_a_img &&
    !q.option_b_img &&
    !q.option_c_img &&
    !q.option_d_img;

  const submitAnswer = async (picked: string, correct: boolean) => {
    if (!currentQ) return;
    const elapsed = Math.max(1, Math.floor((Date.now() - qStartRef.current) / 1000));
    setAnswerTimeSec(elapsed);
    setSelectedOption(picked);
    setIsCorrect(correct);
    setAnsweredCount((c) => c + 1);
    if (correct) setCorrectCount((c) => c + 1);

    if (correct) {
      competeAudio.playCorrect();
      const earned = elapsed <= 30 ? 8 : elapsed <= 60 ? 6 : 4;
      toast.success(`Correct! +${earned} Coins`);
      supabase.auth.getUser().then(async ({ data: { user } }) => {
        if (!user) return;
        const { data } = await supabase
          .from('users')
          .select('rookieCoinsEarned')
          .eq('id', user.id)
          .single();
        const nextTotal = (data?.rookieCoinsEarned || 0) + earned;
        await supabase.from('users').update({ rookieCoinsEarned: nextTotal }).eq('id', user.id);
        setCoins(nextTotal);
      });
    } else {
      competeAudio.playWrong();
      autoBookmarkWrong(currentQ);
      toast.error('Not quite — check the step-by-step solution below.');
    }

    void updateStreak();
    void recordTrialActiveDay();

    // Record attempt & update embeddings/mastery in Supabase
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase
        .from('attempts')
        .insert({
          student_id: user.id,
          question_id: currentQ.question_id,
          correct,
          time_taken_sec: elapsed,
        })
        .then(() => {
          notifyAttemptRecorded();
        });

      void supabase.from('user_activity').upsert(
        {
          user_id: user.id,
          chapter_title: currentQ.chapter || chapter || 'Insights Practice',
          subject_name: currentQ.subject || subject || 'Physics',
          image_key: 'insights',
          question_id: currentQ.question_id,
          question_index: idx,
          is_correct: correct,
          time_spent_seconds: elapsed,
          buddy_id: buddyId,
          answered_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,chapter_title,question_id' }
      );

      updateAbilityVector(user.id, currentQ.question_id, correct);
    });

    track('insights_question_answered', {
      feature: 'insights',
      question_id: currentQ.question_id,
      subject: currentQ.subject || subject || undefined,
      chapter: currentQ.chapter || chapter || undefined,
      duration_ms: elapsed * 1000,
      metadata: {
        correct,
        is_guessed: elapsed < 6,
        topic: topic || undefined,
      },
    });

    // Fetch full buddy solution in background
    setSolutionLoading(true);
    getOrGenerateBuddySolution({
      question: currentQ,
      buddyId,
      buddy,
      dbTable: 'jee_mains',
      confirmedAnswer: currentQ.correct_option || '',
    })
      .then((res) => {
        setSolution(res.solution || currentQ.solution || '');
      })
      .catch(() => {
        setSolution(currentQ.solution || '');
      })
      .finally(() => setSolutionLoading(false));
  };

  const handleMcqClick = (opt: string) => {
    if (!currentQ || selectedOption !== null) return;
    const correct = optLetter(opt) === optLetter(currentQ.correct_option);
    void submitAnswer(opt, correct);
  };

  const handleIntegerSubmit = () => {
    if (!currentQ || selectedOption !== null || !integerAnswer.trim()) return;
    const u = parseFloat(integerAnswer.trim());
    const c = parseFloat(currentQ.correct_option || '');
    const correct =
      !isNaN(u) && !isNaN(c)
        ? u === c
        : integerAnswer.trim() === (currentQ.correct_option || '').trim();
    void submitAnswer('INTEGER', correct);
  };

  const handleNext = () => {
    if (idx + 1 >= questions.length) {
      setDone(true);
      return;
    }
    setIdx((i) => i + 1);
    setSelectedOption(null);
    setIntegerAnswer('');
    setIsCorrect(null);
    setSolution('');
    setSolutionLoading(false);
    setAnswerTimeSec(0);
  };

  const headingTopic = topic ? shortTopicLabel(topic) : chapter || 'Weakness Drill';

  if (!tierLoaded || loading) {
    return (
      <div className="mx-auto w-full max-w-focus px-4 pt-20 pb-28">
        <Skeleton className="h-7 w-56" />
        <Card className="mt-5 p-6">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="mt-3 h-5 w-4/5" />
          <div className="mt-8 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (locked || !hasFullAccess) {
    return (
      <div className="mx-auto max-w-focus px-4 py-10">
        <Button variant="ghost" className="-ml-2 h-9 rounded-control px-2.5 text-muted-foreground" onClick={() => router.push('/home')}>
          <ChevronLeft className="size-4" /> Home
        </Button>
        <Card className="mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="warning">Rookie Pass Required</Tag>
            <Tag tone="blue">Paid &amp; Trial Exclusive</Tag>
          </div>
          <h1 className="mt-4 text-title font-semibold tracking-[-0.02em] text-foreground">
            Unlock Targeted Weakness Practice
          </h1>
          <Meta className="mt-1.5 block">
            Your 5 active trial days are complete. Upgrade to Rookie Pass to drill targeted PYQs for your weak syllabus topics.
          </Meta>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button className="h-11 rounded-control px-6" onClick={() => setShowPassModal(true)}>
              <Lock className="size-4" /> Unlock Weakness Practice
            </Button>
            <Button variant="ghost" className="h-11 rounded-control px-4" onClick={() => router.push('/home')}>
              Back to Home
            </Button>
          </div>
        </Card>
        <RookiePassModal
          isOpen={showPassModal}
          onClose={() => setShowPassModal(false)}
          feature="insights"
          triggerSource="insights_practice_gate"
          title="Unlock Targeted Weakness Practice"
          description="Drill curated PYQs mapped to your weakest JEE sub-topics with Rookie Pass."
          onSuccess={() => {
            bustPassCache();
            bustTierCache();
            setLocked(false);
            setShowPassModal(false);
            void refreshTier(true).then(() => void loadQuestions());
          }}
        />
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="mx-auto flex min-h-svh w-full max-w-focus items-center px-4">
        <div className="w-full">
          <EmptyState
            icon={Layers}
            title="No targeted questions found"
            sub={`No unseen PYQs matched ${headingTopic}. Try another weak topic from Insights.`}
            action={
              <Button onClick={() => router.push('/insights')} className="h-10 rounded-control px-5">
                Back to Insights
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (done) {
    const acc = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    return (
      <div className="mx-auto flex min-h-svh w-full max-w-focus items-center px-4 py-12">
        <Card className="w-full p-6 text-center sm:p-8">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-secondary text-primary">
            <Target className="size-6" />
          </div>
          <h2 className="mt-4 text-heading font-bold text-foreground">
            Targeted Drill Complete
          </h2>
          <p className="mt-1.5 text-body-sm text-muted-foreground">
            {chapter} · {headingTopic}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Tag tone="right" className="tabular-nums">
              {correctCount}/{answeredCount} correct ({acc}%)
            </Tag>
            <Tag tone="blue">Mastery updated in Insights</Tag>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => router.push('/insights')} className="h-10 rounded-control px-5">
              View Updated Insights <ArrowRight className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => void loadQuestions()} className="h-10 rounded-control px-5">
              Practice more in {headingTopic}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const progressPct = Math.round(((idx + (selectedOption !== null ? 1 : 0)) / questions.length) * 100);

  return (
    <div className="min-h-svh pb-28">
      <header className="sticky top-0 z-30 bg-muted/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-focus items-center gap-2 px-4 sm:gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/insights')}
            aria-label="Back to Insights"
            className="rounded-control"
          >
            <ChevronLeft className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-body font-semibold tracking-[-0.01em] text-foreground">
              {headingTopic}
            </h1>
            <p className="flex items-center gap-1.5 truncate text-meta font-medium text-muted-foreground tabular-nums">
              <span className="truncate">{chapter || subject} ·</span>
              <span>
                Q {idx + 1} / {questions.length}
              </span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" />
                {Math.floor(timer / 60)}:{String(timer % 60).padStart(2, '0')}
              </span>
              {selectedOption === null && timer < 6 && (
                <span className="hidden items-center gap-1 text-amber-600 dark:text-amber-400 sm:inline-flex">
                  · <Zap className="size-3" /> Read carefully (&lt;6s = guess)
                </span>
              )}
            </p>
          </div>

          <span className="inline-flex h-8 items-center gap-1.5 rounded-control bg-background px-2.5 text-label font-semibold tabular-nums text-foreground ring-1 ring-border">
            <Coins className="size-4 text-muted-foreground" /> {coins}
          </span>
        </div>
        <div className="h-[3px] bg-foreground/15">
          <motion.div
            className="h-full bg-primary"
            initial={{ width: 0 }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-focus px-4 pt-8">
        {currentQ && (
          <motion.div
            key={currentQ.question_id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Card className="hover:shadow-none sm:p-8">
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <Tag tone="blue">Targeted Weakness Drill</Tag>
                {currentQ.exam_shift && <Tag>{currentQ.exam_shift.split('_').join(' ')}</Tag>}
                <Tag>+4 / −1</Tag>
              </div>

              <div className="text-body-lg font-medium leading-relaxed text-foreground">
                {renderContent(currentQ.question_text, isDark)}
              </div>

              {currentQ.question_img_url && (
                <div className="mt-5 flex justify-center rounded-control bg-white p-3 ring-1 ring-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentQ.question_img_url}
                    alt="Question diagram"
                    className="max-h-56 max-w-full object-contain"
                  />
                </div>
              )}

              <div className="mt-7">
                {isIntegerQ(currentQ) ? (
                  isCorrect === null ? (
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        value={integerAnswer}
                        onChange={(e) => setIntegerAnswer(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleIntegerSubmit();
                        }}
                        placeholder="Type numerical answer…"
                        className="h-11 flex-1 rounded-control bg-background px-3 text-title"
                      />
                      <Button
                        onClick={handleIntegerSubmit}
                        disabled={!integerAnswer.trim()}
                        className="h-11 rounded-control px-5"
                      >
                        <Check /> Check
                      </Button>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        'rounded-control px-4 py-3.5',
                        isCorrect
                          ? 'bg-[var(--rk-mint-100)] dark:bg-[rgba(134,219,174,.12)]'
                          : 'bg-[#fdecea] dark:bg-[rgba(255,122,102,.12)]'
                      )}
                    >
                      <Tag tone={isCorrect ? 'right' : 'wrong'}>
                        {isCorrect ? 'Correct!' : 'Incorrect'}
                      </Tag>
                      <p className="mt-2 text-body-sm text-foreground">
                        Your answer: <b>{integerAnswer}</b> · Correct:{' '}
                        <b>{currentQ.correct_option}</b>
                      </p>
                    </div>
                  )
                ) : (
                  <div role="radiogroup" className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {(['a', 'b', 'c', 'd'] as const).map((opt) => {
                      const tv = currentQ[`option_${opt}`] as string | null;
                      const iv = currentQ[`option_${opt}_img`] as string | null;
                      if (!tv && !iv) return null;
                      const unanswered = selectedOption === null;
                      const corr = opt === optLetter(currentQ.correct_option);
                      const state: 'idle' | 'right' | 'wrong' = unanswered
                        ? 'idle'
                        : corr
                        ? 'right'
                        : selectedOption === opt
                        ? 'wrong'
                        : 'idle';

                      return (
                        <OmrOption
                          key={opt}
                          letter={opt.toUpperCase()}
                          state={state}
                          disabled={!unanswered}
                          onClick={unanswered ? () => handleMcqClick(opt) : undefined}
                          className="px-4 py-3.5"
                        >
                          <span className="flex items-center gap-3">
                            <span className="min-w-0 flex-1 leading-relaxed">
                              {iv ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={iv} alt={`option-${opt}`} className="max-h-20 rounded-control bg-white" />
                              ) : (
                                renderContent(tv, isDark)
                              )}
                            </span>
                            {state === 'right' && (
                              <Tag tone="right">
                                <Check className="size-3" strokeWidth={3} /> Correct
                              </Tag>
                            )}
                            {state === 'wrong' && <Tag tone="wrong">Your pick</Tag>}
                          </span>
                        </OmrOption>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>

            {/* ── Full Solution Card ── */}
            {selectedOption !== null && (
              <Card className="mt-4 hover:shadow-none sm:p-8">
                <div className="mb-4 flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={buddy.image} alt={buddy.name} className="size-10 rounded-full object-cover" />
                  <div>
                    <h3 className="text-title font-semibold text-foreground">Step-by-Step Solution</h3>
                    <p className="text-meta text-muted-foreground">Explained by {buddy.name}</p>
                  </div>
                </div>
                {solutionLoading ? (
                  <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading solution…
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap rounded-control bg-muted p-4 text-body leading-relaxed text-foreground">
                    {renderContent(solution || currentQ.solution || 'Solution available soon.', isDark)}
                  </div>
                )}
              </Card>
            )}
          </motion.div>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-40 bg-background/90 ring-1 ring-border backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-focus items-center justify-between gap-3 px-4">
          <Button
            variant="ghost"
            onClick={() => router.push('/insights')}
            className="h-10 rounded-control px-3.5 text-body-sm"
          >
            <ArrowLeft className="size-4" /> Insights
          </Button>
          <Button
            onClick={handleNext}
            disabled={selectedOption === null}
            className="h-10 rounded-control px-5 text-body-sm"
          >
            {idx + 1 >= questions.length ? 'Finish Drill' : 'Next Question'} <ArrowRight className="size-4" />
          </Button>
        </div>
      </footer>
    </div>
  );
}
