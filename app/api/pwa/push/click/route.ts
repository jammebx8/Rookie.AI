import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/tierServer';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { notificationId?: string | null };
    const notificationId = body?.notificationId?.trim();
    if (!notificationId) return NextResponse.json({ ok: true });

    const admin = getSupabaseAdminClient();
    if (!admin) return NextResponse.json({ ok: true });

    const nowIso = new Date().toISOString();
    const { data: existing } = await admin
      .from('pwa_notifications_log')
      .select('id, user_id, trigger_type, buddy_name, clicked_at, returned_at')
      .eq('id', notificationId)
      .maybeSingle();

    if (existing) {
      await admin
        .from('pwa_notifications_log')
        .update({
          status: 'clicked',
          clicked_at: existing.clicked_at ?? nowIso,
          returned_at: existing.returned_at ?? nowIso,
        })
        .eq('id', notificationId);

      await admin.from('analytics_events').insert({
        student_id: existing.user_id,
        event_name: 'pwa_notification_clicked',
        feature: 'home',
        metadata: {
          notification_id: existing.id,
          trigger_type: existing.trigger_type,
          buddy_name: existing.buddy_name,
        },
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
