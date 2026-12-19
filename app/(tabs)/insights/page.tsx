'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  Gauge,
  Lock,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Bar,
  Card,
  Chip,
  EmptyState,
  ListRow,
  Meta,
  Metric,
  Page,
  PageHeader,
  Row,
  Section,
  Skeleton,
  Tag,
} from '@/components/rookie/ui';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { supabase } from '@/public/src/utils/supabase';
import { track } from '@/lib/analytics';
import { bustPassCache } from '@/lib/rookiePass';
import { bustTierCache, fetchUserTier, useUserTier } from '@/lib/userTier';
import type {
  MistakePattern,
  StudentInsightsResponse,
  TopicMasteryItem,
} from '@/lib/insightsEngine';

const SUBJECT_FILTERS = ['All', 'Physics', 'Chemistry', 'Maths'] as const;

function mistakeTone(
  type: MistakePattern['mistakeType']
): 'warning' | 'wrong' | 'blue' | 'neutral' {
  if (type === 'Impulsive Guessing') return 'warning';
  if (type === 'Core Concept Gap' || type === 'Multi-Concept Trap') return 'wrong';
  if (type === 'Calculation / Method Drift') return 'blue';
  return 'neutral';
}

export default function InsightsPage() {
  const router = useRouter();
  const { hasFullAccess, loaded: tierLoaded, refresh: refreshTier } = useUserTier();
  const [data, setData] = useState<StudentInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [locked, setLocked] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);
  const [subjectFilter, setSubjectFilter] =
    useState<(typeof SUBJECT_FILTERS)[number]>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'weak' | 'mastered'>('all');

  const fetchInsights = useCallback(async (isRefresh = false) => {
    if (!tierLoaded) return;
    if (!hasFullAccess) {
      setLocked(true);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setLocked(false);
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.replace('/');
        return;
      }
      const res = await fetch('/api/insights', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      if (res.status === 403) {
        setLocked(true);
        void refreshTier(true);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as StudentInsightsResponse;
        setData(json);
        if (!isRefresh) {
          void track('insights_page_viewed', { feature: 'insights' });
        }
      }
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router, tierLoaded, hasFullAccess, refreshTier]);

  useEffect(() => {
    void fetchInsights(false);
    const onUpdate = () => void fetchInsights(true);
    window.addEventListener('rookie:attempt-recorded', onUpdate);
    return () => window.removeEventListener('rookie:attempt-recorded', onUpdate);
  }, [fetchInsights]);

  const startTargetedPractice = async (params: {
    chapter: string;
    subject: string;
    topic: string;
    topicId?: string | null;
    qids?: string[];
  }) => {
    const tier = await fetchUserTier(true);
    if (!tier.hasFullAccess) {
      setLocked(true);
      setShowPassModal(true);
      void refreshTier(false);
      return;
    }
    const qs = new URLSearchParams({
      chapter: params.chapter,
      subject: params.subject,
      topic: params.topic,
    });
    if (params.topicId) {
      qs.set('topicId', params.topicId);
    }
    if (params.qids && params.qids.length > 0) {
      qs.set('qids', params.qids.slice(0, 10).join(','));
    }
    void track('insights_drill_started', {
      feature: 'insights',
      chapter: params.chapter,
      metadata: { source: 'insights_page', topic: params.topic, topic_id: params.topicId ?? undefined },
    });
    router.push(`/insights/practice?${qs.toString()}`);
  };

  const filteredTopics = useMemo(() => {
    if (!data) return [];
    return data.allTopics.filter((t) => {
      if (subjectFilter !== 'All') {
        const sLower = t.subject.toLowerCase();
        if (subjectFilter === 'Physics' && !sLower.includes('phys')) return false;
        if (subjectFilter === 'Chemistry' && !sLower.includes('chem')) return false;
        if (subjectFilter === 'Maths' && !sLower.includes('math')) return false;
      }
      if (statusFilter === 'weak') return t.status === 'weak' || t.genuineWrong + t.guessedWrong > 0;
      if (statusFilter === 'mastered') return t.status === 'mastered';
      return true;
    });
  }, [data, subjectFilter, statusFilter]);

  const filteredPatterns = useMemo(() => {
    if (!data) return [];
    if (subjectFilter === 'All') return data.patterns;
    return data.patterns.filter((p) => {
      const sLower = p.subject.toLowerCase();
      if (subjectFilter === 'Physics') return sLower.includes('phys');
      if (subjectFilter === 'Chemistry') return sLower.includes('chem');
      return sLower.includes('math');
    });
  }, [data, subjectFilter]);

  if (!tierLoaded || loading) {
    return (
      <Page className="pb-10">
        <PageHeader
          title="Performance Insights"
          sub="Analyzing your attempts, solve times, and wrong-question…"
        />
        <Row className="mt-8 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <Skeleton className="h-24 w-full" />
            </Card>
          ))}
        </Row>
        <div className="mt-8 space-y-4">
          <Skeleton className="h-44 w-full rounded-card" />
          <Skeleton className="h-56 w-full rounded-card" />
        </div>
      </Page>
    );
  }

  if (locked || !hasFullAccess) {
    return (
      <Page className="pb-10">
        <PageHeader
          title="Performance Insights"
          sub="Attempt-quality tracking, mistake patterns, and topic-level mastery."
        />
        <Card className="mt-8">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="warning">Rookie Pass Required</Tag>
            <Tag tone="blue">Paid &amp; Trial Exclusive</Tag>
          </div>
          <h2 className="mt-4 text-title font-semibold tracking-[-0.02em] text-foreground">
            Unlock Your Weakness &amp; Performance Insights
          </h2>
          <Meta className="mt-1.5 block max-w-prose">
            Your 5 active trial days are complete. Upgrade to Rookie Pass to unlock embedding-based mistake pattern recognition, syllabus topic mastery, and targeted weakness drills.
          </Meta>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button className="h-11 rounded-control px-6" onClick={() => setShowPassModal(true)}>
              <Lock className="size-4" /> Unlock Weakness Insights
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
          triggerSource="insights_page_gate"
          title="Unlock Your Weakness & Performance Insights"
          description="Pinpoint weak syllabus topics, analyze recurring mistake patterns, and drill targeted PYQs with Rookie Pass."
          onSuccess={() => {
            bustPassCache();
            bustTierCache();
            setLocked(false);
            setShowPassModal(false);
            void refreshTier(true).then(() => void fetchInsights(true));
          }}
        />
      </Page>
    );
  }

  if (!data || data.summary.totalAttempts === 0) {
    return (
      <Page className="pb-10">
        <PageHeader
          title="Performance Insights"
          sub="Attempt-quality tracking, mistake patterns, and topic-level mastery."
        />
        <div className="mt-8">
          <EmptyState
            icon={BrainCircuit}
            title="No attempt history yet"
            sub="We classify rushed vs full-effort attempts, cluster your wrong attempts, and pinpoint weak topics."
            action={
              <Button onClick={() => router.push('/explore')} className="h-10 rounded-control px-5">
                Start practicing <ArrowRight className="size-4" />
              </Button>
            }
          />
        </div>
      </Page>
    );
  }

  const { summary, recentMistakes } = data;

  return (
    <Page className="pb-12">
      <PageHeader
        title="Performance Insights"
        sub={summary.headlineInsight}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-control px-3.5"
              onClick={() => {
                void track('insights_refreshed', { feature: 'insights' });
                void fetchInsights(true);
              }}
              disabled={refreshing}
            >
              <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {data.weakTopics[0] && (
              <Button
                size="sm"
                className="h-9 rounded-control px-4"
                onClick={() =>
                  startTargetedPractice({
                    chapter: data.weakTopics[0].chapter,
                    subject: data.weakTopics[0].subject,
                    topic: data.weakTopics[0].topic,
                    topicId: data.weakTopics[0].topicId,
                    qids: data.weakTopics[0].wrongQuestionIds,
                  })
                }
              >
                Fix weakest topic <ArrowRight className="size-4" />
              </Button>
            )}
          </div>
        }
      />

      {/* ── Top Metric Row ── */}
      <Row className="mt-8 md:grid-cols-4">
        <Metric
          icon={Target}
          label="Genuine accuracy"
          text="Accuracy on questions you spent real time solving."
          value={`${summary.genuineAccuracyPct}%`}
        >
          <Meta>
            {summary.genuineCorrect}/{summary.genuineAttempts} full-effort solves
          </Meta>
        </Metric>

        <Metric
          icon={Zap}
          label="Rushed attempts"
          text="Answers marked almost instantly — a sign to slow down."
          value={`${summary.guessRatePct}%`}
        >
          <Meta>
            {summary.guessedAttempts} rushed picks · {summary.guessedWrong} wrong ({summary.guessAccuracyPct}% acc)
          </Meta>
        </Metric>

        <Metric
          icon={Gauge}
          label="Topic mastery"
          text="Confidence-weighted mastery across attempted JEE syllabus topics."
          value={`${summary.overallMasteryPct}%`}
        >
          <Bar value={summary.overallMasteryPct} className="h-2 bg-fg/15" />
        </Metric>

        <Metric
          icon={AlertCircle}
          label="Weak topics"
          text="Syllabus topics with recurring genuine misses or low mastery."
          value={summary.weakTopicsCount}
        >
          <Meta>
            {summary.patternsDetectedCount} mistake pattern{summary.patternsDetectedCount === 1 ? '' : 's'} detected
          </Meta>
        </Metric>
      </Row>

      {/* ── Subject Filter Chips ── */}
      <div className="mt-8 flex flex-wrap items-center gap-2">
        {SUBJECT_FILTERS.map((subj) => (
          <Chip
            key={subj}
            active={subjectFilter === subj}
            onClick={() => {
              setSubjectFilter(subj);
              void track('insights_filter_used', {
                feature: 'insights',
                metadata: { kind: 'subject', value: subj },
              });
            }}
          >
            {subj}
          </Chip>
        ))}
      </div>

      {/* ── Embedding-Based Mistake Pattern Recognition ── */}
      <Section
        title="Mistake patterns detected"
        text="We compare 384-dim question embeddings of your wrong attempts to spot recurring traps and diagnose what is going wrong."
      >
        {filteredPatterns.length === 0 ? (
          <Card>
            <Meta>
              No recurring wrong-question clusters found for this filter yet. Keep solving PYQs to surface patterns.
            </Meta>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredPatterns.map((pat, i) => (
              <motion.div
                key={pat.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04, duration: 0.25 }}
                className="flex"
              >
                <Card className="flex w-full flex-col justify-between gap-4 p-5 hover:shadow-none">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Tag tone={mistakeTone(pat.mistakeType)}>{pat.mistakeType}</Tag>
                      <div className="flex items-center gap-1.5">
                        <Tag tone="neutral" className="tabular-nums">
                          {pat.wrongCount} miss{pat.wrongCount === 1 ? '' : 'es'}
                        </Tag>
                        {pat.cohesionPct > 0 && pat.wrongCount > 1 && (
                          <Tag tone="blue" className="tabular-nums">
                            {pat.cohesionPct}% similarity
                          </Tag>
                        )}
                      </div>
                    </div>

                    <h3 className="mt-3 text-title font-semibold tracking-[-0.015em] text-foreground">
                      {pat.whatYouGetWrong}
                    </h3>

                    <p className="mt-2 text-body-sm leading-relaxed text-foreground/90">
                      {pat.diagnosis}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Timer className="size-3.5" /> {pat.avgTimeSec}s avg
                      </span>
                      {pat.avgCrowdAccuracyPct !== null && (
                        <span>· {pat.avgCrowdAccuracyPct}% peer accuracy</span>
                      )}
                    </div>

                    <Button
                      size="sm"
                      className="h-9 rounded-control px-4"
                      onClick={() =>
                        startTargetedPractice({
                          chapter: pat.chapter,
                          subject: pat.subject,
                          topic: pat.topic,
                          topicId: pat.topicId,
                          qids: pat.sampleQuestionIds,
                        })
                      }
                    >
                      Practice Pattern <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </Section>

      {/* ── Pinpointed Syllabus Topic Mastery & Weaknesses ── */}
      <Section
        title="Syllabus topic mastery"
        text="Click any topic to drill targeted JEE PYQs mapped to that exact sub-topic."
      >
        {/* Topic status filters — directly under the section headline */}
        <div className="mb-stack flex flex-wrap items-center gap-2">
          <Chip
            active={statusFilter === 'all'}
            onClick={() => {
              setStatusFilter('all');
              void track('insights_filter_used', {
                feature: 'insights',
                metadata: { kind: 'status', value: 'all' },
              });
            }}
          >
            All topics ({data.allTopics.length})
          </Chip>
          <Chip
            active={statusFilter === 'weak'}
            onClick={() => {
              setStatusFilter('weak');
              void track('insights_filter_used', {
                feature: 'insights',
                metadata: { kind: 'status', value: 'weak' },
              });
            }}
          >
            Weakness focus ({data.weakTopics.length})
          </Chip>
          <Chip
            active={statusFilter === 'mastered'}
            onClick={() => {
              setStatusFilter('mastered');
              void track('insights_filter_used', {
                feature: 'insights',
                metadata: { kind: 'status', value: 'mastered' },
              });
            }}
          >
            Mastered ({summary.masteredTopicsCount})
          </Chip>
        </div>

        <Card className="p-4 sm:p-5">
          {filteredTopics.length === 0 ? (
            <Meta>No topics match the current filter.</Meta>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredTopics.map((topic: TopicMasteryItem) => {
                const barTone =
                  topic.masteryPct < 45
                    ? 'danger'
                    : topic.masteryPct < 75
                    ? 'warning'
                    : 'success';
                const tagTone =
                  topic.masteryPct < 45
                    ? 'wrong'
                    : topic.masteryPct < 75
                    ? 'warning'
                    : 'right';

                return (
                  <ListRow
                    key={topic.id}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      startTargetedPractice({
                        chapter: topic.chapter,
                        subject: topic.subject,
                        topic: topic.topic,
                        topicId: topic.topicId,
                        qids: topic.wrongQuestionIds,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        startTargetedPractice({
                          chapter: topic.chapter,
                          subject: topic.subject,
                          topic: topic.topic,
                          topicId: topic.topicId,
                          qids: topic.wrongQuestionIds,
                        });
                      }
                    }}
                    className="cursor-pointer flex-col items-stretch gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body-sm font-semibold text-foreground">
                          {topic.shortTopic}
                        </span>
                        <Tag tone={tagTone} className="tabular-nums">
                          {topic.masteryPct}% mastery
                        </Tag>
                        <Meta>
                          {topic.subject} · {topic.chapter}
                        </Meta>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-muted-foreground tabular-nums">
                        <span>{topic.weaknessReason}</span>
                        <span>·</span>
                        <span>
                          {topic.genuineCorrect}/{topic.genuineAttempts} solved right
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:w-56 sm:shrink-0">
                      <Bar value={topic.masteryPct} tone={barTone} className="h-2 flex-1 bg-fg/15" />
                      <Button
                        size="sm"
                        variant={topic.status === 'weak' ? 'default' : 'secondary'}
                        className="h-8 shrink-0 rounded-control px-3"
                        tabIndex={-1}
                      >
                        Practice <ArrowRight className="size-3.5" />
                      </Button>
                    </div>
                  </ListRow>
                );
              })}
            </div>
          )}
        </Card>
      </Section>

      

      {/* ── Recent Mistakes Log ── */}
      {recentMistakes.length > 0 && (
        <Section
          title="Recent mistakes breakdown"
          text="Every wrong attempt classified by whether you rushed the pick or solved it properly."
        >
          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-2">
              {recentMistakes.map((m, idx) => (
                <ListRow
                  key={`${m.questionId}_${idx}`}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    startTargetedPractice({
                      chapter: m.chapter,
                      subject: m.subject,
                      topic: m.topic,
                      qids: [m.questionId],
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      startTargetedPractice({
                        chapter: m.chapter,
                        subject: m.subject,
                        topic: m.topic,
                        qids: [m.questionId],
                      });
                    }
                  }}
                  className="cursor-pointer flex-col items-stretch gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag tone={m.isGuessed ? 'warning' : 'wrong'} className="tabular-nums">
                        {m.isGuessed ? `Rushed (${m.timeSec}s)` : `Missed (${m.timeSec}s)`}
                      </Tag>
                      <span className="text-body-sm font-semibold text-foreground">
                        {m.chapter} · {m.shortTopic}
                      </span>
                    </div>
                    {m.snippet && (
                      <p className="mt-1 truncate text-meta text-muted-foreground">{m.snippet}</p>
                    )}
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 text-label font-semibold text-primary">
                    Drill similar <Sparkles className="size-3.5" />
                  </span>
                </ListRow>
              ))}
            </div>
          </Card>
        </Section>
      )}

      <RookiePassModal
        isOpen={showPassModal}
        onClose={() => setShowPassModal(false)}
        feature="insights"
        triggerSource="insights_page_gate"
        title="Unlock Your Weakness & Performance Insights"
        description="Pinpoint weak syllabus topics, analyze recurring mistake patterns, and drill targeted PYQs with Rookie Pass."
        onSuccess={() => {
          bustPassCache();
          bustTierCache();
          setLocked(false);
          setShowPassModal(false);
          void refreshTier(true).then(() => void fetchInsights(true));
        }}
      />
    </Page>
  );
}
