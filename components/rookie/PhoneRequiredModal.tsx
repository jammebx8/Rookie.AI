'use client';

import React, { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowRight, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/public/src/utils/supabase';

const dialogCls = 'z-[101] gap-0 rounded-card bg-card p-0 sm:max-w-md';
const labelCls = 'mb-2 block text-meta font-semibold uppercase tracking-[0.06em] text-muted-foreground';

function normalizePhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 10) {
    if (digits.startsWith('91') && digits.length === 12) {
      digits = digits.slice(2);
    } else if (digits.startsWith('0') && digits.length === 11) {
      digits = digits.slice(1);
    } else {
      digits = digits.slice(-10);
    }
  }
  return digits;
}

/**
 * Mandatory phone collection modal.
 * Cannot be minimized or dismissed without submitting and verifying persistence in Supabase.
 */
export function PhoneRequiredModal({
  open,
  userId,
  onSuccess,
}: {
  open: boolean;
  userId: string;
  onSuccess: (phone: string) => void;
}) {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const cleanPhone = normalizePhoneInput(phone);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!cleanPhone || cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Please enter a valid 10-digit Indian mobile number');
      return;
    }

    setSaving(true);
    setError('');

    try {
      let authUser: User | null = null;
      let accessToken: string | null = null;

      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          accessToken = session.access_token ?? null;
          authUser = session.user ?? null;
        }
      } catch {}

      if (!authUser) {
        try {
          const { data } = await supabase.auth.getUser();
          authUser = data?.user ?? null;
        } catch {}
      }

      const targetUserId = authUser?.id || userId;
      if (!targetUserId) {
        throw new Error('Unable to verify your session. Please sign in again.');
      }

      let persistedPhone: string | null = null;
      let clientErrMsg: string | null = null;

      // 1. Primary: update existing users row directly via Supabase client
      try {
        const { data: updatedRow, error: dbError } = await supabase
          .from('users')
          .update({ phone: cleanPhone })
          .eq('id', targetUserId)
          .select('id, phone')
          .maybeSingle();

        if (dbError) {
          clientErrMsg = dbError.message;
        } else if (updatedRow?.phone) {
          persistedPhone = updatedRow.phone;
        }

        if (persistedPhone !== cleanPhone && !dbError) {
          const { data: existingRow, error: checkError } = await supabase
            .from('users')
            .select('id, phone')
            .eq('id', targetUserId)
            .maybeSingle();

          if (checkError) {
            clientErrMsg = checkError.message;
          } else if (!existingRow && authUser) {
            const { data: insertedRow, error: upsertError } = await supabase
              .from('users')
              .upsert(
                {
                  id: targetUserId,
                  email: authUser.email ?? null,
                  name:
                    authUser.user_metadata?.full_name ||
                    authUser.user_metadata?.name ||
                    authUser.email?.split('@')[0] ||
                    '',
                  avatar_url:
                    authUser.user_metadata?.avatar_url ||
                    authUser.user_metadata?.picture ||
                    null,
                  phone: cleanPhone,
                  rookieCoinsEarned: 0,
                },
                { onConflict: 'id' }
              )
              .select('id, phone')
              .maybeSingle();

            if (upsertError) {
              clientErrMsg = upsertError.message;
            } else {
              persistedPhone = insertedRow?.phone ?? null;
            }
          } else if (existingRow) {
            persistedPhone = existingRow.phone ?? null;
          }
        }
      } catch (e: unknown) {
        clientErrMsg = e instanceof Error ? e.message : 'Database update failed';
      }

      // 2. Fallback: server API route (bypasses client RLS quirks if service key is available)
      if (persistedPhone !== cleanPhone && accessToken) {
        try {
          const res = await fetch('/api/user/phone', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ phone: cleanPhone }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.phone === cleanPhone) {
              persistedPhone = cleanPhone;
            }
          } else {
            const errJson = await res.json().catch(() => null);
            if (errJson?.error && !clientErrMsg) {
              clientErrMsg = errJson.error;
            }
          }
        } catch {}
      }

      if (persistedPhone !== cleanPhone) {
        throw new Error(clientErrMsg || 'Phone number could not be saved. Please try again.');
      }

      // Sync local cache only after Supabase persistence is verified
      try {
        const cached = localStorage.getItem('@user');
        if (cached) {
          const parsed = JSON.parse(cached);
          localStorage.setItem('@user', JSON.stringify({ ...parsed, phone: cleanPhone }));
        }
      } catch {}

      onSuccess(cleanPhone);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save phone number. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={() => {
        /* mandatory modal: cannot dismiss or minimize without submitting */
      }}
      disablePointerDismissal
    >
      <DialogContent
        className={dialogCls}
        overlayClassName="z-[100] bg-black/50 backdrop-blur-sm"
        showCloseButton={false}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
          }
        }}
      >
        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="p-6">
            <DialogHeader className="gap-1.5">
              <div className="flex size-10 items-center justify-center rounded-control bg-primary/10 text-primary">
                <Smartphone className="size-5" />
              </div>
              <DialogTitle className="mt-2 text-heading font-bold tracking-[-0.02em] text-foreground">
                Enter your mobile number
              </DialogTitle>
              <DialogDescription className="text-body-sm leading-relaxed text-muted-foreground">
                You’ve completed your first practice questions! Add your mobile number to keep your progress, streak, and rank safe.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6">
              <label className={labelCls} htmlFor="rookie-phone-input">
                Mobile Number
              </label>
              <div className="flex rounded-control border border-input bg-card shadow-sm transition-all focus-within:ring-2 focus-within:ring-primary/40 focus-within:border-primary">
                <span className="flex items-center border-r border-input bg-muted/50 px-3.5 text-body-sm font-medium text-foreground">
                  +91
                </span>
                <input
                  id="rookie-phone-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => {
                    setPhone(normalizePhoneInput(e.target.value));
                    if (error) setError('');
                  }}
                  placeholder="98765 43210"
                  className="w-full bg-transparent px-3 py-2 text-body text-foreground outline-none placeholder:text-muted-foreground/50"
                  autoFocus
                />
              </div>

              {error && (
                <p className="mt-1.5 text-meta text-destructive font-medium" role="alert">
                  {error}
                </p>
              )}

              <div className="mt-4 flex items-center gap-1.5 text-meta text-muted-foreground">
                <ShieldCheck className="size-4 shrink-0 text-primary" />
                <span>No OTP required. We will never spam or share your number.</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 rounded-b-[16px] bg-muted px-6 py-4">
            <Button
              type="submit"
              className="h-10 w-full rounded-control px-5 font-semibold shadow-sm sm:w-auto"
              disabled={saving || cleanPhone.length !== 10}
            >
              {saving ? (
                <>
                  <Loader2 className="animate-spin" /> Saving…
                </>
              ) : (
                <>
                  Continue to Rookie <ArrowRight />
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
