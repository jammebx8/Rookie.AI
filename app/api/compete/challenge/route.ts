import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseAdminClient,
  getSupabaseAuthClient,
  resolveUserTierServer,
} from '@/lib/tierServer';
import {
  CURATED_COMPETE_QUESTIONS,
  normaliseOptionLetter,
  type CompeteQuestion,
} from '@/lib/competeEngine';

export const dynamic = 'force-dynamic';

const SITE_URL = 'https://rookie-ai.vercel.app';

const QUESTION_SELECT =
  'id, question, question_id, question_text, option_a, option_b, option_c, option_d, correct_option, exam_shift, solution, question_img_url, option_a_img, option_b_img, option_c_img, option_d_img, subject, chapter';

function formatSubject(s: string | null | undefined): string {
  const c = String(s || '').trim();
  if (!c) return 'Physics';
  return c.charAt(0).toUpperCase() + c.slice(1).toLowerCase();
}

function isValidRow(q: Record<string, unknown>): boolean {
  const hasQ = Boolean(q.question_text || q.question);
  const hasOpts =
    Boolean(q.option_a || q.option_a_img) &&
    Boolean(q.option_b || q.option_b_img) &&
    Boolean(q.option_c || q.option_c_img) &&
    Boolean(q.option_d || q.option_d_img);
  const corr = String(q.correct_option || '')
    .toLowerCase()
    .replace(/option_?/g, '')
    .replace(/[()[\].]/g, '')
    .trim();
  return hasQ && hasOpts && ['a', 'b', 'c', 'd', '1', '2', '3', '4'].includes(corr);
}

function mapRow(q: Record<string, unknown>, idx: number): CompeteQuestion {
  return {
    id: String(q.id ?? `chq-${idx}`),
    question_id: String(q.question_id ?? `chqid-${idx}`),
    question_text: String(q.question_text || q.question || ''),
    option_a: String(q.option_a || 'Option A'),
    option_b: String(q.option_b || 'Option B'),
    option_c: String(q.option_c || 'Option C'),
    option_d: String(q.option_d || 'Option D'),
    correct_option: normaliseOptionLetter(q.correct_option as string),
    exam_shift: (q.exam_shift as string) || 'JEE Main',
    solution: (q.solution as string) || '',
    question_img_url: (q.question_img_url as string) || undefined,
    option_a_img: (q.option_a_img as string) || undefined,
    option_b_img: (q.option_b_img as string) || undefined,
    option_c_img: (q.option_c_img as string) || undefined,
    option_d_img: (q.option_d_img as string) || undefined,
    subject: formatSubject(q.subject as string),
    chapter: (q.chapter as string) || 'Core Concepts',
  };
}

