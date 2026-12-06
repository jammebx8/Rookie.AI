'use client'

import React from 'react'
import { ArrowRight, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, Meta, Tag } from '@/components/rookie/ui'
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
    <Card className={`sm:p-8 ${className}`}>
      <div className="flex flex-col items-start gap-3">
        <Tag tone="warning" className="tabular-nums">
          {FREE_DAILY_SOLUTIONS_LIMIT}/{FREE_DAILY_SOLUTIONS_LIMIT} free questions used today
        </Tag>

        <h3 className="text-heading font-semibold tracking-[-0.02em] text-foreground">
          Continue {featureName} with Rookie Pass
        </h3>

        <p className="max-w-lg text-body-sm leading-relaxed text-muted-foreground">
          {compact
            ? 'Free practice pauses at 3 questions a day. Unlock unlimited PYQs, mocks & 1v1 battles.'
            : 'Your 3 free questions for today are done. Unlock unlimited PYQs, Daily Practice, Recommendations, PYQ Mocks & Compete 1v1.'}
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button onClick={onUnlock} className="h-10 rounded-control px-5 text-body-sm font-semibold gap-2">
            <Lock className="size-4" />
            Unlock Rookie Pass · {saleMoney(pricing.price)}/yr
            <ArrowRight className="size-4" />
          </Button>
          <Meta>Just ₹{pricing.perMonth}/mo · Resets tomorrow</Meta>
        </div>
      </div>
    </Card>
  )
}
