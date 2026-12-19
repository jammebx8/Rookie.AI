import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  getSupabaseAdminClient,
  getSupabaseAuthClient,
  resolveUserTierServer,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '@/lib/tierServer';
import {
  buildStudentInsights,
  extractCrowdCorrectPct,
  GUESS_THRESHOLD_SEC,
  parseEmbedding,
  type EnrichedAttempt,
  type RawAttemptRecord,
} from '@/lib/insightsEngine';
import {
  loadSyllabusTopicEmbeddings,
  matchQuestionToTopicEmbedding,
} from '@/lib/topicEmbeddings';

export const dynamic = 'force-dynamic';

function normalizeTimeSec(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const authClient = getSupabaseAuthClient();
    const {
      data: { user },
      error: authErr,
    } = await authClient.auth.getUser(token);
    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userScopedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const db = getSupabaseAdminClient() ?? userScopedClient;

    const tierState = await resolveUserTierServer(db, user);
    if (!tierState.hasFullAccess) {
      return NextResponse.json(
        { error: 'Rookie Pass required for Weakness Insights.', locked: true },
        { status: 403 }
      );
    }

    // 1. Gather all historical attempts + syllabus topic embeddings in parallel
    const [attemptsRes, activityRes, testAttemptsRes, analyticsRes, topicRows] = await Promise.all([
      db
        .from('attempts')
        .select('question_id, correct, time_taken_sec, created_at')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false })
        .limit(600),
      db
        .from('user_activity')
        .select('question_id, chapter_title, subject_name, is_correct, time_spent_seconds, answered_at')
        .eq('user_id', user.id)
        .order('answered_at', { ascending: false })
        .limit(600),
      db
        .from('test_attempts')
        .select('id, config, created_at, submitted_at, status')
        .eq('user_id', user.id)
        .eq('status', 'submitted')
        .order('submitted_at', { ascending: false })
        .limit(40),
      db
        .from('analytics_events')
        .select('event_name, feature, question_id, subject, chapter, duration_ms, metadata, ts')
        .eq('student_id', user.id)
        .in('event_name', [
          'question_answered',
          'compete_question_answered',
          'revision_question_answered',
          'insights_question_answered',
        ])
        .order('ts', { ascending: false })
        .limit(600),
      loadSyllabusTopicEmbeddings(db),
    ]);

    const testIds = (testAttemptsRes.data ?? []).map((t) => t.id as string);
    const testMetaById = new Map<string, { feature: string; fallbackTime: string }>();
    for (const t of testAttemptsRes.data ?? []) {
      const cfg = (t.config as Record<string, unknown> | null) ?? {};
      testMetaById.set(t.id as string, {
        feature: cfg.isPyq ? 'mock_test' : 'custom_test',
        fallbackTime: (t.submitted_at as string) || (t.created_at as string) || new Date().toISOString(),
      });
    }

    const testAnswersRes =
      testIds.length > 0
        ? await db
            .from('test_answers')
            .select('attempt_id, question_id, is_correct, time_spent_seconds, updated_at')
            .in('attempt_id', testIds)
            .limit(1000)
        : { data: [] };

    const rawSignals: RawAttemptRecord[] = [];
    // Deduplicate same question solved in the same minute/hour window across overlapping tables,
    // preferring records that carry actual non-zero timing.
    const dedupMap = new Map<string, RawAttemptRecord>();
    const addSignal = (sig: RawAttemptRecord) => {
      if (!sig.questionId) return;
      const bucket = `${sig.questionId}|${sig.solvedAt.slice(0, 16)}|${sig.correct}`;
      const existing = dedupMap.get(bucket);
      if (!existing || (existing.timeSec === 0 && sig.timeSec > 0)) {
        dedupMap.set(bucket, sig);
      }
    };

    for (const row of attemptsRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.correct !== 'boolean') continue;
      addSignal({
        questionId: qid,
        subject: '',
        chapter: '',
        correct: row.correct,
        timeSec: normalizeTimeSec(row.time_taken_sec),
        solvedAt: (row.created_at as string) || new Date().toISOString(),
        sourceFeature: 'practice',
      });
    }

    for (const row of activityRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.is_correct !== 'boolean') continue;
      addSignal({
        questionId: qid,
        subject: (row.subject_name as string) || '',
        chapter: (row.chapter_title as string) || '',
        correct: row.is_correct,
        timeSec: normalizeTimeSec(row.time_spent_seconds),
        solvedAt: (row.answered_at as string) || new Date().toISOString(),
        sourceFeature: 'question_viewer',
      });
    }

    for (const row of testAnswersRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.is_correct !== 'boolean') continue;
      const meta = testMetaById.get(row.attempt_id as string);
      addSignal({
        questionId: qid,
        subject: '',
        chapter: '',
        correct: row.is_correct,
        timeSec: normalizeTimeSec(row.time_spent_seconds),
        solvedAt: (row.updated_at as string) || meta?.fallbackTime || new Date().toISOString(),
        sourceFeature: meta?.feature ?? 'mock_test',
      });
    }

    for (const ev of analyticsRes.data ?? []) {
      const qid = (ev.question_id as string | null) ?? '';
      if (!qid) continue;
      const meta = (ev.metadata as Record<string, unknown> | null) ?? {};
      const correctVal =
        typeof meta.correct === 'boolean'
          ? meta.correct
          : typeof meta.is_correct === 'boolean'
          ? meta.is_correct
          : null;
      if (correctVal === null) continue;
      addSignal({
        questionId: qid,
        subject: (ev.subject as string) || '',
        chapter: (ev.chapter as string) || '',
        correct: correctVal,
        timeSec: normalizeTimeSec(ev.duration_ms ? Number(ev.duration_ms) / 1000 : 0),
        solvedAt: (ev.ts as string) || new Date().toISOString(),
        sourceFeature: (ev.feature as string) || 'question_viewer',
      });
    }

    rawSignals.push(...dedupMap.values());

    // 2. Fetch question metadata + 384-dim embeddings + solutions for all unique question_ids
    const uniqueQids = Array.from(new Set(rawSignals.map((s) => s.questionId))).slice(0, 350);

    interface QMeta {
      question_id: string;
      subject: string | null;
      chapter: string | null;
      question_text: string | null;
      solution: string | null;
      exam_shift: string | null;
      correct_option: string | null;
      option_a_percent: number | null;
      option_b_percent: number | null;
      option_c_percent: number | null;
      option_d_percent: number | null;
      embedding?: unknown;
    }

    const qMetaMap = new Map<string, QMeta>();
    if (uniqueQids.length > 0) {
      // Chunk into batches of 150 to keep URL/IN payload safe
      const chunks: string[][] = [];
      for (let i = 0; i < uniqueQids.length; i += 150) {
        chunks.push(uniqueQids.slice(i, i + 150));
      }

      const mainsResults = await Promise.all(
        chunks.map((chunk) =>
          db
            .from('jee_mains')
            .select(
              'question_id, subject, chapter, question_text, solution, exam_shift, correct_option, option_a_percent, option_b_percent, option_c_percent, option_d_percent, embedding'
            )
            .in('question_id', chunk)
        )
      );

      for (const res of mainsResults) {
        for (const row of (res.data ?? []) as QMeta[]) {
          if (row.question_id) qMetaMap.set(row.question_id, row);
        }
      }

      const missingIds = uniqueQids.filter((id) => !qMetaMap.has(id));
      if (missingIds.length > 0) {
        const { data: advData } = await db
          .from('jee_adv')
          .select('question_id, subject, chapter, question_text, solution, exam_shift, correct_option')
          .in('question_id', missingIds.slice(0, 150));
        for (const row of (advData ?? []) as QMeta[]) {
          if (row.question_id) qMetaMap.set(row.question_id, row);
        }
      }
    }

    // 3. Enrich every attempt with syllabus topic + embedding + guess classification
    const enriched: EnrichedAttempt[] = [];
    for (const sig of rawSignals) {
      const qm = qMetaMap.get(sig.questionId);
      const subjectRaw = qm?.subject || sig.subject || 'Physics';
      const chapterRaw = qm?.chapter || sig.chapter || '';
      if (!chapterRaw || chapterRaw === 'Compete' || chapterRaw === 'Bookmarks') continue;

      const subjectNorm =
        subjectRaw.charAt(0).toUpperCase() + subjectRaw.slice(1).toLowerCase();

      const emb = parseEmbedding(qm?.embedding);
      const topicMatch = matchQuestionToTopicEmbedding({
        topicRows,
        questionEmbedding: emb,
        subject: subjectNorm,
        chapter: chapterRaw,
        questionText: qm?.question_text,
        solutionText: qm?.solution,
      });

      enriched.push({
        ...sig,
        subject: subjectNorm,
        chapter: chapterRaw,
        unitName: topicMatch.unitName,
        topic: topicMatch.topic,
        topicId: topicMatch.topicId,
        isGuessed: sig.timeSec < GUESS_THRESHOLD_SEC,
        embedding: emb,
        crowdCorrectPct: qm ? extractCrowdCorrectPct(qm) : null,
        questionText: qm?.question_text ?? '',
        solutionText: qm?.solution ?? '',
        examShift: qm?.exam_shift ?? null,
      });
    }

    const insights = buildStudentInsights(enriched);

    // 4. Persist/update topic mastery snapshot in user.app_metadata (non-blocking if admin key present)
    const admin = getSupabaseAdminClient();
    if (admin && insights.allTopics.length > 0) {
      void (async () => {
        try {
          const existingMeta = (user.app_metadata as Record<string, unknown>) ?? {};
          await admin.auth.admin.updateUserById(user.id, {
            app_metadata: {
              ...existingMeta,
              topic_mastery_snapshot: {
                updated_at: new Date().toISOString(),
                overall_mastery_pct: insights.summary.overallMasteryPct,
                genuine_accuracy_pct: insights.summary.genuineAccuracyPct,
                guess_rate_pct: insights.summary.guessRatePct,
                weak_topics: insights.weakTopics.slice(0, 8).map((t) => ({
                  topic_id: t.topicId ?? null,
                  chapter: t.chapter,
                  topic: t.shortTopic,
                  mastery_pct: t.masteryPct,
                })),
              },
            },
          });
        } catch {
          // non-fatal
        }
      })();
    }

    return NextResponse.json(insights);
  } catch (err) {
    console.error('[api/insights] error:', err);
    return NextResponse.json({ error: 'Failed to analyze insights' }, { status: 500 });
  }
}
