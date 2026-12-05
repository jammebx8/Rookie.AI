import { NextRequest, NextResponse } from 'next/server';
import { createClient, type User } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rzcizwacjexolkjjczbt.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ6Y2l6d2FjamV4b2xrampjemJ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDU0MTA2ODMsImV4cCI6MjA2MDk4NjY4M30.I5TO7lLOuBwe6T5wllcx3FK_is0pammMtVw-oevfTws';

const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const supabaseAdmin = createClient(
  SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder_service_role_key',
  { auth: { autoRefreshToken: false, persistSession: false } }
);

export async function GET(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization') ?? '';
    const token = auth.replace('Bearer ', '').trim();

    let user: User | null = null;
    if (token) {
      const { data } = await supabaseAuth.auth.getUser(token);
      user = data.user;
    }

    const now = new Date();
    const basePrice = 1999;
    const welcomePrice = 999;

    // 1. If user is logged in, check for active custom sale, then 24h welcome sale
    if (user) {
      // Check app_metadata
      const appMetaSale = user.app_metadata?.custom_sale;
      if (
        appMetaSale &&
        appMetaSale.is_active !== false &&
        new Date(appMetaSale.expires_at) > now &&
        Number(appMetaSale.custom_price_paise) > 0
      ) {
        const customPrice = Math.round(Number(appMetaSale.custom_price_paise) / 100);
        return NextResponse.json({
          basePrice,
          price: customPrice,
          isSaleLive: true,
          endsAt: appMetaSale.expires_at,
          saleType: 'custom',
          discountPct: customPrice < basePrice ? Math.round((1 - customPrice / basePrice) * 100) : 0,
          label: appMetaSale.reason || 'Special Personal Offer',
        });
      }

      // Check user_custom_sales table (use admin client if available, else user-scoped client via RLS)
      try {
        const salesClient = process.env.SUPABASE_SERVICE_ROLE_KEY
          ? supabaseAdmin
          : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
              global: { headers: { Authorization: `Bearer ${token}` } },
              auth: { autoRefreshToken: false, persistSession: false },
            });

        const { data: sales } = await salesClient
          .from('user_custom_sales')
          .select('custom_price_paise, expires_at, is_active, reason')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .gt('expires_at', now.toISOString())
          .order('created_at', { ascending: false })
          .limit(1);

        if (sales && sales.length > 0 && sales[0].custom_price_paise) {
          const customPrice = Math.round(Number(sales[0].custom_price_paise) / 100);
          return NextResponse.json({
            basePrice,
            price: customPrice,
            isSaleLive: true,
            endsAt: sales[0].expires_at,
            saleType: 'custom',
            discountPct: customPrice < basePrice ? Math.round((1 - customPrice / basePrice) * 100) : 0,
            label: sales[0].reason || 'Special Personal Offer',
          });
        }
      } catch {
        // user_custom_sales table might not be created yet
      }

      // 2. Check 24h welcome sale for new signups (< 24 hours ago)
      if (user.created_at) {
        const signupMs = new Date(user.created_at).getTime();
        if (!Number.isNaN(signupMs)) {
          const welcomeEndMs = signupMs + 24 * 3600 * 1000;
          if (now.getTime() < welcomeEndMs) {
            const discountPct = Math.round((1 - welcomePrice / basePrice) * 100);
            return NextResponse.json({
              basePrice,
              price: welcomePrice,
              isSaleLive: true,
              endsAt: new Date(welcomeEndMs).toISOString(),
              saleType: 'welcome',
              discountPct,
              label: `Welcome Offer (${discountPct}% OFF)`,
            });
          }
        }
      }

      // 3. Past 24 hours and no custom sale -> Standard ₹1,999 Base Price
      return NextResponse.json({
        basePrice,
        price: basePrice,
        isSaleLive: false,
        endsAt: null,
        saleType: 'none',
        discountPct: 0,
        label: 'Standard Annual Pass',
      });
    }

    // Anonymous visitor: standard ₹1,999 annual price
    return NextResponse.json({
      basePrice,
      price: basePrice,
      isSaleLive: false,
      endsAt: null,
      saleType: 'none',
      discountPct: 0,
      label: 'Standard Annual Pass',
    });
  } catch (err) {
    console.error('[pricing] error:', err);
    return NextResponse.json(
      {
        basePrice: 1999,
        price: 1999,
        isSaleLive: false,
        endsAt: null,
        saleType: 'none',
        discountPct: 0,
        label: 'Standard Annual Pass',
      },
      { status: 500 }
    );
  }
}
