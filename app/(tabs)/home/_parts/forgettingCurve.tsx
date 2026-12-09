'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BrainCircuit, Clock, Lock, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Bar, Card, CardHead, ListRow, Meta, Section, Skeleton, Tag,
} from '@/components/rookie/ui';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { supabase } from '@/public/src/utils/supabase';
import { bustPassCache } from '@/lib/rookiePass';
import { bustTierCache } from '@/lib/userTier';
import type { RevisionPlanResponse } from '@/lib/spacedRepetition';

export function ForgettingCurveSection() {
  const router = useRouter();
  const [plan, setPlan] = useState<RevisionPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPassModal, setShowPassModal] = useState(false);

  const loadPlan = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/revision/plan?summaryOnly=1', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as RevisionPlanResponse;
        setPlan(json);
      }
    } catch {
      // Non-fatal: dashboard continues rendering cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlan();
    const refresh = () => { void loadPlan(); };
    window.addEventListener('rookiePassUpdated', refresh);
    window.addEventListener('rookieTierUpdated', refresh);
    window.addEventListener('rookie:attempt-recorded', refresh);
    return () => {
      window.removeEventListener('rookiePassUpdated', refresh);
      window.removeEventListener('rookieTierUpdated', refresh);
      window.removeEventListener('rookie:attempt-recorded', refresh);
    };
  }, [loadPlan]);

  if (loading) {
    return (
      <Section
        title="Chapters you are forgetting"
        text="Spaced repetition tracks your retention curve across features and queues similar recall checks."
      >
        <Card>
          <Skeleton className="h-36 w-full" />
        </Card>
      </Section>
    );
  }

  if (!plan || plan.summary.totalAttemptedChapters === 0) {
    return (
      <Section
        title="Chapters you are forgetting"
        text="Spaced repetition tracks retention decay across chapters and builds 24h & 72h recall checks."
      >
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-control bg-muted text-muted-foreground">
              <BrainCircuit className="size-5" />
            </div>
            <div>
              <p className="text-body font-semibold text-foreground">Your forgetting curve starts after your first solve</p>
              <Meta className="mt-0.5 block">
                Every wrong or slow question across PYQs, Daily Practice, Tests & Compete feeds your 24h & 72h recall queue.
              </Meta>
            </div>
          </div>
          <Button variant="secondary" className="h-9 shrink-0 rounded-control px-4" onClick={() => router.push('/explore')}>
            Solve a chapter <ArrowRight className="size-4" />
          </Button>
        </Card>
      </Section>
    );
  }

  const { summary, chapters, locked } = plan;
  const fadingCount = summary.fadingChaptersCount;
  const dueCount = summary.dueQuestionsCount;
  const visibleChapters = chapters.slice(0, 5);

  const headline =
    fadingCount > 0
      ? `${fadingCount} ${fadingCount === 1 ? 'chapter is' : 'chapters are'} fading — ${dueCount} recall ${dueCount === 1 ? 'question' : 'questions'} due`
      : dueCount > 0
        ? `${dueCount} immediate recall ${dueCount === 1 ? 'question' : 'questions'} ready for 24h / 72h check`
        : `All ${summary.totalAttemptedChapters} attempted chapters are fresh (${summary.overallRetentionPct}% retained)`;

  const openRevision = (chapter?: string) => {
    if (locked) {
      setShowPassModal(true);
      return;
    }
    const qs = chapter ? `?chapter=${encodeURIComponent(chapter)}` : '';
    router.push(`/revision${qs}`);
  };

  return (
    <Section
      title="Chapters you are forgetting"
      text="Live retention from your solved PYQs, mocks & Compete battles, with 24h & 72h spaced-repetition recall checks."
      action={
        plan.tier === 'trial' ? (
          <Tag tone="info">Trial · {plan.activeDaysLeft} active {plan.activeDaysLeft === 1 ? 'day' : 'days'} left</Tag>
        ) : locked ? (
          <Tag tone="warning">Rookie Pass</Tag>
        ) : undefined
      }
    >
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <CardHead
              icon={BrainCircuit}
              label="Spaced repetition"
              title={headline}
              text="Serves vector-matched similar questions for misses and slow solves so you test real recall — never memorized options."
            />
          </div>

          <Button
            onClick={() => openRevision()}
            className="h-10 shrink-0 rounded-control px-5"
            variant={locked ? 'secondary' : 'default'}
          >
            {locked ? (
              <>
                <Lock className="size-4" /> Start revision
              </>
            ) : (
              <>
                <RotateCcw className="size-4" /> Start revision <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          {visibleChapters.map((ch) => {
            const barTone =
              ch.status === 'critical' ? 'danger' : ch.status === 'fading' ? 'warning' : 'success';
            const tagTone =
              ch.status === 'critical' ? 'wrong' : ch.status === 'fading' ? 'warning' : 'right';

            return (
              <ListRow
                key={ch.chapter}
                role="button"
                tabIndex={0}
                onClick={() => openRevision(ch.chapter)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openRevision(ch.chapter);
                  }
                }}
                className="flex-col items-stretch gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-body-sm font-semibold text-foreground">{ch.chapter}</span>
                    <Tag tone={tagTone} className="tabular-nums">{ch.retentionPct}%</Tag>
                    <Meta>{ch.subject}</Meta>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Meta className="inline-flex items-center gap-1">
                      <Clock className="size-3" /> {ch.dropLabel}
                    </Meta>
                    {ch.dueCount > 0 && (
                      <Tag tone="blue" className="tabular-nums">
                        {ch.dueCount} recall due
                      </Tag>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 sm:w-44 sm:shrink-0">
                  <Bar value={ch.retentionPct} tone={barTone} className="flex-1" />
                  {locked ? (
                    <Lock className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  )}
                </div>
              </ListRow>
            );
          })}
        </div>

        {locked && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control bg-muted px-4 py-3">
            <Meta className="text-foreground/85">
              Your 5 active trial days ended. Unlock Rookie Pass to run unlimited spaced-repetition revision & recall sets.
            </Meta>
            <Button size="sm" className="h-8 rounded-control px-3.5" onClick={() => setShowPassModal(true)}>
              Unlock Revision
            </Button>
          </div>
        )}
      </Card>

      <RookiePassModal
        isOpen={showPassModal}
        onClose={() => setShowPassModal(false)}
        feature="revision"
        triggerSource="revision_teaser"
        title="Unlock Smart Revision & Recall Queue"
        description={`You have ${dueCount} recall question${dueCount === 1 ? '' : 's'} due across ${fadingCount || summary.totalAttemptedChapters} chapter${(fadingCount || summary.totalAttemptedChapters) === 1 ? '' : 's'}. Get Rookie Pass for unlimited forgetting-curve revision.`}
        onSuccess={() => {
          bustPassCache();
          bustTierCache();
          setShowPassModal(false);
          void loadPlan();
          router.push('/revision');
        }}
      />
    </Section>
  );
}
