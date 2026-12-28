/**
 * The Slop-Party: several games in a row, only the place in each counts, at the end there is a
 * winner. This file has the rules – which game comes next, how many bots it needs, who gets how
 * many points – and knows nothing about sockets or screens (Room runs the party with it).
 */
import { MAX_BOTS } from '../shared/protocol.ts';
import type { PartyStanding, PartyTeamStanding, PartyUnfit, TeamRule } from '../shared/protocol.ts';
import { teamRange } from './teams.ts';

/** Points for the places 1, 2 and 3; everybody else gets none. */
export const PARTY_POINTS = [3, 2, 1];
/** Fewer than this play no game: a person alone gets a bot. */
const MIN_AT_TABLE = 2;
/** Extra gold at the end of a party for the places 1, 2 and 3 … */
export const PARTY_GOLD = [100, 50, 25];
/** … and for each member of the winning team (who has a place, too, gets the higher amount). */
export const PARTY_TEAM_GOLD = 50;

// ------------------------------------------------------------ which games fit

/** What the party has to know about a game. */
export interface PartyGame {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  teams?: TeamRule;
  /** no content in the server's language */
  untranslated: boolean;
  /** its settings make it a game for one person (GameDef.solo) */
  solo: boolean;
  /** it needs motion sensors */
  motion: boolean;
}

/** Who is there. */
export interface PartyCrowd {
  people: number;
  /** everybody has a phone with working motion sensors */
  motion: boolean;
  /** the party's teams: how many people are in each (null: a party without teams) */
  teams: number[] | null;
  /** how many teams a team game has in a party without teams (the lobby's choice) */
  teamCount: number;
}

/** The bots a game needs, `perTeam` in a party with teams. */
export interface PartyBots {
  bots: number;
  perTeam: number[] | null;
}

/**
 * The bots that fill up a game played in teams (`team`) or everybody against everybody – or why
 * it can't be played. The party's teams stay as they are: bots join the smaller ones until no
 * team is more than one person short.
 */
export function botsFor(
  game: PartyGame,
  crowd: PartyCrowd,
  team: boolean,
): PartyBots | { unfit: PartyUnfit } {
  const { people } = crowd;
  if (people > game.maxPlayers) return { unfit: 'tooMany' };
  let need = Math.max(game.minPlayers, MIN_AT_TABLE);
  if (!team || !crowd.teams) {
    if (team) {
      const { min, max } = teamRange(game.teams, people);
      const count = Math.max(min, Math.min(max, crowd.teamCount));
      need = Math.max(need, count * (game.teams?.minPerTeam ?? 1));
    }
    const bots = Math.max(0, need - people);
    return bots > MAX_BOTS || people + bots > game.maxPlayers
      ? { unfit: 'tooMany' }
      : { bots, perTeam: null };
  }
  const rule = game.teams ?? {};
  const count = crowd.teams.length;
  if (count < (rule.min ?? 2) || count > teamRange(rule, 0).max) return { unfit: 'teams' };
  const floor = Math.max(rule.minPerTeam ?? 1, Math.max(...crowd.teams) - 1);
  const sizes = crowd.teams.map((n) => Math.max(n, floor));
  const total = () => sizes.reduce((a, n) => a + n, 0);
  while (total() < need) sizes[sizes.indexOf(Math.min(...sizes))]++;
  const bots = total() - people;
  if (bots > MAX_BOTS || total() > game.maxPlayers) return { unfit: 'teams' };
  if (rule.maxPerTeam && Math.max(...sizes) > rule.maxPerTeam) return { unfit: 'teams' };
  return { bots, perTeam: sizes.map((n, i) => n - crowd.teams![i]) };
}

/** A game that can be drawn: in teams, everybody against everybody, or both. */
export interface PartyCandidate {
  id: string;
  team: PartyBots | null;
  single: PartyBots | null;
}

/**
 * How a game can be played by who is there – or why it can't. `asTeams`: in a party without teams,
 * whether the game is played in teams (there the lobby decides, not the draw).
 */
