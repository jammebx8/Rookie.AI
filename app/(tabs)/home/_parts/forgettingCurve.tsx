'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BrainCircuit } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Bar, Card, CardHead, ListRow, Meta, Section, Skeleton, Tag } from '@/components/rookie/ui';
import { supabase } from '@/public/src/utils/supabase';
import { track } from '@/lib/analytics';
import type { StudentInsightsResponse } from '@/lib/insightsEngine';

/**
 * "Your mistake insights" block on `/home` — a calm summary of weak topics
 * with a single blue "View Insights" CTA. Deep analysis lives on `/insights`.
 */
export function ForgettingCurveSection() {
  const router = useRouter();
  const [insights, setInsights] = useState<StudentInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const openInsights = () => {
    void track('insights_cta_clicked', { feature: 'insights', metadata: { source: 'home' } });
    router.push('/insights');
  };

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
        text="Mistake patterns and topic-level mastery from your solved PYQs."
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
        text="Mistake patterns and topic-level mastery from your solved PYQs."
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
                We cluster your wrong attempts, spot recurring traps, and pinpoint weak topics like Potentiometer or Aldol.
              </Meta>
            </div>
          </div>
          <Button className="h-9 shrink-0 rounded-control px-4" onClick={openInsights}>
            View Insights <ArrowRight className="size-4" />
          </Button>
        </Card>
      </Section>
    );
  }

  const { summary, patterns, weakTopics } = insights;
  const topWeaknesses = weakTopics.slice(0, 4);
  const topPattern = patterns[0] ?? null;

  const openTargetedPractice = (chapter: string, topic: string, qids: string[]) => {
    void track('insights_drill_started', {
      feature: 'insights',
      chapter,
      metadata: { source: 'home', topic },
    });
    const qs = new URLSearchParams({ chapter, topic });
    if (qids.length > 0) qs.set('qids', qids.slice(0, 8).join(','));
    router.push(`/insights/practice?${qs.toString()}`);
  };

  return (
    <Section
      title="Your mistake insights"
      text="Topic-level mastery and recurring mistake patterns from your solved PYQs."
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

          <Button onClick={openInsights} className="h-10 shrink-0 rounded-control px-5">
            View Insights <ArrowRight className="size-4" />
          </Button>
        </div>

        {/* Weak topics — one calm row each, clickable to targeted practice */}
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
              No weak topics flagged yet — keep solving PYQs to track topic-level mastery.
            </Meta>
          </div>
        )}
      </Card>
    </Section>
  );
}

export const InsightsHomeSection = ForgettingCurveSection;
