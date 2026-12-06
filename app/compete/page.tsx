'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { CompeteHeader } from './_parts/CompeteHeader';
import { CompeteSplash } from './_parts/CompeteSplash';
import { CompeteMatchmaking } from './_parts/CompeteMatchmaking';
import { CompeteCountdown } from './_parts/CompeteCountdown';
import { CompeteBattle } from './_parts/CompeteBattle';
import { CompeteResult } from './_parts/CompeteResult';
import { track } from '@/lib/analytics';
import { notifyAttemptRecorded } from '@/components/rookie/GlobalPhoneGate';
import { Toaster } from '@/components/rookie/toast';
import { hasRookiePass } from '@/lib/rookiePass';
import { isHardLimitReached, syncDailyLimitFromDB, useHardLimitStatus } from '@/lib/dailyLimit';
import RookiePassModal from '@/components/rookie/RookiePassModal';
import {
  getCompeteUserStats,
  computeMatchPlan,
  fetchCompeteQuestions,
  processMatchEloAndCoins,
  CURATED_COMPETE_QUESTIONS,
  type CompeteUserStats,
  type CompeteOpponent,
  type CompeteQuestion,
  type MatchRetentionPlan,
} from '@/lib/competeEngine';

type CompeteStage = 'splash' | 'matchmaking' | 'countdown' | 'battle' | 'result';

export default function CompetePage() {
  const router = useRouter();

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
  const [questions, setQuestions] = useState<CompeteQuestion[]>(() => [...CURATED_COMPETE_QUESTIONS]);
  const [matchPlan, setMatchPlan] = useState<MatchRetentionPlan | null>(null);
  const [rematchCount, setRematchCount] = useState(0);

  // Result & Coins outcome state
  const [userScore, setUserScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [userAnswers, setUserAnswers] = useState<boolean[]>([]);
  const [opponentAnswers, setOpponentAnswers] = useState<boolean[]>([]);
  const [coinsDelta, setCoinsDelta] = useState(0);
  const [newCoins, setNewCoins] = useState(0);
  const [hasPass, setHasPass] = useState<boolean | null>(null);
  const [showPassModal, setShowPassModal] = useState(false);
  const { hardLimitEnabled, isHardBlocked, refreshHardLimit } = useHardLimitStatus(hasPass);

  useEffect(() => {
    let mounted = true;
    const syncPass = async (force = false) => {
      try {
        const pass = await hasRookiePass(undefined, force);
        if (mounted) setHasPass(pass);
      } catch {
        if (mounted) setHasPass(false);
      }
    };
    void syncPass();
    const onUpdate = () => void syncPass(true);
    window.addEventListener('rookiePassUpdated', onUpdate);
    return () => {
      mounted = false;
      window.removeEventListener('rookiePassUpdated', onUpdate);
    };
  }, []);

  useEffect(() => {
    if (userId) void syncDailyLimitFromDB(userId);
  }, [userId]);

  // Load user data & coins from cache on mount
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

    const freshStats = getCompeteUserStats();
    setUserStats(freshStats);
  }, []);

  // Dynamic browser title per match stage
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

  // ── Step 0 -> Step 1: Start Matchmaking ──
  const handleStartMatchmaking = useCallback(async () => {
    await refreshHardLimit();
    if (isHardLimitReached(hasPass)) {
      track('hard_limit_blocked', { feature: 'compete', metadata: { action: 'start_matchmaking' } });
      setShowPassModal(true);
      return;
    }

    const currentStats = getCompeteUserStats();
    setUserStats(currentStats);
    setRematchCount(0);

    // Compute retention plan (determines win bias, bot mistakes, realistic timing)
    const plan = computeMatchPlan(currentStats);
    setMatchPlan(plan);

    // Fetch questions in parallel so they are instantly ready by countdown
    fetchCompeteQuestions().then((qs) => {
      if (qs && qs.length >= 5) setQuestions(qs);
    });

    setStage('matchmaking');
  }, [hasPass, refreshHardLimit]);

  // ── Step 1 -> Step 2: Match Found ──
  const handleMatchFound = useCallback((opp: CompeteOpponent) => {
    setOpponent(opp);
    setStage('countdown');
  }, []);

  // ── Step 2 -> Step 3: Countdown Complete -> Start Battle ──
  const handleCountdownComplete = useCallback(() => {
    setStage('battle');
  }, []);

  // ── Step 3 -> Step 4/5: Battle Finished -> Calculate Result ──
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

      track('compete_match_completed', {
        feature: 'compete',
        metadata: {
          won: uScore > oScore,
          tied: uScore === oScore,
          userScore: uScore,
          opponentScore: oScore,
          eloDelta: res.eloDelta,
          coinsDelta: res.coinsDelta,
        },
      });

      setStage('result');
      notifyAttemptRecorded();
    },
    [opponent, userCoins, userId]
  );

  // ── Rematch (Request same opponent; realistic chance to accept or decline) ──
  const handleRematch = useCallback(async (): Promise<'accepted' | 'declined' | 'blocked'> => {
    if (!opponent) return 'declined';

    await refreshHardLimit();
    if (isHardLimitReached(hasPass)) {
      track('hard_limit_blocked', { feature: 'compete', metadata: { action: 'rematch' } });
      setShowPassModal(true);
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

    // Simulate realistic wait for opponent's response (1.6s - 3.4s)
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

    if (freshQuestions && freshQuestions.length >= 5) {
      setQuestions(freshQuestions);
    }

    setRematchCount((c) => c + 1);
    return 'accepted';
  }, [opponent, hasPass, refreshHardLimit, rematchCount]);

  const handleStartRematchCountdown = useCallback(() => {
    setStage('countdown');
  }, []);

  // ── Compete Again (New opponent) ──
  const handleCompeteAgain = useCallback(() => {
    handleStartMatchmaking();
  }, [handleStartMatchmaking]);

  const handleExit = useCallback(() => {
    router.push('/home');
  }, [router]);

  return (
    <div className="relative min-h-svh w-full flex flex-col bg-[#050914] text-white overflow-x-hidden">
      {/* Dynamic Compete Header */}
      <CompeteHeader
        examTitle={userExam}
        inBattle={stage === 'battle' || stage === 'countdown'}
        onExit={handleExit}
      />

      {/* Main Container */}
      <main className="relative flex flex-1 flex-col items-center justify-center w-full z-10 py-2 sm:py-6">
        {stage === 'splash' && (
          <CompeteSplash
            stats={userStats}
            userName={userName}
            userCoins={userCoins}
            onStartMatch={handleStartMatchmaking}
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
            hardLimitEnabled={hardLimitEnabled && hasPass !== true}
            onHardLimitBlocked={() => setShowPassModal(true)}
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
      <RookiePassModal
        isOpen={showPassModal}
        onClose={() => setShowPassModal(false)}
        feature="compete"
        triggerSource={isHardBlocked ? 'hard_limit' : 'compete_gate'}
        hardLimitBlocked={isHardBlocked}
        onSuccess={() => {
          setHasPass(true);
          void refreshHardLimit();
          setShowPassModal(false);
        }}
      />
    </div>
  );
}
