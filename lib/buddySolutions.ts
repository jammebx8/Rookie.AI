import axios from 'axios'
import { supabase } from '@/public/src/utils/supabase'

const API_BASE = 'https://rookie-backend.vercel.app'
const AI_SOL_CACHE = 'aiSolutionCache_v1'

export type QuestionTable = 'jee_mains' | 'jee_adv'

export interface BuddyMeta {
  name: string
  columnKey: string
  systemPrompt: string
}

export interface SolutionQuestionLike {
  question_id: string
  question_text?: string | null
  option_a?: string | null
  option_b?: string | null
  option_c?: string | null
  option_d?: string | null
  correct_option?: string | null
  solution?: string | null
  exam_shift?: string | null
  imageKey?: string | null
  [key: string]: unknown
}

export function resolveQuestionTable(
  q: SolutionQuestionLike,
  preferredTable?: QuestionTable
): QuestionTable {
  if (preferredTable) return preferredTable
  const shift = typeof q.exam_shift === 'string' ? q.exam_shift.toLowerCase() : ''
  const imgKey = typeof q.imageKey === 'string' ? q.imageKey.toLowerCase() : ''
  if (shift.includes('advanced') || imgKey.startsWith('adv')) {
    return 'jee_adv'
  }
  return 'jee_mains'
}

function getCacheKey(questionId: string, buddyId: string): string {
  return `${AI_SOL_CACHE}:shared:${questionId}:${buddyId}`
}

export function loadBuddySolutionFromSession(questionId: string, buddyId: string): string | null {
  if (typeof window === 'undefined' || !questionId) return null
  try {
    return sessionStorage.getItem(getCacheKey(questionId, buddyId)) || null
  } catch {
    return null
  }
}

export function saveBuddySolutionToSession(questionId: string, buddyId: string, sol: string): void {
  if (typeof window === 'undefined' || !questionId || !sol) return
  try {
    sessionStorage.setItem(getCacheKey(questionId, buddyId), sol)
  } catch {}
}

/**
 * Persist a generated AI buddy solution back into Supabase (`jee_mains` or `jee_adv`)
 * so future students/features reuse it without calling the LLM again.
 */
export async function persistBuddySolutionToSupabase(
  table: QuestionTable,
  questionId: string,
  columnKey: string,
  solution: string
): Promise<void> {
  if (!questionId || !columnKey || !solution?.trim()) return

  try {
    const { error } = await supabase
      .from(table)
      .update({ [columnKey]: solution })
      .eq('question_id', questionId)

    if (!error) return
  } catch {}

  // Fallback through server route (uses service role key when RLS blocks client updates)
  try {
    await fetch('/api/solutions/cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table, questionId, columnKey, solution }),
    })
  } catch {}
}

/**
 * Shared AI buddy solution fetcher across QuestionViewer, Daily Practice,
 * Adaptive Practice, Bookmarks, and Similar Questions:
 * 1. Check sessionStorage cache
 * 2. Check in-memory question row (`q[col]`)
 * 3. Check Supabase (`jee_mains` / `jee_adv`)
 * 4. Generate via FastAPI `/solution` and cache back to sessionStorage + Supabase
 */
export async function getOrGenerateBuddySolution(params: {
  question: SolutionQuestionLike
  buddyId: string
  buddy: BuddyMeta
  dbTable?: QuestionTable
  confirmedAnswer?: string | null
}): Promise<{ solution: string; table: QuestionTable; fromCache: boolean }> {
  const { question, buddyId, buddy, dbTable, confirmedAnswer } = params
  const col = buddy.columnKey
  const qid = question.question_id
  const primaryTable = resolveQuestionTable(question, dbTable)

  try {
    // 1. Session cache
    const sessionHit = loadBuddySolutionFromSession(qid, buddyId)
    if (sessionHit && sessionHit.trim()) {
      return { solution: sessionHit, table: primaryTable, fromCache: true }
    }

    // 2. In-memory DB column on the question object
    const inMem = question[col]
    if (typeof inMem === 'string' && inMem.trim().length > 0) {
      saveBuddySolutionToSession(qid, buddyId, inMem)
      return { solution: inMem, table: primaryTable, fromCache: true }
    }

    // 3. Query Supabase directly (check primary table, then alternate table if unknown)
    const tablesToCheck: QuestionTable[] = dbTable
      ? [dbTable]
      : primaryTable === 'jee_adv'
      ? ['jee_adv', 'jee_mains']
      : ['jee_mains', 'jee_adv']

    let resolvedTable: QuestionTable = primaryTable

    for (const tbl of tablesToCheck) {
      try {
        const { data: freshRow, error } = await supabase
          .from(tbl)
          .select(`question_id, ${col}`)
          .eq('question_id', qid)
          .maybeSingle()

        if (!error && freshRow) {
          resolvedTable = tbl
          const dbSol = (freshRow as unknown as Record<string, unknown>)[col]
          if (typeof dbSol === 'string' && dbSol.trim().length > 0) {
            saveBuddySolutionToSession(qid, buddyId, dbSol)
            return { solution: dbSol, table: tbl, fromCache: true }
          }
          break
        }
      } catch {}
    }

    // 4. Generate via AI backend (only when not already cached in Supabase)
    const answerToUse = confirmedAnswer ?? question.correct_option ?? ''
    const res = await axios.post(`${API_BASE}/solution`, {
      action: 'generate_solution',
      question_id: qid,
      question_text: question.question_text,
      option_A: question.option_a,
      option_B: question.option_b,
      option_C: question.option_c,
      option_D: question.option_d,
      solution: question.solution,
      correct_option: answerToUse,
      buddy_id: buddyId,
      buddy_name: buddy.name,
      buddy_system_prompt: buddy.systemPrompt,
    })

    const aiSol: string = res.data?.solution || (typeof question.solution === 'string' ? question.solution : '') || ''
    if (aiSol.trim().length > 0) {
      saveBuddySolutionToSession(qid, buddyId, aiSol)
      // Persist to Supabase if backend actually produced a buddy solution (not empty fallback)
      if (res.data?.solution) {
        void persistBuddySolutionToSupabase(resolvedTable, qid, col, aiSol)
      }
    }

    return { solution: aiSol, table: resolvedTable, fromCache: false }
  } catch {
    return {
      solution: (typeof question.solution === 'string' ? question.solution : '') || '',
      table: primaryTable,
      fromCache: true,
    }
  }
}
