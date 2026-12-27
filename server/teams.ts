/**
 * Color teams for team games (a game module opts in with `teams: { min, max }`).
 * Assignments live in the room and survive between games; unassigned players are balanced in
 * when a game starts.
 */
import { shuffled } from '../shared/kit/loot.ts';
import type { TeamRule } from '../shared/protocol.ts';

export const TEAM_COLORS = ['#ff4057', '#4a8cff', '#6fdc4a', '#ffd23f'];
export const MAX_TEAMS = TEAM_COLORS.length;

/** How few and how many teams `players` can play a game in: enough that none is over `maxPerTeam`. */
export function teamRange(
  rule: TeamRule | undefined,
  players: number,
): { min: number; max: number } {
  const max = Math.min(MAX_TEAMS, rule?.max || MAX_TEAMS);
  const need = rule?.maxPerTeam ? Math.ceil(players / rule.maxPerTeam) : 0;
  return { min: Math.min(max, Math.max(rule?.min || 2, need)), max };
}

/** Gives everybody without a team in [0, count) the smallest one; nobody else changes teams. */
export function fillTeams(
  pids: string[],
  current: Map<string, number>,
  count: number,
): { of: Map<string, number>; sizes: number[] } {
  const of = new Map<string, number>();
  const sizes: number[] = Array(count).fill(0);
  for (const pid of pids) {
    const t = current.get(pid);
    if (t !== undefined && Number.isInteger(t) && t >= 0 && t < count) {
      of.set(pid, t);
      sizes[t]++;
    }
  }
  for (const pid of pids) {
    if (of.has(pid)) continue;
    const t = sizes.indexOf(Math.min(...sizes));
    of.set(pid, t);
    sizes[t]++;
  }
  return { of, sizes };
}

/**
 * Makes sure every player has a team in [0, count) and no team is empty (as long as there are
 * enough players). Keeps existing choices where possible. Returns a new Map pid -> team.
 */
export function balanceTeams(
  pids: string[],
  current: Map<string, number>,
  count: number,
): Map<string, number> {
  const n = Math.max(1, Math.min(count, pids.length));
  const { of, sizes } = fillTeams(pids, current, n);
  // nobody may be alone in a crowd: move players from the biggest team until sizes differ by ≤ 1
  for (;;) {
    const max = Math.max(...sizes);
    const min = Math.min(...sizes);
    if (max - min <= 1) break;
    const from = sizes.indexOf(max);
    const to = sizes.indexOf(min);
    const pid = [...of].reverse().find(([, t]) => t === from)![0];
    of.set(pid, to);
    sizes[from]--;
    sizes[to]++;
  }
  return of;
}

/** Random teams of (almost) equal size. */
export function shuffleTeams(
  pids: string[],
  count: number,
  rnd = Math.random,
): Map<string, number> {
  return new Map(shuffled(pids, rnd).map((pid, i) => [pid, i % Math.max(1, count)]));
}
