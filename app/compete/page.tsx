'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CompeteHeader } from './_parts/CompeteHeader';
import { CompeteSplash } from './_parts/CompeteSplash';
import { CompeteMatchmaking } from './_parts/CompeteMatchmaking';
import { CompeteCountdown } from './_parts/CompeteCountdown';
import { CompeteBattle } from './_parts/CompeteBattle';
import { CompeteResult } from './_parts/CompeteResult';
import { track } from '@/lib/analytics';
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate';
import { Toaster } from '@/components/rookie/toast';
import { syncDailyLimitFromDB } from '@/lib/dailyLimit';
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

type CompeteStage = 'splash' | 'matchmaking' | 'countdown' | 'battle' | 'result';

function CompeteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const challengeParam = searchParams.get('challenge')?.trim() || null;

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
  const [challengeRole, setChallengeRole] = useState<'creator' | 'challenger' | null>(null);

  // Result & Coins outcome state
  const [userScore, setUserScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [userAnswers, setUserAnswers] = useState<boolean[]>([]);
  const [opponentAnswers, setOpponentAnswers] = useState<boolean[]>([]);
  const [coinsDelta, setCoinsDelta] = useState(0);
  const [newCoins, setNewCoins] = useState(0);

  useEffect(() => {
    if (userId) void syncDailyLimitFromDB(userId);
  }, [userId]);

  useEffect(() => {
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

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user && !userId) {
        setUserId(user.id);
      }
    });

    setUserStats(getCompeteUserStats());
  }, [userId]);

  // If user arrives via ?challenge=<id>, load the friend's 3-PYQ challenge automatically
  const startChallengeBattle = useCallback(
    async (cid: string, roleOverride?: 'creator' | 'challenger') => {
      try {
        const res = await fetch(`/api/compete/challenge?id=${encodeURIComponent(cid)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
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

        const isCreator =
          roleOverride === 'creator' || (userId && data.creator.id === userId);
        setActiveChallengeId(data.challengeId);
        setChallengeRole(isCreator ? 'creator' : 'challenger');
        setQuestions(data.questions.slice(0, 3));

        const opp: CompeteOpponent = isCreator
          ? {
              id: 'friend_pending',
              name: 'Friend (Invite)',
              avatar_url: generateSvgAvatar('Friend'),
              coins: 200,
              elo: 1200,
              rank: 10,
              isRealUser: true,
            }
          : {
              id: data.creator.id,
              name: data.creator.name,
              avatar_url: data.creator.avatar_url || generateSvgAvatar(data.creator.name),
              coins: data.creator.coins,
              elo: data.creator.elo,
              rank: 1,
              isRealUser: true,
            };

        setOpponent(opp);

        // If the creator already played, replay their exact wrong indices & avg time!
        const currentStats = getCompeteUserStats();
        const basePlan = computeMatchPlan(currentStats);
        if (!isCreator && data.creatorScore && data.creatorScore.answers.length > 0) {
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

        try {
          localStorage.removeItem('rk_pending_challenge');
          sessionStorage.removeItem('rk_pending_challenge');
        } catch {}

        setStage('countdown');
      } catch {}
    },
    [userId]
  );

  useEffect(() => {
    if (challengeParam && stage === 'splash' && activeChallengeId !== challengeParam) {
      void startChallengeBattle(challengeParam);
    }
  }, [challengeParam, stage, activeChallengeId, startChallengeBattle]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (stage === 'battle') {
      document.title = 'Compete — Battle in Progress | Rookie.AI';
    } else if (stage === 'countdown') {
      document.title = 'Compete — Get Ready! | Rookie.AI';
    } else if (stage === 'result') {
      document.title = 'Compete — Battle Result | Rookie.AI';
    } else if (stage === 'matchmaking') {
      document.title = 'Compete — Finding Match... | Rookie.AI';
    } else {
      document.title = 'Compete — 1v1 Academic Battle | Rookie.AI';
    }
  }, [stage]);

  // Step 0 -> Step 1: Random opponent matchmaking (3 fast PYQs)
  const handleStartMatchmaking = useCallback(async () => {
    const currentStats = getCompeteUserStats();
    setUserStats(currentStats);
    setRematchCount(0);
    setActiveChallengeId(null);
    setChallengeRole(null);

    const plan = computeMatchPlan(currentStats);
    setMatchPlan(plan);

    fetchCompeteQuestions().then((qs) => {
      if (qs && qs.length >= 3) setQuestions(qs.slice(0, 3));
    });

    setStage('matchmaking');
  }, []);

  // Create a shareable 3-PYQ Friend Challenge link
  const handleCreateFriendChallenge = useCallback(async () => {
    try {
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
      if (!res.ok) return null;
      const json = (await res.json()) as {
        challengeId: string;
        shareUrl: string;
        questions: CompeteQuestion[];
      };

      track('compete_friend_challenge_created', {
        feature: 'compete',
        metadata: { challengeId: json.challengeId },
      });

      return {
        challengeId: json.challengeId,
        shareUrl: json.shareUrl,
        chapters: json.questions.map((q) => `${q.subject}: ${q.chapter}`),
      };
    } catch {
      return null;
    }
  }, [userName, userAvatar, userCoins, userStats.elo]);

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
        },
      });

      setStage('result');
      notifyAttemptRecorded();
    },
    [opponent, userCoins, userId, activeChallengeId, challengeRole, questions.length]
  );

  const handleRematch = useCallback(async (): Promise<'accepted' | 'declined' | 'blocked'> => {
    if (!opponent) return 'declined';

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
  }, [opponent, rematchCount]);

  const handleStartRematchCountdown = useCallback(() => {
    setStage('countdown');
  }, []);

  const handleCompeteAgain = useCallback(() => {
    handleStartMatchmaking();
  }, [handleStartMatchmaking]);

  const handleExit = useCallback(() => {
    router.push('/home');
  }, [router]);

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
            onStartFriendChallengePlay={(cid) => void startChallengeBattle(cid, 'creator')}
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
            onRematch={handleRematch}
            onStartRematch={handleStartRematchCountdown}
            onCompeteAgain={handleCompeteAgain}
          />
        )}
      </main>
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
