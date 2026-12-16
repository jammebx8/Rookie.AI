'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Bell, BellRing, Download, Lock, Swords } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Meta, Page, PageHeader, Row, Section } from '@/components/rookie/ui';
import { notify } from '@/components/rookie/toast';
import { usePwaInstall } from '@/components/pwa/PwaProvider';
import { supabase } from '../../../public/src/utils/supabase';
import { track } from '../../../lib/analytics';
import { bustPassCache } from '../../../lib/rookiePass';
import { bustTierCache, fetchUserTier, useUserTier } from '../../../lib/userTier';
import RookiePassModal from '@/components/rookie/RookiePassModal';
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
import { RookieAdPopup } from '@/components/rookie/RookieAdPopup';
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
  const [showCompetePassModal, setShowCompetePassModal] = useState(false);
  const { hasFullAccess, loaded: tierLoaded, refresh: refreshTier } = useUserTier();
  const competeLocked = tierLoaded && !hasFullAccess;
  const {
    isInstalled,
    platform,
    installing,
    promptInstall,
    pushPermission,
    isPushSubscribed,
    pushLoading,
    enablePushNotifications,
    disablePushNotifications,
  } = usePwaInstall();

  const canShowRemindersBtn =
    platform !== 'desktop' &&
    (pushPermission !== 'unsupported' || (platform === 'ios' && !isInstalled));

  const handleToggleReminders = async () => {
    if (isPushSubscribed) {
      await disablePushNotifications();
      notify.info('Daily study reminders paused');
      return;
    }
    const res = await enablePushNotifications();
    if (res.status === 'subscribed') {
      notify.success('Study reminders enabled — max 1 gentle nudge a day.');
    } else if (res.status === 'ios_install_required') {
      notify.info(res.message);
      void promptInstall('home');
    } else if (res.status === 'unsupported') {
      notify.info(res.message);
    } else {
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
      {/* ─── Occasional Rookie Ad Popup ─── */}
      <RookieAdPopup blocked={showProfileModal || phoneGateOpen} />

      {/* ─── Modals ─── */}
      <ProfileModal
        open={showProfileModal && !phoneGateOpen}
        cl={cl} setcl={setcl} exam={exam} setExam={setExam}
        saving={saving} onSave={saveProfile} onSkip={() => setShowProfileModal(false)}
      />

      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
        {/* ── Greeting ── */}
        <PageHeader
          title={<>{getGreeting()}{firstName ? `, ${firstName}` : ', learner'}</>}
          sub={targetLine}
          action={
            <div className="flex flex-wrap items-center gap-2.5">
              {canShowRemindersBtn && (
                <Button
                  type="button"
                  variant={isPushSubscribed ? 'secondary' : 'outline'}
                  size="lg"
                  loading={pushLoading}
                  iconStart={isPushSubscribed ? <BellRing /> : <Bell />}
                  onClick={() => void handleToggleReminders()}
                  className="h-11 rounded-control px-4 md:hidden"
                  aria-label={isPushSubscribed ? 'Reminders enabled' : 'Enable daily reminders'}
                  title={isPushSubscribed ? 'Daily reminders on (click to pause)' : 'Get max 1 daily study reminder'}
                >
                  {isPushSubscribed ? 'Reminders on' : 'Reminders'}
                </Button>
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
                onClick={async () => {
                  const tier = await fetchUserTier(true);
                  if (!tier.hasFullAccess) {
                    setShowCompetePassModal(true);
                    void refreshTier(false);
                    return;
                  }
                  track('compete_button_clicked', { feature: 'compete' });
                  router.push('/compete');
                }}
              >
                {/* Animated Continuous Slow Shine Beam */}
                <span className="pointer-events-none absolute inset-0 -translate-x-full animate-comp-shine bg-gradient-to-r from-transparent via-white/35 to-transparent w-full h-full" />
                <Swords className="size-4.5 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.7)]" />
                <span className="tracking-wide">Compete</span>
                {competeLocked && <Lock className="size-3.5 text-amber-200" />}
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

      <RookiePassModal
        isOpen={showCompetePassModal}
        onClose={() => setShowCompetePassModal(false)}
        feature="compete"
        triggerSource="home_compete_gate"
        title="Unlock Compete 1v1 Battles"
        description="Your 5-day trial has ended. Upgrade to Rookie Pass to battle opponents 1-on-1 in real time, earn Rookie Coins, and climb the leaderboard."
        onSuccess={() => {
          bustPassCache();
          bustTierCache();
          setShowCompetePassModal(false);
          void refreshTier(true);
          router.push('/compete');
        }}
      />
    </Page>
  );
}
