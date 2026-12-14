import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  getSupabaseAdminClient,
  getSupabaseAuthClient,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '@/lib/tierServer';
import { normalizeBuddyId } from '@/lib/pwaNotifications';

export const dynamic = 'force-dynamic';

function getBearerToken(req: NextRequest): string {
  const auth = req.headers.get('authorization') ?? '';
  return auth.replace(/^Bearer\s+/i, '').trim();
}

function getDbClient(token: string) {
  const admin = getSupabaseAdminClient();
  if (admin) return admin;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return err.code === '42P01' || err.code === 'PGRST205' || msg.includes('does not exist');
}

export async function GET(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) return NextResponse.json({ subscribed: false });

    const { data: authData, error: authErr } = await getSupabaseAuthClient().auth.getUser(token);
    if (authErr || !authData.user) return NextResponse.json({ subscribed: false });

    const endpoint = req.nextUrl.searchParams.get('endpoint');
    const db = getDbClient(token);

    let query = db
      .from('pwa_push_subscriptions')
      .select('id, buddy_id, active')
      .eq('user_id', authData.user.id)
      .eq('active', true);

    if (endpoint) {
      query = query.eq('endpoint', endpoint);
    }

    const { data, error } = await query.limit(5);
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({ subscribed: false, migrationRequired: true });
      }
      return NextResponse.json({ subscribed: false });
    }

    return NextResponse.json({
      subscribed: Array.isArray(data) && data.length > 0,
      buddyId: data?.[0]?.buddy_id ?? null,
    });
  } catch {
    return NextResponse.json({ subscribed: false });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { data: authData, error: authErr } = await getSupabaseAuthClient().auth.getUser(token);
    if (authErr || !authData.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const body = (await req.json()) as {
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      platform?: string;
      isStandalone?: boolean;
      buddyId?: string | null;
      userAgent?: string | null;
    };

    const sub = body.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: 'Invalid push subscription payload' }, { status: 400 });
    }

    const db = getDbClient(token);
    const nowIso = new Date().toISOString();
    const buddyId = normalizeBuddyId(body.buddyId);
    const platform =
      body.platform === 'ios' || body.platform === 'android' ? body.platform : 'desktop';

    const { error } = await db.from('pwa_push_subscriptions').upsert(
      {
        user_id: authData.user.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        platform,
        is_standalone: Boolean(body.isStandalone),
        buddy_id: buddyId,
        user_agent: (body.userAgent ?? req.headers.get('user-agent') ?? '').slice(0, 400),
        active: true,
        updated_at: nowIso,
      },
      { onConflict: 'endpoint' }
    );

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { ok: false, migrationRequired: true, error: 'Run pwa_push_migration.sql first' },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, buddyId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Subscription failed' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) return NextResponse.json({ ok: false }, { status: 401 });

    const { data: authData, error: authErr } = await getSupabaseAuthClient().auth.getUser(token);
    if (authErr || !authData.user) return NextResponse.json({ ok: false }, { status: 401 });

    const body = (await req.json()) as { buddyId?: string | null; isStandalone?: boolean };
    const db = getDbClient(token);

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.buddyId) patch.buddy_id = normalizeBuddyId(body.buddyId);
    if (typeof body.isStandalone === 'boolean') patch.is_standalone = body.isStandalone;

    await db
      .from('pwa_push_subscriptions')
      .update(patch)
      .eq('user_id', authData.user.id)
      .eq('active', true);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) return NextResponse.json({ ok: false }, { status: 401 });

    const { data: authData, error: authErr } = await getSupabaseAuthClient().auth.getUser(token);
    if (authErr || !authData.user) return NextResponse.json({ ok: false }, { status: 401 });

    let endpoint: string | undefined;
    try {
      const body = (await req.json()) as { endpoint?: string };
      endpoint = body?.endpoint;
    } catch {}

    const db = getDbClient(token);
    let query = db
      .from('pwa_push_subscriptions')
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq('user_id', authData.user.id);

    if (endpoint) {
      query = query.eq('endpoint', endpoint);
    }

    await query;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
