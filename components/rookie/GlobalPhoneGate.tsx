'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/public/src/utils/supabase';
import { notify } from '@/components/rookie/toast';
import { PhoneRequiredModal } from '@/components/rookie/PhoneRequiredModal';
import { recordTrialActiveDay } from '@/lib/userTier';

const ATTEMPT_EVENT = 'rookie:attempt-recorded';
const PHONE_SAVED_EVENT = 'rookie:phone-saved';
export const PHONE_GATE_CHANGE_EVENT = 'rookie:phone-gate-change';

let _phoneGateOpen = false;

/** Returns whether the mandatory phone modal is currently open. */
export function isPhoneGateOpen(): boolean {
  return _phoneGateOpen;
}

function setGlobalPhoneGateOpen(next: boolean) {
  if (_phoneGateOpen === next) return;
  _phoneGateOpen = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PHONE_GATE_CHANGE_EVENT, { detail: { open: next } }));
  }
}

function getLocalSolvedKey(userId: string) {
  return `rookie_solved_qids_${userId}`;
}

function readLocalSolvedIds(userId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLocalSolvedKey(userId));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function addLocalSolvedId(userId: string, questionId: string) {
  if (typeof window === 'undefined' || !userId || !questionId) return;
  try {
    const existing = readLocalSolvedIds(userId);
    if (existing.includes(questionId)) return;
    const updated = [...existing, questionId].slice(-50);
    localStorage.setItem(getLocalSolvedKey(userId), JSON.stringify(updated));
  } catch {}
}

/** Notify the global phone gate that a new question attempt was recorded. */
export function notifyAttemptRecorded() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ATTEMPT_EVENT));
  }
}

/**
 * Record a solved question attempt into Supabase (`attempts`, falling back to
 * `user_activity` if e.g. a curated/JEE Adv question_id cannot insert into `attempts`),
 * plus a local fallback cache, and optionally notify the global phone gate.
 */
