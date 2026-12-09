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
  buildRecallTags,
  computeChapterRetention,
  SLOW_SOLVE_THRESHOLD_SEC,
  type ChapterRetentionItem,
  type RevisionPlanResponse,
  type RevisionQuestionItem,
  type SolvedAttemptSignal,
} from '@/lib/spacedRepetition';

export const dynamic = 'force-dynamic';

const QUESTION_SELECT = [
  'question_id',
  'question_text',
  'option_a',
  'option_b',
  'option_c',
  'option_d',
  'option_a_img',
  'option_b_img',
  'option_c_img',
  'option_d_img',
  'question_img_url',
  'correct_option',
  'exam_shift',
  'solution',
  'solution_image_url',
  'subject',
  'chapter',
  'option_a_percent',
  'option_b_percent',
  'option_c_percent',
  'option_d_percent',
  'buddy_pookie_solution',
  'buddy_goku_solution',
  'buddy_doraemon_solution',
  'buddy_monika_solution',
  'buddy_sinchan_solution',
  'buddy_nobita_solution',
  'buddy_nagato_solution',
  'buddy_sakamoto_solution',
  'buddy_light_solution',
  'buddy_megumi_solution',
  'buddy_satoru_solution',
].join(',');

function normalizeTimeSec(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

function classifyRecallStage(hoursSince: number): RevisionQuestionItem['recallStage'] {
  if (hoursSince >= 68) return '72h_check';
  if (hoursSince >= 20) return '24h_check';
  return 'immediate_recall';
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const authClient = getSupabaseAuthClient();
    const { data: { user }, error: authErr } = await authClient.auth.getUser(token);
    if (authErr || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userScopedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const db = getSupabaseAdminClient() ?? userScopedClient;
    const tierState = await resolveUserTierServer(db, user);
    const chapterFilter = req.nextUrl.searchParams.get('chapter')?.trim() || null;
    const summaryOnly = req.nextUrl.searchParams.get('summaryOnly') === '1';

    // Gather historical attempt signals across Rookie features in parallel
    const [
      attemptsRes,
      activityRes,
      testAttemptsRes,
      analyticsRes,
    ] = await Promise.all([
      db
        .from('attempts')
        .select('question_id, correct, time_taken_sec, created_at')
        .eq('student_id', user.id)
        .order('created_at', { ascending: false })
        .limit(500),
      db
        .from('user_activity')
        .select('question_id, chapter_title, subject_name, is_correct, time_spent_seconds, answered_at')
        .eq('user_id', user.id)
        .order('answered_at', { ascending: false })
        .limit(500),
      db
        .from('test_attempts')
        .select('id, config, created_at, submitted_at, status')
        .eq('user_id', user.id)
        .eq('status', 'submitted')
        .order('submitted_at', { ascending: false })
        .limit(30),
      db
        .from('analytics_events')
        .select('event_name, feature, question_id, subject, chapter, duration_ms, metadata, ts')
        .eq('student_id', user.id)
        .in('event_name', ['question_answered', 'compete_question_answered', 'revision_question_answered'])
        .order('ts', { ascending: false })
        .limit(500),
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

    const testAnswersRes = testIds.length > 0
      ? await db
          .from('test_answers')
          .select('attempt_id, question_id, is_correct, time_spent_seconds, updated_at')
          .in('attempt_id', testIds)
          .limit(800)
      : { data: [] };

    const rawSignals: SolvedAttemptSignal[] = [];
    const seenSolvedPairs = new Set<string>();
    const revisedSourceOrTargetIds = new Map<string, number>(); // question_id -> latest revision ts

    // Record completed revision answers so we don't keep nagging on recently revised questions
    for (const ev of analyticsRes.data ?? []) {
      const evName = ev.event_name as string;
      const qid = (ev.question_id as string | null) ?? '';
      const ts = new Date((ev.ts as string) || Date.now()).getTime();
      if (evName === 'revision_question_answered' && qid) {
        const meta = (ev.metadata as Record<string, unknown> | null) ?? {};
        const srcQid = typeof meta.source_question_id === 'string' ? meta.source_question_id : null;
        const prevT = revisedSourceOrTargetIds.get(qid) ?? 0;
        if (ts > prevT) revisedSourceOrTargetIds.set(qid, ts);
        if (srcQid) {
          const prevS = revisedSourceOrTargetIds.get(srcQid) ?? 0;
          if (ts > prevS) revisedSourceOrTargetIds.set(srcQid, ts);
        }
        continue;
      }

      if (!qid) continue;
      const meta = (ev.metadata as Record<string, unknown> | null) ?? {};
      const correctVal =
        typeof meta.correct === 'boolean'
          ? meta.correct
          : typeof meta.is_correct === 'boolean'
            ? meta.is_correct
            : null;
      if (correctVal === null) continue;
      const dayKey = ((ev.ts as string) || '').slice(0, 13);
      const dedupKey = `${qid}|${dayKey}|${ev.feature ?? 'practice'}`;
      if (seenSolvedPairs.has(dedupKey)) continue;
      seenSolvedPairs.add(dedupKey);
      rawSignals.push({
        questionId: qid,
        subject: (ev.subject as string) || '',
        chapter: (ev.chapter as string) || '',
        correct: correctVal,
        timeSec: normalizeTimeSec(ev.duration_ms ? Number(ev.duration_ms) / 1000 : 0),
        solvedAt: (ev.ts as string) || new Date().toISOString(),
        sourceFeature: (ev.feature as string) || (evName === 'compete_question_answered' ? 'compete' : 'question_viewer'),
      });
    }

    for (const row of testAnswersRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.is_correct !== 'boolean') continue;
      const meta = testMetaById.get(row.attempt_id as string);
      const solvedAt = (row.updated_at as string) || meta?.fallbackTime || new Date().toISOString();
      const dedupKey = `${qid}|${solvedAt.slice(0, 13)}|${meta?.feature ?? 'mock_test'}`;
      if (seenSolvedPairs.has(dedupKey)) continue;
      seenSolvedPairs.add(dedupKey);
      rawSignals.push({
        questionId: qid,
        subject: '',
        chapter: '',
        correct: row.is_correct,
        timeSec: normalizeTimeSec(row.time_spent_seconds),
        solvedAt,
        sourceFeature: meta?.feature ?? 'mock_test',
      });
    }

    for (const row of activityRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.is_correct !== 'boolean') continue;
      const solvedAt = (row.answered_at as string) || new Date().toISOString();
      const dedupKey = `${qid}|${solvedAt.slice(0, 13)}|question_viewer`;
      if (seenSolvedPairs.has(dedupKey)) continue;
      seenSolvedPairs.add(dedupKey);
      rawSignals.push({
        questionId: qid,
        subject: (row.subject_name as string) || '',
        chapter: (row.chapter_title as string) || '',
        correct: row.is_correct,
        timeSec: normalizeTimeSec(row.time_spent_seconds),
        solvedAt,
        sourceFeature: 'question_viewer',
      });
    }

    for (const row of attemptsRes.data ?? []) {
      const qid = (row.question_id as string | null) ?? '';
      if (!qid || typeof row.correct !== 'boolean') continue;
      const solvedAt = (row.created_at as string) || new Date().toISOString();
      const dedupKey = `${qid}|${solvedAt.slice(0, 13)}|practice`;
      if (seenSolvedPairs.has(dedupKey)) continue;
      seenSolvedPairs.add(dedupKey);
      rawSignals.push({
        questionId: qid,
        subject: '',
        chapter: '',
        correct: row.correct,
        timeSec: normalizeTimeSec(row.time_taken_sec),
        solvedAt,
        sourceFeature: 'practice',
      });
    }

    // Enrich missing chapter / subject from jee_mains (and jee_adv fallback)
    const missingMetaIds = Array.from(
      new Set(
        rawSignals
          .filter((s) => !s.chapter || !s.subject || s.chapter === 'Compete' || s.chapter === 'Bookmarks')
          .map((s) => s.questionId),
      ),
    ).slice(0, 250);

    const qMetaMap = new Map<string, { subject: string; chapter: string }>();
    if (missingMetaIds.length > 0) {
      const [mainsMeta, advMeta] = await Promise.all([
        db.from('jee_mains').select('question_id, subject, chapter').in('question_id', missingMetaIds),
        db.from('jee_adv').select('question_id, subject, chapter').in('question_id', missingMetaIds),
      ]);
      for (const row of [...(mainsMeta.data ?? []), ...(advMeta.data ?? [])]) {
        const qid = row.question_id as string;
        if (qid && row.chapter) {
          qMetaMap.set(qid, {
            subject: (row.subject as string) || 'General',
            chapter: row.chapter as string,
          });
        }
      }
    }

    const enrichedSignals = rawSignals
      .map((s) => {
        const lookedUp = qMetaMap.get(s.questionId);
        const chapter = lookedUp?.chapter || s.chapter;
        const subject = lookedUp?.subject || s.subject || 'Physics';
        if (!chapter || chapter === 'Compete' || chapter === 'Bookmarks') return null;
        return { ...s, chapter, subject };
      })
      .filter((s): s is SolvedAttemptSignal => s !== null);

    const nowMs = Date.now();

    // Identify recall queue signals (wrong or slow, not revised after solving)
    const latestSignalByQid = new Map<string, SolvedAttemptSignal>();
    for (const s of enrichedSignals) {
      const existing = latestSignalByQid.get(s.questionId);
      if (!existing || new Date(s.solvedAt).getTime() > new Date(existing.solvedAt).getTime()) {
        latestSignalByQid.set(s.questionId, s);
      }
    }

    const recallCandidates: Array<{
      signal: SolvedAttemptSignal;
      recallStage: RevisionQuestionItem['recallStage'];
      priority: number;
    }> = [];

    for (const sig of latestSignalByQid.values()) {
      const isWrong = !sig.correct;
      const isSlow = sig.timeSec >= SLOW_SOLVE_THRESHOLD_SEC;
      if (!isWrong && !isSlow) continue;

      const solvedMs = new Date(sig.solvedAt).getTime();
      const revisedMs = revisedSourceOrTargetIds.get(sig.questionId) ?? 0;
      if (revisedMs > solvedMs) continue; // Already revised after the miss/slow solve

      const hoursSince = Math.max(0, (nowMs - solvedMs) / (1000 * 60 * 60));
      const recallStage = classifyRecallStage(hoursSince);

      // Rank 72h & 24h checks first, then wrong over slow
      const stageWeight = recallStage === '72h_check' ? 30 : recallStage === '24h_check' ? 25 : 15;
      const wrongWeight = isWrong ? 20 : 8;
      recallCandidates.push({
        signal: sig,
        recallStage,
        priority: stageWeight + wrongWeight + Math.min(15, Math.floor(hoursSince / 24)),
      });
    }

    recallCandidates.sort((a, b) => b.priority - a.priority);

    // Group all signals by chapter to compute forgetting curve retention
    const signalsByChapter = new Map<string, { subject: string; signals: SolvedAttemptSignal[] }>();
    for (const s of enrichedSignals) {
      const entry = signalsByChapter.get(s.chapter);
      if (!entry) {
        signalsByChapter.set(s.chapter, { subject: s.subject, signals: [s] });
      } else {
        entry.signals.push(s);
      }
    }

    const dueCountByChapter = new Map<string, number>();
    for (const item of recallCandidates) {
      dueCountByChapter.set(
        item.signal.chapter,
        (dueCountByChapter.get(item.signal.chapter) ?? 0) + 1,
      );
    }

    const chapters: ChapterRetentionItem[] = [];
    for (const [chapter, group] of signalsByChapter.entries()) {
      const wrongOrSlowDue = dueCountByChapter.get(chapter) ?? 0;
      const retention = computeChapterRetention(
        chapter,
        group.subject,
        group.signals,
        wrongOrSlowDue,
        nowMs,
      );
      // Even without explicit wrong Qs, fading/critical chapters owe at least 2 forgetting-curve refresher Qs
      if (retention.dueCount === 0 && (retention.status === 'critical' || retention.status === 'fading')) {
        retention.dueCount = Math.min(3, Math.max(1, Math.ceil((80 - retention.retentionPct) / 15)));
      }
      chapters.push(retention);
    }

    // Sort chapters: critical first, then fading, then healthy; lowest retention first
    const statusOrder = { critical: 0, fading: 1, healthy: 2 };
    chapters.sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      if (a.retentionPct !== b.retentionPct) return a.retentionPct - b.retentionPct;
      return b.dueCount - a.dueCount;
    });

    const fadingChaptersCount = chapters.filter((c) => c.status === 'fading' || c.status === 'critical').length;
    const criticalChaptersCount = chapters.filter((c) => c.status === 'critical').length;
    const dueQuestionsCount = chapters.reduce((acc, c) => acc + c.dueCount, 0);
    const overallRetentionPct = chapters.length > 0
      ? Math.round(chapters.reduce((acc, c) => acc + c.retentionPct, 0) / chapters.length)
      : 100;

    const baseResponse: RevisionPlanResponse = {
      locked: !tierState.hasFullAccess,
      tier: tierState.tier,
      activeDaysLeft: tierState.activeDaysLeft,
      summary: {
        totalAttemptedChapters: chapters.length,
        fadingChaptersCount,
        criticalChaptersCount,
        dueQuestionsCount,
        immediateRecallCount: recallCandidates.length,
        overallRetentionPct,
      },
      chapters: chapters.slice(0, 12),
      questions: [],
    };

    // Day-5 lock teaser: free users see decaying chapters & due count, but questions require Rookie Pass
    if (!tierState.hasFullAccess || summaryOnly) {
      return NextResponse.json(baseResponse);
    }

    // Build playable revision queue (vector-matched similar questions + forgetting curve chapter questions)
    const filteredRecall = chapterFilter
      ? recallCandidates.filter((c) => c.signal.chapter === chapterFilter)
      : recallCandidates;

    const recallSlice = filteredRecall.slice(0, 8);
    const sourceQids = recallSlice.map((c) => c.signal.questionId);
    const excludedIds = new Set<string>([
      ...enrichedSignals.map((s) => s.questionId),
      ...Array.from(revisedSourceOrTargetIds.keys()),
    ]);
    const pickedIds = new Set<string>();
    const revisionQuestions: RevisionQuestionItem[] = [];

    if (sourceQids.length > 0) {
      const { data: srcEmbeddings } = await db
        .from('jee_mains')
        .select('question_id, embedding, subject, chapter')
        .in('question_id', sourceQids);

      const srcMap = new Map<string, { embedding: unknown; subject: string | null; chapter: string | null }>();
      for (const row of srcEmbeddings ?? []) {
        srcMap.set(row.question_id as string, {
          embedding: row.embedding,
          subject: (row.subject as string | null) ?? null,
          chapter: (row.chapter as string | null) ?? null,
        });
      }

      const simMatches = await Promise.all(
        recallSlice.map(async (item) => {
          const src = srcMap.get(item.signal.questionId);
          if (!src?.embedding) {
            return { item, matchedId: null as string | null, isVector: false };
          }
          try {
            const { data: matched } = await db.rpc('match_jee_mains', {
              query_embedding: src.embedding,
              match_count: 6,
              filter_subject: null,
              filter_chapter: null,
            });
            const list = Array.isArray(matched) ? (matched as Array<{ question_id: string }>) : [];
            const candidate = list.find(
              (m) => m.question_id !== item.signal.questionId && !excludedIds.has(m.question_id) && !pickedIds.has(m.question_id),
            ) ?? list.find((m) => m.question_id !== item.signal.questionId && !pickedIds.has(m.question_id));
            return {
              item,
              matchedId: candidate?.question_id ?? null,
              isVector: Boolean(candidate?.question_id),
            };
          } catch {
            return { item, matchedId: null as string | null, isVector: false };
          }
        }),
      );

      const candidateIds = simMatches
        .map((m) => m.matchedId)
        .filter((id): id is string => Boolean(id));

      const fullRowsMap = new Map<string, Record<string, unknown>>();
      if (candidateIds.length > 0) {
        const { data: qRows } = await db
          .from('jee_mains')
          .select(QUESTION_SELECT)
          .in('question_id', candidateIds);
        for (const r of (qRows ?? []) as unknown as Array<Record<string, unknown>>) {
          fullRowsMap.set(r.question_id as string, r);
        }
      }

      for (const m of simMatches) {
        const row = m.matchedId ? fullRowsMap.get(m.matchedId) : undefined;
        if (!row) continue;
        const qid = row.question_id as string;
        if (pickedIds.has(qid)) continue;
        pickedIds.add(qid);
        const { tags, reasonLabel } = buildRecallTags(m.item.signal, m.item.recallStage);
        revisionQuestions.push({
          ...(row as unknown as Omit<RevisionQuestionItem, 'sourceFeature' | 'sourceQuestionId' | 'isVectorMatchedSimilar' | 'recallStage' | 'tags' | 'reasonLabel'>),
          sourceFeature: m.item.signal.sourceFeature,
          sourceQuestionId: m.item.signal.questionId,
          isVectorMatchedSimilar: m.isVector,
          recallStage: m.item.recallStage,
          tags: m.isVector ? [...tags, 'Similar Variant'] : tags,
          reasonLabel,
        });
      }
    }

    // Fill remaining slots (up to 12) from fading/critical chapters so students can reinforce decaying topics
    const targetChapters = chapterFilter
      ? [chapterFilter]
      : chapters.filter((c) => c.status !== 'healthy').slice(0, 4).map((c) => c.chapter);
    const chaptersToFill = targetChapters.length > 0
      ? targetChapters
      : chapters.slice(0, 3).map((c) => c.chapter);

    if (revisionQuestions.length < 12 && chaptersToFill.length > 0) {
      const { data: chapterRows } = await db
        .from('jee_mains')
        .select(QUESTION_SELECT)
        .in('chapter', chaptersToFill)
        .limit(40);

      for (const raw of (chapterRows ?? []) as unknown as Array<Record<string, unknown>>) {
        if (revisionQuestions.length >= 12) break;
        const qid = raw.question_id as string;
        if (!qid || pickedIds.has(qid) || excludedIds.has(qid)) continue;
        pickedIds.add(qid);
        const ch = (raw.chapter as string) || 'Revision';
        const chStats = chapters.find((c) => c.chapter === ch);
        const tagPct = chStats ? `${chStats.retentionPct}% retention` : 'Forgetting Curve';
        revisionQuestions.push({
          ...(raw as unknown as Omit<RevisionQuestionItem, 'sourceFeature' | 'sourceQuestionId' | 'isVectorMatchedSimilar' | 'recallStage' | 'tags' | 'reasonLabel'>),
          sourceFeature: 'revision',
          sourceQuestionId: null,
          isVectorMatchedSimilar: false,
          recallStage: 'forgetting_curve',
          tags: ['Forgetting Curve', tagPct],
          reasonLabel: chStats ? `${ch}: ${chStats.dropLabel}` : 'Spaced Repetition Refresher',
        });
      }
    }

    return NextResponse.json({
      ...baseResponse,
      questions: revisionQuestions,
    });
  } catch (err) {
    console.error('[api/revision/plan] Error:', err);
    return NextResponse.json({ error: 'Failed to build revision plan' }, { status: 500 });
  }
}
