/**
 * lib/insightsEngine.ts
 * ---------------------
 * Student Attempt Analysis, Guess vs Genuine Detection (<6s vs >=6s),
 * 384-dim Embedding Mistake Pattern Recognition, JEE 2027 Syllabus Topic Pinpointing,
 * and Topic Mastery Tracking.
 */

import {
  getTopicSearchTerms,
  matchQuestionToSyllabusTopic,
  shortTopicLabel,
} from './jeeSyllabus';

export const GUESS_THRESHOLD_SEC = 6; // < 6s = Guessed, >= 6s = Genuine Solve

export interface RawAttemptRecord {
  questionId: string;
  subject: string;
  chapter: string;
  correct: boolean;
  timeSec: number;
  solvedAt: string;
  sourceFeature: string;
}

export interface EnrichedAttempt extends RawAttemptRecord {
  unitName: string;
  topic: string;
  topicId?: string | null;
  isGuessed: boolean;
  embedding: number[] | null;
  crowdCorrectPct: number | null;
  questionText: string;
  solutionText: string;
  examShift: string | null;
}

export interface MistakePattern {
  id: string;
  title: string;
  mistakeType:
    | 'Impulsive Guessing'
    | 'Core Concept Gap'
    | 'Calculation / Method Drift'
    | 'Multi-Concept Trap'
    | 'Application & Edge-Case Slip';
  diagnosis: string;
  whatYouGetWrong: string;
  actionTip: string;
  subject: string;
  chapter: string;
  topic: string;
  topicId?: string | null;
  shortTopic: string;
  wrongCount: number;
  guessedWrongCount: number;
  genuineWrongCount: number;
  avgTimeSec: number;
  avgCrowdAccuracyPct: number | null;
  cohesionPct: number; // average cosine similarity inside cluster
  sampleQuestionIds: string[];
  sampleSnippet: string;
}

export interface TopicMasteryItem {
  id: string;
  topicId?: string | null;
  subject: string;
  chapter: string;
  unitName: string;
  topic: string;
  shortTopic: string;
  masteryPct: number;
  status: 'weak' | 'developing' | 'mastered';
  totalAttempts: number;
  genuineAttempts: number;
  genuineCorrect: number;
  genuineWrong: number;
  guessedAttempts: number;
  guessedWrong: number;
  avgTimeSec: number;
  lastAttemptAt: string;
  weaknessReason: string;
  wrongQuestionIds: string[];
}

export interface ChapterMasteryItem {
  subject: string;
  chapter: string;
  masteryPct: number;
  status: 'weak' | 'developing' | 'mastered';
  totalAttempts: number;
  wrongCount: number;
  guessedCount: number;
  weakestTopic: string | null;
  topics: TopicMasteryItem[];
}

export interface InsightsSummary {
  totalAttempts: number;
  totalWrong: number;
  totalCorrect: number;
  genuineAttempts: number;
  genuineCorrect: number;
  genuineWrong: number;
  genuineAccuracyPct: number;
  guessedAttempts: number;
  guessedCorrect: number;
  guessedWrong: number;
  guessRatePct: number;
  guessAccuracyPct: number;
  overallMasteryPct: number;
  weakTopicsCount: number;
  masteredTopicsCount: number;
  patternsDetectedCount: number;
  headlineInsight: string;
}

export interface StudentInsightsResponse {
  summary: InsightsSummary;
  patterns: MistakePattern[];
  weakTopics: TopicMasteryItem[];
  allTopics: TopicMasteryItem[];
  chapters: ChapterMasteryItem[];
  recentMistakes: Array<{
    questionId: string;
    subject: string;
    chapter: string;
    topic: string;
    shortTopic: string;
    timeSec: number;
    isGuessed: boolean;
    solvedAt: string;
    snippet: string;
  }>;
}

export function parseEmbedding(raw: unknown): number[] | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    const nums = raw.map(Number);
    return nums.length > 0 && Number.isFinite(nums[0]) ? nums : null;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(Number);
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function averageEmbeddings(vectors: number[][]): number[] | null {
  if (vectors.length === 0) return null;
  const dim = vectors[0].length;
  const sum = new Array<number>(dim).fill(0);
  let count = 0;
  for (const v of vectors) {
    if (v.length !== dim) continue;
    for (let i = 0; i < dim; i++) sum[i] += v[i];
    count++;
  }
  if (count === 0) return null;
  const avg = sum.map((s) => s / count);
  // L2 normalize for clean cosine matching
  const norm = Math.sqrt(avg.reduce((acc, x) => acc + x * x, 0));
  return norm > 0 ? avg.map((x) => x / norm) : avg;
}

