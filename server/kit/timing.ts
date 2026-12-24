/**
 * Fair timing for players far away: who answered first, how fast, in time or not – measured on
 * the phone, bounded by what the network allows.
 *
 * Every phone stamps its game messages (client/js/player/main.ts): `ts` – when the player acted,
 * `shown` – when the screen appeared, both in server time (the phone's clock is synced, see
 * client/js/common/clock.ts). Without them a player 150 ms away would always be 150 ms "slower"
 * than one on the Wi-Fi, and an answer sent a moment before the deadline could arrive after it.
 *
 * The stamps cannot be trusted blindly, so they are bounded by the round trip the server measured
 * for that phone (ws ping frames, see server/ws.ts):
 *   - an action happened at most `rtt + SLACK` before it arrived, and not after it arrived
 *   - a reaction (shown → acted) is at most what the server saw (its own clock: sent → arrived)
 *     and at least that minus the round trip (+ SLACK): nobody can claim to have been faster
 *     than their network allows
 * Lying can thus win at most the player's own latency – which is exactly what fairness gives back.
 */

/** Jitter allowance on top of the measured round trip (ms). */
export const SLACK = 120;
/** Assumed round trip until one is measured (ms). */
export const DEFAULT_RTT = 150;

export interface Stamps {
  /** when the message arrived (server clock) */
  arrival: number;
  /** when the player acted, as the phone says (server time) */
  ts?: number;
  /** when the phone showed the screen the action belongs to (server time) */
  shown?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** The stamps of a raw message (and removes them from it – games never see them). */
export function takeStamps(msg: Record<string, unknown>, arrival = Date.now()): Stamps {
  const s: Stamps = { arrival, ts: num(msg.ts), shown: num(msg.shown) };
  // the last one first, as the phone adds them: the object stays a fast one for the game
  delete msg.shown;
  delete msg.ts;
  return s;
}

/** When the player acted (server time): their stamp, bounded by the round trip. */
export function actedAt(s: Stamps, rtt = DEFAULT_RTT): number {
  if (s.ts === undefined) return s.arrival;
  return clamp(s.ts, s.arrival - rtt - SLACK, s.arrival);
}

/**
 * How long the player took since `since` (when the server sent the screen): the phone's own
 * measure (shown → acted), bounded by what the server saw.
 */
export function elapsed(s: Stamps, since: number, rtt = DEFAULT_RTT): number {
  const seen = Math.max(0, s.arrival - since);
  if (s.ts === undefined || s.shown === undefined) return seen;
  // both stamps come from the same clock: an offset in the phone's clock cancels out
  const own = s.ts - s.shown;
  return Math.round(clamp(own, seen - rtt - SLACK, seen));
}

/**
 * How long a deadline waits for answers that are on their way: the slowest online round trip
 * plus a little, between 250 ms and 1 s. Answers stamped before the deadline count.
 */
export function deadlineGrace(rtts: number[]): number {
  const worst = rtts.length ? Math.max(...rtts) : DEFAULT_RTT;
  return clamp(worst + 150, 250, 1000);
}

/** Median of the last round trips (robust against one slow ping). */
export function rttOf(samples: number[]): number | undefined {
  if (!samples.length) return undefined;
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * How old the picture on the player's screen was when they acted (ms): the time since then,
 * half the round trip (the way down) and the screen's own delay (`renderDelay`, e.g. one tick of
 * interpolation). 0 for messages without stamps – bots and old clients see the live state.
 */
export function viewAge(s: Stamps, rtt = DEFAULT_RTT, renderDelay = 0, now = Date.now()): number {
  if (s.ts === undefined) return 0;
  return Math.max(0, now - actedAt(s, rtt)) + rtt / 2 + renderDelay;
}

/** A realtime game makes up for at most this much of the way an input took (ms). */
export const MAX_CREDIT = 150;

/**
 * How long ago the player acted (ms) – what a realtime game gives back to an input: the turn of a
 * snake starts where it would have started without the way to the server (see Schlangengrube's
 * world.ts, Bombenstimmung's arena.ts). `at`: ctx.actedAt(pid), which is already bounded by the
 * phone's round trip; capped once more, so that a bad connection can't rewrite much of the past.
 */
export function credit(at: number | undefined, now = Date.now(), max = MAX_CREDIT): number {
  if (at === undefined || !Number.isFinite(at)) return 0;
  return Math.max(0, Math.min(max, now - at));
}
