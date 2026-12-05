'use client'

import React from 'react'
import { ArrowRight, Loader2, Lock, Sparkles } from 'lucide-react'
import { Card, Tag } from '@/components/rookie/ui'
import { Button } from '@/components/ui/button'
import { FREE_DAILY_SOLUTIONS_LIMIT } from '@/lib/dailyLimit'

export function LockedSolutionRow({
  onUnlock,
  onOpenPassModal,
  loading,
}: {
  onUnlock?: () => void
  onOpenPassModal?: () => void
  loading?: boolean
}) {
  const handleUnlockClick = onUnlock || onOpenPassModal
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-control bg-muted p-4 ring-1 ring-border">
      <div className="flex items-center gap-2 text-body-sm text-foreground">
        <Lock className="size-4 shrink-0 text-muted-foreground" />
        <span>AI Solution locked — daily {FREE_DAILY_SOLUTIONS_LIMIT}-question limit reached</span>
      </div>
      <Button
        onClick={handleUnlockClick}
        disabled={loading}
        className="h-8 shrink-0 rounded-control px-3 text-caption font-semibold"
      >
        {loading ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Opening…
          </>
        ) : (
          <>
            Unlock with Pass <ArrowRight className="size-3.5" />
          </>
        )}
      </Button>
    </div>
  )
}

export const LockedSolutionCard = React.forwardRef<
  HTMLDivElement,
  {
    buddyImage: string
    buddyName: string
    onUnlock?: () => void
    loading?: boolean
    onSuccess?: () => void
    onOpenPassModal?: () => void
  }
>(function LockedSolutionCard(
  { buddyImage, buddyName, onUnlock, loading, onSuccess: _onSuccess, onOpenPassModal },
  ref
) {
  void _onSuccess
  const handleUnlockClick = onUnlock || onOpenPassModal

  return (
    <Card ref={ref} key="solution-locked-card" className="mt-4 overflow-hidden hover:shadow-none sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={buddyImage} alt={buddyName} className="size-10 rounded-full object-cover ring-1 ring-border" />
            <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-background ring-1 ring-border shadow-xs">
              <Lock className="size-3 text-muted-foreground" />
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-title font-semibold tracking-[-0.015em] text-foreground">AI Solution Locked</h3>
              <Tag tone="wrong">Limit reached</Tag>
            </div>
            <p className="text-meta text-muted-foreground">Mentor: {buddyName}</p>
          </div>
        </div>
        <Tag tone="neutral">
          {FREE_DAILY_SOLUTIONS_LIMIT}/{FREE_DAILY_SOLUTIONS_LIMIT} free questions used
        </Tag>
      </div>

      <div className="relative mt-5 overflow-hidden rounded-control bg-muted ring-1 ring-border">
        <div className="pointer-events-none select-none blur-[6px] opacity-20 space-y-3 p-6 pb-8" aria-hidden>
          <div className="h-4 w-3/4 rounded bg-foreground" />
          <div className="h-4 w-full rounded bg-foreground" />
          <div className="h-4 w-5/6 rounded bg-foreground" />
          <div className="h-4 w-2/3 rounded bg-foreground" />
          <div className="h-4 w-full rounded bg-foreground" />
          <div className="h-4 w-4/5 rounded bg-foreground" />
          <div className="h-20 w-full rounded bg-foreground/40 mt-2" />
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0 bg-background/85 p-6 text-center backdrop-blur-xs">
          <div className="flex size-14 items-center justify-center rounded-full bg-secondary ring-2 ring-border shadow-sm">
            <Lock className="size-6 text-primary" />
          </div>
          <h4 className="mt-4 text-title font-semibold text-foreground">
            Free daily limit reached ({FREE_DAILY_SOLUTIONS_LIMIT}/{FREE_DAILY_SOLUTIONS_LIMIT})
          </h4>
          <p className="mt-1.5 max-w-sm text-body-sm text-muted-foreground">
            Get Rookie Pass for unlimited AI explanations — hover any equation to understand that exact step, explained by your buddy.
          </p>
          <div className="mt-5">
            <Button
              onClick={handleUnlockClick}
              disabled={loading}
              className="h-11 rounded-control px-6 font-semibold text-body-sm shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Opening checkout…
                </>
              ) : (
                <>
                  Unlock with Rookie Pass <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-meta text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-3.5 text-primary" /> Unlimited AI explanations for every JEE question
        </span>
        <span>Daily limit resets at 12:00 AM</span>
      </div>
    </Card>
  )
})
