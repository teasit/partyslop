/**
 * Vollgas – the points of a team race.
 *
 * - Every place is worth one point more than the next: with n karts n, n − 1 … 1. So a team with the
 *   1st and the 4th has as many as one with the 2nd and the 3rd: no single winner carries a team, and
 *   the last place counts as much as the first.
 * - The team with the best average time gets one point more. That decides such a draw: it matters by
 *   how much the first was ahead and the last behind.
 * - Teams of different sizes: a team's average place points × the size of the biggest team.
 */
import type { TeamRef } from '../../protocol.ts';

export interface RaceTeam extends TeamRef {
  /** the ones in this race */
  members: string[];
}

export interface TeamResult extends RaceTeam {
  /** points for the places */
  places: number;
  /** the average time (ms; whoever isn't home: extrapolated), null: nobody got anywhere */
  time: number | null;
  /** 1 for the fastest team */
  bonus: number;
  pts: number;
  /** with the races before */
  total: number;
}

/** One kart: its place and its time (ms, or how long it would have taken; null: unknown). */
export interface Finisher {
  pid: string;
  place: number;
  time: number | null;
}

/** The points of place 1 … n in a team race. */
export const teamPlacePts = (place: number, n: number) => n - place + 1;

/** The teams of a race, best first (`total` still without the races before). */
export function teamRace(karts: Finisher[], teams: RaceTeam[]): TeamResult[] {
  const by = new Map(karts.map((k) => [k.pid, k]));
  const big = Math.max(1, ...teams.map((t) => t.members.length));
  const out = teams.map((t): TeamResult => {
    const mine = t.members.flatMap((pid) => by.get(pid) ?? []);
    const sum = mine.reduce((a, k) => a + teamPlacePts(k.place, karts.length), 0);
    const times = mine.flatMap((k) => k.time ?? []);
    const places = mine.length ? Math.round((sum / mine.length) * big) : 0;
    return {
      ...t,
      places,
      time:
        mine.length && times.length === mine.length
          ? times.reduce((a, x) => a + x, 0) / times.length
          : null,
      bonus: 0,
      pts: places,
      total: places,
    };
  });
  const [first, second] = out.filter((t) => t.time !== null).sort((a, b) => a.time! - b.time!);
  // (a dead heat to the millisecond: nobody gets it)
  if (out.length > 1 && first && first.time !== second?.time) {
    first.bonus = 1;
    first.pts++;
    first.total++;
  }
  return out.sort((a, b) => b.pts - a.pts || (a.time ?? Infinity) - (b.time ?? Infinity));
}

/** The grid of a team race: the teams take turns, everybody in the order of `pids`. */
export function mixGrid(pids: string[], teams: { members: string[] }[]): string[] {
  const rows = teams.map((t) => pids.filter((p) => t.members.includes(p)));
  const rest = pids.filter((p) => !teams.some((t) => t.members.includes(p)));
  const out: string[] = [];
  for (let i = 0; out.length < pids.length - rest.length; i++) {
    // every other row the other way round: no team always has the better side
    const order = i % 2 ? [...rows].reverse() : rows;
    for (const r of order) if (r[i]) out.push(r[i]);
  }
  return [...out, ...rest];
}
