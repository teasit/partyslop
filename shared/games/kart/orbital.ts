/**
 * Vollgas – the orbital strike: three lasers from space circle in on the first kart, melt into one,
 * and after a short build-up a huge beam burns the driver down to the bones. Every screen plays it
 * along from its start; the target's phone says whether it was hit.
 */

/** the lasers circle in for this long (s) … */
export const AIM_S = 5;
/** … then it charges … */
export const CHARGE_S = 1;
/** … and the beam stands this long */
export const BEAM_S = 0.9;
/** from the button to the beam (ms) */
export const BLAST_MS = (AIM_S + CHARGE_S) * 1000;
/** the whole show (ms) */
export const STRIKE_MS = BLAST_MS + BEAM_S * 1000;
/** the lasers start this far from the kart (m) */
export const AIM_R = 11;
export const LASERS = 3;

/** One strike: who called it, on whom, when (ms since the start signal). */
export interface Strike {
  by: string;
  to: string;
  t0: number;
}

export interface OrbitalLook {
  /** the lasers: how far from the kart (m), and how far round (rad) */
  r: number;
  turn: number;
  /** the build-up, 0 … 1 */
  charge: number;
  /** the beam: 0 … 1 of its time (null: not there yet) */
  beam: number | null;
}

/** The strike `age` seconds after the button (null: not on, or over). */
export function orbitalAt(age: number): OrbitalLook | null {
  if (!(age >= 0) || age * 1000 >= STRIKE_MS) return null;
  const aim = Math.min(1, age / AIM_S);
  const at = Math.min(age, AIM_S);
  return {
    // (slow at first, and exactly on the kart at the end)
    r: AIM_R * (1 - aim ** 1.6),
    // faster and faster
    turn: at * 1.1 + at * at * 0.42,
    charge: Math.min(1, Math.max(0, (age - AIM_S) / CHARGE_S)),
    beam: age < AIM_S + CHARGE_S ? null : (age - AIM_S - CHARGE_S) / BEAM_S,
  };
}
