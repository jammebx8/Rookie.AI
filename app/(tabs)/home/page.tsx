'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Bell, BellRing, Download, Swords, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Meta, Page, PageHeader, Row, Section } from '@/components/rookie/ui';
import { notify } from '@/components/rookie/toast';
import { usePwaInstall } from '@/components/pwa/PwaProvider';
import { supabase } from '../../../public/src/utils/supabase';
import { track } from '../../../lib/analytics';
import { getGreeting } from './_parts/constants';
import { resumeHref, useDailyGoal, useRecentSession, useStreak } from './_parts/hooks';
import { LongestMetric, MonthDaysMetric, StreakMetric, TodayMetric } from './_parts/metrics';
import { ContinueSection, MotivationHeadline } from './_parts/continue';
import { ForgettingCurveSection } from './_parts/forgettingCurve';
import { BuddyHomeMessage } from './_parts/buddyMessage';
import { RecommendedQuestionCard } from './_parts/recommended';
import { RookiePassBanner } from './_parts/pass';
import { ProfileModal } from './_parts/modals';
import { CommunityRow, HomeFooter } from './_parts/community';
import { isPhoneGateOpen, PHONE_GATE_CHANGE_EVENT } from '@/components/rookie/GlobalPhoneGate';

// ─── Types ───────────────────────────────────────────────────────────────────
type User = {
  id: string;
  email?: string;
  name?: string;
  exam?: string;
  cl?: string;
  [key: string]: any;
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function HomePage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [cl, setcl] = useState('');
  const [exam, setExam] = useState('');
  const [saving, setSaving] = useState(false);
  const [phoneGateOpen, setPhoneGateOpen] = useState(() => isPhoneGateOpen());
  const [reminderError, setReminderError] = useState<string | null>(null);
  const {
    isInstalled,
    platform,
    installing,
    promptInstall,
    pushStatusChecked,
    pushPermission,
    isPushSubscribed,
    pushLoading,
    reminderNudgeDismissed,
    dismissReminderNudge,
    enablePushNotifications,
    disablePushNotifications,
  } = usePwaInstall();

  const canShowRemindersBtn =
    pushPermission !== 'unsupported' || (platform === 'ios' && !isInstalled);

  const showReminderNudge =
    pushStatusChecked &&
    !isPushSubscribed &&
    !reminderNudgeDismissed &&
    !phoneGateOpen &&
    !showProfileModal &&
    canShowRemindersBtn;

  useEffect(() => {
    if (!showReminderNudge) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissReminderNudge();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showReminderNudge, dismissReminderNudge]);

  const handleToggleReminders = async () => {
    setReminderError(null);
    if (isPushSubscribed) {
      await disablePushNotifications();
      notify.info('Daily study reminders paused');
      return;
    }
    const res = await enablePushNotifications();
    if (res.status === 'subscribed') {
      notify.success('Study reminders enabled — max 1 gentle nudge a day.');
    } else if (res.status === 'ios_install_required') {
      setReminderError(res.message);
      notify.info(res.message);
      void promptInstall('home');
    } else if (res.status === 'unsupported') {
      setReminderError(res.message);
      notify.info(res.message);
    } else {
      setReminderError(res.message);
      notify.error(res.message);
    }
  };

  // Shared data for the header, metric row and resume card (logic moved from the old cards)
  const streakData = useStreak();
  const { goal, solved, pct, persistGoal } = useDailyGoal();
  const { session, loading: sessionLoading } = useRecentSession();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const cached = localStorage.getItem('@user');
      if (!cached) return;
      const parsed: User = JSON.parse(cached);
      setUser(parsed);
      if (!parsed.cl || !parsed.exam) {
        setShowProfileModal(true);
      } else {
        setcl(parsed.cl || '');
        setExam(parsed.exam || '');
      }
    } catch {}
  }, []);

  // Keep local user state synced when global phone gate saves a phone number
  useEffect(() => {
    const onPhoneSaved = (e: Event) => {
      const savedPhone = (e as CustomEvent<{ phone?: string }>).detail?.phone;
      if (savedPhone) {
        setUser((prev) => (prev ? { ...prev, phone: savedPhone } : null));
      }
    };
    window.addEventListener('rookie:phone-saved', onPhoneSaved);
    const onPhoneGateChange = (e: Event) => {
      const open = (e as CustomEvent<{ open?: boolean }>).detail?.open;
      setPhoneGateOpen(Boolean(open));
    };
    window.addEventListener(PHONE_GATE_CHANGE_EVENT, onPhoneGateChange);
    return () => {
      window.removeEventListener('rookie:phone-saved', onPhoneSaved);
      window.removeEventListener(PHONE_GATE_CHANGE_EVENT, onPhoneGateChange);
    };
  }, []);

  const saveProfile = async () => {
    if (!cl || !exam) { notify.error('Please select your class and exam'); return; }
    if (!user) { notify.error('No user loaded'); return; }
    try {
      setSaving(true);
      const { error } = await supabase.from('users').update({ cl, exam }).eq('id', user.id);
      if (error) throw error;
      const updated = { ...user, cl, exam };
      localStorage.setItem('@user', JSON.stringify(updated));
      setUser(updated);
      setShowProfileModal(false);
    } catch (err: any) {
      notify.error(err?.message ?? 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const inviteFriends = async () => {
    const link = 'https://rookie-ai.vercel.app';
    const text = `Hey! 👋 Join me on Rookie to study smarter together 🚀\n${link}`;
    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try { await (navigator as any).share({ title: 'Rookie', text, url: link }); return; } catch {}
    }
    const encoded = encodeURIComponent(text);
    if (typeof window !== 'undefined') {
      const isMobile = /Mobi|Android/i.test(navigator.userAgent);
      if (isMobile) {
        window.location.href = `whatsapp://send?text=${encoded}`;
        setTimeout(() => window.open(`https://wa.me/?text=${encoded}`, '_blank'), 800);
        return;
      }
      window.open(`https://wa.me/?text=${encoded}`, '_blank');
    }
  };

  const firstName = user?.name?.split(' ')[0] || user?.email?.split('@')[0] || null;

  // Header CTA: resume the last chapter (same URL as the Continue card); no session yet → chapter list.
  const continuePractice = () => {
    const href = resumeHref(session);
    router.push(href ?? '/explore');
  };

  const left = goal ? Math.max(0, goal - solved) : 0;
  const targetLine = !goal
    ? <>Set a daily goal and we’ll track it here.</>
    : left > 0
      ? <><span className="font-semibold text-foreground">{left} more</span> to hit today’s target.</>
      : <>Aaj ka target done. <span className="font-semibold text-foreground">{solved} solved</span> today.</>;

  return (
    <Page className="pb-6">
      {/* ─── Modals ─── */}
      <ProfileModal
        open={showProfileModal && !phoneGateOpen}
        cl={cl} setcl={setcl} exam={exam} setExam={setExam}
        saving={saving} onSave={saveProfile} onSkip={() => setShowProfileModal(false)}
      />

      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
        {showReminderNudge && (
          <div
            onClick={dismissReminderNudge}
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
            aria-hidden="true"
          />
        )}
        {/* ── Greeting ── */}
        <PageHeader
          title={<>{getGreeting()}{firstName ? `, ${firstName}` : ', learner'}</>}
          sub={targetLine}
          action={
            <div className="flex flex-wrap items-center gap-2.5">
              {canShowRemindersBtn && (
                <div className={showReminderNudge ? 'relative z-50' : 'relative'}>
                  <Button
                    type="button"
                    variant={isPushSubscribed ? 'secondary' : 'outline'}
                    size="lg"
                    loading={pushLoading}
                    iconStart={isPushSubscribed ? <BellRing /> : <Bell />}
                    onClick={() => void handleToggleReminders()}
                    className={
                      showReminderNudge
                        ? 'relative h-11 rounded-control px-4 ring-2 ring-sky-400 ring-offset-2 ring-offset-background shadow-[0_0_24px_rgba(56,189,248,0.6)] animate-pulse'
                        : 'h-11 rounded-control px-4'
                    }
                    aria-label={isPushSubscribed ? 'Reminders enabled' : 'Enable daily reminders'}
                    title={isPushSubscribed ? 'Daily reminders on (click to pause)' : 'Get max 1 daily study reminder'}
                  >
                    {isPushSubscribed ? 'Reminders on' : 'Reminders'}
                  </Button>

                  {showReminderNudge && (
                    <div
                      role="dialog"
                      aria-modal="false"
                      aria-labelledby="rk-reminder-nudge-title"
                      className="fixed inset-x-4 top-28 z-50 rounded-card border border-sky-400/50 bg-card p-4 text-card-foreground shadow-2xl ring-1 ring-black/10 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-80 dark:ring-white/15"
                    >
                      {/* Pointer arrow toward highlighted Reminders button */}
                      <span
                        aria-hidden="true"
                        className="hidden sm:block absolute -top-2 right-10 size-3.5 rotate-45 border-l border-t border-sky-400/50 bg-card"
                      />

                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/brand/rookie-owl.png"
                            alt=""
                            width={32}
                            height={32}
                            className="size-8 rounded-lg shrink-0"
                          />
                          <div>
                            <h3 id="rk-reminder-nudge-title" className="text-body-sm font-bold text-foreground leading-tight">
                              Turn on daily reminders
                            </h3>
                            <p className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                              Max 1 gentle nudge a day · no spam
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={dismissReminderNudge}
                          aria-label="Dismiss reminder prompt"
                          className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <X className="size-4" />
                        </button>
                      </div>

                      <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                        {platform === 'ios' && !isInstalled ? (
                          <>
                            Install Rookie to your Home Screen first, then tap{' '}
                            <strong className="text-foreground">Reminders</strong> so your AI buddy can keep your streak alive.
                          </>
                        ) : pushPermission === 'denied' ? (
                          <>
                            Notifications are blocked in your browser. Click the lock/tune icon beside the address bar, set{' '}
                            <strong className="text-foreground">Notifications → Allow</strong>, then retry below.
                          </>
                        ) : (
                          <>
                            Tap the highlighted <strong className="text-foreground">Reminders</strong> button above or below to stay consistent with 1 quick daily check-in from your AI buddy.
                          </>
                        )}
                      </p>

                      {reminderError && (
                        <p className="mt-2 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-[11px] font-medium text-destructive">
                          {reminderError}
                        </p>
                      )}

                      <div className="mt-3.5 flex items-center gap-2">
                        {platform === 'ios' && !isInstalled ? (
                          <Button
                            type="button"
                            size="sm"
                            iconStart={<Download />}
                            onClick={() => {
                              dismissReminderNudge();
                              void promptInstall('home');
                            }}
                            className="flex-1 rounded-control"
                          >
                            Install app first
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            loading={pushLoading}
                            iconStart={<Bell />}
                            onClick={() => void handleToggleReminders()}
                            className="flex-1 rounded-control"
                          >
                            {pushPermission === 'denied' ? 'I allowed it, retry' : 'Turn on Reminders'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={dismissReminderNudge}
                          className="rounded-control text-muted-foreground"
                        >
                          Later
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {!isInstalled && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  loading={installing}
                  iconStart={<Download />}
                  onClick={() => void promptInstall('home')}
                  className="h-11 rounded-control px-4"
                  aria-label="Install Rookie.AI app"
                >
                  Install app
                </Button>
              )}
              <Button
                size="lg"
                className="relative overflow-hidden h-11 rounded-control px-6 text-body font-bold gap-2 bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-[0_0_20px_rgba(37,99,235,0.35)] hover:shadow-[0_0_25px_rgba(37,99,235,0.55)] transition-all hover:scale-[1.02] active:scale-95 border border-white/20"
                onClick={() => {
                  track('compete_button_clicked', { feature: 'compete' });
                  router.push('/compete');
                }}
              >
                {/* Animated Continuous Slow Shine Beam */}
                <span className="pointer-events-none absolute inset-0 -translate-x-full animate-comp-shine bg-gradient-to-r from-transparent via-white/35 to-transparent w-full h-full" />
                <Swords className="size-4.5 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.7)]" />
                <span className="tracking-wide">Compete</span>
              </Button>
            </div>
          }
        />
        <MotivationHeadline exam={exam} />
        <BuddyHomeMessage solvedToday={solved} streak={streakData.current} userName={firstName} />

        {/* ── Metrics: streak · today · longest · this month ── */}
        <Row className="mt-8 md:grid-cols-4">
          <StreakMetric streakData={streakData} />
          <TodayMetric goal={goal} solved={solved} pct={pct} persistGoal={persistGoal} />
          <LongestMetric longest={streakData.longest} />
          <MonthDaysMetric activeDays={streakData.activeDays} />
        </Row>

        {/* ── Chapters you are forgetting ── */}
        <ForgettingCurveSection />

        {/* ── Continue ── */}
        <ContinueSection session={session} loading={sessionLoading} />

        {/* ── Next question + Rookie Pass ── */}
        <Section term="next" title="Recommended for you" action={<Meta className="hidden sm:inline">Picked for you</Meta>}>
          <Row className="md:grid-cols-[1.65fr_1fr]">
            <RecommendedQuestionCard />
            <RookiePassBanner />
          </Row>
        </Section>

        {/* ── Invite + social ── */}
        <CommunityRow onInvite={inviteFriends} />

        <HomeFooter />
      </motion.div>
    </Page>
  );
}
