/**
 * lib/topicEmbeddings.ts
 * ----------------------
 * Semantic 384-dim embedding matching against `public.syllabus_topic_embeddings`.
 *
 * Replaces keyword-based topic matching (`TOPIC_KEYWORD_OVERRIDES` / `getTopicSearchTerms`)
 * whenever 384-dim embeddings are available on questions and syllabus topics.
 * Falls back gracefully to deterministic syllabus matching only when embeddings are missing.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DB_CHAPTER_TO_SYLLABUS_UNITS,
  matchQuestionToSyllabusTopic,
} from './jeeSyllabus';
import { cosineSimilarity, parseEmbedding } from './insightsEngine';

export interface SyllabusTopicEmbeddingRow {
  id: string;
  subject: string;
  chapter: string;
  topic_name: string;
  description: string | null;
  embedding: number[];
}

interface CacheState {
  rows: SyllabusTopicEmbeddingRow[];
  expiresAt: number;
}

const TOPIC_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
let cachedTopics: CacheState | null = null;

function normStr(s: string | null | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSubjectName(subject: string | null | undefined): string {
  const s = (subject ?? '').toLowerCase();
  if (s.includes('phys')) return 'physics';
  if (s.includes('chem')) return 'chemistry';
  if (s.includes('math')) return 'maths';
  return normStr(subject);
}

/**
 * Given a DB chapter (e.g. "Units & Measurements" or "Current Electricity"),
 * returns normalized candidate chapter/unit names that could appear in `syllabus_topic_embeddings.chapter`.
 */
function getNormalizedChapterAliases(chapter: string): Set<string> {
  const aliases = new Set<string>();
  const base = normStr(chapter);
  if (base) aliases.add(base);

  const mappedUnits = DB_CHAPTER_TO_SYLLABUS_UNITS[chapter];
  if (mappedUnits) {
    for (const u of mappedUnits) {
      aliases.add(normStr(u));
    }
  }

  // Also include reverse matches in case `chapter` is already a syllabus unit name
  for (const [dbCh, units] of Object.entries(DB_CHAPTER_TO_SYLLABUS_UNITS)) {
    if (normStr(dbCh) === base || units.some((u) => normStr(u) === base)) {
      aliases.add(normStr(dbCh));
      for (const u of units) aliases.add(normStr(u));
    }
  }

  return aliases;
}

/**
 * Given a chapter/unit name (from DB or `syllabus_topic_embeddings.chapter`),
 * returns the matching `jee_mains.chapter` value(s) for querying questions.
 */
export function resolveDbChaptersForTopic(chapter: string | null | undefined): string[] {
  if (!chapter?.trim()) return [];
  const raw = chapter.trim();
  const base = normStr(raw);
  const matches = new Set<string>();

  if (DB_CHAPTER_TO_SYLLABUS_UNITS[raw]) {
    matches.add(raw);
  }

  for (const [dbCh, units] of Object.entries(DB_CHAPTER_TO_SYLLABUS_UNITS)) {
    if (normStr(dbCh) === base || units.some((u) => normStr(u) === base)) {
      matches.add(dbCh);
    }
  }

  if (matches.size === 0) matches.add(raw);
  return Array.from(matches);
}

/**
 * Loads all rows from `public.syllabus_topic_embeddings` with an in-memory TTL cache.
 */
export async function loadSyllabusTopicEmbeddings(
  db: SupabaseClient,
  forceRefresh = false
): Promise<SyllabusTopicEmbeddingRow[]> {
  if (!forceRefresh && cachedTopics && Date.now() < cachedTopics.expiresAt) {
    return cachedTopics.rows;
  }

  try {
    const { data, error } = await db
      .from('syllabus_topic_embeddings')
      .select('id, subject, chapter, topic_name, description, embedding')
      .limit(2000);

    if (error || !data) {
      return cachedTopics?.rows ?? [];
    }

    const parsed: SyllabusTopicEmbeddingRow[] = [];
    for (const r of data as Array<{
      id: string;
      subject: string;
      chapter: string;
      topic_name: string;
      description?: string | null;
      embedding?: unknown;
    }>) {
      const emb = parseEmbedding(r.embedding);
      if (!emb || emb.length === 0) continue;
      parsed.push({
        id: r.id,
        subject: r.subject,
        chapter: r.chapter,
        topic_name: r.topic_name,
        description: r.description ?? null,
        embedding: emb,
      });
    }

    if (parsed.length > 0) {
      cachedTopics = {
        rows: parsed,
        expiresAt: Date.now() + TOPIC_CACHE_TTL_MS,
      };
    }

    return parsed;
  } catch {
    return cachedTopics?.rows ?? [];
  }
}