export function extractCrowdCorrectPct(row: {
  correct_option?: string | null;
  option_a_percent?: number | null;
  option_b_percent?: number | null;
  option_c_percent?: number | null;
  option_d_percent?: number | null;
}): number | null {
  const letter = (row.correct_option ?? '')
    .replace(/option_?/gi, '')
    .replace(/[^a-dA-D]/g, '')
    .slice(0, 1)
    .toLowerCase();
  const val =
    letter === 'a'
      ? row.option_a_percent
      : letter === 'b'
      ? row.option_b_percent
      : letter === 'c'
      ? row.option_c_percent
      : letter === 'd'
      ? row.option_d_percent
      : null;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return Math.round(val);
  }
  return null;
}

function cleanSnippet(text: string | null | undefined, maxLen = 120): string {
  if (!text) return '';
  const cleaned = text
    .replace(/\$[^$]*\$/g, ' [expr] ')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).trimEnd() + '…';
}

function computeTopicMasteryPct(params: {
  genuineCorrect: number;
  genuineWrong: number;
  guessedCorrect: number;
  guessedWrong: number;
}): number {
  const { genuineCorrect, genuineWrong, guessedCorrect, guessedWrong } = params;
  const genuineTotal = genuineCorrect + genuineWrong;
  const effectiveCorrect = genuineCorrect * 1.0 + guessedCorrect * 0.35;
  const effectiveTotal = genuineTotal * 1.0 + guessedWrong * 0.65 + guessedCorrect * 0.65;

  if (effectiveTotal <= 0) return 0;
  if (genuineCorrect === 0 && guessedCorrect === 0) {
    // All attempts wrong -> low mastery (0-18% depending on guess vs genuine)
    return genuineWrong > 0 ? 8 : 15;
  }

  const rawRate = effectiveCorrect / effectiveTotal;
  const confidence = Math.min(1, effectiveTotal / 4);
  const score = Math.round(rawRate * 100 * (0.58 + 0.42 * confidence));
  return Math.max(5, Math.min(98, score));
}

function buildTopicWeaknessReason(t: {
  genuineWrong: number;
  guessedWrong: number;
  genuineCorrect: number;
  avgTimeSec: number;
}): string {
  if (t.guessedWrong > t.genuineWrong && t.guessedWrong >= 1) {
    return `${t.guessedWrong} rushed attempt${t.guessedWrong === 1 ? '' : 's'} — slow down and write the steps`;
  }
  if (t.genuineWrong >= 2 && t.genuineCorrect === 0) {
    return `0/${t.genuineWrong} solved correctly when properly attempted — core concept gap`;
  }
  if (t.genuineWrong >= 1 && t.avgTimeSec >= 90) {
    return `High solve time (${t.avgTimeSec}s avg) with ${t.genuineWrong} miss${t.genuineWrong === 1 ? '' : 'es'} — method/calculation friction`;
  }
  if (t.genuineWrong >= 1) {
    return `${t.genuineWrong} repeated miss${t.genuineWrong === 1 ? '' : 'es'} — needs targeted PYQ drills`;
  }
  return 'Needs more solved questions to lock in mastery';
}

/**
 * Clusters wrong attempts by 384-dim embedding cosine similarity + chapter/topic affinity,
 * producing human-readable pattern diagnoses.
 */
