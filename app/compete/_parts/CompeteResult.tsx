'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  Trophy, RotateCcw, Swords, ChevronDown, ChevronUp, Check, X,
  Coins, Flame, BookOpen, Crown, Loader2, UserX, ArrowUpRight, Medal
} from 'lucide-react';
import { competeAudio } from '@/lib/competeAudio';
import { renderContent } from '@/app/components/renderContent';
import type {
  CompeteQuestion, CompeteOpponent, CompeteUserStats, PlatformLeaderboardEntry
} from '@/lib/competeEngine';
import { fetchPlatformLeaderboard, generateSvgAvatar } from '@/lib/competeEngine';

interface CompeteResultProps {
  userScore: number;
  opponentScore: number;
  userAnswers: boolean[];
  opponentAnswers: boolean[];
  questions: CompeteQuestion[];
  opponent: CompeteOpponent;
  stats: CompeteUserStats;
  coinsDelta: number;
  newCoins: number;
  userId?: string | null;
  userName?: string;
  userAvatar?: string | null;
  onRematch: () => Promise<'accepted' | 'declined' | 'blocked'>;
  onStartRematch: () => void;
  onCompeteAgain: () => void;
  /** True when the live friend opponent left before the match finished. */
  opponentLeft?: boolean;
}

const DECLINE_MESSAGES = [
  'declined the rematch',
  'left the match room',
  'is unavailable for another round',
  'moved on to another match',
];

