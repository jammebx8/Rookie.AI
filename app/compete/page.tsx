'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Swords } from 'lucide-react';
import { CompeteHeader } from './_parts/CompeteHeader';
import { CompeteSplash } from './_parts/CompeteSplash';
import { CompeteWaiting } from './_parts/CompeteWaiting';
import { CompeteMatchmaking } from './_parts/CompeteMatchmaking';
import { CompeteCountdown } from './_parts/CompeteCountdown';
import { CompeteBattle, type BattleLiveBridge } from './_parts/CompeteBattle';
import { CompeteResult } from './_parts/CompeteResult';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import { track } from '@/lib/analytics';
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate';
import { notify, Toaster } from '@/components/rookie/toast';
import { syncDailyLimitFromDB } from '@/lib/dailyLimit';
import { bustPassCache } from '@/lib/rookiePass';
import { bustTierCache, fetchUserTier, recordTrialActiveDay, useUserTier } from '@/lib/userTier';
import { supabase } from '@/public/src/utils/supabase';
import {
  getCompeteUserStats,
  computeMatchPlan,
  fetchCompeteQuestions,
  processMatchEloAndCoins,
  CURATED_COMPETE_QUESTIONS,
  generateSvgAvatar,
  type CompeteUserStats,
  type CompeteOpponent,
  type CompeteQuestion,
  type MatchRetentionPlan,
} from '@/lib/competeEngine';
import {
  ChallengeRealtimeClient,
  type ChallengePlayer,
  type ChallengeRole,
} from '@/lib/competeRealtime';

type CompeteStage = 'splash' | 'waiting' | 'matchmaking' | 'countdown' | 'battle' | 'result';

/** Reads the cached user id synchronously — auth may resolve after the challenge link is handled. */
function readLocalUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const cached = localStorage.getItem('@user');
    if (cached) {
      const u = JSON.parse(cached);
      if (u?.id) return String(u.id);
    }
  } catch {}
  return null;
}

function CompeteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const challengeParam = searchParams.get('challenge')?.trim() || null;
  const { hasFullAccess, loaded: tierLoaded, refresh: refreshTier } = useUserTier();
  const [showPassModal, setShowPassModal] = useState(false);

  // User identity & economy state
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>('You');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [userCoins, setUserCoins] = useState<number>(0);
  const [userExam, setUserExam] = useState<string>('JEE Main and Advanced Preparation');
  const [userStats, setUserStats] = useState<CompeteUserStats>(() => getCompeteUserStats());

  // Match progression state
  const [stage, setStage] = useState<CompeteStage>('splash');
  const [opponent, setOpponent] = useState<CompeteOpponent | null>(null);
  const [questions, setQuestions] = useState<CompeteQuestion[]>(() =>
    CURATED_COMPETE_QUESTIONS.slice(0, 3)
  );
  const [matchPlan, setMatchPlan] = useState<MatchRetentionPlan | null>(null);
  const [rematchCount, setRematchCount] = useState(0);

  // Friend challenge state
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);
  const [challengeRole, setChallengeRole] = useState<ChallengeRole | null>(null);
  const [challengeUrl, setChallengeUrl] = useState<string | null>(null);
  const [liveOpponent, setLiveOpponent] = useState(false);
  const [opponentLeft, setOpponentLeft] = useState(false);

  // Result & Coins outcome state
  const [userScore, setUserScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [userAnswers, setUserAnswers] = useState<boolean[]>([]);
  const [opponentAnswers, setOpponentAnswers] = useState<boolean[]>([]);
  const [coinsDelta, setCoinsDelta] = useState(0);
  const [newCoins, setNewCoins] = useState(0);

  // Realtime wiring (kept in refs so channel callbacks never go stale)
  const clientRef = useRef<ChallengeRealtimeClient | null>(null);
  const [liveClient, setLiveClient] = useState<ChallengeRealtimeClient | null>(null);
  const meRef = useRef<ChallengePlayer | null>(null);
  const oppKeyRef = useRef<string | null>(null);
  const stageRef = useRef<CompeteStage>(stage);
  const liveRef = useRef(false);
  const challengeHandledRef = useRef<string | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    liveRef.current = liveOpponent;
  }, [liveOpponent]);

  useEffect(() => {
    if (userId) void syncDailyLimitFromDB(userId);
  }, [userId]);

  useEffect(() => {
    // Hydrate cached identity outside the render/effect tick so React state
    // updates happen in an async callback, not synchronously inside the effect.
    queueMicrotask(() => {
      try {
        const cached = localStorage.getItem('@user');
        if (cached) {
          const u = JSON.parse(cached);
          if (u.id) setUserId(u.id);
          if (u.name) setUserName(u.name.split(' ')[0]);
          if (u.avatar_url) setUserAvatar(u.avatar_url);
          if (typeof u.rookieCoinsEarned === 'number') {
            setUserCoins(u.rookieCoinsEarned);
            setNewCoins(u.rookieCoinsEarned);
          } else if (localStorage.getItem('rookie_coins')) {
            const stored = parseInt(localStorage.getItem('rookie_coins') || '0', 10);
            setUserCoins(stored);
            setNewCoins(stored);
          }
          if (u.exam) {
            setUserExam(
              u.exam.toLowerCase().includes('neet')
                ? 'NEET Preparation'
                : u.exam.toLowerCase().includes('foundation')
                ? 'Foundation & Olympiads'
                : 'JEE Main and Advanced Preparation'
            );
          }
        }
      } catch {}

      setUserStats(getCompeteUserStats());
    });

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user && !userId) {
        setUserId(user.id);
      }
    });
  }, [userId]);

  /** Tears down any live challenge room and resets challenge-scoped state. */
  const resetChallengeRealtime = useCallback(() => {
    if (fallbackTimerRef.current) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    clientRef.current?.disconnect();
    clientRef.current = null;
    setLiveClient(null);
    meRef.current = null;
    oppKeyRef.current = null;
    setLiveOpponent(false);
    setChallengeUrl(null);
    setActiveChallengeId(null);
    setChallengeRole(null);
    setOpponentLeft(false);
  }, []);

  useEffect(() => {
    return () => {
      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  /**
   * Joins (or reuses) the realtime room `challenge:<id>` for this player.
   * All channel traffic flows through handleChallengeMessage / presence sync.
   */
  const ensureClient = useCallback(
    (challengeId: string, role: ChallengeRole) => {
      if (clientRef.current) return clientRef.current;

      const key = `${role}:${userId ?? readLocalUserId() ?? 'guest'}`;
      const me: ChallengePlayer = {
        key,
        userId: userId ?? readLocalUserId(),
        role,
        name: userName,
        avatar: userAvatar,
        coins: userCoins,
        elo: userStats.elo,
      };
      meRef.current = me;

      const client = new ChallengeRealtimeClient(challengeId, {
        onMessage: (msg) => {
          if (msg.type === 'join') {
            if (meRef.current && msg.from === meRef.current.key) return;
            oppKeyRef.current = msg.from;
            const p = msg.player;
            setLiveOpponent(true);
            setOpponent({
              id: p.userId || 'friend',
              name: (p.name || 'Friend').split(' ')[0],
              avatar_url: p.avatar || generateSvgAvatar(p.name || 'Friend'),
              coins: p.coins,
              elo: p.elo,
              rank: 1,
              isRealUser: true,
            });
            setMatchPlan(computeMatchPlan(getCompeteUserStats()));
            if (fallbackTimerRef.current) {
              window.clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
            setStage((s) =>
              s === 'splash' || s === 'waiting' || s === 'countdown' ? 'countdown' : s
            );
            return;
          }

          if (oppKeyRef.current && msg.from !== oppKeyRef.current) return;

          if (msg.type === 'answer') {
            if (stageRef.current === 'result') {
              setOpponentAnswers((prev) => {
                const next = [...prev];
                const known = next[msg.answer.qIndex];
                if (known === undefined || known === null) next[msg.answer.qIndex] = msg.answer.correct;
                return next;
              });
              if (msg.answer.correct) setOpponentScore((s) => s + 1);
            }
            return;
          }

          if (msg.type === 'finished') {
            if (stageRef.current === 'result') setOpponentScore(msg.score);
            return;
          }

          if (msg.type === 'leave') {
            if (stageRef.current === 'battle' || stageRef.current === 'result') {
              // The battle screen ends the match itself via its live bridge.
              setOpponentLeft(true);
            } else {
              notify.info('Your friend left the challenge room.');
              resetChallengeRealtime();
              setStage('splash');
            }
          }
        },
        onPresence: () => {
          const current = clientRef.current;
          if (!current) return;
          // Opponent is present but we may have missed their join broadcast.
          if (current.opponentPresenceKeys().length > 0 && !oppKeyRef.current) {
            current.announce();
          }
        },
      });

      clientRef.current = client;
      setLiveClient(client);
      client.connect(me);
      return client;
    },
    [userId, userName, userAvatar, userCoins, userStats.elo, resetChallengeRealtime]
  );

  /**
   * Loads a friend challenge link. The creator lands in a live waiting room;
   * the challenger connects and is matched with the creator in realtime.
   * If the creator is offline, the challenger still gets a playable replayed
   * battle so the link never dead-ends.
   */
  const startChallengeBattle = useCallback(
    async (cid: string) => {
      try {
        const res = await fetch(`/api/compete/challenge?id=${encodeURIComponent(cid)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          notify.error('This challenge link is no longer valid.');
          return;
        }
        const data = (await res.json()) as {
          challengeId: string;
          creator: {
            id: string;
            name: string;
            avatar_url: string | null;
            coins: number;
            elo: number;
          };
          creatorScore: { score: number; answers: boolean[]; avgTimeSec: number } | null;
          questions: CompeteQuestion[];
        };

        if (!data.questions || data.questions.length === 0) return;

        const resolvedUserId = userId ?? readLocalUserId();
        const isCreator = !!resolvedUserId && data.creator.id === resolvedUserId;

        setOpponentLeft(false);
        setLiveOpponent(false);
        setActiveChallengeId(data.challengeId);
        setChallengeRole(isCreator ? 'creator' : 'challenger');
        setQuestions(data.questions.slice(0, 3));

        try {
          localStorage.removeItem('rk_pending_challenge');
          sessionStorage.removeItem('rk_pending_challenge');
        } catch {}

        if (isCreator) {
          setChallengeUrl(`${window.location.origin}/?challenge=${encodeURIComponent(cid)}`);
          ensureClient(cid, 'creator');
          setStage('waiting');
          return;
        }

        // Challenger: show the creator while we connect the realtime room.
        setOpponent({
          id: data.creator.id,
          name: data.creator.name,
          avatar_url: data.creator.avatar_url || generateSvgAvatar(data.creator.name),
          coins: data.creator.coins,
          elo: data.creator.elo,
          rank: 1,
          isRealUser: true,
        });

        // Replay the creator's exact results if they already played (offline fallback).
        const currentStats = getCompeteUserStats();
        const basePlan = computeMatchPlan(currentStats);
        if (data.creatorScore && data.creatorScore.answers.length > 0) {
          const mistakes: number[] = [];
          data.creatorScore.answers.forEach((ok, idx) => {
            if (!ok) mistakes.push(idx);
          });
          const t = Math.max(10, Math.min(50, data.creatorScore.avgTimeSec || 22));
          setMatchPlan({
            targetOutcome: 'close_win',
            botMistakeIndices: mistakes,
            botResponseTimesSec: [t, Math.max(10, t - 2), Math.min(52, t + 3)],
          });
        } else {
          setMatchPlan(basePlan);
        }

        ensureClient(cid, 'challenger');
        setStage('waiting');

        // If the creator never shows up, fall back to the replayed battle.
        fallbackTimerRef.current = window.setTimeout(() => {
          fallbackTimerRef.current = null;
          if (!liveRef.current && stageRef.current === 'waiting') {
            setStage('countdown');
          }
        }, 6000);
      } catch {}
    },
    [userId, ensureClient]
  );

  useEffect(() => {
    void refreshTier(true);
  }, [refreshTier]);

  useEffect(() => {
    if (!challengeParam) return;
    if (!tierLoaded || !hasFullAccess) return;
    if (challengeHandledRef.current === challengeParam) return;
    challengeHandledRef.current = challengeParam;
    const kickoff = window.setTimeout(() => {
      void startChallengeBattle(challengeParam);
    }, 0);
    return () => window.clearTimeout(kickoff);
  }, [challengeParam, tierLoaded, hasFullAccess, startChallengeBattle]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (stage === 'battle') {
      document.title = 'Compete — Battle in Progress | Rookie.AI';
    } else if (stage === 'countdown') {
      document.title = 'Compete — Get Ready! | Rookie.AI';
    } else if (stage === 'waiting') {
      document.title = 'Compete — Waiting for your friend | Rookie.AI';
    } else if (stage === 'result') {
      document.title = 'Compete — Battle Result | Rookie.AI';
    } else if (stage === 'matchmaking') {
      document.title = 'Compete — Finding Match... | Rookie.AI';
    } else {
      document.title = 'Compete — 1v1 Academic Battle | Rookie.AI';
    }
  }, [stage]);

  // Step 0 -> Step 1: Random opponent matchmaking (3 random questions)
  const handleStartMatchmaking = useCallback(async () => {
    const tier = await fetchUserTier(true);
    if (!tier.hasFullAccess) {
      setShowPassModal(true);
      void refreshTier(false);
      return;
    }

    resetChallengeRealtime();
    const currentStats = getCompeteUserStats();
    setUserStats(currentStats);
    setRematchCount(0);

    const plan = computeMatchPlan(currentStats);
    setMatchPlan(plan);

    fetchCompeteQuestions().then((qs) => {
      if (qs && qs.length >= 3) setQuestions(qs.slice(0, 3));
    });

    setStage('matchmaking');
  }, [resetChallengeRealtime, refreshTier]);

  // Create a shareable friend challenge link (3 random questions)
  const handleCreateFriendChallenge = useCallback(async () => {
    try {
      const tier = await fetchUserTier(true);
      if (!tier.hasFullAccess) {
        setShowPassModal(true);
        void refreshTier(false);
        return null;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const res = await fetch('/api/compete/challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          creatorName: userName,
          creatorAvatar: userAvatar,
          creatorCoins: userCoins,
          creatorElo: userStats.elo,
        }),
      });
      if (res.status === 403) {
        setShowPassModal(true);
        void refreshTier(true);
        return null;
      }
      if (!res.ok) return null;
      const json = (await res.json()) as {
        challengeId: string;
        shareUrl: string;
        localUrl: string;
        questions: CompeteQuestion[];
      };

      const shareUrl =
        json.localUrl && typeof window !== 'undefined' && json.localUrl.startsWith(window.location.origin)
          ? json.localUrl
          : json.shareUrl;

      setQuestions(json.questions.slice(0, 3));
      setActiveChallengeId(json.challengeId);
      setChallengeRole('creator');
      setChallengeUrl(shareUrl);
      setLiveOpponent(false);
      setOpponentLeft(false);

      track('compete_friend_challenge_created', {
        feature: 'compete',
        metadata: { challengeId: json.challengeId },
      });

      return {
        challengeId: json.challengeId,
        shareUrl,
      };
    } catch {
      return null;
    }
  }, [userName, userAvatar, userCoins, userStats.elo, refreshTier]);

  /** Modal closed (share or X) → the creator waits live for their friend to join. */
  const handleChallengeLinkClosed = useCallback(() => {
    if (activeChallengeId) {
      ensureClient(activeChallengeId, 'creator');
    }
    setStage('waiting');
  }, [activeChallengeId, ensureClient]);

  const handleWaitingCancel = useCallback(() => {
    resetChallengeRealtime();
    setStage('splash');
  }, [resetChallengeRealtime]);

  const handleMatchFound = useCallback((opp: CompeteOpponent) => {
    setOpponent(opp);
    setStage('countdown');
  }, []);

  const handleCountdownComplete = useCallback(() => {
    setStage('battle');
  }, []);

  const handleBattleFinished = useCallback(
    async (
      uScore: number,
      oScore: number,
      uAnswers: boolean[],
      oAnswers: boolean[],
      avgTimeSec: number
    ) => {
      if (!opponent) return;

      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }

      const res = await processMatchEloAndCoins(
        uScore,
        oScore,
        opponent,
        userCoins,
        userId,
        avgTimeSec
      );

      setUserScore(uScore);
      setOpponentScore(oScore);
      setUserAnswers(uAnswers);
      setOpponentAnswers(oAnswers);
      setUserStats(res.stats);
      setCoinsDelta(res.coinsDelta);
      setNewCoins(res.newCoins);
      setUserCoins(res.newCoins);

      if (activeChallengeId && challengeRole) {
        void fetch('/api/compete/challenge', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            challengeId: activeChallengeId,
            userId,
            role: challengeRole,
            score: uScore,
            answers: uAnswers,
            avgTimeSec,
          }),
        });
      }

      track('compete_match_completed', {
        feature: 'compete',
        metadata: {
          won: uScore > oScore,
          tied: uScore === oScore,
          userScore: uScore,
          opponentScore: oScore,
          eloDelta: res.eloDelta,
          coinsDelta: res.coinsDelta,
          questionCount: questions.length,
          challengeId: activeChallengeId,
          live: liveOpponent,
        },
      });

      setStage('result');
      void recordTrialActiveDay();
      notifyAttemptRecorded();
    },
    [opponent, userCoins, userId, activeChallengeId, challengeRole, questions.length, liveOpponent]
  );

  const handleRematch = useCallback(async (): Promise<'accepted' | 'declined' | 'blocked'> => {
    if (!opponent) return 'declined';

    const tier = await fetchUserTier(true);
    if (!tier.hasFullAccess) {
      setShowPassModal(true);
      void refreshTier(false);
      return 'blocked';
    }

    track('compete_rematch_clicked', {
      feature: 'compete',
      metadata: {
        opponentId: opponent.id,
        opponentName: opponent.name,
        rematchCount,
      },
    });

    const responseDelayMs = 1600 + Math.floor(Math.random() * 1800);
    const refuseProbability = rematchCount === 0 ? 0.65 : 0.85;
    const willAccept = Math.random() >= refuseProbability;

    if (!willAccept) {
      await new Promise((resolve) => setTimeout(resolve, responseDelayMs));
      track('compete_rematch_declined', {
        feature: 'compete',
        metadata: {
          opponentId: opponent.id,
          opponentName: opponent.name,
          rematchCount,
        },
      });
      return 'declined';
    }

    const currentStats = getCompeteUserStats();
    setUserStats(currentStats);
    const plan = computeMatchPlan(currentStats);
    setMatchPlan(plan);

    const [freshQuestions] = await Promise.all([
      fetchCompeteQuestions(),
      new Promise((resolve) => setTimeout(resolve, responseDelayMs)),
    ]);

    if (freshQuestions && freshQuestions.length >= 3) {
      setQuestions(freshQuestions.slice(0, 3));
    }

    setRematchCount((c) => c + 1);
    return 'accepted';
  }, [opponent, rematchCount, refreshTier]);

  const handleStartRematchCountdown = useCallback(() => {
    resetChallengeRealtime();
    setStage('countdown');
  }, [resetChallengeRealtime]);

  const handleCompeteAgain = useCallback(() => {
    handleStartMatchmaking();
  }, [handleStartMatchmaking]);

  const handleExit = useCallback(() => {
    // Leaving a live friend match ends it for the other player too.
    clientRef.current?.sendLeave();
    router.push('/home');
  }, [router]);

  /** Realtime bridge handed to the battle screen when a live friend is connected. */
  const liveBridge = useMemo<BattleLiveBridge | null>(() => {
    if (!liveClient || !liveOpponent) return null;
    const client = liveClient;
    return {
      sendAnswer: (qIndex, correct, timeSec) => client.sendAnswer({ qIndex, correct, timeSec }),
      sendFinished: (score) => client.sendFinished(score),
      subscribe: (listener) =>
        client.subscribe((msg) => {
          if (msg.type === 'answer') {
            listener({
              kind: 'opponent-answer',
              qIndex: msg.answer.qIndex,
              correct: msg.answer.correct,
              timeSec: msg.answer.timeSec,
            });
          } else if (msg.type === 'leave') {
            listener({ kind: 'opponent-leave' });
          }
        }),
    };
  }, [liveClient, liveOpponent]);

  if (!tierLoaded) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-[#050914] text-sm text-slate-300">
        Loading Compete…
      </div>
    );
  }

  if (!hasFullAccess) {
    return (
      <div className="relative min-h-svh w-full flex flex-col bg-[#050914] text-white overflow-x-hidden">
        <CompeteHeader examTitle={userExam} inBattle={false} onExit={handleExit} />

        <main className="relative flex flex-1 flex-col items-center justify-center w-full z-10 px-4 py-8">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
            <div className="h-[360px] w-[560px] rounded-full bg-gradient-to-r from-blue-700/15 via-sky-500/10 to-indigo-700/15 blur-[100px]" />
          </div>

          <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-6 sm:p-8 text-center backdrop-blur-md shadow-2xl">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300">
              <Lock className="size-5" />
            </div>

            <div className="inline-block rounded-full bg-sky-500/10 border border-sky-400/20 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-sky-300 mb-3">
              Rookie Pass Required
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-white">
              Compete 1v1 is a Paid &amp; Trial Feature
            </h1>

            <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
              Your 5 active trial days are complete. Upgrade to Rookie Pass to battle opponents 1-on-1 in real time, earn Rookie Coins, and climb the leaderboard.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setShowPassModal(true)}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 px-5 text-sm font-bold text-white shadow-[0_0_25px_rgba(14,165,233,0.4)] transition hover:brightness-110"
              >
                <Swords className="size-4 text-amber-300" />
                Unlock Compete with Rookie Pass
              </button>
              <button
                type="button"
                onClick={() => router.push('/home')}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.08]"
              >
                Back to Home
              </button>
            </div>
          </div>
        </main>

        <RookiePassModal
          isOpen={showPassModal}
          onClose={() => setShowPassModal(false)}
          feature="compete"
          triggerSource="compete_page_gate"
          title="Unlock Compete 1v1 Battles"
          description="Battle opponents 1-on-1 in real time, earn Rookie Coins, and climb the leaderboard with Rookie Pass."
          onSuccess={() => {
            bustPassCache();
            bustTierCache();
            setShowPassModal(false);
            void refreshTier(true);
          }}
        />
        <Toaster />
      </div>
    );
  }

  return (
    <div className="relative min-h-svh w-full flex flex-col bg-[#050914] text-white overflow-x-hidden">
      <CompeteHeader
        examTitle={userExam}
        inBattle={stage === 'battle' || stage === 'countdown'}
        onExit={handleExit}
      />

      <main className="relative flex flex-1 flex-col items-center justify-center w-full z-10 py-2 sm:py-6">
        {stage === 'splash' && (
          <CompeteSplash
            stats={userStats}
            userName={userName}
            userCoins={userCoins}
            onStartMatch={handleStartMatchmaking}
            onCreateFriendChallenge={handleCreateFriendChallenge}
            onChallengeLinkClosed={handleChallengeLinkClosed}
          />
        )}

        {stage === 'waiting' && (
          <CompeteWaiting
            isCreator={challengeRole === 'creator'}
            challengeUrl={challengeRole === 'creator' ? challengeUrl : null}
            opponent={challengeRole === 'challenger' ? opponent : null}
            onCancel={handleWaitingCancel}
          />
        )}

        {stage === 'matchmaking' && (
          <CompeteMatchmaking
            userCoins={userCoins}
            userElo={userStats.elo}
            userName={userName}
            userAvatar={userAvatar}
            onMatchFound={handleMatchFound}
          />
        )}

        {stage === 'countdown' && opponent && (
          <CompeteCountdown
            userCoins={userCoins}
            userElo={userStats.elo}
            userName={userName}
            userAvatar={userAvatar}
            opponent={opponent}
            onCountdownComplete={handleCountdownComplete}
          />
        )}

        {stage === 'battle' && opponent && matchPlan && (
          <CompeteBattle
            questions={questions}
            opponent={opponent}
            matchPlan={matchPlan}
            userName={userName}
            userAvatar={userAvatar}
            userCoins={userCoins}
            live={liveBridge}
            onOpponentLeft={() => setOpponentLeft(true)}
            onBattleFinished={handleBattleFinished}
          />
        )}

        {stage === 'result' && opponent && (
          <CompeteResult
            userScore={userScore}
            opponentScore={opponentScore}
            userAnswers={userAnswers}
            opponentAnswers={opponentAnswers}
            questions={questions}
            opponent={opponent}
            stats={userStats}
            coinsDelta={coinsDelta}
            newCoins={newCoins}
            userId={userId}
            userName={userName}
            userAvatar={userAvatar}
            opponentLeft={opponentLeft}
            onRematch={handleRematch}
            onStartRematch={handleStartRematchCountdown}
            onCompeteAgain={handleCompeteAgain}
          />
        )}
      </main>
      <RookiePassModal
        isOpen={showPassModal}
        onClose={() => setShowPassModal(false)}
        feature="compete"
        triggerSource="compete_page_gate"
        title="Unlock Compete 1v1 Battles"
        description="Battle opponents 1-on-1 in real time, earn Rookie Coins, and climb the leaderboard with Rookie Pass."
        onSuccess={() => {
          bustPassCache();
          bustTierCache();
          setShowPassModal(false);
          void refreshTier(true);
        }}
      />
      <Toaster />
    </div>
  );
}

export default function CompetePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center bg-[#050914] text-sm text-slate-300">
          Loading Compete…
        </div>
      }
    >
      <CompeteInner />
    </Suspense>
  );
}