export async function recordSolvedQuestion(
  questionId: string,
  opts: {
    userId?: string | null;
    correct?: boolean;
    timeSec?: number;
    chapter?: string;
    subject?: string;
    imageKey?: string;
    skipNotify?: boolean;
  } = {}
): Promise<void> {
  if (!questionId) return;
  try {
    let uid = opts.userId ?? null;
    if (!uid) {
      const { data: { session } } = await supabase.auth.getSession();
      uid = session?.user?.id ?? null;
    }
    if (!uid) {
      const { data: { user } } = await supabase.auth.getUser();
      uid = user?.id ?? null;
    }
    if (!uid) return;

    addLocalSolvedId(uid, questionId);
    void recordTrialActiveDay();

    const { error: attemptsErr } = await supabase.from('attempts').insert({
      student_id: uid,
      question_id: questionId,
      correct: opts.correct ?? false,
      time_taken_sec: opts.timeSec ?? 0,
    });

    if (attemptsErr) {
      await supabase.from('user_activity').upsert(
        {
          user_id: uid,
          chapter_title: opts.chapter || 'Practice',
          subject_name: opts.subject || 'General',
          image_key: opts.imageKey || 'practice',
          question_id: questionId,
          question_index: 0,
          is_correct: opts.correct ?? false,
          time_spent_seconds: opts.timeSec ?? 0,
          answered_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,chapter_title,question_id' }
      );
    }

    if (!opts.skipNotify) {
      notifyAttemptRecorded();
    }
  } catch {
    if (!opts.skipNotify) {
      notifyAttemptRecorded();
    }
  }
}

function shouldSkipPath(pathname: string | null): boolean {
  if (!pathname) return true;
  if (pathname === '/') return true;
  if (pathname.startsWith('/design-system')) return true;
  return false;
}

/**
 * Global phone collection gate mounted in RootLayout.
 * Always verifies against Supabase `users.phone` and checks whether the
 * authenticated user has > 3 total solved questions (`attempts` / `user_activity`).
 */
export function GlobalPhoneGate() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState('');
  const checkSeqRef = useRef(0);

  const updateOpen = useCallback((next: boolean) => {
    setOpen(next);
    setGlobalPhoneGateOpen(next);
  }, []);

  const checkPhoneRequirement = useCallback(async () => {
    const seq = ++checkSeqRef.current;

    if (shouldSkipPath(pathname)) {
      updateOpen(false);
      return;
    }

    try {
      let authUser: User | null = null;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        authUser = session?.user ?? null;
      } catch {}

      if (!authUser) {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (!authError) authUser = user;
      }
      if (seq !== checkSeqRef.current) return;

      if (!authUser) {
        updateOpen(false);
        setUserId('');
        return;
      }

      setUserId(authUser.id);

      // Always check directly from Supabase users table (never trust local cache alone)
      const { data: dbUser, error: userError } = await supabase
        .from('users')
        .select('phone')
        .eq('id', authUser.id)
        .maybeSingle();

      if (seq !== checkSeqRef.current) return;

      if (userError) {
        console.warn('[GlobalPhoneGate] Failed to check users.phone:', userError.message);
        return;
      }

      const rawDbPhone = typeof dbUser?.phone === 'string' ? dbUser.phone.trim() : '';
      const rawAuthPhone = typeof authUser.phone === 'string' ? authUser.phone.trim() : '';
      const dbPhone = rawDbPhone || rawAuthPhone;
      const dbDigits = dbPhone.replace(/\D/g, '');

      if (dbDigits.length >= 10) {
        // Keep localStorage @user aligned with Supabase
        try {
          const raw = localStorage.getItem('@user');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.phone !== dbPhone) {
              localStorage.setItem('@user', JSON.stringify({ ...parsed, phone: dbPhone }));
            }
          }
        } catch {}
        updateOpen(false);
        return;
      }

      // Keep localStorage aligned if DB has no phone yet
      try {
        const raw = localStorage.getItem('@user');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.phone) {
            localStorage.setItem('@user', JSON.stringify({ ...parsed, phone: null }));
          }
        }
      } catch {}

      // Count total solved questions > 3 across ALL platform features:
      // attempts (QuestionViewer, Daily/Adaptive Practice, Home Recommended, Similar, Compete, Bookmarks),
      // user_activity (QuestionViewer, Daily Practice, fallback attempts),
      // and test_answers (Mock Tests & Custom Tests).
      const [attemptsRes, activityRes, testAttemptsRes] = await Promise.all([
        supabase
          .from('attempts')
          .select('question_id')
          .eq('student_id', authUser.id)
          .limit(20),
        supabase
          .from('user_activity')
          .select('question_id')
          .eq('user_id', authUser.id)
          .limit(20),
        supabase
          .from('test_attempts')
          .select('id')
          .eq('user_id', authUser.id)
          .limit(50),
      ]);

      if (seq !== checkSeqRef.current) return;

      let testAnswerRows: Array<{ question_id: string }> = [];
      if (!testAttemptsRes.error && testAttemptsRes.data && testAttemptsRes.data.length > 0) {
        const attemptIds = testAttemptsRes.data.map((a: { id: string }) => a.id);
        const testAnswersRes = await supabase
          .from('test_answers')
          .select('question_id')
          .in('attempt_id', attemptIds)
          .in('q_status', ['answered', 'marked_answered'])
          .not('selected_option', 'is', null)
          .limit(20);
        if (!testAnswersRes.error && testAnswersRes.data) {
          testAnswerRows = testAnswersRes.data as Array<{ question_id: string }>;
        }
      }

      if (seq !== checkSeqRef.current) return;

      const uniqueSolvedQids = new Set<string>();
      for (const row of (attemptsRes.data ?? []) as Array<{ question_id?: string | null }>) {
        if (row?.question_id) uniqueSolvedQids.add(String(row.question_id));
      }
      for (const row of (activityRes.data ?? []) as Array<{ question_id?: string | null }>) {
        if (row?.question_id) uniqueSolvedQids.add(String(row.question_id));
      }
      for (const row of testAnswerRows) {
        if (row?.question_id) uniqueSolvedQids.add(String(row.question_id));
      }
      for (const qid of readLocalSolvedIds(authUser.id)) {
        uniqueSolvedQids.add(qid);
      }

      const totalSolved = Math.max(
        uniqueSolvedQids.size,
        attemptsRes.error ? 0 : (attemptsRes.data?.length ?? 0),
        activityRes.error ? 0 : (activityRes.data?.length ?? 0),
        testAnswerRows.length,
      );

      updateOpen(totalSolved > 3);
    } catch (err) {
      console.warn('[GlobalPhoneGate] Unexpected error:', err);
    }
  }, [pathname, updateOpen]);

  useEffect(() => {
    const id = setTimeout(() => {
      void checkPhoneRequirement();
    }, 0);
    return () => clearTimeout(id);
  }, [checkPhoneRequirement]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        updateOpen(false);
        setUserId('');
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void checkPhoneRequirement();
      }
    });

    const onAttempt = () => {
      // Short delay so fire-and-forget attempts inserts settle in Supabase
      setTimeout(() => {
        void checkPhoneRequirement();
      }, 600);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkPhoneRequirement();
      }
    };

    window.addEventListener(ATTEMPT_EVENT, onAttempt);
    window.addEventListener('focus', checkPhoneRequirement);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener(ATTEMPT_EVENT, onAttempt);
      window.removeEventListener('focus', checkPhoneRequirement);
      document.removeEventListener('visibilitychange', onVisibility);
      setGlobalPhoneGateOpen(false);
    };
  }, [checkPhoneRequirement, updateOpen]);

  if (!open || !userId) return null;

  return (
    <PhoneRequiredModal
      open={open}
      userId={userId}
      onSuccess={(savedPhone) => {
        updateOpen(false);
        window.dispatchEvent(new CustomEvent(PHONE_SAVED_EVENT, { detail: { phone: savedPhone } }));
        notify.success('Phone number saved successfully!');
      }}
    />
  );
}
