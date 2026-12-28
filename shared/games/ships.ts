/**
 * Schiffe versenken – the rules (used by server, TV, phones and bots) and the contract of the game.
 * Everybody hides a fleet in a sea of their own and shoots at the seas of the others: one after the
 * other as on paper (`turns`), or everybody at the same time (`salvo`).
 *
 * A cell is a number: y × size + x.
 */

/** How big the seas are and what sails in them: lengths, the biggest ship first. */
export const SEAS = {
  small: { size: 7, fleet: [3, 3, 2] },
  medium: { size: 8, fleet: [4, 3, 3, 2] },
  large: { size: 10, fleet: [5, 4, 3, 3, 2] },
} as const;
export type SeaName = keyof typeof SEAS;

export const MAX_PLAYERS = 8;
/** points */
export const PTS_HIT = 10;
export const PTS_SINK = 20;
export const PTS_LAST = 50;

/** One ship: its first cell and which way it lies (0 = to the right, 1 = down). */
export interface Ship {
  x: number;
  y: number;
  len: number;
  dir: 0 | 1;
}

/** the sea for so many players (setting "auto") */
export function seaFor(players: number): SeaName {
  return players <= 2 ? 'large' : players <= 4 ? 'medium' : 'small';
}

export function cellsOf(s: Ship, size: number): number[] {
  return Array.from(
    { length: s.len },
    (_, i) => (s.y + (s.dir ? i : 0)) * size + s.x + (s.dir ? 0 : i),
  );
}

export const inside = (s: Ship, size: number) =>
  s.x >= 0 && s.y >= 0 && s.x + (s.dir ? 1 : s.len) <= size && s.y + (s.dir ? s.len : 1) <= size;

/** Two ships overlap or touch, corners included (not allowed). */
export function touching(a: Ship, b: Ship): boolean {
  const end = (s: Ship) => [s.x + (s.dir ? 0 : s.len - 1), s.y + (s.dir ? s.len - 1 : 0)];
  const [ax, ay] = end(a);
  const [bx, by] = end(b);
  return a.x <= bx + 1 && b.x <= ax + 1 && a.y <= by + 1 && b.y <= ay + 1;
}

/** The ships of a fleet that lie wrong: outside of the sea or too close to another one. */
export function misplaced(ships: Ship[], size: number): Set<number> {
  const bad = new Set<number>();
  ships.forEach((s, i) => {
    if (!inside(s, size)) bad.add(i);
    for (let k = 0; k < i; k++)
      if (touching(s, ships[k])) {
        bad.add(i);
        bad.add(k);
      }
  });
  return bad;
}

const whole = (v: unknown): v is number => Number.isInteger(v);

/** A fleet a phone sent: the right ships in the right order, all of them well placed – or null. */
export function cleanFleet(v: unknown, size: number, fleet: readonly number[]): Ship[] | null {
  if (!Array.isArray(v) || v.length !== fleet.length) return null;
  const ships: Ship[] = [];
  for (const [i, s] of v.entries()) {
    if (!s || typeof s !== 'object') return null;
    const { x, y, dir } = s as Record<string, unknown>;
    if (!whole(x) || !whole(y) || (dir !== 0 && dir !== 1)) return null;
    ships.push({ x, y, len: fleet[i], dir });
  }
  return misplaced(ships, size).size ? null : ships;
}

/** A fleet anywhere in the sea. */
export function randomFleet(
  size: number,
  fleet: readonly number[],
  rnd: () => number = Math.random,
): Ship[] {
  for (;;) {
    const ships: Ship[] = [];
    for (const len of fleet) {
      const free: Ship[] = [];
      for (const dir of [0, 1] as const)
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            const s = { x, y, len, dir };
            if (inside(s, size) && !ships.some((o) => touching(s, o))) free.push(s);
          }
      // (no room left for this one: all over again)
      if (!free.length) break;
      ships.push(free[Math.floor(rnd() * free.length)]);
    }
    if (ships.length === fleet.length) return ships;
  }
}

// ------------------------------------------------------------------ what everybody sees

/** One sea as everybody may see it: never where a ship lies that still floats. */
export interface SeaView {
  pid: string;
  /** cells that were shot at: water, and hits on ships that still float */
  misses: number[];
  hits: number[];
  /** ships that were sunk, in that order */
  sunk: Ship[];
  /** lengths of the ships that still float */
  left: number[];
}

/** The cells around the sunk ships: no ship can lie there. */
export function shallows(sea: Pick<SeaView, 'sunk'>, size: number): Set<number> {
  const out = new Set<number>();
  for (const s of sea.sunk) {
    const own = new Set(cellsOf(s, size));
    for (const c of own)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [x, y] = [(c % size) + dx, Math.floor(c / size) + dy];
          if (x >= 0 && y >= 0 && x < size && y < size && !own.has(y * size + x))
            out.add(y * size + x);
        }
  }
  return out;
}

/** A shot there makes sense: nobody shot there yet, and a ship could be there. */
export function openCells(sea: SeaView, size: number): number[] {
  const shut = shallows(sea, size);
  for (const c of [...sea.misses, ...sea.hits]) shut.add(c);
  for (const s of sea.sunk) for (const c of cellsOf(s, size)) shut.add(c);
  return Array.from({ length: size * size }, (_, c) => c).filter((c) => !shut.has(c));
}

/** One aimed shot: whose sea, which cell. */
export interface Aim {
  sea: string;
  cell: number;
}

/**
 * Aims `n` shots for somebody who didn't (time is up, offline), and for bots. `skill` 0: anywhere;
 * 1: always goes on where a ship burns.
 */
