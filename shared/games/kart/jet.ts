/**
 * Vollgas – the afterburner: a giant rocket engine that unfolds from the kart, mostly of whoever
 * is last, and shoots it along the road as if on rails. Here as numbers over time: the physics
 * takes the speed from them (`ride` in ./physics.ts – the same on every screen, so nobody waits for
 * the network), the picture the unfolding, the flames and the camera
 * (client/games/kart/jet.ts, scene.ts).
 */

/** its top speed (m/s): 400 km/h, four times what the kart's own engine can do */
export const JET_V = 112;
/** it fires after … s, and burns until … s */
export const JET_FIRE = 0.85;
export const JET_OUT = 4.95;
/** from the button until the engine is folded away (s): makes up about half a lap on the leader */
export const JET_S = JET_OUT + 1.3;
/** how often a box holds it for the last one on the road: right behind the first, and JET_FAR (m) or more */
export const JET_MIN = 0.25;
export const JET_MAX = 0.5;
export const JET_FAR = 600;
/** it carries nobody past the first: it burns out so early that the kart rolls out this far in front (m) */
export const JET_LEAD = 3;

export interface Jet {
  /** the drum pops up behind the seat: 0 folded away … 1 (a bit over 1 while it snaps into place) */
  drum: number;
  /** the pipes slide out of it to the back, 0 … 1 */
  pipes: number;
  /** the petals of the nozzle open like a flower, and the side engines swing out, 0 … 1 */
  bell: number;
  /** the flame, 0 … 1 */
  burn: number;
  /** the flash when it fires, 0 … 1 */
  flash: number;
  /** the camera: 0 where it always is … 1 far behind */
  zoom: number;
  /** the speed the kart goes for (m/s), and how hard it is pulled there (1/s) */
  v: number;
  pull: number;
}

const OFF: Jet = { drum: 0, pipes: 0, bell: 0, burn: 0, flash: 0, zoom: 0, v: 28, pull: 1 };

/** the speed and the pull while it folds away */
const ROLL_V = 29;
const ROLL_PULL = 4;

/** Is it burning (thrust, and nobody should stand in the way)? `left`: Kart.jetT */
export const jetBurns = (left: number) => left > JET_S - JET_OUT && left <= JET_S - JET_FIRE;

/**
 * How far behind the first (m) it has to go out, so that the kart rolls out right in front of them:
 * `v` its speed, `first` the first kart's.
 */
export const jetStopGap = (v: number, first: number) => {
  const s = JET_S - JET_OUT;
  const roll = ROLL_V * s + ((v - ROLL_V) / ROLL_PULL) * (1 - Math.exp(-ROLL_PULL * s));
  return roll - first * s - JET_LEAD;
};

const part = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
/** springs out and a little too far */
const spring = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const smooth = (x: number) => x * x * (3 - 2 * x);

/** The afterburner `t` seconds after the button. */
export function jetAt(t: number): Jet {
  if (t <= 0 || t >= JET_S) return OFF;
  /** out between a and b, in again between c and d */
  const move = (a: number, b: number, c: number, d: number) =>
    t < c ? spring(part(t, a, b)) : 1 - smooth(part(t, c, d));
  const on = t >= JET_FIRE && t < JET_OUT;
  return {
    drum: move(0, 0.28, JET_OUT + 0.75, JET_OUT + 1.25),
    pipes: move(0.2, 0.5, JET_OUT + 0.5, JET_OUT + 0.85),
    bell: move(0.42, 0.75, JET_OUT + 0.2, JET_OUT + 0.6),
    burn:
      t < JET_FIRE
        ? 0
        : part(t, JET_FIRE, JET_FIRE + 0.12) * (1 - part(t, JET_OUT - 0.1, JET_OUT + 0.2)),
    flash: t < JET_FIRE ? 0 : 1 - part(t, JET_FIRE, JET_FIRE + 0.3),
    zoom: smooth(part(t, 0.1, 0.6)) * (1 - smooth(part(t, JET_OUT, JET_OUT + 1.1))),
    // it holds its breath, fires, and rolls out at the kart's own top speed
    v: on ? JET_V : t < JET_FIRE ? 20 : ROLL_V,
    pull: on ? 5 : t < JET_FIRE ? 1.5 : ROLL_PULL,
  };
}
