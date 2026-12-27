/**
 * Vollgas – the afterburner: a giant rocket engine that unfolds from the kart, mostly of whoever
 * is last, and shoots it along the road as if on rails, over the heads of the others. Here as numbers over time: the physics
 * takes the speed from them (`ride` in ./physics.ts – the same on every screen, so nobody waits for
 * the network), the picture the unfolding, the flames and the camera
 * (client/games/kart/jet.ts, scene.ts).
 */

/** its top speed (m/s): 400 km/h, four times what the kart's own engine can do */
export const JET_V = 112;
/** it fires after … s, and burns until … s */
export const JET_FIRE = 0.85;
export const JET_OUT = 2.95;
/** from the button until the engine is folded away (s): makes up about 180 m on the leader */
export const JET_S = JET_OUT + 1.3;
/** how often a box holds it for the last one on the road: right behind the first, and JET_FAR (m) or more */
export const JET_MIN = 0.25;
export const JET_MAX = 0.5;
export const JET_FAR = 600;
/** it flies this high above the road (m): over every kart and driver, under the start arch */
export const JET_LIFT = 2.2;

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
  /** the wheels: 0 on the road … 1 folded in under the kart, like those of a plane */
  gear: number;
  /** … and the little wings that take their place, 0 … 1 (a bit over 1 while they snap out) */
  wings: number;
  /** how high the kart flies (m) */
  lift: number;
  /** the speed the kart goes for (m/s), and how hard it is pulled there (1/s) */
  v: number;
  pull: number;
}

const OFF: Jet = {
  drum: 0,
  pipes: 0,
  bell: 0,
  burn: 0,
  flash: 0,
  zoom: 0,
  gear: 0,
  wings: 0,
  lift: 0,
  v: 28,
  pull: 1,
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
    // off the road first; the wheels are out again before it touches down
    gear: smooth(part(t, 0.45, 0.85)) * (1 - smooth(part(t, JET_OUT + 0.3, JET_OUT + 0.75))),
    wings: move(0.65, 1, JET_OUT + 0.2, JET_OUT + 0.6),
    // up before it fires, down again once it is slow
    lift:
      JET_LIFT *
      smooth(part(t, 0.35, JET_FIRE)) *
      (1 - smooth(part(t, JET_OUT + 0.2, JET_OUT + 1))),
    // it holds its breath, fires, and rolls out at the kart's own top speed
    v: on ? JET_V : t < JET_FIRE ? 20 : 29,
    pull: on ? 5 : t < JET_FIRE ? 1.5 : 4,
  };
}
