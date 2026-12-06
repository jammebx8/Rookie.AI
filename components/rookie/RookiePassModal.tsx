'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Loader2, ShieldCheck } from 'lucide-react'
import { triggerCheckout, bustPassCache, checkUserPaidDirectFromDB } from '@/lib/rookiePass'
import { supabase } from '@/public/src/utils/supabase'
import { saleMoney, useUserPricing } from '@/lib/sale'
import { track } from '@/lib/analytics'
import { FREE_DAILY_SOLUTIONS_LIMIT, isHardLimitActive } from '@/lib/dailyLimit'
import { Define } from '@/components/rookie/define'
import { Tag } from '@/components/rookie/ui'
import { FlipCountdown, OffTag, PASS_BG, STARS, CHECKOUT_START } from '@/components/rookie/sale'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/components/rookie/toast'

export interface RookiePassModalProps {
  isOpen: boolean
  onClose: () => void
  isDark?: boolean
  onSuccess?: () => void
  addToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'coin' | 'bookmark', dur?: number) => void
  limit?: number
  title?: string
  description?: string
  buttonText?: string
  /** Feature context for analytics */
  feature?: string
  /** What triggered the modal (e.g. 'hard_limit', 'daily_limit', 'mock_test', 'custom_test') */
  triggerSource?: string
  /** True when user is in the admin hard-limit cohort and hit their 3/day cap */
  hardLimitBlocked?: boolean
}

const HARD_LIMIT_PERKS = [
  'Unlimited PYQs, Daily Practice & Recommendations',
  'Full PYQ Mock Shifts & Custom Tests',
  'Unlimited Compete 1v1 Battles',
  'Unlimited AI Buddies & Equation Hints',
] as const

