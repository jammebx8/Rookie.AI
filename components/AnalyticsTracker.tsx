'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  normalizePageGroup,
  sendAnalyticsBeacon,
  track,
  trackPageView,
} from '@/lib/analytics';

export function AnalyticsTracker() {
  const pathname = usePathname();
  const activeVisitRef = useRef<{
    path: string;
    pageGroup: string;
    enteredAt: number;
    interacted: boolean;
    exitSent: boolean;
  } | null>(null);

  // Listen for global user interactions on the current page
  useEffect(() => {
    const markInteracted = () => {
      if (activeVisitRef.current && !activeVisitRef.current.interacted) {
        activeVisitRef.current.interacted = true;
      }
    };

    const events = ['pointerdown', 'keydown', 'rookie:attempt-recorded'] as const;
    for (const ev of events) {
      window.addEventListener(ev, markInteracted, { passive: true });
    }

    const flushExit = (isTabExit: boolean) => {
      const visit = activeVisitRef.current;
      if (!visit || visit.exitSent) return;
      visit.exitSent = true;
      const durationMs = Math.max(0, Date.now() - visit.enteredAt);

      sendAnalyticsBeacon([
        {
          event_name: 'page_leave',
          feature: 'website',
          duration_ms: durationMs,
          metadata: {
            path: visit.path,
            page_group: visit.pageGroup,
            interacted: visit.interacted,
            is_tab_exit: isTabExit,
          },
        },
        ...(isTabExit ? [{ event_name: 'session_ended' as const, feature: 'website' }] : []),
      ]);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushExit(true);
      } else if (document.visibilityState === 'visible' && activeVisitRef.current) {
        // User came back to this tab — start a fresh segment
        activeVisitRef.current.enteredAt = Date.now();
        activeVisitRef.current.exitSent = false;
      }
    };

    const onPageHide = () => {
      flushExit(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markInteracted);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Track route entry & intra-app navigation exits
  useEffect(() => {
    if (!pathname) return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const fullPath = search ? `${pathname}${search}` : pathname;
    const pageGroup = normalizePageGroup(pathname, search);

    const prev = activeVisitRef.current;
    if (prev && prev.path === fullPath) return;

    if (prev && !prev.exitSent) {
      prev.exitSent = true;
      const durationMs = Math.max(0, Date.now() - prev.enteredAt);
      void track('page_leave', {
        feature: 'website',
        duration_ms: durationMs,
        metadata: {
          path: prev.path,
          page_group: prev.pageGroup,
          next_path: fullPath,
          next_page_group: pageGroup,
          interacted: prev.interacted,
          is_tab_exit: false,
        },
      });
    }

    activeVisitRef.current = {
      path: fullPath,
      pageGroup,
      enteredAt: Date.now(),
      interacted: false,
      exitSent: false,
    };

    void trackPageView(pathname);
  }, [pathname]);

  return null;
}
