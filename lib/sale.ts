/**
 * Dynamic Rookie Pass Pricing & Sales
 * -----------------------------------
 * Resolves pricing dynamically per user:
 * 1. Active custom sale in public.user_custom_sales (set by admin in rookie-dash)
 * 2. 24-hour welcome sale (₹999) for new users who signed up < 24 hours ago
 * 3. Standard annual price: ₹1,999 / year once the 24-hour countdown ends
 */

import * as React from 'react';
import { supabase } from '@/public/src/utils/supabase';

export const BASE_PASS_PRICE = 1999;
export const WELCOME_PASS_PRICE = 999;
export const WELCOME_SALE_DURATION_MS = 24 * 3600 * 1000;

export const sale = {
  name: 'Rookie Pass',
  currency: '₹',
  original: 1999,
  price: 1999,
  per: 'year',
  endsAt: '2026-11-17T23:59:59+05:30',
  perks: ['Every JEE Main & Advanced PYQ', 'Unlimited AI solutions', 'Unlimited custom tests'],
};

export const saleMoney = (n: number) => `${sale.currency}${n.toLocaleString('en-IN')}`;
export const saleOff = Math.round((1 - sale.price / sale.original) * 100);
export const salePerMonth = Math.round(sale.price / 12);

export interface UserSaleConfig {
  price: number;
  original: number;
  currency: string;
  per: string;
  isSaleLive: boolean;
  endsAt: string | null;
  saleType: 'welcome' | 'custom' | 'none';
  discountPct: number;
  label: string;
  perMonth: number;
  perks: string[];
}

export function computeLocalUserSale(userCreatedAt?: string | null): UserSaleConfig {
  const original = BASE_PASS_PRICE;
  const currency = '₹';
  const per = 'year';
  const perks = sale.perks;

  if (userCreatedAt) {
    const signupMs = new Date(userCreatedAt).getTime();
    if (!Number.isNaN(signupMs)) {
      const welcomeEndMs = signupMs + WELCOME_SALE_DURATION_MS;
      if (Date.now() < welcomeEndMs) {
        const discountPct = Math.round((1 - WELCOME_PASS_PRICE / BASE_PASS_PRICE) * 100);
        return {
          price: WELCOME_PASS_PRICE,
          original,
          currency,
          per,
          isSaleLive: true,
          endsAt: new Date(welcomeEndMs).toISOString(),
          saleType: 'welcome',
          discountPct,
          label: `Welcome Offer (${discountPct}% OFF)`,
          perMonth: Math.round(WELCOME_PASS_PRICE / 12),
          perks,
        };
      }
    }
  }

  // Standard annual base price: ₹1,999
  return {
    price: BASE_PASS_PRICE,
    original,
    currency,
    per,
    isSaleLive: false,
    endsAt: null,
    saleType: 'none',
    discountPct: 0,
    label: 'Standard Annual Pass',
    perMonth: Math.round(BASE_PASS_PRICE / 12),
    perks,
  };
}

export function isConfigEqual(a?: UserSaleConfig | null, b?: UserSaleConfig | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.price === b.price &&
    a.original === b.original &&
    a.isSaleLive === b.isSaleLive &&
    a.endsAt === b.endsAt &&
    a.discountPct === b.discountPct &&
    a.saleType === b.saleType
  );
}

const PRICING_CACHE_KEY = 'rookie_pricing_cache';
const PRICING_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function readPricingCache(expectedUserId?: string | null): UserSaleConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PRICING_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (expectedUserId && parsed?.user_id && parsed.user_id !== expectedUserId) {
      return null;
    }
    if (parsed && parsed.config && Date.now() - parsed.fetched_at < PRICING_CACHE_TTL) {
      if (parsed.config.endsAt && new Date(parsed.config.endsAt).getTime() <= Date.now()) {
        return null;
      }
      return parsed.config;
    }
  } catch {}
  return null;
}

function writePricingCache(config: UserSaleConfig, userId?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      PRICING_CACHE_KEY,
      JSON.stringify({ config, user_id: userId ?? null, fetched_at: Date.now() })
    );
  } catch {}
}

export function clearPricingCache() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PRICING_CACHE_KEY);
  } catch {}
}

/**
 * React hook that returns dynamic pricing and live timer for the active user.
 * Automatically updates when timer reaches 0 without page refresh.
 */
