'use client'

import React from 'react'
import { ArrowRight, BookOpen, ClipboardList, Flame, Lock, Sparkles, Swords } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/rookie/ui'
import { saleMoney, useUserPricing } from '@/lib/sale'
import { FREE_DAILY_SOLUTIONS_LIMIT } from '@/lib/dailyLimit'

interface HardLimitGateCardProps {
  featureName?: string
  onUnlock: () => void
  className?: string
  compact?: boolean
}

export function HardLimitGateCard({
  featureName = 'questions',
  onUnlock,
  className = '',
  compact = false,
}: HardLimitGateCardProps) {
  const pricing = useUserPricing()

  return (
    <Card className={`border border-amber-500/25 bg-card sm:p-8 ${className}`}>
      <div className="flex flex-col items-start gap-4">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25">
          <Flame className="size-3.5" />
          <span>{FREE_DAILY_SOLUTIONS_LIMIT}/{FREE_DAILY_SOLUTIONS_LIMIT} free questions solved today</span>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-heading font-semibold tracking-[-0.02em] text-foreground">
            Keep your momentum going — unlock unlimited {featureName}
          </h3>
          <p className="text-body-sm leading-relaxed text-muted-foreground max-w-xl">
            You&apos;ve hit today&apos;s free 3-question allowance. Top JEE rankers solve 25–40 PYQs daily — unlock Rookie Pass so your prep doesn&apos;t pause until midnight.
          </p>
        </div>

        {!compact && (
          <div className="grid w-full gap-2.5 sm:grid-cols-2 pt-1">
            <div className="flex items-center gap-2.5 rounded-control bg-muted/70 px-3.5 py-2.5 text-caption">
              <BookOpen className="size-4 shrink-0 text-primary" />
              <span className="text-foreground font-medium">All JEE Main &amp; Adv PYQs + Daily Practice</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-control bg-muted/70 px-3.5 py-2.5 text-caption">
              <Sparkles className="size-4 shrink-0 text-primary" />
              <span className="text-foreground font-medium">Adaptive Recommendations &amp; AI Buddies</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-control bg-muted/70 px-3.5 py-2.5 text-caption">
              <ClipboardList className="size-4 shrink-0 text-primary" />
              <span className="text-foreground font-medium">Full PYQ Mock Shifts &amp; Custom Tests</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-control bg-muted/70 px-3.5 py-2.5 text-caption">
              <Swords className="size-4 shrink-0 text-primary" />
              <span className="text-foreground font-medium">Unlimited Compete 1v1 Battles</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button onClick={onUnlock} className="h-11 rounded-control px-5 text-body font-semibold gap-2">
            <Lock className="size-4" />
            Unlock Rookie Pass · {saleMoney(pricing.price)}/yr
            <ArrowRight className="size-4" />
          </Button>
          <span className="text-meta text-muted-foreground">
            Just ₹{pricing.perMonth}/month · Resets tomorrow at midnight
          </span>
        </div>
      </div>
    </Card>
  )
}
