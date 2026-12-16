'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Coins, Link2, Share2, Users, Swords } from 'lucide-react';
import { Button } from '@/dropper';
import { notify } from '@/components/rookie/toast';
import type { CompeteOpponent } from '@/lib/competeEngine';

interface CompeteWaitingProps {
  /** Shareable challenge link (creator view). Null while connecting (challenger view). */
  challengeUrl?: string | null;
  /** Opponent profile once known (challenger sees the creator immediately). */
  opponent?: CompeteOpponent | null;
  /** True when this player generated the link and is waiting for a friend to join. */
  isCreator: boolean;
  onCancel: () => void;
}

export function CompeteWaiting({
  challengeUrl,
  opponent,
  isCreator,
  onCancel,
}: CompeteWaitingProps) {
  const handleShare = async () => {
    if (!challengeUrl) return;
    const text = 'I challenged you to a 3-question battle on Rookie.AI! Think you can beat my score?';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Rookie.AI 1v1 Battle', text, url: challengeUrl });
        return;
      } catch {
        return; // Share sheet dismissed.
      }
    }
    try {
      await navigator.clipboard.writeText(challengeUrl);
      notify.success('Challenge link copied — share it with your friend');
    } catch {
      notify.error('Could not copy the link — select it manually.');
    }
  };

  return (
    <div className="relative flex flex-1 w-full flex-col items-center justify-center px-4 select-none">
      {/* Background glow */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-[360px] w-[540px] rounded-full bg-blue-600/15 blur-[120px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative z-10 w-full max-w-md rounded-3xl bg-[#091024]/90 border border-white/10 p-6 sm:p-8 text-center shadow-2xl backdrop-blur-md"
      >
        {/* Pulsing connection radar */}
        <div className="relative mx-auto mb-4 flex size-16 items-center justify-center">
          <motion.div
            animate={{ scale: [1, 1.9, 2.6], opacity: [0.6, 0.25, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }}
            className="absolute size-16 rounded-full border-2 border-sky-400/50"
          />
          <motion.div
            animate={{ scale: [1, 1.6, 2.2], opacity: [0.8, 0.3, 0] }}
            transition={{ duration: 2, delay: 0.6, repeat: Infinity, ease: 'easeOut' }}
            className="absolute size-16 rounded-full border border-sky-300/40"
          />
          <div className="grid size-9 place-items-center rounded-2xl bg-sky-500/15 border border-sky-400/30">
            {isCreator ? <Users className="size-4 text-sky-300" /> : <Swords className="size-4 text-sky-300" />}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-black text-white tracking-wide">
          {isCreator ? 'Waiting for your friend' : opponent ? `Connecting with ${opponent.name}` : 'Connecting to the challenge'}
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {isCreator
            ? 'Share the link below. The battle starts automatically the moment your friend joins — scoring and activity are live, and the match ends if either of you leaves.'
            : 'Hold on — we are syncing with the challenger who sent you this link. The battle starts the moment both of you are ready.'}
        </p>

        {challengeUrl && (
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-2.5">
            <Link2 className="size-3.5 shrink-0 text-sky-300" />
            <span className="min-w-0 flex-1 truncate text-xs text-slate-200 select-all">
              {challengeUrl}
            </span>
          </div>
        )}

        {opponent && (
          <div className="mt-5 flex items-center justify-center gap-3">
            <div className="size-12 rounded-full border-2 border-amber-400 bg-slate-900 p-0.5 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={opponent.avatar_url || ''}
                alt={opponent.name}
                className="size-full rounded-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                }}
              />
            </div>
            <div className="text-left">
              <p className="text-sm font-bold text-white">{opponent.name}</p>
              <p className="flex items-center gap-1 text-xs font-semibold text-amber-400">
                <Coins className="size-3.5" />
                <span className="tabular-nums">{opponent.coins.toLocaleString('en-IN')}</span>
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {challengeUrl && (
            <Button variant="inverse" size="lg" block onClick={() => void handleShare()}>
              <Share2 className="size-4" />
              Share challenge link
            </Button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="w-full rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-4 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98]"
          >
            Cancel challenge
          </button>
        </div>

        <p className="mt-4 text-[11px] text-slate-400">
          Live 1v1 · 3 random questions · Realtime scoring
        </p>
      </motion.div>
    </div>
  );
}
