/**
 * Vollgas – what a kart sounds like, without making a sound: the engine's tone, the tyres and the
 * wind, how loud it is from where, and what just happened to it. The screens play it
 * (client/games/kart/sound.ts).
 */
import { JET_FIRE, JET_OUT, JET_S } from './jet.ts';
import type { Kart } from './physics.ts';

/** the top of each gear (m/s); the last one is never reached */
const GEARS = [8, 14.5, 21, 36];
/** the engine's tone (Hz) at idle and at full revs */
export const IDLE_HZ = 62;
const FULL_HZ = 205;
/** a kart further away than this isn't heard (m) */
export const FAR = 60;
/** The engine's tone at speed v (m/s): the revs climb through each gear and drop at the shift. */
export function engineHz(v: number, boost = false): number {
  const x = Math.min(GEARS[GEARS.length - 1], Math.abs(v));
  const g = GEARS.findIndex((top) => x <= top);
  const lo = g ? GEARS[g - 1] : 0;
  const k = (x - lo) / (GEARS[g] - lo);
  // the first gear starts at idle, the others where the shift lands
  const from = g ? 0.42 + g * 0.07 : 0;
  return (IDLE_HZ + (FULL_HZ - IDLE_HZ) * (from + (1 - from) * k)) * (boost ? 1.3 : 1);
}

/** … and on the grid, revved up `rev` (0 … 1). */
export const revHz = (rev: number) => IDLE_HZ + (FULL_HZ * 1.15 - IDLE_HZ) * rev;

/** How loud something `dist` metres from the camera is (0 … 1); the own kart is ~6 m away. */
export function loudness(dist: number): number {
  if (dist >= FAR) return 0;
  const x = Math.max(0, dist - 6) / 11;
  return (1 - dist / FAR) ** 0.5 / (1 + x * x);
}

/** What the tyres and the air do: the noise band of a kart (Hz, its level). */
export function rush(k: Kart): { hz: number; q: number; vol: number } {
  const v = Math.min(1.2, Math.max(0, k.vx) / 27);
  if (k.fallT > 0) return { hz: 700, q: 0.7, vol: 0 };
  // the afterburner: a deep roar over everything
  if (jetPhase(k) === 2) return { hz: 330, q: 0.4, vol: 1.5 };
  // sliding tyres screech (`screech`): under it the rubber scrubs over the road
  if (!k.air && (k.drift || k.spinT > 0)) return { hz: 1300, q: 0.75, vol: 0.036 + 0.024 * v };
  if (!k.air && k.offroad) return { hz: 260, q: 0.9, vol: 0.75 * v };
  // nitrous: gas under pressure hisses far above the engine (a band down there is a waterfall)
  if (k.boostT > 0 || k.rainbowT > 0) return { hz: 6400, q: 1.1, vol: 0.2 };
  return { hz: 650 + 900 * k.tow, q: 0.7, vol: 0.09 * v * v + 0.22 * k.tow };
}

/** where the screech of a tyre that slides at walking pace sits (Hz) */
export const SCREECH_HZ = 680;
/** a slide bites when it starts and then settles at this much of its level … */
const SETTLED = 0.55;
/** … this quickly (s) */
const BITE_S = 0.25;

/**
 * Sliding tyres screech: rubber that sticks and slips rings around a pitch (Hz) – the screens make
 * it from noise, a rough band and not a whistle – at a level (0 … 1; 0: they hold). Faster is a
 * little higher, the charge of the mini turbo does not change it (a tone that climbs and climbs is
 * a mosquito); a kart that spins screeches lower, on all four tyres.
 */
export function screech(k: Kart): { hz: number; vol: number } {
  const slides = !k.air && k.fallT <= 0 && jetPhase(k) !== 2 && (k.drift !== 0 || k.spinT > 0);
  if (!slides) return { hz: SCREECH_HZ, vol: 0 };
  if (!k.drift) return { hz: SCREECH_HZ * 0.84, vol: 1 };
  const v = Math.min(1, Math.abs(k.vx) / 27);
  return { hz: SCREECH_HZ * (1 + 0.2 * v), vol: 0.55 + 0.45 * v };
}

/** The level of a screech `s` seconds into the slide: all of it at first, then it settles. */
export function bite(s: number): number {
  return SETTLED + (1 - SETTLED) * Math.exp(-Math.max(0, s) / BITE_S);
}

/** The afterburner: 0 off, 1 unfolds, 2 burns, 3 folds away. */
export function jetPhase(k: Kart): number {
  if (k.jetT <= 0) return 0;
  const t = JET_S - k.jetT;
  return t < JET_FIRE ? 1 : t < JET_OUT ? 2 : 3;
}

/** What a kart was doing in the last frame. */
export interface Marks {
  drift: number;
  lvl: number;
  boost: number;
  spin: boolean;
  tumble: boolean;
  trick: boolean;
  air: boolean;
  rainbow: boolean;
  shield: boolean;
  jet: number;
  fall: boolean;
}

export type Happening =
  | 'slide'
  | 'level'
  | 'boost'
  | 'boostend'
  | 'spin'
  | 'tumble'
  | 'trick'
  | 'land'
  | 'rainbow'
  | 'shield'
  | 'jetout'
  | 'jetfire'
  | 'jetin'
  | 'fall';

export const marksOf = (k: Kart): Marks => ({
  drift: k.drift,
  lvl: k.driftLvl,
  boost: k.boostT,
  spin: k.spinT > 0,
  tumble: k.tumbleT > 0,
  trick: k.trick,
  air: k.air,
  rainbow: k.rainbowT > 0,
  shield: k.shieldT > 0,
  jet: jetPhase(k),
  fall: k.fallT > 0,
});

/** What happened to a kart between two frames. */
export function happened(a: Marks, b: Marks): Happening[] {
  const out: Happening[] = [];
  if (b.fall) return a.fall ? out : ['fall'];
  if (b.drift && !a.drift) out.push('slide');
  if (b.drift && b.lvl > a.lvl) out.push('level');
  if (b.boost > a.boost + 0.2) out.push('boost');
  if (a.boost && !b.boost && !b.spin && !b.tumble && !b.jet) out.push('boostend');
  if (b.spin && !a.spin) out.push('spin');
  if (b.tumble && !a.tumble) out.push('tumble');
  if (b.trick && !a.trick) out.push('trick');
  if (a.air && !b.air && !a.fall) out.push('land');
  if (b.rainbow && !a.rainbow) out.push('rainbow');
  if (b.shield && !a.shield) out.push('shield');
  if (b.jet && b.jet !== a.jet) out.push((['jetout', 'jetfire', 'jetin'] as const)[b.jet - 1]);
  return out;
}
