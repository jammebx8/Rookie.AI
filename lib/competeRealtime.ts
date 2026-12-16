/**
 * lib/competeRealtime.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Realtime layer for 1v1 friend challenges on Rookie.AI Compete.
 *
 * Both players (the link creator and the friend who opens the link) join a
 * Supabase Realtime channel named `challenge:<challengeId>`. The channel is
 * used for:
 *   - presence   → "is my opponent online in this challenge room right now?"
 *   - broadcasts → join handshake, per-question answers (live scoring),
 *                  final scores, and explicit leave events.
 *
 * If either player leaves (tab close, exit click, disconnect), the other side
 * is notified immediately so the match can end.
 */

import { supabase } from '../public/src/utils/supabase';

export type ChallengeRole = 'creator' | 'challenger';

export interface ChallengePlayer {
  /** Unique presence key for this room (`role:userId`). */
  key: string;
  userId: string | null;
  role: ChallengeRole;
  name: string;
  avatar: string | null;
  coins: number;
  elo: number;
}

export interface ChallengeAnswerEvent {
  qIndex: number;
  correct: boolean;
  timeSec: number;
}

/** Events delivered to every subscriber of the channel. */
export type ChallengeRealtimeMessage =
  | { type: 'join'; from: string; player: ChallengePlayer }
  | { type: 'answer'; from: string; answer: ChallengeAnswerEvent }
  | { type: 'finished'; from: string; score: number }
  | { type: 'leave'; from: string };

export interface ChallengeRealtimeHandlers {
  onMessage: (msg: ChallengeRealtimeMessage) => void;
  /** Present presence keys in the room (includes our own key). */
  onPresence?: (keys: string[]) => void;
}

const CHANNEL_EVENT = 'rk-challenge';

type Listener = (msg: ChallengeRealtimeMessage) => void;

export class ChallengeRealtimeClient {
  private challengeId: string;
  private handlers: ChallengeRealtimeHandlers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private channel: any = null;
  private me: ChallengePlayer | null = null;
  private subscribed = false;
  private connecting = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private pendingPayloads: any[] = [];
  private presenceKeys = new Set<string>();
  private listeners = new Set<Listener>();
  private disposed = false;

  constructor(challengeId: string, handlers: ChallengeRealtimeHandlers) {
    this.challengeId = challengeId;
    this.handlers = handlers;
  }

  /** Registers a listener for channel messages (used by the battle screen). */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Joins the room: tracks presence and announces our player info. */
  connect(player: ChallengePlayer): void {
    if (typeof window === 'undefined') return;
    this.me = player;

    const dispatch = (msg: ChallengeRealtimeMessage) => {
      // Never react to our own echoes.
      if (this.me && msg.from === this.me.key) return;
      this.handlers.onMessage(msg);
      this.listeners.forEach((l) => {
        try {
          l(msg);
        } catch {}
      });
    };

    const channel = supabase.channel(`challenge:${this.challengeId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: player.key },
      },
    });

    channel
      .on('broadcast', { event: CHANNEL_EVENT }, ({ payload }: { payload: ChallengeRealtimeMessage }) => {
        if (payload && typeof payload.type === 'string') dispatch(payload);
      })
      .on('presence', { event: 'sync' }, () => {
        try {
          const state = channel.presenceState?.() ?? {};
          this.presenceKeys = new Set(Object.keys(state));
          this.handlers.onPresence?.(Array.from(this.presenceKeys));
        } catch {}
      })
      .subscribe((status: string) => {
        if (this.disposed) return;
        if (status === 'SUBSCRIBED') {
          this.subscribed = true;
          try {
            channel.track({ player });
          } catch {}
          // Announce ourselves so the other side gets our profile immediately.
          this.broadcast({ type: 'join', from: player.key, player });
          for (const payload of this.pendingPayloads.splice(0)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            channel.send({ type: 'broadcast', event: CHANNEL_EVENT, payload } as any);
          }
        }
      });

    this.channel = channel;
    this.connecting = true;

    // If the page unloads, tell the other player the match is over.
    this.onUnload = () => this.sendLeave();
    window.addEventListener('pagehide', this.onUnload);
    window.addEventListener('beforeunload', this.onUnload);
  }

  private onUnload: () => void = () => {};

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private broadcast(payload: any): void {
    if (this.subscribed && this.channel) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.channel.send({ type: 'broadcast', event: CHANNEL_EVENT, payload } as any);
      } catch {}
    } else if (this.connecting) {
      this.pendingPayloads.push(payload);
    }
  }

  /** Re-announces our player info (used when presence appears before a join). */
  announce(): void {
    if (!this.me) return;
    this.broadcast({ type: 'join', from: this.me.key, player: this.me });
  }

  sendAnswer(answer: ChallengeAnswerEvent): void {
    if (!this.me) return;
    this.broadcast({ type: 'answer', from: this.me.key, answer });
  }

  sendFinished(score: number): void {
    if (!this.me) return;
    this.broadcast({ type: 'finished', from: this.me.key, score });
  }

  sendLeave(): void {
    if (!this.me) return;
    this.broadcast({ type: 'leave', from: this.me.key });
  }

  /** Other presence keys currently in the room (excluding ours). */
  opponentPresenceKeys(): string[] {
    return Array.from(this.presenceKeys).filter((k) => !this.me || k !== this.me.key);
  }

  disconnect(): void {
    this.disposed = true;
    try {
      window.removeEventListener('pagehide', this.onUnload);
      window.removeEventListener('beforeunload', this.onUnload);
    } catch {}
    if (this.channel) {
      try {
        this.sendLeave();
      } catch {}
      try {
        supabase.removeChannel(this.channel);
      } catch {}
      this.channel = null;
    }
    this.subscribed = false;
    this.connecting = false;
    this.listeners.clear();
  }
}
