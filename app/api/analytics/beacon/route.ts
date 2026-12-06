import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ6Y2l6d2FjamV4b2xrampjemJ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDU0MTA2ODMsImV4cCI6MjA2MDk4NjY4M30.I5TO7lLOuBwe6T5wllcx3FK_is0pammMtVw-oevfTws';

const hasServiceRole =
  Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
  process.env.SUPABASE_SERVICE_ROLE_KEY !== 'placeholder_service_role_key';

const supabaseAdmin = hasServiceRole
  ? createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

interface IncomingBeaconEvent {
  event_name: string;
  session_id?: string | null;
  student_id?: string | null;
  question_id?: string | null;
  test_id?: string | null;
  feature?: string | null;
  subject?: string | null;
  chapter?: string | null;
  difficulty?: number | null;
  duration_ms?: number | null;
  metadata?: Record<string, unknown> | null;
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (!rawText) return NextResponse.json({ ok: true });

    const parsed = JSON.parse(rawText) as {
      access_token?: string | null;
      events?: IncomingBeaconEvent[];
    } & Partial<IncomingBeaconEvent>;

    const accessToken = parsed.access_token ?? null;
    const rawEvents: IncomingBeaconEvent[] = Array.isArray(parsed.events)
      ? parsed.events
      : parsed.event_name
      ? [parsed as IncomingBeaconEvent]
      : [];

    if (rawEvents.length === 0) {
      return NextResponse.json({ ok: true });
    }

    const dbClient = supabaseAdmin
      ? supabaseAdmin
      : accessToken
      ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          global: { headers: { Authorization: `Bearer ${accessToken}` } },
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

    let verifiedUid: string | null = null;
    if (accessToken) {
      try {
        const { data } = await dbClient.auth.getUser(accessToken);
        verifiedUid = data.user?.id ?? null;
      } catch {
        verifiedUid = null;
      }
    }

    const rows = rawEvents
      .filter((e) => typeof e.event_name === 'string' && e.event_name.length > 0)
      .slice(0, 20)
      .map((e) => ({
        student_id: verifiedUid ?? e.student_id ?? null,
        session_id: e.session_id ?? null,
        event_name: e.event_name,
        question_id: e.question_id ?? null,
        test_id: e.test_id ?? null,
        feature: e.feature ?? null,
        subject: e.subject ?? null,
        chapter: e.chapter ?? null,
        difficulty: e.difficulty ?? null,
        duration_ms:
          typeof e.duration_ms === 'number' && Number.isFinite(e.duration_ms)
            ? Math.max(0, Math.round(e.duration_ms))
            : null,
        metadata: e.metadata ?? null,
      }));

    if (rows.length > 0) {
      await dbClient.from('analytics_events').insert(rows);
    }

    return NextResponse.json({ ok: true });
  } catch {
    // Analytics beacon must never fail loudly
    return NextResponse.json({ ok: true });
  }
}