export default function RookiePassModal({
  isOpen,
  onClose,
  onSuccess,
  addToast,
  limit: _limit = FREE_DAILY_SOLUTIONS_LIMIT,
  title,
  description,
  buttonText,
  feature = 'paywall',
  triggerSource = 'modal',
  hardLimitBlocked,
}: RookiePassModalProps) {
  const [loading, setLoading] = useState(false)
  const pricing = useUserPricing()
  const wasOpenRef = useRef(false)
  const purchasedRef = useRef(false)

  const isHardBlocked = hardLimitBlocked ?? isHardLimitActive()

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true
      purchasedRef.current = false
      void track('rookie_pass_modal_viewed', {
        feature,
        metadata: {
          trigger: triggerSource,
          hard_limit_active: isHardBlocked,
          price: pricing.price,
          sale_type: pricing.saleType,
        },
      })
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false
      if (!purchasedRef.current) {
        void track('rookie_pass_modal_dismissed', {
          feature,
          metadata: {
            trigger: triggerSource,
            hard_limit_active: isHardBlocked,
          },
        })
      }
    }
  }, [isOpen, feature, triggerSource, isHardBlocked, pricing.price, pricing.saleType])

  const emitToast = (msg: string, type: 'success' | 'error' | 'info' | 'coin' | 'warning' = 'info') => {
    if (addToast) {
      addToast(msg, type === 'warning' ? 'error' : type)
    } else {
      if (type === 'error' || type === 'warning') notify.error(msg)
      else if (type === 'coin') notify.coin(msg)
      else notify.success(msg)
    }
  }

  const handlePurchase = async () => {
    try {
      setLoading(true)
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        emitToast('Please sign in to purchase Rookie Pass.', 'warning')
        setLoading(false)
        return
      }

      void track('checkout_opened', {
        feature,
        metadata: {
          trigger: triggerSource,
          hard_limit_active: isHardBlocked,
          price: pricing.price,
          sale_type: pricing.saleType,
        },
      })

      const raw = typeof window !== 'undefined' ? localStorage.getItem('@user') : null
      const user = raw ? JSON.parse(raw) : null

      // Drop focus trap before Razorpay takes focus
      window.dispatchEvent(new Event(CHECKOUT_START))

      await triggerCheckout({
        token: session.access_token,
        userId: session.user.id,
        email: session.user.email,
        name: user?.name ?? null,
        phone: user?.phone ?? null,
        onSuccess: async () => {
          purchasedRef.current = true
          bustPassCache(session.user.id)
          await checkUserPaidDirectFromDB(session.user.id)
          window.dispatchEvent(new Event('rookiePassUpdated'))
          setLoading(false)
          onSuccess?.()
          onClose()
          emitToast('🎉 Rookie Pass activated! Unlimited access unlocked.', 'coin')
        },
        onError: (msg: string) => {
          setLoading(false)
          emitToast(msg, 'error')
        },
        onDismiss: () => {
          setLoading(false)
        },
      })
    } catch (err: unknown) {
      setLoading(false)
      const message = err instanceof Error ? err.message : 'Payment initialization failed.'
      emitToast(message, 'error')
    }
  }

  const resolvedTitle = isHardBlocked
    ? (title ?? 'Continue without limits')
    : (title ?? 'Level up with Rookie Pass')

  const resolvedDescription = isHardBlocked
    ? (description ?? `Free practice pauses after ${_limit} questions a day. Unlock unlimited PYQs, mocks, recommendations & 1v1 battles.`)
    : (description ?? 'Unlock unlimited full PYQ mock shifts, custom test wizard, and complete exam series.')

  const displayPerks = isHardBlocked ? HARD_LIMIT_PERKS : pricing.perks

  return (
    <Dialog open={isOpen} modal={!loading} disablePointerDismissal={loading} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-card bg-card p-0 sm:max-w-[440px]">
        <div className="px-6 pt-6 pb-4 pr-12">
          {isHardBlocked && (
            <Tag tone="warning" className="mb-2.5 tabular-nums">
              {_limit}/{_limit} free questions used today
            </Tag>
          )}
          <DialogTitle className="text-title font-semibold tracking-[-0.015em] text-foreground">
            {resolvedTitle}
          </DialogTitle>
          <DialogDescription className="mt-1 text-body-sm text-muted-foreground">
            {resolvedDescription}
          </DialogDescription>
        </div>

        <div className="px-6">
          <div className="relative flex flex-col overflow-hidden rounded-card p-6 text-white" style={{ background: PASS_BG }}>
            <span className="pointer-events-none absolute inset-0 opacity-50" aria-hidden style={{ backgroundImage: STARS }} />
            <div className="relative flex items-center justify-between">
              <span className="flex items-center gap-2 text-body-sm font-semibold">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/rookie-owl.png" alt="" className="size-6 rounded-full" /> Rookie Pass
                <Define term="yearly" className="rounded-tag bg-white/12 px-1.5 py-0.5 text-caption font-semibold text-white/85">Yearly</Define>
              </span>
              {pricing.isSaleLive && <OffTag pct={pricing.discountPct} />}
            </div>
            <div className="relative mt-6 flex items-baseline gap-2">
              <span className="text-display font-bold leading-none tracking-[-0.05em]">{saleMoney(pricing.price)}</span>
              {pricing.isSaleLive && pricing.original > pricing.price && (
                <span className="text-body font-medium text-white/50 line-through decoration-2">{saleMoney(pricing.original)}</span>
              )}
              <span className="text-label text-white/60">/ {pricing.per}</span>
            </div>
            <p className="relative mt-2 text-body-sm text-white/75">One payment for 12 months. Just ₹{pricing.perMonth} a month.</p>
            <ul className="relative mt-5 flex flex-col gap-2.5">
              {displayPerks.map(p => (
                <li key={p} className="flex items-center gap-2 text-body-sm text-white/90">
                  <Check className="size-4 shrink-0 text-[#ffd84d]" strokeWidth={2.5} />
                  {p}
                </li>
              ))}
            </ul>
            {pricing.isSaleLive && (
              <div className="relative mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
                <Define term="timer" className="text-meta font-medium text-white/70">Price goes up in</Define>
                <FlipCountdown endsAt={pricing.endsAt} tile="bg-white/12 text-white" />
              </div>
            )}
            <button type="button" onClick={handlePurchase} disabled={loading}
              className="relative mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-white text-body font-semibold text-[#14295f] transition hover:bg-white/90 active:translate-y-px disabled:opacity-80">
              {loading
                ? <><Loader2 className="size-4 animate-spin" /> Connecting…</>
                : <>{buttonText ?? `Unlock with Rookie Pass · ${saleMoney(pricing.price)}`} <ArrowRight className="size-4" /></>}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4">
          <span className="flex items-center gap-1.5 text-meta text-muted-foreground">
            <ShieldCheck className="size-4" /> Secure checkout by Razorpay
          </span>
          <Button variant="ghost" onClick={onClose} disabled={loading} className="h-9 rounded-control px-3 text-muted-foreground">
            Maybe later
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
