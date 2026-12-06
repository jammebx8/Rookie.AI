'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Check, ClipboardList, Flame, Loader2, Lock, ShieldCheck, Sparkles, Swords } from 'lucide-react'
import { triggerCheckout, bustPassCache, checkUserPaidDirectFromDB } from '@/lib/rookiePass'
import { supabase } from '@/public/src/utils/supabase'
import { saleMoney, useUserPricing } from '@/lib/sale'
import { track } from '@/lib/analytics'
import { FREE_DAILY_SOLUTIONS_LIMIT, isHardLimitActive } from '@/lib/dailyLimit'
import { Define } from '@/components/rookie/define'
import { FlipCountdown, OffTag, PASS_BG, STARS, CHECKOUT_START } from '@/components/rookie/sale'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/components/rookie/toast'

export interface RookiePassModalProps {
  isOpen: boolean
  onClose: () => void
  isDark?: boolean
  onSuccess?: () => void
  addToast?: (msg: string, type?: any, dur?: number) => void
  limit?: number
  title?: string
  description?: string
  buttonText?: string
  /** Feature context for analytics & tailored value messaging */
  feature?: string
  /** What triggered the modal (e.g. 'hard_limit', 'daily_limit', 'mock_test', 'custom_test') */
  triggerSource?: string
  /** True when user is in the admin hard-limit cohort and hit their 3/day cap */
  hardLimitBlocked?: boolean
}

const LOSS_ITEMS = [
  {
    icon: BookOpen,
    title: 'Chapter PYQs & Daily Practice',
    detail: 'All JEE Main & Advanced shifts (2013–2026) paused at 3/day',
  },
  {
    icon: Sparkles,
    title: 'Adaptive Recommendations & AI Buddies',
    detail: 'Weak-topic targeting, 6 Hinglish mentors & equation hints',
  },
  {
    icon: ClipboardList,
    title: 'Full PYQ Mock Shifts & Custom Tests',
    detail: 'Real 3-hr +4/−1 exam simulator & custom chapter papers',
  },
  {
    icon: Swords,
    title: 'Compete 1v1 Battles',
    detail: 'Unlimited live matches, Elo rating & Rookie Coins',
  },
] as const

export default function RookiePassModal({
  isOpen,
  onClose,
  isDark: _isDark,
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

  const emitToast = (msg: string, type: string = 'info') => {
    if (addToast) {
      addToast(msg, type)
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
    ? (title ?? "Don't stop your JEE prep mid-flow")
    : (title ?? 'Level up with Rookie Pass')

  const resolvedDescription = isHardBlocked
    ? (description ??
        `You've completed today's ${_limit} free questions. Your daily practice, mocks, recommendations & 1v1 battles are paused until midnight — unlock unlimited access now to keep your rank streak alive.`)
    : (description ?? 'Unlock unlimited full PYQ mock shifts, custom test wizard, and complete exam series.')

  return (
    <Dialog open={isOpen} modal={!loading} disablePointerDismissal={loading} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-card bg-card p-0 sm:max-w-[460px]">
        <div className="px-6 pt-6 pb-4 pr-12">
          {isHardBlocked && (
            <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25">
              <Flame className="size-3.5" />
              <span>{_limit}/{_limit} Free Questions Used Today · Resets Tomorrow</span>
            </div>
          )}
          <DialogTitle className="text-title font-semibold tracking-[-0.015em] text-foreground">
            {resolvedTitle}
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-body-sm leading-relaxed text-muted-foreground">
            {resolvedDescription}
          </DialogDescription>
        </div>

        {/* Value gap / What is paused vs what they get */}
        {isHardBlocked && (
          <div className="mx-6 mb-4 rounded-card border border-border bg-muted/60 p-3.5">
            <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Lock className="size-3.5 text-amber-600 dark:text-amber-400" />
              What&apos;s paused on Free vs unlocked with Rookie Pass
            </p>
            <div className="grid gap-2">
              {LOSS_ITEMS.map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="flex items-start gap-2.5 text-left">
                    <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-background text-primary ring-1 ring-border">
                      <Icon className="size-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-caption font-semibold text-foreground leading-tight">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground leading-snug">{item.detail}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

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
            <div className="relative mt-5 flex items-baseline gap-2">
              <span className="text-display font-bold leading-none tracking-[-0.05em]">{saleMoney(pricing.price)}</span>
              {pricing.isSaleLive && pricing.original > pricing.price && (
                <span className="text-body font-medium text-white/50 line-through decoration-2">{saleMoney(pricing.original)}</span>
              )}
              <span className="text-label text-white/60">/ {pricing.per}</span>
            </div>
            <p className="relative mt-2 text-body-sm text-white/75">
              One payment for 12 months. Just ₹{pricing.perMonth}/month for unlimited JEE prep.
            </p>
            <ul className="relative mt-4 flex flex-col gap-2">
              {pricing.perks.map(p => (
                <li key={p} className="flex items-center gap-2 text-body-sm text-white/90"><Check className="size-4 shrink-0 text-[#ffd84d]" strokeWidth={2.5} />{p}</li>
              ))}
              {isHardBlocked && (
                <li className="flex items-center gap-2 text-body-sm text-white/90">
                  <Check className="size-4 shrink-0 text-[#ffd84d]" strokeWidth={2.5} />
                  Unlimited Daily Practice, PYQ Mocks &amp; Compete 1v1
                </li>
              )}
            </ul>
            {pricing.isSaleLive && (
              <div className="relative mt-5 mb-3 flex flex-wrap items-center justify-between gap-2">
                <Define term="timer" className="text-meta font-medium text-white/70">Price goes up in</Define>
                <FlipCountdown endsAt={pricing.endsAt} tile="bg-white/12 text-white" />
              </div>
            )}
            <button type="button" onClick={handlePurchase} disabled={loading}
              className="relative mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-white text-body font-semibold text-[#14295f] transition hover:bg-white/90 active:translate-y-px disabled:opacity-80">
              {loading
                ? <><Loader2 className="size-4 animate-spin" /> Connecting…</>
                : <>{buttonText ?? `Unlock Unlimited Access · ${saleMoney(pricing.price)}`} <ArrowRight className="size-4" /></>}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4">
          <span className="flex items-center gap-1.5 text-meta text-muted-foreground">
            <ShieldCheck className="size-4" /> Secure checkout by Razorpay
          </span>
          <Button variant="ghost" onClick={onClose} disabled={loading} className="h-9 rounded-control px-3 text-muted-foreground">
            {isHardBlocked ? 'Wait until tomorrow' : 'Maybe later'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