function buildMistakePatterns(wrongAttempts: EnrichedAttempt[]): MistakePattern[] {
  if (wrongAttempts.length === 0) return [];

  // Deduplicate by questionId (keep most recent wrong attempt)
  const byQid = new Map<string, EnrichedAttempt>();
  for (const a of wrongAttempts) {
    const prev = byQid.get(a.questionId);
    if (!prev || a.solvedAt > prev.solvedAt) byQid.set(a.questionId, a);
  }
  const uniqueWrong = Array.from(byQid.values()).sort((a, b) => b.solvedAt.localeCompare(a.solvedAt));

  interface Cluster {
    items: EnrichedAttempt[];
    centroid: number[] | null;
    sims: number[];
  }

  const clusters: Cluster[] = [];
  const SIM_THRESHOLD = 0.54;

  for (const item of uniqueWrong) {
    let bestIdx = -1;
    let bestSim = -1;

    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      // Strong semantic match via 384-dim embeddings
      if (item.embedding && c.centroid) {
        const sim = cosineSimilarity(item.embedding, c.centroid);
        if (sim >= SIM_THRESHOLD && sim > bestSim) {
          bestSim = sim;
          bestIdx = i;
        }
      } else {
        // Fallback when embedding missing: exact chapter + topic match
        const rep = c.items[0];
        if (rep.chapter === item.chapter && rep.topic === item.topic) {
          bestIdx = i;
          bestSim = 0.65;
          break;
        }
      }
    }

    if (bestIdx >= 0) {
      const target = clusters[bestIdx];
      target.items.push(item);
      if (bestSim > 0) target.sims.push(bestSim);
      const vecs = target.items.map((x) => x.embedding).filter((v): v is number[] => v !== null);
      target.centroid = averageEmbeddings(vecs);
    } else {
      clusters.push({
        items: [item],
        centroid: item.embedding,
        sims: [],
      });
    }
  }

  // Sort clusters by impact: count of wrong questions (genuine errors weighted higher)
  clusters.sort((a, b) => {
    const scoreA = a.items.reduce((s, x) => s + (x.isGuessed ? 0.8 : 1.3), 0);
    const scoreB = b.items.reduce((s, x) => s + (x.isGuessed ? 0.8 : 1.3), 0);
    return scoreB - scoreA;
  });

  return clusters.slice(0, 8).map((c, idx) => {
    const items = c.items;
    const guessedWrongCount = items.filter((i) => i.isGuessed).length;
    const genuineWrongCount = items.length - guessedWrongCount;
    const avgTimeSec = Math.round(items.reduce((s, i) => s + i.timeSec, 0) / items.length);

    const crowdVals = items
      .map((i) => i.crowdCorrectPct)
      .filter((v): v is number => typeof v === 'number');
    const avgCrowdAccuracyPct =
      crowdVals.length > 0
        ? Math.round(crowdVals.reduce((s, v) => s + v, 0) / crowdVals.length)
        : null;

    // Dominant subject, chapter, and syllabus topic in cluster
    const topicCounts = new Map<string, { count: number; subject: string; chapter: string; topic: string; topicId: string | null }>();
    for (const it of items) {
      const k = `${it.chapter}::${it.topic}`;
      const cur = topicCounts.get(k);
      if (cur) {
        cur.count++;
        if (!cur.topicId && it.topicId) cur.topicId = it.topicId;
      } else {
        topicCounts.set(k, { count: 1, subject: it.subject, chapter: it.chapter, topic: it.topic, topicId: it.topicId ?? null });
      }
    }
    const dominant = Array.from(topicCounts.values()).sort((a, b) => b.count - a.count)[0];
    const uniqueChapters = Array.from(new Set(items.map((i) => i.chapter)));
    const shortT = shortTopicLabel(dominant.topic);

    const cohesionPct =
      c.sims.length > 0
        ? Math.round((c.sims.reduce((s, v) => s + v, 0) / c.sims.length) * 100)
        : items.length > 1
        ? 68
        : 100;

    // Classify mistake type & craft specific diagnosis
    let mistakeType: MistakePattern['mistakeType'] = 'Application & Edge-Case Slip';
    let diagnosis = '';
    let actionTip = '';

    if (guessedWrongCount >= Math.ceil(items.length * 0.6) && guessedWrongCount >= 1) {
      mistakeType = 'Impulsive Guessing';
      diagnosis = `You answered ${guessedWrongCount} of ${items.length} ${shortT} questions in a rush (avg ${avgTimeSec}s). Marking options without writing the first relation is causing avoidable -1 penalties.`;
      actionTip = `Take at least 20–30s on ${dominant.chapter} to write the governing equation before picking an option.`;
    } else if (avgTimeSec >= 75 && (avgCrowdAccuracyPct === null || avgCrowdAccuracyPct >= 40)) {
      mistakeType = 'Calculation / Method Drift';
      diagnosis = `You spent an average of ${avgTimeSec}s on these ${shortT} problems${avgCrowdAccuracyPct ? ` (solved correctly by ${avgCrowdAccuracyPct}% of peers)` : ''}, meaning you know the setup but slip in intermediate algebra, units, or sign conventions.`;
      actionTip = `Do a 5-question timed drill on ${shortT} focusing on clean step-by-step substitution and sign checks.`;
    } else if (avgCrowdAccuracyPct !== null && avgCrowdAccuracyPct >= 48) {
      mistakeType = 'Core Concept Gap';
      diagnosis = `You missed ${items.length} standard ${shortT} question${items.length === 1 ? '' : 's'} that ${avgCrowdAccuracyPct}% of JEE aspirants solve correctly. There is a foundational gap in the core rule or formula here.`;
      actionTip = `Revise the core rule for ${shortT} and solve 5 foundational PYQs before moving to mixed mocks.`;
    } else if (avgCrowdAccuracyPct !== null && avgCrowdAccuracyPct < 36) {
      mistakeType = 'Multi-Concept Trap';
      diagnosis = `These ${shortT} questions are high-difficulty PYQs (only ${avgCrowdAccuracyPct}% crowd accuracy) that combine ${dominant.chapter} with edge constraints or secondary laws.`;
      actionTip = `Practice vector-matched similar variants of these exact traps to build pattern recognition.`;
    } else {
      mistakeType = 'Application & Edge-Case Slip';
      diagnosis = `Across ${items.length} similar mistake${items.length === 1 ? '' : 's'} in ${dominant.chapter}, you keep missing problems centered on ${shortT} (avg ${avgTimeSec}s).`;
      actionTip = `Target ${shortT} directly with 5 focused PYQs and re-read the full solution after any miss.`;
    }

    const whatYouGetWrong =
      uniqueChapters.length > 1
        ? `${shortT} & related concepts across ${uniqueChapters.slice(0, 2).join(' + ')}`
        : `${dominant.chapter} → ${shortT}`;

    const title =
      items.length > 1
        ? `${shortT} (${items.length} similar misses)`
        : `${dominant.chapter}: ${shortT}`;

    return {
      id: `pat_${idx}_${dominant.chapter.replace(/\W+/g, '_').toLowerCase()}`,
      title,
      mistakeType,
      diagnosis,
      whatYouGetWrong,
      actionTip,
      subject: dominant.subject,
      chapter: dominant.chapter,
      topic: dominant.topic,
      topicId: dominant.topicId,
      shortTopic: shortT,
      wrongCount: items.length,
      guessedWrongCount,
      genuineWrongCount,
      avgTimeSec,
      avgCrowdAccuracyPct,
      cohesionPct,
      sampleQuestionIds: items.map((i) => i.questionId).slice(0, 10),
      sampleSnippet: cleanSnippet(items[0].questionText, 110),
    };
  });
}

