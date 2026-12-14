'use client';

import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function OfflinePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-background px-6 py-12 text-center text-foreground">
      <div className="flex max-w-md flex-col items-center rounded-2xl border border-border bg-card p-8 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/rookie-owl.png"
          alt="Rookie.AI"
          width={64}
          height={64}
          className="mb-5 size-16 rounded-2xl"
        />
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          <WifiOff className="size-3.5" />
          Offline
        </div>
        <h1 className="text-2xl font-bold tracking-tight">You&apos;re currently offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Rookie.AI needs an internet connection to sync questions, 1v1 battles, and AI explanations.
          Reconnect and tap retry to continue.
        </p>
        <Button
          type="button"
          className="mt-6 w-full gap-2"
          onClick={() => window.location.reload()}
        >
          <RefreshCw className="size-4" />
          Try again
        </Button>
      </div>
    </main>
  );
}
