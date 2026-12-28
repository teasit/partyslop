/** A battle in the middle of the game, always the same: for the preview and the dev scenes. */
import {
  SEAS,
  cellsOf,
  randomFleet,
  type SeaName,
  type SeaView,
  type Ship,
} from '/shared/games/ships.js';
import { rng } from '/shared/rng.js';

export interface Sample {
  size: number;
  fleets: Record<string, Ship[]>;
  seas: SeaView[];
}

/** `shots`: so many cells of every sea were shot at; `sunk`: ships of each sea that are gone. */
export function sampleBattle(
  pids: string[],
  name: SeaName,
  { shots = 14, sunk = 1, out = -1, seed = 5 } = {},
): Sample {
  const rnd = rng(seed);
  const { size, fleet } = SEAS[name];
  const fleets: Record<string, Ship[]> = {};
  const seas = pids.map((pid, i): SeaView => {
    const ships = (fleets[pid] = randomFleet(size, fleet, rnd));
    // the smallest ones went first
    const gone = i === out ? ships : i % 3 === 2 ? [] : ships.slice(ships.length - sunk);
    const afloat = ships.filter((s) => !gone.includes(s));
    const own = new Map(afloat.flatMap((s) => cellsOf(s, size).map((c, k) => [c, k] as const)));
    const down = new Set(gone.flatMap((s) => cellsOf(s, size)));
    const misses = new Set<number>();
    const hits = new Set<number>();
    for (let k = 0; k < shots; k++) {
      const c = Math.floor(rnd() * size * size);
      if (down.has(c)) continue;
      // (never the first cell: no ship is all hit)
      if (!own.has(c)) misses.add(c);
      else if (own.get(c)) hits.add(c);
    }
    return {
      pid,
      misses: [...misses],
      hits: [...hits],
      sunk: gone,
      left: afloat.map((s) => s.len),
    };
  });
  return { size, fleets, seas };
}
