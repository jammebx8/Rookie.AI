'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Download, MonitorDown, Share, Smartphone, X } from 'lucide-react';
import { track } from '@/lib/analytics';
import { supabase } from '@/public/src/utils/supabase';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPlatform = 'ios' | 'mac-safari' | 'android' | 'desktop';
export type InstallSource = 'landing' | 'home' | 'other';
export type PushPermissionState = NotificationPermission | 'unsupported';
export type EnablePushResult =
  | { status: 'subscribed' }
  | {
      status:
        | 'denied'
        | 'unsupported'
        | 'ios_install_required'
        | 'unauthenticated'
        | 'vapid_missing'
        | 'migration_required'
        | 'push_service_error'
        | 'sw_unavailable'
        | 'error';
      message: string;
    };

type PwaContextValue = {
  isInstalled: boolean;
  platform: InstallPlatform;
  canPrompt: boolean;
  installing: boolean;
  promptInstall: (source?: InstallSource) => Promise<void>;
  openHelp: () => void;
  closeHelp: () => void;
  pushStatusChecked: boolean;
  pushPermission: PushPermissionState;
  isPushSubscribed: boolean;
  pushLoading: boolean;
  reminderNudgeDismissed: boolean;
  dismissReminderNudge: () => void;
  enablePushNotifications: () => Promise<EnablePushResult>;
  disablePushNotifications: () => Promise<void>;
};

const PwaContext = createContext<PwaContextValue>({
  isInstalled: false,
  platform: 'desktop',
  canPrompt: false,
  installing: false,
  promptInstall: async () => {},
  openHelp: () => {},
  closeHelp: () => {},
  pushStatusChecked: false,
  pushPermission: 'default',
  isPushSubscribed: false,
  pushLoading: false,
  reminderNudgeDismissed: false,
  dismissReminderNudge: () => {},
  enablePushNotifications: async () => ({ status: 'error', message: 'Not initialized' }),
  disablePushNotifications: async () => {},
});

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/i.test(ua);
  if (isSafari && /Macintosh/i.test(ua)) return 'mac-safari';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function readIsDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.documentElement.classList.contains('dark')) return true;
  const rk = document.querySelector('.rk');
  if (rk?.getAttribute('data-theme') === 'dark') return true;
  try {
    return localStorage.getItem('theme') === 'dark';
  } catch {
    return false;
  }
}

function readSelectedBuddyId(): string {
  if (typeof window === 'undefined') return '4';
  try {
    return (
      localStorage.getItem('selectedBuddy') ||
      localStorage.getItem('selectedBuddyId') ||
      '4'
    );
  } catch {
    return '4';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getActiveServiceWorker(): Promise<ServiceWorkerRegistration> {
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) {
    reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  if (reg.active) return reg;

  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((_, reject) =>
      setTimeout(() => reject(new Error('sw_timeout')), 8000)
    ),
  ]);
}

