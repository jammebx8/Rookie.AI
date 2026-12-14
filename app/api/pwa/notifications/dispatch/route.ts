import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/tierServer';
import { dispatchDailyPwaNotifications } from '@/lib/pwaDispatchServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const ADMIN_SECRET = process.env.ADMIN_PASS_GRANT_SECRET || 'Lynx007@tiger';
const CRON_SECRET = process.env.CRON_SECRET || ADMIN_SECRET;

function isAuthorizedHeader(req: NextRequest): boolean {
  const auth = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!auth) return false;
  return auth === CRON_SECRET || auth === ADMIN_SECRET;
}

export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedHeader(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const admin = getSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY not configured' }, { status: 500 });
    }
    const dryRun = req.nextUrl.searchParams.get('dryRun') === 'true';
    const summary = await dispatchDailyPwaNotifications(admin, { dryRun });
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Dispatch error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      adminPassword?: string;
      dryRun?: boolean;
      limit?: number;
    };

    const authorized =
      isAuthorizedHeader(req) ||
      (body.adminPassword && (body.adminPassword === ADMIN_SECRET || body.adminPassword === CRON_SECRET));

    if (!authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY not configured' }, { status: 500 });
    }

    const summary = await dispatchDailyPwaNotifications(admin, {
      dryRun: Boolean(body.dryRun),
      limit: body.limit,
    });
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Dispatch error' },
      { status: 500 }
    );
  }
}