export function partyFit(
  game: PartyGame,
  crowd: PartyCrowd,
  asTeams: boolean,
): PartyCandidate | { unfit: PartyUnfit } {
  if (game.untranslated) return { unfit: 'untranslated' };
  if (game.solo) return { unfit: 'solo' };
  if (game.motion && !crowd.motion) return { unfit: 'motion' };
  const inTeams = crowd.teams ? !!game.teams : asTeams;
  const inSingles = crowd.teams ? !game.teams || !!game.teams.optional : !asTeams;
  const team = inTeams ? botsFor(game, crowd, true) : null;
  const single = inSingles ? botsFor(game, crowd, false) : null;
  const ok = (x: typeof team) => (x && !('unfit' in x) ? x : null);
  if (ok(team) || ok(single)) return { id: game.id, team: ok(team), single: ok(single) };
  const no = team ?? single;
  return no && 'unfit' in no ? no : { unfit: 'teams' };
}

// ------------------------------------------------------------ points

/** The final places of a game. */
export interface PartyResult {
  /** best first or not – only `rank` counts (1 = best, ties share one) */
  ranking: { id: string; rank: number }[];
  isBot: (pid: string) => boolean;
  /** the game was played in teams: who was in which, and the teams' scores (none: nobody won) */
  teams: { of: (pid: string) => number | null; scores: { id: number; score: number }[] } | null;
}

/** Points by place among those listed; a tie between everybody is nobody's win. */
function pointsByPlace<T>(
  list: { id: T; rank: number }[],
): Map<T, { points: number; won: boolean }> {
  const allTied = list.length > 1 && list.every((r) => r.rank === list[0].rank);
  return new Map(
    list.map((r) => {
      const place = 1 + list.filter((x) => x.rank < r.rank).length;
      const points = allTied ? 0 : (PARTY_POINTS[place - 1] ?? 0);
      return [r.id, { points, won: !allTied && place === 1 }];
    }),
  );
}

interface Account {
  points: number;
  wins: number;
  last: number;
}

/** Best first, with places: points, then rounds won; still equal: they share the place. */
function placed<T extends Account>(list: T[]): (T & { rank: number })[] {
  const beats = (a: T, b: T) => b.points - a.points || b.wins - a.wins;
  return [...list]
    .sort(beats)
    .map((x) => ({ ...x, rank: 1 + list.filter((y) => beats(y, x) < 0).length }));
}

// ------------------------------------------------------------ the party

export interface PartyDraw extends PartyBots {
  gameId: string;
  team: boolean;
}

/** Who won a party that was played to its end. */
export interface PartyHonours {
  /** first in the players' table (several: they share it; none: a tie between everybody) */
  winners: string[];
  /** the winning team (null: a party without teams, or a tie at the top) */
  team: number | null;
  /** extra gold by player id */
  gold: Map<string, number>;
}

export class Party {
  rounds: number;
  /** the party's teams (0: none) */
  teams: number;
  /** finished rounds */
  done = 0;
  /** the game of this round; null: none of the pool fits */
  next: PartyDraw | null = null;
  /** pid → points of their own */
  accounts = new Map<string, Account>();
  /** points of the party's teams */
  teamAccounts: Account[];
  /** games drawn since the pool was last through */
  private used = new Set<string>();
  /** rounds played in teams and everybody against everybody (they take turns) */
  private played = { team: 0, single: 0 };
  private rnd: () => number;

  constructor(rounds: number, teams: number, rnd: () => number = Math.random) {
    this.rounds = rounds;
    this.teams = teams;
    this.rnd = rnd;
    this.teamAccounts = Array.from({ length: teams }, () => ({ points: 0, wins: 0, last: 0 }));
  }

  get over(): boolean {
    return this.done >= this.rounds;
  }

  /** Somebody plays along from now on (nothing happens if they already do). */
  join(pid: string) {
    if (!this.accounts.has(pid)) this.accounts.set(pid, { points: 0, wins: 0, last: 0 });
  }

