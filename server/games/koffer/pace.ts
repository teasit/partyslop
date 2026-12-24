/** How fast the luggage comes. */
import { ROWS, type Flow, type Pace } from '../../../shared/games/koffer.ts';

export interface Speed {
  /** seconds a piece needs per row */
  fall: number;
  /** seconds until the next piece (relay) or wave (together) comes at the latest */
  gap: number;
}

/** relay: seconds per row and between pieces, at the start and at the fastest */
const RELAY: Record<Pace, { fall: [number, number]; gap: [number, number] }> = {
  easy: { fall: [0.75, 0.22], gap: [9, 2.8] },
  normal: { fall: [0.55, 0.15], gap: [6.5, 1.8] },
  fast: { fall: [0.4, 0.1], gap: [4.5, 1.2] },
};
/** together: seconds between waves */
const BEAT: Record<Pace, number> = { easy: 12, normal: 9, fast: 6.5 };
/** the share of a beat a piece falls: it lies before the next wave comes */
const FALLING = 0.8;
/** co-op: every plane shortens the beat by so much … */
const PER_PLANE = 0.92;
/** … down to this part of it */
const SHORTEST = 0.35;
/** after so many seconds half of the way to the fastest is done: a flight, a co-op game */
const HALF_FLIGHT = 60;
const HALF_COOP = 100;

/**
 * The speed after `t` seconds. Relay gets faster all the time, so the pieces overlap more and
 * more; together keeps its beat for the whole flight (`planes`: loaded so far in co-op).
 */
export function cruise(flow: Flow, pace: Pace, t: number, coop: boolean, planes = 0): Speed {
  if (flow === 'together') {
    const gap = BEAT[pace] * Math.max(SHORTEST, PER_PLANE ** planes);
    // the longest way: from the chute (a piece is up to three high) to the belt
    return { gap, fall: (gap * FALLING) / (ROWS + 3) };
  }
  const k = 0.5 ** (t / (coop ? HALF_COOP : HALF_FLIGHT));
  const at = ([from, to]: [number, number]) => to + (from - to) * k;
  return { fall: at(RELAY[pace].fall), gap: at(RELAY[pace].gap) };
}