export function CompeteResult({
  userScore,
  opponentScore,
  userAnswers,
  opponentAnswers,
  questions,
  opponent,
  stats,
  coinsDelta,
  newCoins,
  userId,
  userName = 'You',
  userAvatar,
  onRematch,
  onStartRematch,
  onCompeteAgain,
  opponentLeft = false,
}: CompeteResultProps) {
  const [showReview, setShowReview] = useState(false);
  const [expandedQIdx, setExpandedQIdx] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<PlatformLeaderboardEntry[]>([]);
  const [userRank, setUserRank] = useState<number>(1);
  const [totalUsers, setTotalUsers] = useState<number>(1);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(false);

  const [rematchState, setRematchState] = useState<'idle' | 'requesting' | 'accepted' | 'declined'>('idle');
  const [declineReason, setDeclineReason] = useState<string>('');
  const mountedRef = useRef(true);
  const rematchStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userRowRef = useRef<HTMLDivElement | null>(null);

  const won = userScore > opponentScore;
  const tied = userScore === opponentScore;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rematchStartTimerRef.current) clearTimeout(rematchStartTimerRef.current);
    };
  }, []);

  // Load real platform leaderboard
  useEffect(() => {
    let isMounted = true;
    fetchPlatformLeaderboard(userId, newCoins, userName, userAvatar).then((res) => {
      if (isMounted) {
        setLeaderboard(res.leaderboard);
        setUserRank(res.userRank);
        setTotalUsers(res.totalUsers);
        setLoadingLeaderboard(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [userId, newCoins, userName, userAvatar]);

  // Fire celebratory audio & confetti on victory
  useEffect(() => {
    if (won) {
      competeAudio.playVictory();
      confetti({
        particleCount: 85,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#38bdf8', '#3b82f6', '#fbbf24', '#10b981', '#f43f5e'],
      });
    }
  }, [won]);

  const handleRequestRematch = async () => {
    if (rematchState !== 'idle') return;
    setRematchState('requesting');
    const result = await onRematch();
    if (!mountedRef.current) return;

    if (result === 'blocked') {
      setRematchState('idle');
      return;
    }

    if (result === 'declined') {
      const msg = DECLINE_MESSAGES[Math.floor(Math.random() * DECLINE_MESSAGES.length)];
      setDeclineReason(`${opponent.name} ${msg}`);
      setRematchState('declined');
      return;
    }

    setRematchState('accepted');
    rematchStartTimerRef.current = setTimeout(() => {
      if (mountedRef.current) onStartRematch();
    }, 750);
  };

  const activeLearnerAvatars = [
    generateSvgAvatar('Ritik'),
    generateSvgAvatar('Krishna'),
    generateSvgAvatar('Anshuman'),
  ];

  // Compute standing context & visible leaderboard rows around user's position
  const standingInfo = useMemo(() => {
    if (leaderboard.length === 0) return null;
    const userIdx = leaderboard.findIndex((e) => e.isUser);
    const rank = userIdx >= 0 ? userIdx + 1 : userRank;
    const personAbove = userIdx > 0 ? leaderboard[userIdx - 1] : null;
    const personBelow = userIdx >= 0 && userIdx < leaderboard.length - 1 ? leaderboard[userIdx + 1] : null;
    const coinsToNext = personAbove ? Math.max(1, personAbove.rookieCoinsEarned - newCoins) : 0;
    const aheadBy = personBelow ? Math.max(0, newCoins - personBelow.rookieCoinsEarned) : 0;
    const topPercent = totalUsers > 1 ? Math.max(1, Math.round((rank / totalUsers) * 100)) : 1;
    return { rank, personAbove, personBelow, coinsToNext, aheadBy, topPercent };
  }, [leaderboard, userRank, newCoins, totalUsers]);

  const visibleLeaderboard = useMemo(() => {
    if (showFullLeaderboard || leaderboard.length <= 10 || userRank <= 7) {
      const slice = showFullLeaderboard ? leaderboard : leaderboard.slice(0, 10);
      return { top: slice, hasGap: false, skippedCount: 0, neighborhood: [] as PlatformLeaderboardEntry[] };
    }
    const top = leaderboard.slice(0, 3);
    const neighStart = Math.max(3, userRank - 3); // 2 above user
    const neighEnd = Math.min(leaderboard.length, userRank + 2); // user + 2 below
    const neighborhood = leaderboard.slice(neighStart, neighEnd);
    const skippedCount = Math.max(0, neighStart - 3);
    return { top, hasGap: skippedCount > 0, skippedCount, neighborhood };
  }, [leaderboard, userRank, showFullLeaderboard]);

  const renderLeaderboardRow = (item: PlatformLeaderboardEntry) => {
    const isTop3 = item.rank <= 3;
    const rankColor =
      item.rank === 1
        ? 'text-amber-400 font-black'
        : item.rank === 2
        ? 'text-slate-200 font-bold'
        : item.rank === 3
        ? 'text-orange-400 font-bold'
        : 'text-slate-400';

    return (
      <div
        key={`${item.id}_${item.rank}`}
        ref={item.isUser ? userRowRef : undefined}
        className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 transition-all ${
          item.isUser
            ? 'bg-sky-500/20 border border-sky-400/50 text-white font-bold shadow-md ring-1 ring-sky-400/30'
            : 'bg-white/[0.03] text-slate-300 border border-transparent'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className={`w-8 text-xs font-mono tabular-nums flex items-center gap-1 shrink-0 ${rankColor}`}>
            {isTop3 ? <Medal className="size-3.5 shrink-0" /> : null}
            #{item.rank}
          </span>
          <div className="size-7 rounded-full bg-slate-800 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold">
            {item.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.avatar_url} alt={item.name} className="size-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={generateSvgAvatar(item.name)} alt={item.name} className="size-full object-cover" />
            )}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs sm:text-sm truncate max-w-[140px] sm:max-w-[220px]">
              {item.name}
            </span>
            {item.isUser && (
              <span className="rounded-full bg-sky-400/20 border border-sky-400/40 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-300 shrink-0">
                You
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold tabular-nums text-amber-400 shrink-0">
          <Coins className="size-3.5 text-amber-400" />
          <span>{item.rookieCoinsEarned.toLocaleString('en-IN')}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex flex-1 flex-col items-center w-full max-w-4xl px-4 py-4 select-none">
      {/* ── TOP RESULT BANNER ── */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="text-center"
      >
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
          {won ? "You've won!" : tied ? 'Good Game! Tied match' : 'Tough Match! Well played'}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-300">
          {opponentLeft
            ? `${opponent.name} left the battle — the match ended there.`
            : won
            ? `Outstanding speed and accuracy! You defeated ${opponent.name}.`
            : tied
            ? `Both answered equally well. Challenge again to break the tie!`
            : `${opponent.name} edged ahead this round. Keep pushing!`}
        </p>
      </motion.div>

      {opponentLeft && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="mt-4 w-full max-w-md rounded-2xl bg-rose-500/10 border border-rose-400/30 px-4 py-2.5 text-center text-xs font-semibold text-rose-300"
        >
          Friend left mid-battle — the live match was ended.
        </motion.div>
      )}

      {/* ── WINNER & OPPONENT AVATARS + BLUE AURA BEAM ── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.2, duration: 0.5 }}
        className="relative my-6 sm:my-8 flex items-center justify-center gap-8 sm:gap-20"
      >
        {/* Left: You */}
        <div className="relative flex flex-col items-center">
          {won && (
            <div className="pointer-events-none absolute -inset-8 flex items-center justify-center">
              <div className="h-44 w-44 rounded-full bg-sky-500/35 blur-2xl animate-pulse" />
              <div className="absolute h-56 w-56 rounded-full bg-blue-600/20 blur-3xl" />
            </div>
          )}

          <div
            className={`relative size-24 sm:size-32 rounded-full p-1 bg-slate-900 shadow-2xl transition-all ${
              won
                ? 'border-4 border-sky-400 ring-4 ring-sky-400/40 shadow-[0_0_35px_rgba(56,189,248,0.6)]'
                : 'border-3 border-amber-400/70'
            }`}
          >
            {userAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={userAvatar} alt={userName} className="size-full rounded-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={generateSvgAvatar(userName)} alt={userName} className="size-full rounded-full object-cover" />
            )}
            {won && (
              <div className="absolute -top-2.5 right-1 flex size-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-md ring-2 ring-slate-900">
                <Crown className="size-4 fill-slate-950" />
              </div>
            )}
          </div>

          <span className="mt-3 text-base sm:text-lg font-bold text-white">{userName}</span>

          {/* Rookie Coins Delta */}
          <div className="flex items-center gap-1 mt-1 text-xs sm:text-sm font-bold">
            <Coins className="size-3.5 text-amber-400" />
            <span className="text-amber-300 font-mono tabular-nums">{newCoins.toLocaleString('en-IN')}</span>
            <span className={`text-[11px] font-semibold ${coinsDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              ({coinsDelta >= 0 ? `+${coinsDelta}` : coinsDelta} Coins)
            </span>
          </div>

          <span className="text-xs font-medium text-slate-400 mt-0.5">
            Score: {userScore}/{questions.length || 3}
          </span>
        </div>

        {/* VS indicator */}
        <div className="flex flex-col items-center justify-center z-10">
          <span className="text-2xl sm:text-3xl font-black italic text-slate-500">VS</span>
        </div>

        {/* Right: Opponent */}
        <div className="relative flex flex-col items-center">
          {!won && !tied && (
            <div className="pointer-events-none absolute -inset-8 flex items-center justify-center">
              <div className="h-44 w-44 rounded-full bg-amber-500/30 blur-2xl animate-pulse" />
            </div>
          )}

          <div
            className={`relative size-24 sm:size-32 rounded-full p-1 bg-slate-900 shadow-2xl ${
              !won && !tied
                ? 'border-4 border-amber-400 ring-4 ring-amber-400/40'
                : 'border-3 border-amber-400/70'
            }`}
          >
            {opponent.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={opponent.avatar_url} alt={opponent.name} className="size-full rounded-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={generateSvgAvatar(opponent.name)} alt={opponent.name} className="size-full rounded-full object-cover" />
            )}
            {!won && !tied && (
              <div className="absolute -top-2.5 right-1 flex size-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-md ring-2 ring-slate-900">
                <Crown className="size-4 fill-slate-950" />
              </div>
            )}
          </div>

          <span className="mt-3 text-base sm:text-lg font-bold text-white">{opponent.name}</span>

          <div className="flex items-center gap-1 mt-1 text-xs sm:text-sm font-bold text-amber-400">
            <Coins className="size-3.5 text-amber-400" />
            <span className="font-mono tabular-nums">{opponent.coins.toLocaleString('en-IN')} Coins</span>
          </div>

          <span className="text-xs font-medium text-slate-400 mt-0.5">
            Score: {opponentScore}/{questions.length || 3}
          </span>
        </div>
      </motion.div>

      {/* ── ACTION BUTTONS: REMATCH (WITH REAL ACCEPT/REFUSE) & MATCH WITH SOMEONE ELSE ── */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.4 }}
        className="flex flex-col items-center gap-3 w-full max-w-sm mt-2"
      >
        {rematchState === 'declined' ? (
          <>
            <div className="w-full rounded-2xl bg-rose-500/10 border border-rose-400/30 px-4 py-3 text-center">
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-rose-300">
                <UserX className="size-4 shrink-0" />
                <span>{declineReason}</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                They aren&apos;t available right now. Ready to face a new opponent?
              </p>
            </div>

            <button
              onClick={onCompeteAgain}
              className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-bold text-slate-950 shadow-xl transition hover:bg-slate-100 hover:scale-[1.02] active:scale-[0.98]"
            >
              <Swords className="size-4 text-sky-600" />
              <span>Match with someone else</span>
            </button>
          </>
        ) : rematchState === 'accepted' ? (
          <div className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-6 py-3.5 text-sm font-bold text-emerald-300">
            <Check className="size-4" />
            <span>{opponent.name} accepted! Starting rematch...</span>
          </div>
        ) : (
          <>
            {/* Main CTA: Rematch */}
            <button
              onClick={handleRequestRematch}
              disabled={rematchState === 'requesting'}
              className="group relative flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-bold text-slate-950 shadow-xl transition hover:bg-slate-100 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-80 disabled:cursor-wait disabled:hover:scale-100"
            >
              {rematchState === 'requesting' ? (
                <>
                  <Loader2 className="size-4 animate-spin text-slate-700" />
                  <span>Waiting for {opponent.name}...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="size-4 transition group-hover:-rotate-90" />
                  <span>Rematch</span>
                </>
              )}
            </button>
            <span className="text-[11px] text-slate-400 -mt-1">
              {rematchState === 'requesting'
                ? `Sending rematch challenge to ${opponent.name}`
                : `Challenge ${opponent.name} for a rematch`}
            </span>

            {/* Match with someone else */}
            <button
              onClick={onCompeteAgain}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 px-6 py-3 text-sm font-semibold text-white transition active:scale-[0.98]"
            >
              <Swords className="size-4 text-sky-400" />
              <span>Match with someone else</span>
            </button>
          </>
        )}

        {/* Live Active Learners Badge */}
        <div className="flex items-center gap-2 text-xs text-sky-300/90 font-medium mt-1">
          <div className="flex -space-x-1.5">
            {activeLearnerAvatars.map((src, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={idx}
                className="size-5 rounded-full ring-1 ring-slate-950 object-cover"
                src={src}
                alt=""
              />
            ))}
          </div>
          <span>634 learners active in Compete</span>
        </div>
      </motion.div>

      {/* ── QUESTION REVIEW ACCORDION ── */}
      <div className="mt-7 w-full">
        <button
          onClick={() => setShowReview(!showReview)}
          className="flex w-full items-center justify-between rounded-2xl bg-white/[0.04] border border-white/10 px-5 py-3 text-xs sm:text-sm font-semibold text-slate-300 hover:bg-white/[0.08] transition"
        >
          <span className="flex items-center gap-2">
            <BookOpen className="size-4 text-sky-400" />
            Review Questions & Step-by-Step Solutions ({userScore}/{questions.length} Correct)
          </span>
          {showReview ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>

        <AnimatePresence>
          {showReview && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3 space-y-3 overflow-hidden"
            >
              {questions.map((q, idx) => {
                const userGot = userAnswers[idx];
                const oppGot = opponentAnswers[idx];
                const isExpanded = expandedQIdx === idx;

                return (
                  <div
                    key={q.id}
                    className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 text-white text-xs sm:text-sm"
                  >
                    <div
                      onClick={() => setExpandedQIdx(isExpanded ? null : idx)}
                      className="flex items-center justify-between cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex size-6 items-center justify-center rounded-md font-bold text-xs ${
                            userGot ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          Q{idx + 1}
                        </span>
                        <span className="font-semibold text-slate-200 line-clamp-1">
                          {q.exam_shift ? q.exam_shift.split('_').join(' ') : 'JEE Main'}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 hidden sm:flex">
                          <span className="flex items-center gap-1">
                            You: {userGot ? <Check className="size-3 text-emerald-400 inline" /> : <X className="size-3 text-rose-400 inline" />}
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            {opponent.name}: {oppGot ? <Check className="size-3 text-emerald-400 inline" /> : <X className="size-3 text-rose-400 inline" />}
                          </span>
                        </div>
                        {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-white/5 space-y-2 text-slate-300">
                        <div className="font-medium text-white">
                          {renderContent(q.question_text || (q as { question?: string }).question || '', false)}
                        </div>
                        <div className="text-xs text-emerald-400 font-semibold mt-2">
                          Correct Option: {q.correct_option.toUpperCase()}
                        </div>
                        {q.solution && (
                          <div className="mt-2 rounded-xl bg-white/[0.03] p-3 text-xs leading-relaxed text-slate-300 border border-white/5">
                            <span className="font-bold text-sky-400 block mb-1">Solution:</span>
                            {renderContent(q.solution, false)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── BOTTOM SECTION: PLATFORM LEADERBOARD & USER POSITION ── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45, duration: 0.4 }}
        className="mt-6 w-full rounded-3xl bg-[#091024]/85 border border-white/10 p-5 sm:p-6 backdrop-blur-md shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              PLATFORM LEADERBOARD
            </span>
            <p className="text-xs text-slate-400 mt-0.5">
              Ranked by real-time <span className="font-semibold text-amber-400">Rookie Coins</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            {stats.streak > 0 && (
              <span className="flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-xs font-bold text-amber-300">
                <Flame className="size-3.5 fill-amber-400 text-amber-400" />
                {stats.streak} Streak
              </span>
            )}
            <div className="flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-400/30 px-3 py-1 text-xs font-bold text-sky-300">
              <Trophy className="size-3.5 text-amber-400" />
              <span>Your Position #{userRank}</span>
              {totalUsers > 1 && <span className="text-slate-400 font-normal">of {totalUsers}</span>}
            </div>
          </div>
        </div>

        {/* Where You Stand summary strip */}
        {!loadingLeaderboard && standingInfo && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
            <div className="flex flex-col">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Your Rank</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-xl font-black text-white tabular-nums">#{standingInfo.rank}</span>
                {totalUsers > 1 && (
                  <span className="text-xs font-semibold text-sky-400">Top {standingInfo.topPercent}%</span>
                )}
              </div>
            </div>

            <div className="flex flex-col">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Total Coins</span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <Coins className="size-4 text-amber-400 self-center" />
                <span className="text-xl font-black text-amber-300 tabular-nums">
                  {newCoins.toLocaleString('en-IN')}
                </span>
                <span className={`text-xs font-bold ${coinsDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  ({coinsDelta >= 0 ? `+${coinsDelta}` : coinsDelta})
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-center">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Where You Stand</span>
              <span className="text-xs font-medium text-slate-200 mt-0.5">
                {standingInfo.rank === 1 ? (
                  standingInfo.personBelow ? (
                    <>Leading #2 ({standingInfo.personBelow.name}) by <span className="text-emerald-400 font-bold">{standingInfo.aheadBy}</span> coins</>
                  ) : (
                    <span className="text-emerald-400 font-bold">Leading the leaderboard!</span>
                  )
                ) : standingInfo.personAbove ? (
                  <>
                    <span className="text-amber-300 font-bold">{standingInfo.coinsToNext} coins</span> behind #{standingInfo.personAbove.rank} ({standingInfo.personAbove.name})
                  </>
                ) : (
                  'Keep winning battles to climb higher!'
                )}
              </span>
            </div>
          </div>
        )}

        {/* Leaderboard List */}
        <div className="mt-4 flex flex-col gap-1.5 max-h-80 overflow-y-auto pr-1">
          {loadingLeaderboard ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="size-4 animate-spin text-sky-400" />
              <span>Loading leaderboard and your standing...</span>
            </div>
          ) : (
            <>
              {visibleLeaderboard.top.map(renderLeaderboardRow)}

              {visibleLeaderboard.hasGap && (
                <div className="flex items-center justify-center gap-2 py-1.5 text-[11px] font-medium text-slate-500">
                  <span className="h-px flex-1 bg-white/10" />
                  <span>••• {visibleLeaderboard.skippedCount} learners between •••</span>
                  <span className="h-px flex-1 bg-white/10" />
                </div>
              )}

              {visibleLeaderboard.neighborhood.map(renderLeaderboardRow)}
            </>
          )}
        </div>

        {/* Expand / Jump controls */}
        {!loadingLeaderboard && leaderboard.length > 10 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
            <button
              onClick={() => setShowFullLeaderboard((v) => !v)}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 transition flex items-center gap-1"
            >
              {showFullLeaderboard ? 'Show compact view around my rank' : `View full leaderboard (${leaderboard.length})`}
              <ArrowUpRight className="size-3.5" />
            </button>

            {showFullLeaderboard && (
              <button
                onClick={() => userRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                className="text-xs font-semibold text-slate-300 hover:text-white transition"
              >
                Jump to my position (#{userRank})
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