/**
 * Full analysis entry point given enriched attempts.
 */
export function buildStudentInsights(attempts: EnrichedAttempt[]): StudentInsightsResponse {
  if (attempts.length === 0) {
    return {
      summary: {
        totalAttempts: 0,
        totalWrong: 0,
        totalCorrect: 0,
        genuineAttempts: 0,
        genuineCorrect: 0,
        genuineWrong: 0,
        genuineAccuracyPct: 0,
        guessedAttempts: 0,
        guessedCorrect: 0,
        guessedWrong: 0,
        guessRatePct: 0,
        guessAccuracyPct: 0,
        overallMasteryPct: 0,
        weakTopicsCount: 0,
        masteredTopicsCount: 0,
        patternsDetectedCount: 0,
        headlineInsight: 'Solve at least 3–5 PYQs to unlock attempt-quality tracking and mistake pattern analysis.',
      },
      patterns: [],
      weakTopics: [],
      allTopics: [],
      chapters: [],
      recentMistakes: [],
    };
  }

  let totalWrong = 0;
  let totalCorrect = 0;
  let genuineAttempts = 0;
  let genuineCorrect = 0;
  let genuineWrong = 0;
  let guessedAttempts = 0;
  let guessedCorrect = 0;
  let guessedWrong = 0;

  // Topic & Chapter aggregation
  const topicMap = new Map<
    string,
    {
      topicId: string | null;
      subject: string;
      chapter: string;
      unitName: string;
      topic: string;
      totalAttempts: number;
      genuineAttempts: number;
      genuineCorrect: number;
      genuineWrong: number;
      guessedAttempts: number;
      guessedCorrect: number;
      guessedWrong: number;
      timeSum: number;
      lastAttemptAt: string;
      wrongQuestionIds: Set<string>;
    }
  >();

  const wrongList: EnrichedAttempt[] = [];

  for (const a of attempts) {
    if (a.correct) totalCorrect++;
    else {
      totalWrong++;
      wrongList.push(a);
    }

    if (a.isGuessed) {
      guessedAttempts++;
      if (a.correct) guessedCorrect++;
      else guessedWrong++;
    } else {
      genuineAttempts++;
      if (a.correct) genuineCorrect++;
      else genuineWrong++;
    }

    const key = `${a.subject}::${a.chapter}::${a.topic}`;
    let entry = topicMap.get(key);
    if (!entry) {
      entry = {
        topicId: a.topicId ?? null,
        subject: a.subject,
        chapter: a.chapter,
        unitName: a.unitName,
        topic: a.topic,
        totalAttempts: 0,
        genuineAttempts: 0,
        genuineCorrect: 0,
        genuineWrong: 0,
        guessedAttempts: 0,
        guessedCorrect: 0,
        guessedWrong: 0,
        timeSum: 0,
        lastAttemptAt: a.solvedAt,
        wrongQuestionIds: new Set<string>(),
      };
      topicMap.set(key, entry);
    } else if (!entry.topicId && a.topicId) {
      entry.topicId = a.topicId;
    }

    entry.totalAttempts++;
    entry.timeSum += a.timeSec;
    if (a.solvedAt > entry.lastAttemptAt) entry.lastAttemptAt = a.solvedAt;

    if (a.isGuessed) {
      entry.guessedAttempts++;
      if (a.correct) entry.guessedCorrect++;
      else entry.guessedWrong++;
    } else {
      entry.genuineAttempts++;
      if (a.correct) entry.genuineCorrect++;
      else entry.genuineWrong++;
    }

    if (!a.correct) {
      entry.wrongQuestionIds.add(a.questionId);
    }
  }

  const allTopics: TopicMasteryItem[] = Array.from(topicMap.entries()).map(([key, t]) => {
    const masteryPct = computeTopicMasteryPct({
      genuineCorrect: t.genuineCorrect,
      genuineWrong: t.genuineWrong,
      guessedCorrect: t.guessedCorrect,
      guessedWrong: t.guessedWrong,
    });
    const avgTimeSec = t.totalAttempts > 0 ? Math.round(t.timeSum / t.totalAttempts) : 0;
    const status: TopicMasteryItem['status'] =
      masteryPct < 55 || (t.genuineWrong >= 1 && masteryPct < 70)
        ? 'weak'
        : masteryPct >= 75 && t.genuineCorrect >= 2
        ? 'mastered'
        : 'developing';

    return {
      id: key,
      topicId: t.topicId,
      subject: t.subject,
      chapter: t.chapter,
      unitName: t.unitName,
      topic: t.topic,
      shortTopic: shortTopicLabel(t.topic),
      masteryPct,
      status,
      totalAttempts: t.totalAttempts,
      genuineAttempts: t.genuineAttempts,
      genuineCorrect: t.genuineCorrect,
      genuineWrong: t.genuineWrong,
      guessedAttempts: t.guessedAttempts,
      guessedWrong: t.guessedWrong,
      avgTimeSec,
      lastAttemptAt: t.lastAttemptAt,
      weaknessReason: buildTopicWeaknessReason({
        genuineWrong: t.genuineWrong,
        guessedWrong: t.guessedWrong,
        genuineCorrect: t.genuineCorrect,
        avgTimeSec,
      }),
      wrongQuestionIds: Array.from(t.wrongQuestionIds),
    };
  });

  // Sort weakest first (lowest mastery, most wrong)
  allTopics.sort((a, b) => {
    const aWrong = a.genuineWrong + a.guessedWrong;
    const bWrong = b.genuineWrong + b.guessedWrong;
    if (a.masteryPct !== b.masteryPct) return a.masteryPct - b.masteryPct;
    return bWrong - aWrong;
  });

  const weakTopics = allTopics.filter(
    (t) => t.status === 'weak' || t.genuineWrong > 0 || t.guessedWrong > 0
  );

  // Chapter rollups
  const chapterGroups = new Map<string, TopicMasteryItem[]>();
  for (const t of allTopics) {
    const ck = `${t.subject}::${t.chapter}`;
    const list = chapterGroups.get(ck) ?? [];
    list.push(t);
    chapterGroups.set(ck, list);
  }

  const chapters: ChapterMasteryItem[] = Array.from(chapterGroups.values()).map((topics) => {
    const subject = topics[0].subject;
    const chapter = topics[0].chapter;
    const totAtt = topics.reduce((s, t) => s + t.totalAttempts, 0);
    const gCorr = topics.reduce((s, t) => s + t.genuineCorrect, 0);
    const gWrong = topics.reduce((s, t) => s + t.genuineWrong, 0);
    const guWrong = topics.reduce((s, t) => s + t.guessedWrong, 0);
    const guCorr = topics.reduce((s, t) => s + (t.guessedAttempts - t.guessedWrong), 0);
    const masteryPct = computeTopicMasteryPct({
      genuineCorrect: gCorr,
      genuineWrong: gWrong,
      guessedCorrect: guCorr,
      guessedWrong: guWrong,
    });
    const sortedTopics = [...topics].sort((a, b) => a.masteryPct - b.masteryPct);
    const weakest = sortedTopics.find((t) => t.genuineWrong + t.guessedWrong > 0) ?? sortedTopics[0];
    const status: ChapterMasteryItem['status'] =
      masteryPct < 55 ? 'weak' : masteryPct >= 75 && gCorr >= 2 ? 'mastered' : 'developing';

    return {
      subject,
      chapter,
      masteryPct,
      status,
      totalAttempts: totAtt,
      wrongCount: gWrong + guWrong,
      guessedCount: topics.reduce((s, t) => s + t.guessedAttempts, 0),
      weakestTopic: weakest ? weakest.shortTopic : null,
      topics: sortedTopics,
    };
  });

  chapters.sort((a, b) => a.masteryPct - b.masteryPct);

  const patterns = buildMistakePatterns(wrongList);

  const totalAttempts = attempts.length;
  const genuineAccuracyPct =
    genuineAttempts > 0 ? Math.round((genuineCorrect / genuineAttempts) * 100) : 0;
  const guessRatePct =
    totalAttempts > 0 ? Math.round((guessedAttempts / totalAttempts) * 100) : 0;
  const guessAccuracyPct =
    guessedAttempts > 0 ? Math.round((guessedCorrect / guessedAttempts) * 100) : 0;
  const overallMasteryPct =
    allTopics.length > 0
      ? Math.round(allTopics.reduce((s, t) => s + t.masteryPct, 0) / allTopics.length)
      : 0;

  const weakTopicsCount = allTopics.filter((t) => t.status === 'weak').length;
  const masteredTopicsCount = allTopics.filter((t) => t.status === 'mastered').length;

  let headlineInsight = '';
  if (patterns.length > 0 && weakTopics.length > 0) {
    const topPat = patterns[0];
    if (guessRatePct >= 30 && guessedWrong >= 2) {
      headlineInsight = `${guessRatePct}% of your attempts were rushed, with only ${guessAccuracyPct}% accuracy — slowing down will boost your score immediately. Top gap: ${topPat.chapter} (${topPat.shortTopic}).`;
    } else {
      headlineInsight = `Main mistake cluster: ${topPat.chapter} → ${topPat.shortTopic} (${topPat.mistakeType}). Genuine accuracy is ${genuineAccuracyPct}% across ${genuineAttempts} real solves.`;
    }
  } else if (genuineAttempts > 0) {
    headlineInsight = `Strong control: ${genuineAccuracyPct}% genuine accuracy across ${genuineAttempts} solves with ${masteredTopicsCount} topic${masteredTopicsCount === 1 ? '' : 's'} mastered.`;
  } else {
    headlineInsight = `${guessedAttempts} rushed attempts detected. Solve step-by-step to unlock full mastery insights.`;
  }

  const recentMistakes = wrongList
    .sort((a, b) => b.solvedAt.localeCompare(a.solvedAt))
    .slice(0, 12)
    .map((m) => ({
      questionId: m.questionId,
      subject: m.subject,
      chapter: m.chapter,
      topic: m.topic,
      shortTopic: shortTopicLabel(m.topic),
      timeSec: m.timeSec,
      isGuessed: m.isGuessed,
      solvedAt: m.solvedAt,
      snippet: cleanSnippet(m.questionText, 100),
    }));

  return {
    summary: {
      totalAttempts,
      totalWrong,
      totalCorrect,
      genuineAttempts,
      genuineCorrect,
      genuineWrong,
      genuineAccuracyPct,
      guessedAttempts,
      guessedCorrect,
      guessedWrong,
      guessRatePct,
      guessAccuracyPct,
      overallMasteryPct,
      weakTopicsCount,
      masteredTopicsCount,
      patternsDetectedCount: patterns.length,
      headlineInsight,
    },
    patterns,
    weakTopics: weakTopics.slice(0, 20),
    allTopics,
    chapters,
    recentMistakes,
  };
}

