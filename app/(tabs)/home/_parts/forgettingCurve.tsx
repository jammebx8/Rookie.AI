'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BrainCircuit, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Bar, Card, CardHead, ListRow, Meta, Section, Skeleton, Tag } from '@/components/rookie/ui';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { supabase } from '@/public/src/utils/supabase';
import { track } from '@/lib/analytics';
import { bustPassCache } from '@/lib/rookiePass';
import { bustTierCache, fetchUserTier, useUserTier } from '@/lib/userTier';
import type { StudentInsightsResponse } from '@/lib/insightsEngine';

/**
 * "Your Weakness" block on `/home` — paid & active trial only.
 * Summarizes weak topics with a "View Insights" CTA. Deep analysis lives on `/insights`.
 */
export function ForgettingCurveSection() {
  const router = useRouter();
  const { hasFullAccess, loaded: tierLoaded, refresh: refreshTier } = useUserTier();
  const [insights, setInsights] = useState<StudentInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);

  const openInsights = async () => {
    const tier = await fetchUserTier(true);
    if (!tier.hasFullAccess) {
      setLocked(true);
      setShowPassModal(true);
      void refreshTier(false);
      return;
    }
    void track('insights_cta_clicked', { feature: 'insights', metadata: { source: 'home' } });
    router.push('/insights');
  };

  const loadInsights = useCallback(async () => {
    if (!tierLoaded) return;
    if (!hasFullAccess) {
      setLocked(true);
      setLoading(false);
      return;
    }
    setLocked(false);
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
      if (res.status === 403) {
        setLocked(true);
        void refreshTier(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as StudentInsightsResponse;
        setInsights(json);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [tierLoaded, hasFullAccess, refreshTier]);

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

  if (!tierLoaded || loading) {
    return (
      <Section
        title="Your Weakness"
        text="Topic-level mastery and recurring mistake patterns from your solved PYQs."
      >
        <Card>
          <Skeleton className="h-40 w-full" />
        </Card>
      </Section>
    );
  }

  if (locked || !hasFullAccess) {
    return (
      <Section
        title="Your Weakness"
        text="Topic-level mastery and recurring mistake patterns from your solved PYQs."
      >
        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-control bg-warning-surface text-warning-text">
              <Lock className="size-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Tag tone="warning">Rookie Pass Required</Tag>
              </div>
              <p className="mt-1.5 text-body font-semibold text-foreground">
                Unlock Your Weakness & Mistake Insights
              </p>
              <Meta className="mt-0.5 block">
                Your 5-day trial has ended. Upgrade to Rookie Pass to pinpoint weak syllabus topics, spot recurring mistake patterns, and drill targeted PYQs.
              </Meta>
            </div>
          </div>
          <Button
            className="h-10 shrink-0 rounded-control px-5"
            onClick={() => setShowPassModal(true)}
          >
            <Lock className="size-4" /> Unlock Weakness Insights
          </Button>
        </Card>

        <RookiePassModal
          isOpen={showPassModal}
          onClose={() => setShowPassModal(false)}
          feature="insights"
          triggerSource="home_weakness_gate"
          title="Unlock Your Weakness & Mistake Insights"
          description="Pinpoint your weakest JEE sub-topics, detect recurring mistake traps, and drill targeted PYQs with Rookie Pass."
          onSuccess={() => {
            bustPassCache();
            bustTierCache();
            setLocked(false);
            setShowPassModal(false);
            void refreshTier(true).then(() => void loadInsights());
          }}
        />
      </Section>
    );
  }

  if (!insights || insights.summary.totalAttempts === 0) {
    return (
      <Section
        title="Your Weakness"
        text="Topic-level mastery and recurring mistake patterns from your solved PYQs."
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
                We cluster your wrong attempts, spot recurring traps, and pinpoint weak topics.
              </Meta>
            </div>
          </div>
          <Button className="h-9 shrink-0 rounded-control px-4" onClick={() => void openInsights()}>
            View Insights <ArrowRight className="size-4" />
          </Button>
        </Card>
      </Section>
    );
  }

  const { summary, patterns, weakTopics } = insights;
  const topWeaknesses = weakTopics.slice(0, 4);
  const topPattern = patterns[0] ?? null;

  const openTargetedPractice = async (
    chapter: string,
    subject: string,
    topic: string,
    qids: string[],
    topicId?: string | null
  ) => {
    const tier = await fetchUserTier(true);
    if (!tier.hasFullAccess) {
      setLocked(true);
      setShowPassModal(true);
      void refreshTier(false);
      return;
    }
    void track('insights_drill_started', {
      feature: 'insights',
      chapter,
      subject,
      metadata: { source: 'home', topic, topic_id: topicId ?? undefined },
    });
    const qs = new URLSearchParams({ chapter, subject, topic });
    if (topicId) qs.set('topicId', topicId);
    if (qids.length > 0) qs.set('qids', qids.slice(0, 8).join(','));
    router.push(`/insights/practice?${qs.toString()}`);
  };

  return (
    <Section
      title="Your Weakness"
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

          <Button onClick={() => void openInsights()} className="h-10 shrink-0 rounded-control px-5">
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
                    void openTargetedPractice(w.chapter, w.subject, w.topic, w.wrongQuestionIds, w.topicId)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openTargetedPractice(w.chapter, w.subject, w.topic, w.wrongQuestionIds, w.topicId);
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
                    <Bar value={w.masteryPct} tone={barTone} className="h-2 flex-1 bg-fg/15" />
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
