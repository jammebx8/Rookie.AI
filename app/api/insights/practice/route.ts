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
  parseEmbedding,
  rankTargetedQuestions,
} from '@/lib/insightsEngine';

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
    const wrongQidsParam = req.nextUrl.searchParams.get('qids')?.trim() || '';
    const seedWrongQids = wrongQidsParam
      ? wrongQidsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // Fetch already-attempted question_ids so targeted practice prioritizes unseen questions
    const [attRes, actRes, seedRes] = await Promise.all([
      db.from('attempts').select('question_id, correct').eq('student_id', user.id).limit(500),
      db.from('user_activity').select('question_id, is_correct').eq('user_id', user.id).limit(500),
      seedWrongQids.length > 0
        ? db.from('jee_mains').select('question_id, embedding').in('question_id', seedWrongQids.slice(0, 15))
        : Promise.resolve({ data: [] }),
    ]);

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

    // Fetch chapter candidates (or subject fallback)
    let query = db.from('jee_mains').select(QUESTION_SELECT).not('correct_option', 'is', null);
    if (chapter) {
      query = query.eq('chapter', chapter);
    } else if (subject) {
      query = query.ilike('subject', subject);
    }
    const { data: candRows, error: candErr } = await query.limit(180);

    if (candErr) {
      return NextResponse.json({ error: candErr.message }, { status: 500 });
    }

    interface CandidateRow {
      question_id: string;
      question_text?: string | null;
      solution?: string | null;
      embedding?: unknown;
      [k: string]: unknown;
    }

    const candidates = (candRows ?? []) as unknown as CandidateRow[];

    // If no seed embeddings were passed, pull embeddings from any wrong questions inside this chapter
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
      topic: topic || null,
      excludeIds: seenCorrectIds,
      limit: 10,
    });

    if (ranked.length < 5) {
      ranked = rankTargetedQuestions({
        candidates,
        wrongEmbeddings,
        topic: topic || null,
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
      chapter,
      subject,
      topic,
      questions,
    });
  } catch (err) {
    console.error('[api/insights/practice] error:', err);
    return NextResponse.json({ error: 'Failed to load targeted questions' }, { status: 500 });
  }
}