export function blendEmbeddings(
  primary: number[] | null | undefined,
  secondary: number[] | null | undefined,
  primaryWeight = 0.62
): number[] | null {
  if (primary && secondary && primary.length > 0 && primary.length === secondary.length) {
    const w1 = primaryWeight;
    const w2 = 1 - primaryWeight;
    const blended = primary.map((v, i) => v * w1 + secondary[i] * w2);
    const norm = Math.sqrt(blended.reduce((acc, x) => acc + x * x, 0));
    return norm > 0 ? blended.map((x) => x / norm) : blended;
  }
  if (primary && primary.length > 0) return primary;
  if (secondary && secondary.length > 0) return secondary;
  return null;
}

/**
 * Ranks candidate questions for targeted weakness/topic practice using 384-dim embeddings:
 *   1. Semantic cosine similarity against `syllabus_topic_embeddings` vector (`topicEmbedding`)
 *   2. Cosine similarity against the student's wrong-question centroid (`wrongEmbeddings`)
 *   3. Falls back to keyword matching ONLY when embeddings are missing on topic or candidates
 */
export function rankTargetedQuestions<
  T extends {
    question_id: string;
    question_text?: string | null;
    solution?: string | null;
    embedding?: unknown;
  }
>(params: {
  candidates: T[];
  wrongEmbeddings: number[][];
  topicEmbedding?: number[] | null;
  topic?: string | null;
  excludeIds: Set<string>;
  limit?: number;
}): T[] {
  const { candidates, wrongEmbeddings, topicEmbedding = null, topic, excludeIds, limit = 10 } = params;
  const wrongCentroid = averageEmbeddings(wrongEmbeddings);
  const queryEmbedding = blendEmbeddings(topicEmbedding, wrongCentroid, 0.62);
  const terms = !queryEmbedding && topic ? getTopicSearchTerms(topic) : [];

  const scored = candidates
    .filter((q) => !excludeIds.has(q.question_id))
    .map((q) => {
      const emb = parseEmbedding(q.embedding);

      if (queryEmbedding && emb) {
        const topicSim = topicEmbedding ? cosineSimilarity(topicEmbedding, emb) : 0;
        const wrongSim = wrongCentroid ? cosineSimilarity(wrongCentroid, emb) : 0;
        const combinedSim =
          topicEmbedding && wrongCentroid
            ? topicSim * 0.62 + wrongSim * 0.38
            : cosineSimilarity(queryEmbedding, emb);
        return { q, score: combinedSim };
      }

      // Fallback only if embeddings are absent
      let keywordScore = 0;
      const fallbackTerms = terms.length > 0 ? terms : topic ? getTopicSearchTerms(topic) : [];
      if (fallbackTerms.length > 0) {
        const hay = `${q.question_text || ''} ${q.solution || ''}`.toLowerCase();
        for (const t of fallbackTerms) {
          if (hay.includes(t)) {
            keywordScore += t.length >= 7 ? 0.35 : 0.15;
          }
        }
      }

      return {
        q,
        score: Math.min(1.5, keywordScore) - 1, // Keep embedding-matched candidates ranked above fallback
      };
    });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.q);
}

export { matchQuestionToSyllabusTopic };
