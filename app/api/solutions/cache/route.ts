import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const VALID_TABLES = new Set(['jee_mains', 'jee_adv'])
const VALID_BUDDY_COLUMNS = new Set([
  'buddy_jeetu',
  'buddy_riya',
  'buddy_rei',
  'buddy_ritu',
  'buddy_shreya',
  'buddy_neha',
])

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co'

const supabaseAdmin = process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const table = typeof body.table === 'string' && VALID_TABLES.has(body.table) ? body.table : 'jee_mains'
    const columnKey = typeof body.columnKey === 'string' ? body.columnKey : ''
    const questionId = typeof body.questionId === 'string' ? body.questionId.trim() : ''
    const solution = typeof body.solution === 'string' ? body.solution.trim() : ''

    if (!VALID_BUDDY_COLUMNS.has(columnKey) || !questionId || !solution) {
      return NextResponse.json({ error: 'Invalid cache payload' }, { status: 400 })
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ ok: false, skipped: true }, { status: 200 })
    }

    // Only write if the column is currently empty so we don't needlessly overwrite existing cached solutions
    const { data: existing } = await supabaseAdmin
      .from(table)
      .select(columnKey)
      .eq('question_id', questionId)
      .maybeSingle()

    const existingVal = (existing as Record<string, unknown> | null)?.[columnKey]
    if (typeof existingVal === 'string' && existingVal.trim().length > 0) {
      return NextResponse.json({ ok: true, alreadyCached: true })
    }

    const { error } = await supabaseAdmin
      .from(table)
      .update({ [columnKey]: solution })
      .eq('question_id', questionId)

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, cached: true })
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 })
  }
}