function makeChallengeId(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * POST /api/compete/challenge
 * Creates a 3-question friend battle with randomly picked questions and returns the referral link.
 */

const RANDOM_SORT_COLUMNS = ['id', 'question_id', 'exam_shift'] as const;

function pickRandomSort(): { column: string; ascending: boolean } {
  const column = RANDOM_SORT_COLUMNS[Math.floor(Math.random() * RANDOM_SORT_COLUMNS.length)];
  return { column, ascending: Math.random() < 0.5 };
}

/**
 * Picks 3 random valid MCQs across all subjects — questions are random,
 * not chapter-tagged, so every challenge link feels fresh.
 */
async function fetchRandomChallengeQuestions(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any
): Promise<CompeteQuestion[]> {
  const batches = await Promise.all(
    [0, 1, 2].map(() => {
      const sort = pickRandomSort();
      return db
        .from('jee_mains')
        .select(QUESTION_SELECT)
        .not('correct_option', 'is', null)
        .or('option_a.not.is.null,option_a_img.not.is.null')
        .order(sort.column, { ascending: sort.ascending })
        .limit(40);
    })
  );

  const seenQids = new Set<string>();
  const picked: CompeteQuestion[] = [];
  for (const res of batches) {
    for (const row of (res.data ?? []) as Record<string, unknown>[]) {
      if (!isValidRow(row)) continue;
      const mapped = mapRow(row, picked.length);
      if (seenQids.has(mapped.question_id)) continue;
      seenQids.add(mapped.question_id);
      picked.push(mapped);
    }
  }

  // Fisher-Yates shuffle so the final 3 are a random draw from the pool.
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
    const admin = getSupabaseAdminClient();
    const authClient = getSupabaseAuthClient();

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data } = await authClient.auth.getUser(token);
    if (!data.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = admin ?? authClient;
    const tierState = await resolveUserTierServer(db, data.user);
    if (!tierState.hasFullAccess) {
      return NextResponse.json(
        { error: 'Rookie Pass required for Compete.', locked: true },
        { status: 403 }
      );
    }

    const creatorId = data.user.id;
    let creatorName =
      data.user.user_metadata?.full_name ||
      data.user.user_metadata?.name ||
      data.user.email?.split('@')[0] ||
      'A friend';
    let creatorAvatar: string | null =
      data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture || null;
    let creatorCoins = 0;

    const body = (await req.json().catch(() => ({}))) as {
      creatorName?: string;
      creatorAvatar?: string | null;
      creatorCoins?: number;
      creatorElo?: number;
    };

    if (body.creatorName) creatorName = body.creatorName;
    if (body.creatorAvatar !== undefined) creatorAvatar = body.creatorAvatar;
    if (typeof body.creatorCoins === 'number') creatorCoins = body.creatorCoins;
    const creatorElo = typeof body.creatorElo === 'number' ? body.creatorElo : 1200;

    if (admin) {
      const { data: uRow } = await admin
        .from('users')
        .select('name, avatar_url, rookieCoinsEarned')
        .eq('id', creatorId)
        .maybeSingle();
      if (uRow) {
        if (uRow.name) creatorName = uRow.name as string;
        if (uRow.avatar_url) creatorAvatar = uRow.avatar_url as string;
        if (typeof uRow.rookieCoinsEarned === 'number') {
          creatorCoins = uRow.rookieCoinsEarned;
        }
      }
    }

    // Pick 3 random valid questions across all subjects (no chapter tagging)
    const randomPool = await fetchRandomChallengeQuestions(db);
    const picked: CompeteQuestion[] = randomPool.slice(0, 3);

    // Pad from curated if fewer than 3
    for (const cq of CURATED_COMPETE_QUESTIONS) {
      if (picked.length >= 3) break;
      if (!picked.some((p) => p.question_id === cq.question_id)) {
        picked.push(cq);
      }
    }

    const challengeQuestions = picked.slice(0, 3);
    const questionIds = challengeQuestions.map((q) => q.question_id);
    const challengeId = makeChallengeId();

    if (admin) {
      await admin.from('analytics_events').insert({
        student_id: creatorId !== 'guest' ? creatorId : null,
        event_name: 'compete_friend_challenge_created',
        feature: 'compete',
        metadata: {
          challengeId,
          creatorId,
          creatorName,
          creatorAvatar,
          creatorCoins,
          creatorElo,
          questionIds,
        },
      });
    }

    const shareUrl = `${SITE_URL}/?challenge=${challengeId}`;
    const localUrl = `${req.nextUrl.origin}/?challenge=${challengeId}`;

    return NextResponse.json({
      challengeId,
      shareUrl,
      localUrl,
      questions: challengeQuestions,
      creator: {
        id: creatorId,
        name: creatorName,
        avatar_url: creatorAvatar,
        coins: creatorCoins,
        elo: creatorElo,
      },
    });
  } catch (err) {
    console.error('[api/compete/challenge POST]', err);
    return NextResponse.json({ error: 'Failed to create challenge' }, { status: 500 });
  }
}

/**
 * GET /api/compete/challenge?id=<challengeId>
 * Loads the challenge's 3 exact PYQs + creator info + creator's score (if played).
 */