export function useUserPricing(): UserSaleConfig {
  const [config, setConfig] = React.useState<UserSaleConfig>(() => {
    let localUid: string | null = null;
    let localCreatedAt: string | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('@user');
        if (raw) {
          const u = JSON.parse(raw);
          localUid = u.id ?? null;
          localCreatedAt = u.created_at ?? null;
        }
      } catch {}
    }

    const cached = readPricingCache(localUid);
    if (cached) return cached;

    if (localCreatedAt) return computeLocalUserSale(localCreatedAt);
    return computeLocalUserSale(null);
  });

  const lastFetchRef = React.useRef<number>(0);

  React.useEffect(() => {
    let alive = true;

    async function loadPricing(force = false) {
      const now = Date.now();
      // Throttle rapid re-fetches (e.g. switching browser tabs back and forth within 30s)
      if (!force && lastFetchRef.current > 0 && now - lastFetchRef.current < 30000) {
        return;
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        let userCreatedAt: string | null = null;
        let userId: string | null = null;

        if (session?.user) {
          userCreatedAt = session.user.created_at ?? null;
          userId = session.user.id;
        } else {
          try {
            const raw = localStorage.getItem('@user');
            if (raw) {
              const u = JSON.parse(raw);
              userCreatedAt = u.created_at ?? null;
              userId = u.id ?? null;
            }
          } catch {}
        }

        // If not logged in, calculate local and update only if changed
        if (!userId) {
          const local = computeLocalUserSale(userCreatedAt);
          if (alive) {
            setConfig(prev => (isConfigEqual(prev, local) ? prev : local));
          }
          return;
        }

        // For logged-in user:
        // Do NOT overwrite current config with local fallback before network fetch!
        // This avoids glitching/hiding custom discounts on tab refocus.
        const res = await fetch('/api/pricing', {
          headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
        });

        if (res.ok) {
          const json = await res.json();
          lastFetchRef.current = Date.now();
          if (alive) {
            const serverConfig: UserSaleConfig = {
              price: json.price ?? BASE_PASS_PRICE,
              original: json.basePrice ?? BASE_PASS_PRICE,
              currency: '₹',
              per: 'year',
              isSaleLive: Boolean(json.isSaleLive),
              endsAt: json.endsAt ?? null,
              saleType: json.saleType ?? (json.isSaleLive ? 'welcome' : 'none'),
              discountPct: json.discountPct ?? (json.basePrice && json.price ? Math.round((1 - json.price / json.basePrice) * 100) : 0),
              label: json.label ?? (json.isSaleLive ? 'Welcome Offer' : 'Standard Annual Pass'),
              perMonth: Math.round((json.price ?? BASE_PASS_PRICE) / 12),
              perks: sale.perks,
            };

            writePricingCache(serverConfig, userId);

            setConfig(prev => (isConfigEqual(prev, serverConfig) ? prev : serverConfig));
          }
        } else {
          // If server call fails, fallback to local
          const local = computeLocalUserSale(userCreatedAt);
          if (alive) {
            setConfig(prev => (isConfigEqual(prev, local) ? prev : local));
          }
        }
      } catch {
        // Keep existing config on error
      }
    }

    loadPricing();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'SIGNED_OUT') {
        clearPricingCache();
        loadPricing(true);
      }
    });

    // Re-check when window gains focus or pass updates
    const onFocus = () => loadPricing(false);
    const onPassUpdated = () => {
      clearPricingCache();
      loadPricing(true);
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('rookiePassUpdated', onPassUpdated);

    return () => {
      alive = false;
      subscription.unsubscribe();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('rookiePassUpdated', onPassUpdated);
    };
  }, []);

  // Timer expiry check: flips to ₹1,999 when countdown ends
  React.useEffect(() => {
    if (!config.isSaleLive || !config.endsAt) return;
    const endMs = new Date(config.endsAt).getTime();

    const expireToStandard = () => {
      clearPricingCache();
      setConfig((prev) => ({
        ...prev,
        price: BASE_PASS_PRICE,
        original: BASE_PASS_PRICE,
        isSaleLive: false,
        endsAt: null,
        saleType: 'none',
        discountPct: 0,
        label: 'Standard Annual Pass',
        perMonth: Math.round(BASE_PASS_PRICE / 12),
      }));
    };

    if (Number.isNaN(endMs) || Date.now() >= endMs) {
      expireToStandard();
      return;
    }

    const interval = setInterval(() => {
      if (Date.now() >= endMs) {
        expireToStandard();
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [config.isSaleLive, config.endsAt]);

  return config;
}
