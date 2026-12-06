import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ6Y2l6d2FjamV4b2xrampjemJ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDU0MTA2ODMsImV4cCI6MjA2MDk4NjY4M30.I5TO7lLOuBwe6T5wllcx3FK_is0pammMtVw-oevfTws';

const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const hasServiceRole =
  Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
  process.env.SUPABASE_SERVICE_ROLE_KEY !== 'placeholder_service_role_key';

const supabaseAdmin = hasServiceRole
  ? createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

export async function GET(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization') ?? '';
    const token = auth.replace('Bearer ', '').trim();
    if (!token) {
      return NextResponse.json({
        hardLimitEnabled: false,
        dailyLimit: 3,
        enabledAt: null,
        usedTodayCount: 0,
        usedQids: [],
      });
    }

    const { data: authData, error: authErr } = await supabaseAuth.auth.getUser(token);
    if (authErr || !authData.user) {
      return NextResponse.json({
        hardLimitEnabled: false,
        dailyLimit: 3,
        enabledAt: null,
        usedTodayCount: 0,
        usedQids: [],
      });
    }

    const user = authData.user;
    const hardLimitMeta = (user.app_metadata as Record<string, unknown> | undefined)?.hard_limit as
      | { enabled?: boolean; daily_limit?: number; enabled_at?: string | null }
      | undefined;

    const hardLimitEnabled = Boolean(hardLimitMeta?.enabled);
    const dailyLimit = Number(hardLimitMeta?.daily_limit) || 3;
    const enabledAt = hardLimitMeta?.enabled_at ?? null;

    // Also compute today's distinct solved question_ids across attempts, user_activity,
    // test_answers, and analytics_events (compete) using service role if available,
    // or user-scoped client for RLS-readable tables.
    const dbClient =
      supabaseAdmin ??
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const sinceISO = todayStart.toISOString();

    const [attemptsRes, activityRes, testsRes, aeCompeteRes] = await Promise.all([
      dbClient
        .from('attempts')
        .select('question_id, created_at')
        .eq('student_id', user.id)
        .gte('created_at', sinceISO)
        .order('created_at', { ascending: true })
        .limit(50),
      dbClient
        .from('user_activity')
        .select('question_id, answered_at')
        .eq('user_id', user.id)
        .gte('answered_at', sinceISO)
        .order('answered_at', { ascending: true })
        .limit(50),
      dbClient
        .from('test_attempts')
        .select('id')
        .eq('user_id', user.id)
        .limit(20),
      supabaseAdmin
        ? supabaseAdmin
            .from('analytics_events')
            .select('question_id, ts')
            .eq('student_id', user.id)
            .in('event_name', ['compete_question_answered', 'question_answered'])
            .gte('ts', sinceISO)
            .order('ts', { ascending: true })
            .limit(50)
        : Promise.resolve({ data: [] as Array<{ question_id: string | null; ts: string }> }),
    ]);

    const timeline: { qid: string; ts: string }[] = [];

    for (const r of (attemptsRes.data ?? []) as Array<{ question_id?: string | null; created_at?: string | null }>) {
      if (r.question_id) timeline.push({ qid: String(r.question_id), ts: r.created_at ?? sinceISO });
    }
    for (const r of (activityRes.data ?? []) as Array<{ question_id?: string | null; answered_at?: string | null }>) {
      if (r.question_id) timeline.push({ qid: String(r.question_id), ts: r.answered_at ?? sinceISO });
    }
    for (const r of (aeCompeteRes.data ?? []) as Array<{ question_id?: string | null; ts?: string | null }>) {
      if (r.question_id) timeline.push({ qid: String(r.question_id), ts: r.ts ?? sinceISO });
    }

    const attemptIds = ((testsRes.data ?? []) as Array<{ id: string }>).map((t) => t.id).filter(Boolean);
    if (attemptIds.length > 0) {
      const { data: ansRows } = await dbClient
        .from('test_answers')
        .select('question_id, updated_at, q_status')
        .in('attempt_id', attemptIds)
        .in('q_status', ['answered', 'marked_answered'])
        .gte('updated_at', sinceISO)
        .order('updated_at', { ascending: true })
        .limit(100);

      for (const r of (ansRows ?? []) as Array<{ question_id?: string | null; updated_at?: string | null }>) {
        if (r.question_id) timeline.push({ qid: String(r.question_id), ts: r.updated_at ?? sinceISO });
      }
    }

    timeline.sort((a, b) => a.ts.localeCompare(b.ts));
    const usedQids: string[] = [];
    const seen = new Set<string>();
    for (const item of timeline) {
      if (!seen.has(item.qid)) {
        seen.add(item.qid);
        usedQids.push(item.qid);
      }
    }

    return NextResponse.json({
      hardLimitEnabled,
      dailyLimit,
      enabledAt,
      usedTodayCount: usedQids.length,
      usedQids,
    });
  } catch (err) {
    console.error('[api/user/hard-limit] error:', err);
    return NextResponse.json({
      hardLimitEnabled: false,
      dailyLimit: 3,
      enabledAt: null,
      usedTodayCount: 0,
      usedQids: [],
    });
  }
}