  /**
   * Draws the game of this round: by chance, no game twice before the others had their turn. In a
   * party with teams, team games and the others take turns as long as the pool has both; a game
   * that can be played either way is a team game then.
   */
  draw(candidates: PartyCandidate[]): PartyDraw | null {
    this.next = null;
    if (this.over) return null;
    let list = candidates;
    if (this.teams) {
      const team = this.played.team <= this.played.single;
      const same = list.filter((c) => !!c.team === team);
      if (same.length) list = same;
    }
    if (!list.length) return null;
    let fresh = list.filter((c) => !this.used.has(c.id));
    if (!fresh.length) {
      // all had their turn: from the start, but not the last one right again
      const last = [...this.used].at(-1);
      for (const c of list) this.used.delete(c.id);
      fresh = list.length > 1 ? list.filter((c) => c.id !== last) : list;
    }
    const pick = fresh[Math.floor(this.rnd() * fresh.length)];
    // (last in the set: the most recent one)
    this.used.add(pick.id);
    this.next = { gameId: pick.id, team: !!pick.team, ...(pick.team ?? pick.single)! };
    return this.next;
  }

  /**
   * A game of the party was played to its end. Bots only fill up: the places are counted among
   * the people, and a team without a person in the game gets nothing. In a party with teams a team
   * game counts for the teams only, any other game for the players themselves only.
   */
  score({ ranking, isBot, teams }: PartyResult) {
    for (const a of [...this.accounts.values(), ...this.teamAccounts]) a.last = 0;
    const people = ranking.filter((r) => !isBot(r.id));
    for (const r of people) this.join(r.id);
    const book = (a: Account | undefined, p: { points: number; won: boolean } | undefined) => {
      if (!a || !p) return;
      a.last = p.points;
      a.points += p.points;
      if (p.won) a.wins++;
    };
    if (teams) {
      const manned = new Set(people.map((r) => teams.of(r.id)));
      // higher scores are better: as ranks (one team alone has nobody to win against)
      const list =
        teams.scores.length > 1
          ? teams.scores.map((t) => ({ id: t.id, rank: -t.score })).filter((t) => manned.has(t.id))
          : [];
      const tied = teams.scores.every((t) => t.score === teams.scores[0].score);
      const points = pointsByPlace(tied ? [] : list);
      if (this.teams) this.teamAccounts.forEach((a, id) => book(a, points.get(id)));
      else
        for (const r of people) {
          const team = teams.of(r.id);
          if (team !== null) book(this.accounts.get(r.id), points.get(team));
        }
    } else {
      const tied = ranking.length > 1 && ranking.every((r) => r.rank === ranking[0].rank);
      const points = pointsByPlace(tied ? [] : people);
      for (const r of people) book(this.accounts.get(r.id), points.get(r.id));
    }
    this.played[teams ? 'team' : 'single']++;
    this.done++;
  }

  /**
   * The honours after the last round; null before it, and for somebody who was alone. `teamOf`: the
   * party's teams.
   */
  honours(teamOf: (pid: string) => number | null): PartyHonours | null {
    if (!this.over || this.accounts.size < 2) return null;
    const table = this.standings();
    const tied = table.every((s) => s.rank === 1);
    // (a place without a point is no place on the podium)
    const placed = tied ? [] : table.filter((s) => s.points > 0);
    const gold = new Map<string, number>();
    for (const s of placed) if (PARTY_GOLD[s.rank - 1]) gold.set(s.id, PARTY_GOLD[s.rank - 1]);
    const best = (this.teamStandings() ?? []).filter((s) => s.rank === 1);
    const team = best.length === 1 ? best[0].id : null;
    if (team !== null)
      for (const { id } of table)
        if (teamOf(id) === team) gold.set(id, Math.max(PARTY_TEAM_GOLD, gold.get(id) ?? 0));
    return { winners: placed.filter((s) => s.rank === 1).map((s) => s.id), team, gold };
  }

  /** The players' table, best first. */
  standings(): PartyStanding[] {
    return placed([...this.accounts].map(([id, a]) => ({ id, ...a })));
  }

  /** The teams' table, best first; null in a party without teams. */
  teamStandings(): PartyTeamStanding[] | null {
    return this.teams ? placed(this.teamAccounts.map((a, id) => ({ id, ...a }))) : null;
  }
}
