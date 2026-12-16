'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics';

const FIRST_SEEN_KEY = 'rookie_ad_first_seen_at';
const LAST_SHOWN_KEY = 'rookie_ad_last_shown_at';
const COOLDOWN_MS = 4 * 24 * 60 * 60 * 1000; // Once every 4 days
const MIN_AGE_BEFORE_FIRST_AD_MS = 10 * 60 * 1000; // Skip brand-new session

/**
 * Occasional promotional popup on `/home` using `/rookie ads.png`.
 * Frequency-capped so it appears once in a while (max once every 4 days),
 * never on a user's very first visit, and never over blocking modals.
 * Clicking redirects the student to `/practice`.
 */
export function RookieAdPopup({ blocked = false }: { blocked?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (blocked || typeof window === 'undefined') return;

    const timer = setTimeout(() => {
      try {
        const now = Date.now();
        let firstSeen = Number(localStorage.getItem(FIRST_SEEN_KEY) || '0');
        if (!firstSeen) {
          localStorage.setItem(FIRST_SEEN_KEY, String(now));
          firstSeen = now;
        }
        if (now - firstSeen < MIN_AGE_BEFORE_FIRST_AD_MS) {
          return;
        }

        const lastShown = Number(localStorage.getItem(LAST_SHOWN_KEY) || '0');
        if (lastShown && now - lastShown < COOLDOWN_MS) {
          return;
        }

        localStorage.setItem(LAST_SHOWN_KEY, String(now));
        setOpen(true);
        track('rookie_ad_viewed', { feature: 'home' });
      } catch {}
    }, 1800);

    return () => clearTimeout(timer);
  }, [blocked]);

  const handleGoToPractice = () => {
    setOpen(false);
    track('rookie_ad_clicked', { feature: 'home' });
    router.push('/practice');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="overflow-hidden rounded-card border border-border bg-card p-0 sm:max-w-[460px]"
      >
        <DialogTitle className="sr-only">Start Practicing on Rookie</DialogTitle>
        <div className="relative">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
          >
            <X className="size-4" />
          </button>

          <button
            type="button"
            onClick={handleGoToPractice}
            className="block w-full cursor-pointer text-left focus:outline-none"
            aria-label="Go to Adaptive Practice"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/rookie ads.png"
              alt="Asli taiyyari, asli exam waala confidence — Practice on Rookie"
              className="h-auto w-full object-cover"
            />
          </button>

          <div className="flex items-center justify-between gap-3 bg-card px-5 py-3.5">
            <span className="text-body-sm font-medium text-muted-foreground">
              Adaptive PYQ drill tailored to your weak topics
            </span>
            <Button onClick={handleGoToPractice} className="h-9 shrink-0 rounded-control px-4">
              Practice now <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
