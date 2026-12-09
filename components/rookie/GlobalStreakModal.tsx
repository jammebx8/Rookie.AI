'use client'

import React, { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Flame } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Define } from '@/components/rookie/define'
import { useConfetti } from '@/components/rookie/stage'
import { isPhoneGateOpen, PHONE_GATE_CHANGE_EVENT } from '@/components/rookie/GlobalPhoneGate'

interface StreakEventDetail {
  current_streak?: number
  longest_streak?: number
  changed?: boolean
  previousStreak?: number
}

function shouldSkipPath(pathname: string | null): boolean {
  if (!pathname) return true
  if (pathname === '/') return true
  if (pathname.startsWith('/design-system')) return true
  return false
}

/**
 * Global Streak Modal mounted in RootLayout.
 * Shows whenever the user's streak starts or increments anywhere on the platform
 * (QuestionViewer, Daily Practice, Adaptive Practice, Home Recommended, Compete, Tests, Bookmarks, Revision).
 */
export function GlobalStreakModal() {
  const pathname = usePathname()
  const { canvas: confettiCanvas, burst } = useConfetti()
  const [open, setOpen] = useState(false)
  const [streak, setStreak] = useState(0)
  const [pendingStreak, setPendingStreak] = useState<number | null>(null)

  useEffect(() => {
    const onStreakUpdated = (e: Event) => {
      if (shouldSkipPath(pathname)) return
      const detail = (e as CustomEvent<StreakEventDetail>).detail
      if (!detail?.changed || !detail.current_streak || detail.current_streak < 1) return

      if (isPhoneGateOpen()) {
        setPendingStreak(detail.current_streak)
        return
      }

      setStreak(detail.current_streak)
      setOpen(true)
    }

    const onPhoneGateChange = (e: Event) => {
      const gateOpen = (e as CustomEvent<{ open?: boolean }>).detail?.open
      if (!gateOpen && pendingStreak !== null && !shouldSkipPath(pathname)) {
        setStreak(pendingStreak)
        setPendingStreak(null)
        setOpen(true)
      }
    }

    window.addEventListener('streakUpdated', onStreakUpdated)
    window.addEventListener(PHONE_GATE_CHANGE_EVENT, onPhoneGateChange)
    return () => {
      window.removeEventListener('streakUpdated', onStreakUpdated)
      window.removeEventListener(PHONE_GATE_CHANGE_EVENT, onPhoneGateChange)
    }
  }, [pathname, pendingStreak])

  useEffect(() => {
    if (open) burst()
  }, [open, burst])

  if (shouldSkipPath(pathname)) return null

  return (
    <>
      <canvas ref={confettiCanvas} className="pointer-events-none fixed inset-0 z-50 size-full" aria-hidden />
      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false) }}>
        <DialogContent
          showCloseButton={false}
          className="max-w-[calc(100%-2rem)] gap-4 rounded-card bg-card p-6 text-center sm:max-w-sm"
        >
          <div className="flex items-center justify-center gap-2 pt-2">
            <Flame className="size-8 text-warning" strokeWidth={1.8} />
            <motion.span
              key={streak}
              initial={{ y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22, delay: 0.1 }}
              className="text-display font-bold leading-none tracking-[-0.045em] tabular-nums text-foreground"
            >
              {streak}
            </motion.span>
          </div>
          <div>
            <DialogTitle className="text-title font-semibold text-foreground">
              <Define term="streak">{streak === 1 ? 'Streak started!' : `${streak}-day streak!`}</Define>
            </DialogTitle>
            <DialogDescription className="mt-1.5 text-body-sm text-muted-foreground">
              {streak === 1
                ? 'First question done today. Come back tomorrow to keep your streak alive.'
                : `${streak} days in a row. Consistency is your superpower.`}
            </DialogDescription>
          </div>
          <Button onClick={() => setOpen(false)} className="mt-1 h-11 rounded-control text-body font-semibold">
            Keep going <ArrowRight />
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
