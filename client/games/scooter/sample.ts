/** A made-up round for the preview page (./fixtures.ts) and the dev scenes (./dev3d.ts). */
import {
  newCar,
  NO_STICK,
  packCar,
  radiusAt,
  radiusFor,
  type ChipRow,
  type RoundView,
} from '/shared/games/scooter.js';

/** seconds since the start */
export const MOODS_OF_PLAY = { count: -2, middle: 20, ring: 43.2, late: 64 };

export function sampleRound(
  order: string[],
  now: number,
  at: keyof typeof MOODS_OF_PLAY = 'middle',
  dead: string[] = [],
): RoundView {
  const t = MOODS_OF_PLAY[at];
  const r0 = radiusFor(order.length);
  const r = radiusAt(r0, Math.max(0, t), true);
  const cars = order.map((pid, i) => {
    const a = (i / order.length) * Math.PI * 2 + 0.5;
    const d = at === 'count' ? r * 0.72 : r * (0.45 + 0.4 * (((i * 5) % 7) / 7));
    const c = newCar(
      Math.cos(a) * d,
      Math.sin(a) * d,
      at === 'count' ? a + Math.PI : a + Math.PI + ((i * 3) % 5) * 0.35 - 0.6,
    );
    if (at !== 'count') c.charge = i % 4;
    if (dead.includes(pid)) c.alive = false;
    return packCar(c, NO_STICK);
  });
  const chips: ChipRow[] = Array.from({ length: order.length + 1 }, (_, i) => {
    const a = i * 2.4 + 0.2;
    const d = r * (0.12 + (0.68 * ((i * 5) % 9)) / 9);
    return [i + 1, Math.cos(a) * d, Math.sin(a) * d];
  });
  return {
    round: 2,
    rounds: 5,
    goAt: now - t * 1000,
    r0,
    shrink: true,
    order,
    cars,
    chips,
    kicks: Object.fromEntries(order.map((pid, i) => [pid, i % 3 === 1 ? (i % 2) + 1 : 0])),
  };
}