async function getValidAccessToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) return session.access_token;
  const { data: refreshed } = await supabase.auth.refreshSession();
  return refreshed?.session?.access_token ?? null;
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>('desktop');
  const [modalDark, setModalDark] = useState(false);

  const [pushStatusChecked, setPushStatusChecked] = useState(false);
  const [pushPermission, setPushPermission] = useState<PushPermissionState>('default');
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [reminderNudgeDismissed, setReminderNudgeDismissed] = useState(false);

  const lastInstallSourceRef = useRef<InstallSource>('other');

  useEffect(() => {
    const detectedPlatform = detectPlatform();
    const standalone = checkStandalone();
    setPlatform(detectedPlatform);
    setIsInstalled(standalone);

    // Track standalone PWA opens once per tab session
    if (standalone) {
      try {
        if (!sessionStorage.getItem('_rookie_pwa_opened')) {
          sessionStorage.setItem('_rookie_pwa_opened', '1');
          void track('pwa_app_opened', {
            feature: 'home',
            metadata: { platform: detectedPlatform, is_pwa: true, display_mode: 'standalone' },
          });
        }
      } catch {}
    }

    // Track push notification click attribution when opened with ?notif_id=...
    try {
      const url = new URL(window.location.href);
      const notifId = url.searchParams.get('notif_id');
      if (notifId) {
        void fetch('/api/pwa/push/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: notifId }),
        }).catch(() => {});
        url.searchParams.delete('notif_id');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {}

    const pushSupported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;

    if (!pushSupported) {
      setPushPermission('unsupported');
      setPushStatusChecked(true);
    } else {
      setPushPermission(Notification.permission);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(async (reg) => {
          if (!pushSupported) return;
          try {
            const sub = await reg.pushManager.getSubscription();
            if (!sub || Notification.permission !== 'granted') {
              setIsPushSubscribed(false);
              return;
            }

            const token = await getValidAccessToken();
            if (!token) {
              setIsPushSubscribed(true);
              return;
            }

            const checkRes = await fetch(
              `/api/pwa/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            const checkJson = (await checkRes.json().catch(() => ({}))) as {
              subscribed?: boolean;
              migrationRequired?: boolean;
            };

            if (checkJson.subscribed) {
              setIsPushSubscribed(true);
              void fetch('/api/pwa/push/subscribe', {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  buddyId: readSelectedBuddyId(),
                  isStandalone: standalone,
                }),
              }).catch(() => {});
            } else if (!checkJson.migrationRequired) {
              // Browser has an active subscription not yet saved for this user — sync it.
              const syncRes = await fetch('/api/pwa/push/subscribe', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  subscription: sub.toJSON(),
                  platform:
                    detectedPlatform === 'ios' || detectedPlatform === 'android'
                      ? detectedPlatform
                      : 'desktop',
                  isStandalone: standalone,
                  buddyId: readSelectedBuddyId(),
                  userAgent: navigator.userAgent,
                }),
              });
              setIsPushSubscribed(syncRes.ok);
            } else {
              setIsPushSubscribed(false);
            }
          } catch {
            setIsPushSubscribed(false);
          } finally {
            setPushStatusChecked(true);
          }
        })
        .catch(() => {
          setPushStatusChecked(true);
        });
    }

    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setIsInstalled(checkStandalone());
    mq.addEventListener?.('change', onDisplayChange);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      setHelpOpen(false);
      void track('pwa_installed', {
        feature: lastInstallSourceRef.current === 'landing' ? 'landing' : 'home',
        metadata: {
          source: lastInstallSourceRef.current,
          platform: detectedPlatform,
        },
      });
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mq.removeEventListener?.('change', onDisplayChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const openHelp = useCallback(() => {
    setModalDark(readIsDarkMode());
    setHelpOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
  }, []);

  const dismissReminderNudge = useCallback(() => {
    setReminderNudgeDismissed(true);
  }, []);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeHelp();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen, closeHelp]);

  const promptInstall = useCallback(
    async (source: InstallSource = 'other') => {
      if (isInstalled) return;
      lastInstallSourceRef.current = source;

      void track('pwa_install_clicked', {
        feature: source === 'landing' ? 'landing' : 'home',
        metadata: {
          source,
          can_prompt: Boolean(deferredPrompt),
          platform,
        },
      });

      if (!deferredPrompt) {
        openHelp();
        return;
      }
      try {
        setInstalling(true);
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        if (outcome === 'accepted') {
          setIsInstalled(true);
          void track('pwa_installed', {
            feature: source === 'landing' ? 'landing' : 'home',
            metadata: { source, platform },
          });
        }
      } catch {
        openHelp();
      } finally {
        setInstalling(false);
      }
    },
    [deferredPrompt, isInstalled, openHelp, platform]
  );

  const enablePushNotifications = useCallback(async (): Promise<EnablePushResult> => {
    if (typeof window === 'undefined') {
      return { status: 'unsupported', message: 'Notifications require a browser.' };
    }

    if (
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      setPushPermission('unsupported');
      if (platform === 'ios' && !checkStandalone()) {
        return {
          status: 'ios_install_required',
          message: 'On iPhone/iPad, tap Install app first and open Rookie from your Home Screen to enable reminders.',
        };
      }
      return {
        status: 'unsupported',
        message: 'Push notifications are not supported in this browser.',
      };
    }

    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      return {
        status: 'vapid_missing',
        message: 'Push VAPID key missing — restart the dev server or set NEXT_PUBLIC_VAPID_PUBLIC_KEY.',
      };
    }

    setPushLoading(true);
    try {
      const accessToken = await getValidAccessToken();
      if (!accessToken) {
        return {
          status: 'unauthenticated',
          message: 'Please sign in first to enable reminders.',
        };
      }

      if (Notification.permission === 'denied') {
        setPushPermission('denied');
        return {
          status: 'denied',
          message: 'Notifications are blocked for this site. Click the lock/tune icon in your address bar → Notifications → Allow.',
        };
      }

      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== 'granted') {
        void track('pwa_push_denied', { feature: 'home', metadata: { platform } });
        return {
          status: 'denied',
          message: 'Please allow notifications in your browser prompt to turn on reminders.',
        };
      }

      let registration: ServiceWorkerRegistration;
      try {
        registration = await getActiveServiceWorker();
      } catch {
        return {
          status: 'sw_unavailable',
          message: 'Service worker did not activate in time. Reload the page and try again.',
        };
      }

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        try {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        } catch (subErr) {
          const errName = (subErr as { name?: string })?.name ?? '';
          const errMsg = subErr instanceof Error ? subErr.message : String(subErr);

          // If an old subscription exists with a different VAPID key, clear and retry once
          if (errName === 'InvalidStateError') {
            const stale = await registration.pushManager.getSubscription();
            if (stale) await stale.unsubscribe().catch(() => {});
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
            });
          } else if (errName === 'AbortError' || /push service/i.test(errMsg)) {
            return {
              status: 'push_service_error',
              message:
                'Browser push service blocked registration. If using Brave, enable "Use Google services for push messaging" in Settings → Privacy, or avoid Incognito mode.',
            };
          } else {
            return {
              status: 'error',
              message: errMsg || 'Could not subscribe to browser push notifications.',
            };
          }
        }
      }

      const subJson = subscription.toJSON();
      const res = await fetch('/api/pwa/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          subscription: subJson,
          platform: platform === 'ios' || platform === 'android' ? platform : 'desktop',
          isStandalone: checkStandalone(),
          buddyId: readSelectedBuddyId(),
          userAgent: navigator.userAgent,
        }),
      });

      const resJson = (await res.json().catch(() => ({}))) as {
        migrationRequired?: boolean;
        error?: string;
      };

      if (!res.ok) {
        if (resJson.migrationRequired) {
          return {
            status: 'migration_required',
            message: 'Database setup incomplete: run pwa_push_migration.sql in Supabase SQL Editor.',
          };
        }
        return {
          status: 'error',
          message: resJson.error || 'Could not save reminder subscription.',
        };
      }

      setIsPushSubscribed(true);
      setReminderNudgeDismissed(true);
      void track('pwa_push_subscribed', {
        feature: 'home',
        metadata: {
          platform,
          is_standalone: checkStandalone(),
          buddy_id: readSelectedBuddyId(),
        },
      });
      return { status: 'subscribed' };
    } catch (err) {
      return {
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not enable reminders right now.',
      };
    } finally {
      setPushLoading(false);
    }
  }, [platform]);

  const disablePushNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    setPushLoading(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      const endpoint = subscription?.endpoint;
      if (subscription) {
        await subscription.unsubscribe().catch(() => {});
      }
      const accessToken = await getValidAccessToken();
      if (accessToken) {
        await fetch('/api/pwa/push/subscribe', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
      setIsPushSubscribed(false);
      void track('pwa_push_unsubscribed', { feature: 'home', metadata: { platform } });
    } finally {
      setPushLoading(false);
    }
  }, [platform]);

  return (
    <PwaContext.Provider
      value={{
        isInstalled,
        platform,
        canPrompt: Boolean(deferredPrompt),
        installing,
        promptInstall,
        openHelp,
        closeHelp,
        pushStatusChecked,
        pushPermission,
        isPushSubscribed,
        pushLoading,
        reminderNudgeDismissed,
        dismissReminderNudge,
        enablePushNotifications,
        disablePushNotifications,
      }}
    >
      {children}
      {helpOpen && (
        <InstallHelpModal
          platform={platform}
          dark={modalDark}
          onClose={closeHelp}
        />
      )}
    </PwaContext.Provider>
  );
}

export function usePwaInstall() {
  return useContext(PwaContext);
}

function InstallHelpModal({
  platform,
  dark,
  onClose,
}: {
  platform: InstallPlatform;
  dark: boolean;
  onClose: () => void;
}) {
  const isIOS = platform === 'ios';
  const isMacSafari = platform === 'mac-safari';

  const steps = isIOS
    ? [
        <>
          Tap the <strong className="font-semibold">Share</strong> button{' '}
          <Share className="inline-block size-3.5 align-text-bottom" aria-hidden="true" /> in
          Safari&apos;s toolbar.
        </>,
        <>
          Scroll down and tap <strong className="font-semibold">Add to Home Screen</strong>.
        </>,
        <>
          Tap <strong className="font-semibold">Add</strong> in the top right corner to launch
          Rookie.AI like a native app.
        </>,
      ]
    : isMacSafari
      ? [
          <>
            Open <strong className="font-semibold">File</strong> in Safari&apos;s menu bar (or
            click the <strong className="font-semibold">Share</strong> button).
          </>,
          <>
            Select <strong className="font-semibold">Add to Dock…</strong>
          </>,
          <>
            Click <strong className="font-semibold">Add</strong> to pin Rookie.AI to your Dock.
          </>,
        ]
      : platform === 'android'
        ? [
            <>
              Tap your browser menu (<strong className="font-semibold">⋮</strong>) in the top right
              corner.
            </>,
            <>
              Tap <strong className="font-semibold">Install app</strong> or{' '}
              <strong className="font-semibold">Add to Home screen</strong>.
            </>,
            <>
              Confirm <strong className="font-semibold">Install</strong> to add Rookie.AI to your
              home screen.
            </>,
          ]
        : [
            <>
              Look for the <strong className="font-semibold">Install</strong> icon{' '}
              <MonitorDown className="inline-block size-3.5 align-text-bottom" aria-hidden="true" />{' '}
              on the right side of your address bar.
            </>,
            <>
              Or open your browser menu (<strong className="font-semibold">⋮</strong>) and choose{' '}
              <strong className="font-semibold">Install Rookie.AI</strong> /{' '}
              <strong className="font-semibold">Cast, save, and share → Install page as app</strong>.
            </>,
          ];

  return (
    <div
      className={dark ? 'dark' : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rk-pwa-install-title"
    >
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 100,
          backgroundColor: 'rgba(5, 9, 20, 0.55)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '420px',
            borderRadius: '20px',
            padding: '24px',
            backgroundColor: dark ? '#12151f' : '#ffffff',
            color: dark ? '#f3f5fa' : '#16181d',
            border: dark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(0,0,0,0.09)',
            boxShadow: '0 24px 60px -15px rgba(0, 0, 0, 0.35)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/rookie-owl.png"
                alt=""
                width={40}
                height={40}
                style={{ width: 40, height: 40, borderRadius: 10 }}
              />
              <div>
                <h2
                  id="rk-pwa-install-title"
                  style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, letterSpacing: '-0.02em' }}
                >
                  Install Rookie.AI
                </h2>
                <p
                  style={{
                    margin: '2px 0 0',
                    fontSize: '0.8rem',
                    color: dark ? '#9aa3b8' : '#5e6575',
                  }}
                >
                  Quick full-screen access from your home screen
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close install instructions"
              style={{
                width: 32,
                height: 32,
                borderRadius: 999,
                display: 'grid',
                placeItems: 'center',
                border: dark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(0,0,0,0.09)',
                background: 'transparent',
                color: dark ? '#b8c0d4' : '#4a5160',
                cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          </div>

          <ol
            style={{
              margin: '18px 0 0',
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            {steps.map((step, i) => (
              <li
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  fontSize: '0.875rem',
                  lineHeight: 1.45,
                  padding: '10px 12px',
                  borderRadius: '12px',
                  backgroundColor: dark ? 'rgba(255,255,255,0.04)' : '#f6f7fa',
                  color: dark ? '#dce2ef' : '#262b36',
                }}
              >
                <span
                  style={{
                    flexShrink: 0,
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    backgroundColor: dark ? 'rgba(96, 165, 250, 0.18)' : '#e6f0ff',
                    color: dark ? '#93c5fd' : '#1d4ed8',
                  }}
                >
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 10,
                border: 0,
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: 'pointer',
                backgroundColor: dark ? '#f3f5fa' : '#16181d',
                color: dark ? '#16181d' : '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {isIOS || platform === 'android' ? <Smartphone size={15} /> : <Download size={15} />}
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
