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
  averageEmbeddings,
  blendEmbeddings,
  parseEmbedding,
  rankTargetedQuestions,
} from '@/lib/insightsEngine';
import {
  findSyllabusTopicRow,
  loadSyllabusTopicEmbeddings,
  resolveDbChaptersForTopic,
} from '@/lib/topicEmbeddings';

export const dynamic = 'force-dynamic';

const QUESTION_SELECT = [
  'id',
  'question',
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
  'buddy_jeetu',
  'buddy_riya',
  'buddy_rei',
  'buddy_ritu',
  'buddy_shreya',
  'buddy_neha',
  'embedding',
].join(',');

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
        { error: 'Rookie Pass required for Weakness Practice.', locked: true },
        { status: 403 }
      );
    }

    const chapter = req.nextUrl.searchParams.get('chapter')?.trim() || '';
    const subject = req.nextUrl.searchParams.get('subject')?.trim() || '';
    const topic = req.nextUrl.searchParams.get('topic')?.trim() || '';
    const topicId = req.nextUrl.searchParams.get('topicId')?.trim() || '';
    const wrongQidsParam = req.nextUrl.searchParams.get('qids')?.trim() || '';
    const seedWrongQids = wrongQidsParam
      ? wrongQidsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // Fetch attempt history, seed wrong embeddings, and syllabus_topic_embeddings in parallel
    const [attRes, actRes, seedRes, topicRows] = await Promise.all([
      db.from('attempts').select('question_id, correct').eq('student_id', user.id).limit(500),
      db.from('user_activity').select('question_id, is_correct').eq('user_id', user.id).limit(500),
      seedWrongQids.length > 0
        ? db.from('jee_mains').select('question_id, embedding').in('question_id', seedWrongQids.slice(0, 15))
        : Promise.resolve({ data: [] }),
      loadSyllabusTopicEmbeddings(db),
    ]);

    const topicRow = findSyllabusTopicRow({
      topicRows,
      topicId,
      topic,
      subject,
      chapter,
    });
    const resolvedSubject = subject || topicRow?.subject || '';
    const resolvedTopicName = topicRow?.topic_name || topic;
    const topicEmbedding = topicRow?.embedding ?? null;

    const seenCorrectIds = new Set<string>();
    const allWrongIds = new Set<string>(seedWrongQids);
    for (const r of (attRes.data ?? []) as Array<{ question_id: string; correct: boolean }>) {
      if (r.correct) seenCorrectIds.add(r.question_id);
      else allWrongIds.add(r.question_id);
    }
    for (const r of (actRes.data ?? []) as Array<{ question_id: string; is_correct: boolean }>) {
      if (r.is_correct) seenCorrectIds.add(r.question_id);
      else allWrongIds.add(r.question_id);
    }

    const wrongEmbeddings: number[][] = [];
    for (const r of (seedRes.data ?? []) as Array<{ embedding?: unknown }>) {
      const emb = parseEmbedding(r.embedding);
      if (emb) wrongEmbeddings.push(emb);
    }

    interface CandidateRow {
      question_id: string;
      question_text?: string | null;
      solution?: string | null;
      embedding?: unknown;
      [k: string]: unknown;
    }

    let candidates: CandidateRow[] = [];

    // 1. Prefer server-side pgvector HNSW search against jee_mains when topicEmbedding is available
    const queryVec = blendEmbeddings(topicEmbedding, averageEmbeddings(wrongEmbeddings), 0.62);
    if (queryVec) {
      try {
        const dbChapters = resolveDbChaptersForTopic(chapter || topicRow?.chapter);
        const { data: rpcRows, error: rpcErr } = await db.rpc('match_questions_by_topic_embedding', {
          query_embedding: queryVec,
          match_count: 60,
          filter_subject: resolvedSubject || null,
          filter_chapter: dbChapters.length === 1 ? dbChapters[0] : null,
        });
        if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
          candidates = rpcRows as CandidateRow[];
        }
      } catch {
        // RPC optional — fall back seamlessly to direct query + JS cosine ranking
      }
    }

    // 2. Direct DB candidate fetch (resolves DB chapter aliases if syllabus unit name differs)
    if (candidates.length === 0) {
      const chapterAliases = Array.from(
        new Set([
          ...resolveDbChaptersForTopic(chapter),
          ...resolveDbChaptersForTopic(topicRow?.chapter),
        ])
      ).filter(Boolean);

      let query = db.from('jee_mains').select(QUESTION_SELECT).not('correct_option', 'is', null);
      if (chapterAliases.length === 1) {
        query = query.eq('chapter', chapterAliases[0]);
      } else if (chapterAliases.length > 1) {
        query = query.in('chapter', chapterAliases);
      } else if (resolvedSubject) {
        query = query.ilike('subject', resolvedSubject);
      }

      const { data: candRows, error: candErr } = await query.limit(220);
      if (candErr) {
        return NextResponse.json({ error: candErr.message }, { status: 500 });
      }
      candidates = (candRows ?? []) as unknown as CandidateRow[];

      // If chapter filter returned too few rows (e.g. syllabus unit label not in DB chapter column),
      // broaden to subject-level embedding match so semantic search still finds exact topic questions
      if (candidates.length < 5 && resolvedSubject) {
        const { data: subjRows } = await db
          .from('jee_mains')
          .select(QUESTION_SELECT)
          .not('correct_option', 'is', null)
          .ilike('subject', resolvedSubject)
          .limit(300);
        if (subjRows && subjRows.length > 0) {
          const seen = new Set(candidates.map((c) => c.question_id));
          for (const r of subjRows as unknown as CandidateRow[]) {
            if (!seen.has(r.question_id)) candidates.push(r);
          }
        }
      }
    }

    // If no seed embeddings were passed, pull embeddings from any wrong questions in candidates
    if (wrongEmbeddings.length === 0 && allWrongIds.size > 0) {
      for (const c of candidates) {
        if (allWrongIds.has(c.question_id)) {
          const emb = parseEmbedding(c.embedding);
          if (emb) wrongEmbeddings.push(emb);
        }
      }
    }

    // Exclude already-solved-correctly questions first; if too few remain, allow re-drilling wrong ones
    let ranked = rankTargetedQuestions({
      candidates,
      wrongEmbeddings,
      topicEmbedding,
      topic: resolvedTopicName || null,
      excludeIds: seenCorrectIds,
      limit: 10,
    });

    if (ranked.length < 5) {
      ranked = rankTargetedQuestions({
        candidates,
        wrongEmbeddings,
        topicEmbedding,
        topic: resolvedTopicName || null,
        excludeIds: new Set<string>(),
        limit: 10,
      });
    }

    // Strip raw 384-float embedding from wire payload to keep response fast & small
    const questions = ranked.map((q) => {
      const copy = { ...q };
      delete copy.embedding;
      return copy;
    });

    return NextResponse.json({
      chapter: chapter || topicRow?.chapter || '',
      subject: resolvedSubject,
      topic: resolvedTopicName,
      topicId: topicRow?.id ?? (topicId || null),
      matchedByEmbedding: Boolean(topicEmbedding),
      questions,
    });
  } catch (err) {
    console.error('[api/insights/practice] error:', err);
    return NextResponse.json({ error: 'Failed to load targeted questions' }, { status: 500 });
  }
}
