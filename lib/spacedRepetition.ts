/**
 * lib/spacedRepetition.ts
 *
 * Spaced-repetition / forgetting-curve engine for Rookie.AI.
 * Computes chapter retention bars, days-until-below-60% warnings, and
 * 24h / 72h Immediate Recall Queue provenance tags across all Rookie features.
 */

export type ChapterStatus = 'critical' | 'fading' | 'healthy';

export interface ChapterRetentionItem {
  chapter: string;
  subject: string;
  retentionPct: number;
  daysToDropBelow60: number;
  dropLabel: string;
  status: ChapterStatus;
  attemptedCount: number;
  wrongCount: number;
  dueCount: number;
  accuracyPct: number;
  lastPracticedAt: string;
}

export interface RevisionQuestionItem {
  question_id: string;
  question_text: string;
  option_a: string | null;
  option_b: string | null;
  option_c: string | null;
  option_d: string | null;
  option_a_img?: string | null;
  option_b_img?: string | null;
  option_c_img?: string | null;
  option_d_img?: string | null;
  question_img_url?: string | null;
  correct_option: string | null;
  exam_shift: string | null;
  solution: string | null;
  solution_image_url?: string | null;
  subject: string | null;
  chapter: string | null;
  option_a_percent?: number | null;
  option_b_percent?: number | null;
  option_c_percent?: number | null;
  option_d_percent?: number | null;
  buddy_pookie_solution?: string | null;
  buddy_goku_solution?: string | null;
  buddy_doraemon_solution?: string | null;
  buddy_monika_solution?: string | null;
  buddy_sinchan_solution?: string | null;
  buddy_nobita_solution?: string | null;
  buddy_nagato_solution?: string | null;
  buddy_sakamoto_solution?: string | null;
  buddy_light_solution?: string | null;
  buddy_megumi_solution?: string | null;
  buddy_satoru_solution?: string | null;
  // Provenance & spaced repetition metadata
  sourceFeature: string;
  sourceQuestionId: string | null;
  isVectorMatchedSimilar: boolean;
  recallStage: '24h_check' | '72h_check' | 'immediate_recall' | 'forgetting_curve';
  tags: string[];
  reasonLabel: string;
}

export interface RevisionPlanResponse {
  locked: boolean;
  tier: 'paid' | 'trial' | 'free';
  activeDaysLeft: number;
  summary: {
    totalAttemptedChapters: number;
    fadingChaptersCount: number;
    criticalChaptersCount: number;
    dueQuestionsCount: number;
    immediateRecallCount: number;
    overallRetentionPct: number;
  };
  chapters: ChapterRetentionItem[];
  questions: RevisionQuestionItem[];
}

export interface SolvedAttemptSignal {
  questionId: string;
  subject: string;
  chapter: string;
  correct: boolean;
  timeSec: number;
  solvedAt: string;
  sourceFeature: string;
}

export const SLOW_SOLVE_THRESHOLD_SEC = 120;

export function formatSourceFeatureName(feature: string): string {
  switch (feature) {
    case 'mock_test':
      return 'Mock Test';
    case 'custom_test':
      return 'Custom Test';
    case 'compete':
      return 'Compete';
    case 'question_viewer':
      return 'Question Viewer';
    case 'daily_practice':
      return 'Daily Practice';
    case 'practice':
    case 'recommendation':
      return 'Adaptive Practice';
    case 'bookmark':
      return 'Bookmarks';
    case 'similar':
      return 'Similar Questions';
    case 'revision':
      return 'Revision';
    default:
      return 'Practice';
  }
}

