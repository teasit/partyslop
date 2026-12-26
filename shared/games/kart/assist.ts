/**
 * Vollgas – the drive assist, for whoever wants it (an option of each player): it takes the foot off
 * the gas and brakes when the next corner is too fast, and leans against the wheel before the kart
 * leaves the road. The player still drives: in the middle of the road, in a drift that fits, on the way into a
 * shortcut it does nothing. It only changes the inputs of the own phone, the kart is the same.
 */
import { safeSpeed } from './driver.ts';
import type { Input, Kart } from './physics.ts';
import { CUT, newFrame, type Track } from './track.ts';

/** it brakes for a corner this much too fast (share of the grip, see safeSpeed; m/s over that) */
const GRIP = 1.15;
const OVER = 1.5;
/** it looks this far ahead (s) for the edge of the road … */
const LOOK_S = 0.6;
/** … and leans fully against the wheel when the kart would be this far past it (m) */
const LEAN_M = 2.5;
/** it never takes more than this share of the wheel */
const LEAN_MAX = 0.85;
/** the middle of the kart stays this far from the edge (m) */
const MARGIN = 1.2;
/** a shortcut counts as near from this far before its fork (m) */
const FORK_M = 40;

const FR = newFrame();

/** The side a shortcut leaves to, when its fork is near (+1 left, −1 right, 0: none). */
function forkSide(t: Track, s: number): number {
  if (t.cutOf(s)) return 0;
  for (const c of t.cuts) {
    const x = t.delta(c.s0, s);
    if (x < -FORK_M || x > c.span / 2) continue;
    return Math.sign(t.across(CUT * (c.i + 1) + 8, 0, 'wall')?.d ?? 0);
  }
  return 0;
}

/** What the player does, with the assist's help. */
export function assist(t: Track, k: Kart, input: Input): Input {
  if (k.air || k.fallT > 0 || k.jetT > 0 || k.spinT > 0 || k.tumbleT > 0) return input;
  // (turned round or parked: the player sorts that out)
  if (Math.cos(k.psi) < 0.5 || k.vx < 5) return input;
  let { steer, gas, brake } = input;

  // ---- where the kart is in a moment, if nothing changes
  const v = k.vx;
  const kg = t.frame(k.s + v * LOOK_S * 0.5, FR).kg;
  const side = v * Math.sin(k.psi) + k.vy * Math.cos(k.psi);
  const d = k.d + side * LOOK_S + 0.5 * v * (k.r - kg * v) * LOOK_S * LOOK_S;
  const out = Math.sign(d);
  const past = Math.abs(d) - (t.roadAt(k.s) - MARGIN);
  // over to a shortcut: the player means it
  const fork = forkSide(t, k.s);
  const leaving = fork !== 0 && out === fork && (Math.abs(k.d) > 1 || past > 0);
  if (past > 0 && !leaving) {
    // (d is + to the left, the wheel + to the right)
    const lean = Math.min(LEAN_MAX, past / LEAN_M);
    steer += (out - steer) * lean;
  }

  // ---- a corner that is too fast (a drift and a boost have no use for the brake)
  if (!leaving && !k.drift && k.boostT <= 0 && k.rainbowT <= 0) {
    const max = safeSpeed(t, k.s, v, GRIP);
    if (v > max) gas = 0;
    if (v > max + OVER) brake = true;
  }
  return { steer, gas, brake, drift: input.drift };
}
