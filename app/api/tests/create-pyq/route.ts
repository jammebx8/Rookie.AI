// app/api/tests/create-pyq/route.ts
// Creates a PYQ mock test for a specific exam_shift.
// Fetches all question_ids for that shift from the correct table,
// persists a test_attempt row with config.dbTable so the engine
// and submit route know which table to hit.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co',
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder_service_role_key',
  { auth: { autoRefreshToken: false, persistSession: false } },
)

async function getUserFromReq(req: NextRequest) {
  const token = (req.headers.get('authorization') ?? '').replace('Bearer ', '').trim()
  if (!token) return null
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  return user ?? null
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getUserFromReq(req)
    if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const userId = authUser.id

    const body = await req.json() as { examShift: string; dbTable: string; title: string; durationSeconds: number }
    const { examShift, dbTable, title, durationSeconds } = body

    if (!examShift || !dbTable || !durationSeconds) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    // Validate table name — only two allowed values to prevent injection
    if (dbTable !== 'jee_mains' && dbTable !== 'jee_adv') {
      return NextResponse.json({ error: 'Invalid table' }, { status: 400 })
    }

    // Verify entitlement for paid shifts & hard-limit check for free shift
    const FREE_SHIFT = 'JEE Main 2024 (Online) 9th April Evening Shift'
    const { data: ent } = await supabaseAdmin
      .from('entitlements')
      .select('access_until')
      .eq('user_id', userId)
      .gt('access_until', new Date().toISOString())
      .limit(1)
      .maybeSingle()

    if (examShift !== FREE_SHIFT && !ent) {
      return NextResponse.json(
        { error: 'Rookie Pass required to take this mock test' },
        { status: 403 }
      )
    }

    if (!ent) {
      const hardLimitMeta = (authUser.app_metadata as Record<string, unknown> | undefined)?.hard_limit as
        | { enabled?: boolean; daily_limit?: number }
        | undefined
      if (hardLimitMeta?.enabled) {
        const cap = Number(hardLimitMeta.daily_limit) || 3
        const todayStart = new Date()
        todayStart.setHours(0, 0, 0, 0)
        const sinceISO = todayStart.toISOString()
        const [aRes, uRes] = await Promise.all([
          supabaseAdmin.from('attempts').select('question_id').eq('student_id', userId).gte('created_at', sinceISO),
          supabaseAdmin.from('user_activity').select('question_id').eq('user_id', userId).gte('answered_at', sinceISO),
        ])
        const distinctQids = new Set<string>()
        for (const r of aRes.data ?? []) if (r.question_id) distinctQids.add(String(r.question_id))
        for (const r of uRes.data ?? []) if (r.question_id) distinctQids.add(String(r.question_id))
        if (distinctQids.size >= cap) {
          return NextResponse.json(
            { error: 'HARD_LIMIT_REACHED' },
            { status: 403 }
          )
        }
      }
    }

    // Fetch all question_ids for this exam_shift, ordered
    const { data: qRows, error: qErr } = await supabaseAdmin
      .from(dbTable)
      .select('question_id')
      .eq('exam_shift', examShift)
      .order('question', { ascending: true })

    if (qErr || !qRows?.length) {
      return NextResponse.json({ error: 'No questions found for this shift' }, { status: 422 })
    }

    const questionIds: string[] = qRows.map((r: { question_id: string }) => r.question_id)

    // Build config — dbTable stored so engine + submit route can pick the right table
    const config = {
      examId:          dbTable === 'jee_adv' ? 'jee_advanced' : 'jee_main',
      examShift,
      dbTable,
      years:           [],
      subjects:        ['Physics', 'Chemistry', 'Maths'],
      chapters:        [],
      durationSeconds,
      isPyq:           true,
    }

    const { data: attempt, error: insertErr } = await supabaseAdmin
      .from('test_attempts')
      .insert({
        user_id:          userId,
        title,
        config,
        question_ids:     questionIds,
        duration_seconds: durationSeconds,
        status:           'created',
      })
      .select('id')
      .single()

    if (insertErr || !attempt) {
      console.error('[create-pyq] insert error:', insertErr)
      return NextResponse.json({ error: 'Failed to save attempt' }, { status: 500 })
    }

    // Pre-populate answer rows
    const answerRows = questionIds.map((qid: string) => ({
      attempt_id:          attempt.id,
      question_id:         qid,
      selected_option:     null,
      q_status:            'not_visited',
      time_spent_seconds:  0,
    }))
    await supabaseAdmin.from('test_answers').insert(answerRows)

    return NextResponse.json({ attemptId: attempt.id, questionIds }, { status: 200 })
  } catch (err) {
    console.error('[create-pyq] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