export function buildRecallTags(signal: SolvedAttemptSignal, recallStage: RevisionQuestionItem['recallStage']): {
  tags: string[];
  reasonLabel: string;
} {
  const sourceName = formatSourceFeatureName(signal.sourceFeature);
  const tags: string[] = [];
  let reasonLabel = '';

  if (!signal.correct) {
    const tag = `Got wrong in ${sourceName}`;
    tags.push(tag);
    reasonLabel = tag;
  } else if (signal.timeSec >= SLOW_SOLVE_THRESHOLD_SEC) {
    const mins = Math.max(2, Math.round(signal.timeSec / 60));
    const tag = `Solved slowly (${mins}m) in ${sourceName}`;
    tags.push(tag);
    reasonLabel = tag;
  } else {
    const tag = `Revision from ${sourceName}`;
    tags.push(tag);
    reasonLabel = tag;
  }

  if (recallStage === '24h_check') {
    tags.push('24h Revision Check');
  } else if (recallStage === '72h_check') {
    tags.push('72h Revision Check');
  } else if (recallStage === 'immediate_recall') {
    tags.push('Immediate Recall');
  } else {
    tags.push('Forgetting Curve');
  }

  return { tags, reasonLabel };
}

export function computeChapterRetention(
  chapter: string,
  subject: string,
  signals: SolvedAttemptSignal[],
  dueCountForChapter: number,
  nowMs = Date.now(),
): ChapterRetentionItem {
  const sorted = [...signals].sort(
    (a, b) => new Date(b.solvedAt).getTime() - new Date(a.solvedAt).getTime(),
  );
  const attemptedCount = sorted.length;
  const wrongCount = sorted.filter((s) => !s.correct).length;
  const slowCount = sorted.filter((s) => s.correct && s.timeSec >= SLOW_SOLVE_THRESHOLD_SEC).length;
  const correctCount = attemptedCount - wrongCount;
  const accuracyRatio = attemptedCount > 0 ? correctCount / attemptedCount : 0.5;
  const accuracyPct = Math.round(accuracyRatio * 100);

  const lastPracticedAt = sorted[0]?.solvedAt ?? new Date(nowMs).toISOString();
  const daysSinceLast = Math.max(
    0,
    (nowMs - new Date(lastPracticedAt).getTime()) / (1000 * 60 * 60 * 24),
  );

  // Distinct practice days boost memory stability (spaced repetition effect)
  const distinctDays = new Set(
    sorted.map((s) => s.solvedAt.slice(0, 10)),
  ).size;

  const slowPenalty = Math.min(3.5, slowCount * 0.6);
  const repetitionBonus = Math.min(12, Math.max(0, distinctDays - 1) * 2.4);
  const volumeBonus = Math.min(4, Math.log2(Math.max(1, attemptedCount)));
  const stabilityDays = Math.max(
    3.0,
    4.5 + accuracyRatio * 13.5 + repetitionBonus + volumeBonus - slowPenalty,
  );

  // Ebbinghaus exponential retention: R(t) = 100 * exp(-t / S)
  const rawRetention = 100 * Math.exp(-daysSinceLast / stabilityDays);
  // Slight penalty if there are unresolved recent mistakes
  const mistakeDrag = Math.min(14, wrongCount * 1.8);
  const retentionPct = Math.round(Math.max(12, Math.min(99, rawRetention - mistakeDrag)));

  // t_60 = -S * ln(0.6) ~= 0.5108256 * S
  const daysUntil60FromLast = stabilityDays * Math.log(100 / 60);
  const daysToDropBelow60 = Math.max(0, Math.ceil(daysUntil60FromLast - daysSinceLast));

  let status: ChapterStatus = 'healthy';
  if (retentionPct < 60) {
    status = 'critical';
  } else if (retentionPct < 80 || daysToDropBelow60 <= 5 || dueCountForChapter > 0) {
    status = 'fading';
  }

  let dropLabel: string;
  if (retentionPct < 60) {
    dropLabel = `Below 60% (${retentionPct}% retained)`;
  } else if (daysToDropBelow60 <= 0) {
    dropLabel = 'Drops below 60% today';
  } else if (daysToDropBelow60 === 1) {
    dropLabel = 'Drops below 60% in 1 day';
  } else {
    dropLabel = `Drops below 60% in ${daysToDropBelow60} days`;
  }

  return {
    chapter,
    subject,
    retentionPct,
    daysToDropBelow60,
    dropLabel,
    status,
    attemptedCount,
    wrongCount,
    dueCount: dueCountForChapter,
    accuracyPct,
    lastPracticedAt,
  };
}
