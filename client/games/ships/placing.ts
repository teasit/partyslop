/** Moving the own ships about: a ship always ends up where the rules allow it. */
import { inside, touching, type Ship } from '../../../shared/games/ships.ts';

/** The ships with number `i` on the nearest free place to where it was let go; null: there is none. */
export function dropShip(ships: Ship[], i: number, size: number): Ship[] | null {
  const s = ships[i];
  let best: Ship | null = null;
  let near = Infinity;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const to = { ...s, x, y };
      const far = Math.hypot(x - s.x, y - s.y);
      if (far >= near || !inside(to, size)) continue;
      if (ships.some((o, k) => k !== i && touching(o, to))) continue;
      best = to;
      near = far;
    }
  return best && ships.map((o, k) => (k === i ? best : o));
}

/** … turned by a quarter around its cell `at` (0 = the first one). */
export function turnShip(ships: Ship[], i: number, size: number, at: number): Ship[] | null {
  const s = ships[i];
  const a = Math.max(0, Math.min(s.len - 1, at));
  const turned: Ship = {
    len: s.len,
    dir: s.dir ? 0 : 1,
    x: s.dir ? s.x - a : s.x + a,
    y: s.dir ? s.y + a : s.y - a,
  };
  return dropShip(
    ships.map((o, k) => (k === i ? turned : o)),
    i,
    size,
  );
}