export async function GET(req: NextRequest) {
  try {
    const challengeId = req.nextUrl.searchParams.get('id')?.trim();
    if (!challengeId) {
      return NextResponse.json({ error: 'Missing challenge id' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ error: 'Server config missing' }, { status: 500 });
    }

    const [createdRes, scoresRes] = await Promise.all([
      admin
        .from('analytics_events')
        .select('student_id, metadata, ts')
        .eq('event_name', 'compete_friend_challenge_created')
        .filter('metadata->>challengeId', 'eq', challengeId)
        .order('ts', { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from('analytics_events')
        .select('student_id, metadata, ts')
        .eq('event_name', 'compete_friend_challenge_score')
        .filter('metadata->>challengeId', 'eq', challengeId)
        .order('ts', { ascending: false })
        .limit(10),
    ]);

    if (!createdRes.data) {
      return NextResponse.json({ error: 'Challenge not found' }, { status: 404 });
    }

    const meta = (createdRes.data.metadata ?? {}) as {
      creatorId?: string;
      creatorName?: string;
      creatorAvatar?: string | null;
      creatorCoins?: number;
      creatorElo?: number;
      questionIds?: string[];
    };

    const qids = Array.isArray(meta.questionIds) ? meta.questionIds : [];
    const dbQids = qids.filter((id) => !id.startsWith('cq_'));

    const qMap = new Map<string, CompeteQuestion>();
    if (dbQids.length > 0) {
      const { data: qRows } = await admin
        .from('jee_mains')
        .select(QUESTION_SELECT)
        .in('question_id', dbQids);
      ((qRows ?? []) as Record<string, unknown>[]).forEach((r, i) => {
        const mapped = mapRow(r, i);
        qMap.set(mapped.question_id, mapped);
      });
    }
    for (const cq of CURATED_COMPETE_QUESTIONS) {
      if (!qMap.has(cq.question_id)) qMap.set(cq.question_id, cq);
    }

    const questions = qids
      .map((id) => qMap.get(id))
      .filter((q): q is CompeteQuestion => Boolean(q))
      .slice(0, 3);

    const creatorScoreEntry = (scoresRes.data ?? []).find(
      (s) => (s.metadata as { role?: string } | null)?.role === 'creator'
    );
    const creatorScoreMeta = (creatorScoreEntry?.metadata ?? null) as {
      score?: number;
      answers?: boolean[];
      avgTimeSec?: number;
    } | null;

    return NextResponse.json({
      challengeId,
      creator: {
        id: meta.creatorId || 'friend',
        name: (meta.creatorName || 'Friend').split(' ')[0],
        avatar_url: meta.creatorAvatar || null,
        coins: meta.creatorCoins || 0,
        elo: meta.creatorElo || 1200,
      },
      creatorScore: creatorScoreMeta
        ? {
            score: creatorScoreMeta.score ?? 0,
            answers: creatorScoreMeta.answers ?? [],
            avgTimeSec: creatorScoreMeta.avgTimeSec ?? 22,
          }
        : null,
      questions,
    });
  } catch (err) {
    console.error('[api/compete/challenge GET]', err);
    return NextResponse.json({ error: 'Failed to load challenge' }, { status: 500 });
  }
}

/**
 * PATCH /api/compete/challenge
 * Records a participant's score on a friend challenge.
 */
export async function PATCH(req: NextRequest) {
  try {
    const admin = getSupabaseAdminClient();
    if (!admin) return NextResponse.json({ ok: false });

    const body = (await req.json()) as {
      challengeId: string;
      userId?: string | null;
      role: 'creator' | 'challenger';
      score: number;
      answers: boolean[];
      avgTimeSec: number;
    };

    if (!body.challengeId) {
      return NextResponse.json({ error: 'Missing challengeId' }, { status: 400 });
    }

    await admin.from('analytics_events').insert({
      student_id: body.userId || null,
      event_name: 'compete_friend_challenge_score',
      feature: 'compete',
      metadata: {
        challengeId: body.challengeId,
        role: body.role,
        score: body.score,
        answers: body.answers,
        avgTimeSec: body.avgTimeSec,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