export function autoAim(
  seas: SeaView[],
  me: string,
  size: number,
  n: number,
  skill = 0,
  rnd: () => number = Math.random,
): Aim[] {
  const out: Aim[] = [];
  const used = (sea: string, cell: number) => out.some((a) => a.sea === sea && a.cell === cell);
  const targets = seas.filter((s) => s.pid !== me && s.left.length);
  const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)];
  while (out.length < n) {
    const all = targets
      .map((s) => ({ s, open: openCells(s, size).filter((c) => !used(s.pid, c)) }))
      .filter((t) => t.open.length);
    if (!all.length) break;
    const hot: Aim[] = [];
    if (rnd() < skill)
      for (const { s, open } of all)
        for (const cell of open) if (burnsNextTo(s, cell, size)) hot.push({ sea: s.pid, cell });
    if (hot.length) {
      out.push(pick(hot));
      continue;
    }
    const { s, open } = pick(all);
    // every other cell finds every ship
    const even = open.filter((c) => ((c % size) + Math.floor(c / size)) % 2 === 0);
    out.push({ sea: s.pid, cell: pick(skill && even.length ? even : open) });
  }
  return out;
}

/** Next to a hit, and in line with it if it already shows how the ship lies. */
function burnsNextTo(sea: SeaView, cell: number, size: number): boolean {
  const hit = new Set(sea.hits);
  const [x, y] = [cell % size, Math.floor(cell / size)];
  const at = (dx: number, dy: number) => {
    const [a, b] = [x + dx, y + dy];
    return a >= 0 && b >= 0 && a < size && b < size && hit.has(b * size + a);
  };
  // a ship is never right next to another one, also not over a corner
  if (at(1, 1) || at(1, -1) || at(-1, 1) || at(-1, -1)) return false;
  return at(1, 0) || at(-1, 0) || at(0, 1) || at(0, -1);
}

// ------------------------------------------------------------------ a volley

/** One shot of a volley, in the order they land. */
export interface Shot extends Aim {
  by: string;
  hit: boolean;
  /** somebody else hit this cell in the same volley already */
  again?: boolean;
  /** … and that was its last cell */
  sunk?: Ship;
}

export interface Volley {
  /** server time it starts */
  at: number;
  shots: Shot[];
}

/** ms from the bang to the impact */
export const FLIGHT_MS = 1400;
/** ms a sinking ship is shown for */
export const SINK_MS = 4400;
const LEAD_MS = 500;
const AFTER_MS = 1100;

export interface Schedule {
  /** per shot, ms after the start of the volley */
  shots: { fire: number; land: number }[];
  /** the ships that sink, one after the other: index of the shot, and when */
  sinks: { shot: number; at: number }[];
  end: number;
}

/** When what happens in a volley: the server waits so long, and the screens show it. */
export function schedule(shots: readonly Shot[]): Schedule {
  const gap = shots.length > 12 ? 150 : 260;
  const times = shots.map((_, i) => {
    const fire = LEAD_MS + i * gap;
    return { fire, land: fire + FLIGHT_MS };
  });
  let t = (times.at(-1)?.land ?? 0) + AFTER_MS;
  const sinks: Schedule['sinks'] = [];
  shots.forEach((s, shot) => {
    if (!s.sunk) return;
    sinks.push({ shot, at: t });
    t += SINK_MS;
  });
  return { shots: times, sinks, end: t };
}

// ------------------------------------------------------------------ contract

export interface ShipsSettings {
  /** one after the other, everybody at once, or by the number of players */
  mode: 'auto' | 'turns' | 'salvo';
  sea: 'auto' | SeaName;
  /** shots per player and salvo */
  shots: number;
  /** seconds to aim */
  aimTime: number;
  /** who lost the fleet goes on shooting from the lifeboat */
  ghosts: boolean;
}

export type ShipsPhase = 'aim' | 'fire' | 'end';

/** The battle as everybody sees it. */
export interface Battle {
  phase: ShipsPhase;
  round: number;
  size: number;
  /** all seas in seating order – while a volley flies: as they were before it */
  seas: SeaView[];
  points: Record<string, number>;
  /** whose turn it is; null: everybody shoots at once */
  turn: string | null;
  /** aim: until then */
  endsAt: number;
  /** aim: who has fired already */
  fired: string[];
  /** fire: what flies */
  volley: Volley | null;
  /** end: the last fleet afloat (null: nobody), and the ships that were never found */
  winner: string | null;
  found: { pid: string; ships: Ship[] }[];
}

export type ShipsHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      salvo: boolean;
      shots: number;
      fleet: number[];
      ghosts: boolean;
    }
  | {
      screen: 'place';
      key: string;
      endsAt: number;
      size: number;
      fleet: number[];
      order: string[];
      ready: string[];
    }
  | ({ screen: 'battle'; key: string } & Battle);

export type ShipsPlayerView =
  | { screen: 'intro'; key: string; salvo: boolean; shots: number }
  | {
      screen: 'place';
      key: string;
      endsAt: number;
      size: number;
      ships: Ship[];
      ready: boolean;
      /** how many of all are ready */
      done: number;
      players: number;
    }
  | ({
      screen: 'battle';
      key: string;
      me: string;
      /** the own fleet */
      ships: Ship[];
      /** so many shots I may fire now (0: wait) */
      shots: number;
    } & Battle);

export type ShipsMsg = { a: 'fleet'; ships: Ship[]; ready: boolean } | { a: 'fire'; aims: Aim[] };

export type ShipsTypes = {
  host: ShipsHostView;
  player: ShipsPlayerView;
  hostEvent: never;
  playerEvent: { e: 'error'; error: string };
  playerMsg: ShipsMsg;
};
