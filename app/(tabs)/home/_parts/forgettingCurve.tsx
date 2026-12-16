'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BrainCircuit,
  Gauge,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Bar,
  Card,
  CardHead,
  ListRow,
  Meta,
  Section,
  Skeleton,
  Tag,
} from '@/components/rookie/ui';
import { supabase } from '@/public/src/utils/supabase';
import type { StudentInsightsResponse } from '@/lib/insightsEngine';

/**
 * Replaces the old "Chapters you are forgetting" block on `/home` with
 * AI Mistake Pattern Recognition, Guess (<6s) vs Genuine Solve tracking,
 * Topic-level Mastery & Weaknesses, and a "View Insights" button.
 */
export function ForgettingCurveSection() {
  const router = useRouter();
  const [insights, setInsights] = useState<StudentInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadInsights = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/insights', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as StudentInsightsResponse;
        setInsights(json);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInsights();
    const refresh = () => {
      void loadInsights();
    };
    window.addEventListener('rookie:attempt-recorded', refresh);
    return () => {
      window.removeEventListener('rookie:attempt-recorded', refresh);
    };
  }, [loadInsights]);

  if (loading) {
    return (
      <Section
        title="Your mistake insights"
        text="Guess vs genuine solve tracking, mistake patterns, and topic-level mastery."
      >
        <Card>
          <Skeleton className="h-40 w-full" />
        </Card>
      </Section>
    );
  }

  if (!insights || insights.summary.totalAttempts === 0) {
    return (
      <Section
        title="Your mistake insights"
        text="Detects guessed vs genuine attempts, mistake patterns, and weak sub-topics."
      >
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-control bg-muted text-muted-foreground">
              <BrainCircuit className="size-5" />
            </div>
            <div>
              <p className="text-body font-semibold text-foreground">
                Insights unlock after your first solved questions
              </p>
              <Meta className="mt-0.5 block">
                We separate &lt;6s guesses from genuine solves, cluster wrong embeddings, and pinpoint weak topics like Potentiometer or Aldol.
              </Meta>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              variant="secondary"
              className="h-9 rounded-control px-4"
              onClick={() => router.push('/explore')}
            >
              Solve a chapter <ArrowRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              className="h-9 rounded-control px-4"
              onClick={() => router.push('/insights')}
            >
              View Insights
            </Button>
          </div>
        </Card>
      </Section>
    );
  }

  const { summary, patterns, weakTopics } = insights;
  const topWeaknesses = weakTopics.slice(0, 4);
  const topPattern = patterns[0] ?? null;

  const openTargetedPractice = (chapter: string, topic: string, qids: string[]) => {
    const qs = new URLSearchParams({ chapter, topic });
    if (qids.length > 0) qs.set('qids', qids.slice(0, 8).join(','));
    router.push(`/insights/practice?${qs.toString()}`);
  };

  return (
    <Section
      title="Your mistake insights"
      text="Pattern recognition across your genuine solves (≥6s), quick guesses (<6s), and exact JEE syllabus topics."
      action={
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-control px-3.5"
          onClick={() => router.push('/insights')}
        >
          View Insights <ArrowRight className="size-4" />
        </Button>
      }
    >
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <CardHead
              icon={BrainCircuit}
              label="Pattern & Mastery Engine"
              title={
                topPattern
                  ? `Top mistake pattern: ${topPattern.chapter} · ${topPattern.shortTopic}`
                  : `${summary.overallMasteryPct}% topic mastery across ${summary.totalAttempts} attempts`
              }
              text={summary.headlineInsight}
            />
          </div>

          <Button
            onClick={() => router.push('/insights')}
            className="h-10 shrink-0 rounded-control px-5"
          >
            View Insights <ArrowRight className="size-4" />
          </Button>
        </div>

        {/* Quick telemetry strip */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Tag tone="blue" className="gap-1 tabular-nums">
            <Target className="size-3" /> Genuine accuracy: {summary.genuineAccuracyPct}% ({summary.genuineAttempts} solves ≥6s)
          </Tag>
          <Tag tone={summary.guessRatePct >= 25 ? 'warning' : 'neutral'} className="gap-1 tabular-nums">
            <Zap className="size-3" /> Guessed (&lt;6s): {summary.guessedAttempts} ({summary.guessRatePct}%)
          </Tag>
          <Tag tone="neutral" className="gap-1 tabular-nums">
            <Gauge className="size-3" /> Mastery: {summary.overallMasteryPct}%
          </Tag>
          {topPattern && (
            <Tag tone="wrong" className="gap-1">
              <Sparkles className="size-3" /> {topPattern.mistakeType}
            </Tag>
          )}
        </div>

        {/* Clickable weak topics -> direct targeted practice */}
        {topWeaknesses.length > 0 ? (
          <div className="mt-5 flex flex-col gap-2">
            {topWeaknesses.map((w) => {
              const barTone =
                w.masteryPct < 45 ? 'danger' : w.masteryPct < 70 ? 'warning' : 'success';
              const tagTone =
                w.masteryPct < 45 ? 'wrong' : w.masteryPct < 70 ? 'warning' : 'right';

              return (
                <ListRow
                  key={w.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    openTargetedPractice(w.chapter, w.topic, w.wrongQuestionIds)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openTargetedPractice(w.chapter, w.topic, w.wrongQuestionIds);
                    }
                  }}
                  className="cursor-pointer flex-col items-stretch gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-body-sm font-semibold text-foreground">
                        {w.chapter} · {w.shortTopic}
                      </span>
                      <Tag tone={tagTone} className="tabular-nums">
                        {w.masteryPct}% mastery
                      </Tag>
                      <Meta>{w.subject}</Meta>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Meta>{w.weaknessReason}</Meta>
                      {w.guessedWrong > 0 && (
                        <Tag tone="warning" className="tabular-nums">
                          {w.guessedWrong} guessed &lt;6s
                        </Tag>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:w-52 sm:shrink-0">
                    <Bar value={w.masteryPct} tone={barTone} className="flex-1" />
                    <span className="inline-flex shrink-0 items-center gap-1 text-label font-semibold text-primary">
                      Practice <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </ListRow>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 rounded-control bg-muted px-4 py-3">
            <Meta>
              No weak topics flagged yet — keep solving genuine PYQs to track topic-level mastery.
            </Meta>
          </div>
        )}
      </Card>
    </Section>
  );
}

export const InsightsHomeSection = ForgettingCurveSection;
