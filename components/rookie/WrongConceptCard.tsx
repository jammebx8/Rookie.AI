'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, BookOpenCheck, Lightbulb, Timer } from 'lucide-react';
import { Card, Skeleton, Tag } from '@/components/rookie/ui';
import { renderContent } from '@/app/components/renderContent';
import { useIsDark } from '@/components/rookie/theme';
import { matchQuestionToSyllabusTopic, shortTopicLabel } from '@/lib/jeeSyllabus';

interface ConceptCardData {
  topic: string;
  conceptTitle: string;
  coreIdea: string;
  keyRule: string;
  avoidTrap: string;
}

interface WrongConceptCardProps {
  questionId: string;
  questionText?: string | null;
  solution?: string | null;
  subject?: string | null;
  chapter?: string | null;
  correctOption?: string | null;
  timeSpentSec?: number;
  className?: string;
}

const CONCEPT_CACHE_PREFIX = 'rookie_concept_card_v1_';

export function WrongConceptCard({
  questionId,
  questionText,
  solution,
  subject,
  chapter,
  correctOption,
  timeSpentSec,
  className = '',
}: WrongConceptCardProps) {
  const isDark = useIsDark();
  const isGuessed = typeof timeSpentSec === 'number' && timeSpentSec < 6;

  const localTopic = matchQuestionToSyllabusTopic({
    subject: subject || 'Physics',
    chapter: chapter || 'Core Concepts',
    questionText,
    solutionText: solution,
  });

  const [data, setData] = useState<ConceptCardData | null>(() => {
    if (typeof window === 'undefined' || !questionId) return null;
    try {
      const raw = sessionStorage.getItem(`${CONCEPT_CACHE_PREFIX}${questionId}`);
      return raw ? (JSON.parse(raw) as ConceptCardData) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(!data);

  useEffect(() => {
    if (!questionId) return;
    let alive = true;

    try {
      const raw = sessionStorage.getItem(`${CONCEPT_CACHE_PREFIX}${questionId}`);
      if (raw) {
        setData(JSON.parse(raw) as ConceptCardData);
        setLoading(false);
        return;
      }
    } catch {}

    setLoading(true);
    fetch('/api/concept-card', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        questionText,
        solution,
        subject: subject || 'Physics',
        chapter: chapter || 'Core Concepts',
        correctOption,
        isGuessed,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: ConceptCardData | null) => {
        if (!alive) return;
        if (json) {
          setData(json);
          try {
            sessionStorage.setItem(`${CONCEPT_CACHE_PREFIX}${questionId}`, JSON.stringify(json));
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [questionId, questionText, solution, subject, chapter, correctOption, isGuessed]);

  const title = data?.conceptTitle || shortTopicLabel(localTopic.topic);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={className}
    >
      <Card className="border-[var(--rk-clay-200)] bg-[var(--rk-clay-100)]/45 p-5 hover:shadow-none dark:border-amber-500/25 dark:bg-amber-950/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-control bg-card text-foreground ring-1 ring-border">
              <Lightbulb className="size-4 text-amber-500" />
            </span>
            <div>
              <p className="text-meta font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Concept Card · {chapter || subject || 'Key Idea'}
              </p>
              <h4 className="text-body font-semibold text-foreground">{title}</h4>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isGuessed ? (
              <Tag tone="warning" className="gap-1 tabular-nums">
                <Timer className="size-3" /> Guessed ({timeSpentSec ?? 0}s &lt; 6s)
              </Tag>
            ) : typeof timeSpentSec === 'number' ? (
              <Tag tone="wrong" className="gap-1 tabular-nums">
                <BookOpenCheck className="size-3" /> Genuine miss ({timeSpentSec}s)
              </Tag>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="mt-3.5 space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
        ) : data ? (
          <div className="mt-3.5 space-y-2.5 text-body-sm leading-relaxed text-foreground">
            <div className="rounded-control bg-card/90 px-3.5 py-2.5 ring-1 ring-border/70">
              <span className="font-semibold text-foreground">Why this happens: </span>
              <span className="text-foreground/90">{renderContent(data.coreIdea, isDark)}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-control bg-card/75 px-3.5 py-2 ring-1 ring-border/60">
                <span className="block text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                  Core Rule
                </span>
                <span className="mt-0.5 block text-body-sm text-foreground/90">
                  {renderContent(data.keyRule, isDark)}
                </span>
              </div>
              <div className="rounded-control bg-card/75 px-3.5 py-2 ring-1 ring-border/60">
                <span className="inline-flex items-center gap-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                  <AlertTriangle className="size-3 text-amber-500" /> Watch Out
                </span>
                <span className="mt-0.5 block text-body-sm text-foreground/90">
                  {renderContent(data.avoidTrap, isDark)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </motion.div>
  );
}
