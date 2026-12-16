'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Swords,
  ChevronRight,
  Users,
  Copy,
  Check,
  Share2,
  Loader2,
  X,
} from 'lucide-react';
import type { CompeteUserStats } from '@/lib/competeEngine';
import { fetchRealOpponentsPool, generateSvgAvatar } from '@/lib/competeEngine';

interface CreatedChallenge {
  challengeId: string;
  shareUrl: string;
  chapters: string[];
}

interface CompeteSplashProps {
  stats: CompeteUserStats;
  userName?: string;
  userCoins?: number;
  onStartMatch: () => void;
  onCreateFriendChallenge: () => Promise<CreatedChallenge | null>;
  onStartFriendChallengePlay: (challengeId: string) => void;
}

export function CompeteSplash({
  onStartMatch,
  onCreateFriendChallenge,
  onStartFriendChallengePlay,
}: CompeteSplashProps) {
  const [displayAvatars, setDisplayAvatars] = useState<
    Array<{ id: number; name: string; avatar_url: string }>
  >([]);
  const [creatingChallenge, setCreatingChallenge] = useState(false);
  const [challengeModal, setChallengeModal] = useState<CreatedChallenge | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchRealOpponentsPool().then((pool) => {
      if (pool && pool.length > 0) {
        setDisplayAvatars(
          pool.slice(0, 5).map((u, i) => ({
            id: i,
            name: u.name,
            avatar_url: u.avatar_url || generateSvgAvatar(u.name),
          }))
        );
      }
    });
  }, []);

  useEffect(() => {
    let counter = 5;
    const interval = setInterval(() => {
      fetchRealOpponentsPool().then((pool) => {
        if (!pool || pool.length === 0) return;
        const nextUser = pool[Math.floor(Math.random() * pool.length)];
        counter++;
        setDisplayAvatars((prev) => [
          ...prev.slice(1),
          {
            id: counter,
            name: nextUser.name,
            avatar_url: nextUser.avatar_url || generateSvgAvatar(nextUser.name),
          },
        ]);
      });
    }, 2500);

    return () => clearInterval(interval);
  }, []);

  const handleChallengeClick = async () => {
    if (creatingChallenge) return;
    setCreatingChallenge(true);
    setCopied(false);
    try {
      const created = await onCreateFriendChallenge();
      if (created) {
        setChallengeModal(created);
      }
    } finally {
      setCreatingChallenge(false);
    }
  };

  const handleCopy = async () => {
    if (!challengeModal) return;
    try {
      await navigator.clipboard.writeText(challengeModal.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleWhatsAppShare = () => {
    if (!challengeModal) return;
    const msg = `I challenged you to a 3-question JEE PYQ battle on Rookie.AI! Think you can beat my score?\n\nAccept challenge: ${challengeModal.shareUrl}`;
    const encoded = encodeURIComponent(msg);
    const isMobile = /Mobi|Android/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = `whatsapp://send?text=${encoded}`;
      setTimeout(() => window.open(`https://wa.me/?text=${encoded}`, '_blank'), 700);
    } else {
      window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer');
    }
  };

  const handleNativeShare = async () => {
    if (!challengeModal) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'JEE 1v1 Battle on Rookie.AI',
          text: 'Beat my score in 3 fast chapter-tagged JEE PYQs!',
          url: challengeModal.shareUrl,
        });
        return;
      } catch {}
    }
    void handleCopy();
  };

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center w-full max-w-4xl px-4 py-6 sm:py-10 select-none text-center">
      {/* Sleek Dropper Gradient Background Glow */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div className="h-[400px] w-[650px] rounded-full bg-gradient-to-r from-blue-700/15 via-sky-500/10 to-indigo-700/15 blur-[100px]" />
      </div>

      {/* Main 3D Compete Title */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative my-4 sm:my-6"
      >
        <div className="inline-block rounded-full bg-sky-500/10 border border-sky-400/20 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-sky-400 mb-3 backdrop-blur-sm">
          Real-Time 1-vs-1 Academic Battle
        </div>

        <h1
          className="text-5xl sm:text-7xl md:text-8xl font-black tracking-widest text-white uppercase drop-shadow-2xl"
          style={{
            fontFamily: 'system-ui, -apple-system, sans-serif',
            textShadow: `
              0 2px 0 #0284c7,
              0 4px 0 #075985,
              0 6px 1px rgba(0,0,0,0.4),
              0 0 35px rgba(56, 189, 248, 0.6)
            `,
            WebkitTextStroke: '1.5px rgba(56, 189, 248, 0.8)',
          }}
        >
          COMPETE
        </h1>

        <p className="mt-3 max-w-md mx-auto text-xs sm:text-sm md:text-base text-slate-300 px-2 leading-relaxed font-normal">
          Battle 1-on-1 in 3 fast chapter-tagged JEE PYQs. Earn Rookie Coins, climb the leaderboard, or challenge a friend directly.
        </p>
      </motion.div>

      {/* Live Learner Activity Indicator */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.25, duration: 0.4 }}
        className="mt-3 sm:mt-5 flex items-center gap-3 rounded-full bg-white/[0.06] border border-white/10 px-4 py-2 backdrop-blur-md shadow-lg"
      >
        <div className="flex -space-x-2 overflow-visible items-center">
          <AnimatePresence mode="popLayout">
            {displayAvatars.map((u) => (
              <motion.div
                key={u.id}
                layout
                initial={{ scale: 0, opacity: 0, x: 10 }}
                animate={{ scale: 1, opacity: 1, x: 0 }}
                exit={{ scale: 0.5, opacity: 0, x: -10 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className="relative size-6 sm:size-7 rounded-full border-2 border-slate-900 overflow-hidden shadow-sm shrink-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u.avatar_url} alt={u.name} className="size-full object-cover" />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <span className="text-xs sm:text-sm font-semibold text-sky-200 tracking-wide">
          634 learners competing online
        </span>
      </motion.div>

      {/* Action Buttons: Find Opponent + Challenge a Friend */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.45, duration: 0.4 }}
        className="mt-6 sm:mt-8 w-full max-w-sm flex flex-col gap-3"
      >
        <button
          onClick={onStartMatch}
          className="group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 px-6 py-4 text-base sm:text-lg font-bold text-white shadow-[0_0_30px_rgba(14,165,233,0.45)] transition duration-300 hover:shadow-[0_0_45px_rgba(14,165,233,0.65)] hover:scale-[1.02] active:scale-[0.98] border border-white/20"
        >
          <span className="pointer-events-none absolute inset-0 -translate-x-full animate-comp-shine bg-gradient-to-r from-transparent via-white/30 to-transparent w-full h-full" />
          <Swords className="size-5" />
          <span>Find an Opponent</span>
          <ChevronRight className="size-5 transition group-hover:translate-x-1" />
        </button>

        <button
          type="button"
          onClick={handleChallengeClick}
          disabled={creatingChallenge}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 px-6 py-3.5 text-sm sm:text-base font-semibold text-white transition hover:scale-[1.01] active:scale-[0.99] disabled:opacity-70"
        >
          {creatingChallenge ? (
            <>
              <Loader2 className="size-4 animate-spin text-sky-300" />
              <span>Creating challenge link…</span>
            </>
          ) : (
            <>
              <Users className="size-4 text-sky-300" />
              <span>Challenge a Friend</span>
            </>
          )}
        </button>
      </motion.div>

      {/* Friend Challenge Link Modal */}
      <AnimatePresence>
        {challengeModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setChallengeModal(null)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#0b132b] p-6 text-left text-white shadow-2xl"
            >
              <button
                type="button"
                aria-label="Close"
                onClick={() => setChallengeModal(null)}
                className="absolute right-4 top-4 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </button>

              <span className="inline-block rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                3-PYQ Friend Battle
              </span>
              <h3 className="mt-2 text-xl font-bold">Challenge Link Ready</h3>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Send this link on WhatsApp or anywhere. Your friend signs up on Rookie.AI and battles you on these exact 3 chapter-tagged PYQs:
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {challengeModal.chapters.map((ch, i) => (
                  <span
                    key={i}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-sky-200"
                  >
                    {ch}
                  </span>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-xs text-slate-200 select-all">
                  {challengeModal.shareUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition"
                >
                  <Share2 className="size-4" /> WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition"
                >
                  <Share2 className="size-4" /> Share anywhere
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const cid = challengeModal.challengeId;
                  setChallengeModal(null);
                  onStartFriendChallengePlay(cid);
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg hover:from-sky-400 hover:to-blue-500 transition"
              >
                <Swords className="size-4" /> Play My 3 Questions Now
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