function filterTopicPool(
  rows: SyllabusTopicEmbeddingRow[],
  subject?: string | null,
  chapter?: string | null
): SyllabusTopicEmbeddingRow[] {
  if (rows.length === 0) return [];

  const subjKey = normalizeSubjectName(subject);
  const subjectPool = subjKey
    ? rows.filter((r) => normalizeSubjectName(r.subject) === subjKey)
    : rows;
  const activeSubjectPool = subjectPool.length > 0 ? subjectPool : rows;

  if (!chapter?.trim()) return activeSubjectPool;

  const aliases = getNormalizedChapterAliases(chapter);
  const exactOrAlias = activeSubjectPool.filter((r) => {
    const rNorm = normStr(r.chapter);
    if (aliases.has(rNorm)) return true;
    for (const a of aliases) {
      if (a.length >= 5 && (rNorm.includes(a) || a.includes(rNorm))) return true;
    }
    return false;
  });

  if (exactOrAlias.length > 0) return exactOrAlias;

  // Fallback to token overlap within the subject's chapters before scanning whole subject
  const chTokens = normStr(chapter)
    .split(' ')
    .filter((w) => w.length > 3);
  if (chTokens.length > 0) {
    const tokenMatches = activeSubjectPool.filter((r) => {
      const rNorm = normStr(r.chapter);
      return chTokens.some((tok) => rNorm.includes(tok));
    });
    if (tokenMatches.length > 0) return tokenMatches;
  }

  return activeSubjectPool;
}

/**
 * Classifies a question to the closest syllabus topic in `syllabus_topic_embeddings`
 * via 384-dim cosine similarity (subject/chapter-scoped first, semantic fallback).
 * Falls back to `matchQuestionToSyllabusTopic` only when question embedding or topic rows are unavailable.
 */
export function matchQuestionToTopicEmbedding(params: {
  topicRows: SyllabusTopicEmbeddingRow[];
  questionEmbedding: number[] | null;
  subject: string;
  chapter: string;
  questionText?: string | null;
  solutionText?: string | null;
}): {
  topicId: string | null;
  unitName: string;
  topic: string;
  confidence: number;
  usedEmbedding: boolean;
} {
  const { topicRows, questionEmbedding, subject, chapter, questionText, solutionText } = params;

  if (questionEmbedding && questionEmbedding.length > 0 && topicRows.length > 0) {
    const pool = filterTopicPool(topicRows, subject, chapter);
    let best: SyllabusTopicEmbeddingRow | null = null;
    let bestSim = -1;

    for (const row of pool) {
      const sim = cosineSimilarity(questionEmbedding, row.embedding);
      if (sim > bestSim) {
        bestSim = sim;
        best = row;
      }
    }

    if (best) {
      return {
        topicId: best.id,
        unitName: best.chapter || chapter,
        topic: best.topic_name,
        confidence: Math.max(0.1, Math.min(0.99, Number(((bestSim + 1) / 2).toFixed(3)))),
        usedEmbedding: true,
      };
    }
  }

  const fb = matchQuestionToSyllabusTopic({
    subject,
    chapter,
    questionText,
    solutionText,
  });
  return {
    topicId: null,
    unitName: fb.unitName,
    topic: fb.topic,
    confidence: fb.confidence,
    usedEmbedding: false,
  };
}

/**
 * Looks up a target syllabus topic row (and its 384-dim embedding) by `topicId` or `topic` name.
 */
export function findSyllabusTopicRow(params: {
  topicRows: SyllabusTopicEmbeddingRow[];
  topicId?: string | null;
  topic?: string | null;
  subject?: string | null;
  chapter?: string | null;
}): SyllabusTopicEmbeddingRow | null {
  const { topicRows, topicId, topic, subject, chapter } = params;
  if (topicRows.length === 0) return null;

  if (topicId?.trim()) {
    const byId = topicRows.find((r) => r.id === topicId.trim());
    if (byId) return byId;
  }

  if (!topic?.trim()) return null;

  const targetNorm = normStr(topic);
  const pool = filterTopicPool(topicRows, subject, chapter);

  // 1. Exact normalized match in chapter/subject pool
  const exactInPool = pool.find((r) => normStr(r.topic_name) === targetNorm);
  if (exactInPool) return exactInPool;

  // 2. Exact normalized match across all rows
  const exactGlobal = topicRows.find((r) => normStr(r.topic_name) === targetNorm);
  if (exactGlobal) return exactGlobal;

  // 3. Partial / prefix match in pool (handles truncated labels like shortTopicLabel)
  const partialInPool = pool.find((r) => {
    const rNorm = normStr(r.topic_name);
    return rNorm.includes(targetNorm) || targetNorm.includes(rNorm);
  });
  if (partialInPool) return partialInPool;

  // 4. Token overlap inside pool
  const tokens = targetNorm.split(' ').filter((t) => t.length >= 3);
  if (tokens.length > 0) {
    let best: SyllabusTopicEmbeddingRow | null = null;
    let bestHits = 0;
    for (const r of pool) {
      const rNorm = normStr(`${r.topic_name} ${r.description ?? ''}`);
      let hits = 0;
      for (const tok of tokens) {
        if (rNorm.includes(tok)) hits++;
      }
      if (hits > bestHits) {
        bestHits = hits;
        best = r;
      }
    }
    if (best && bestHits > 0) return best;
  }

  return null;
}
