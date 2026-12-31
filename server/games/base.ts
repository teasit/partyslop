import type { GameCtx, GameInstance, HostMsg, Settings } from '../types.ts';
import type { Standing } from '../../shared/games/common.ts';
import type { RealtimeLoop } from '../kit/loop.ts';

export type { Standing };

/** a real-time game counts down this long before it goes on after a pause */
export const RESUME_LEAD_MS = 3000;

/** The views of `sendStandings` (a game's own view types contain them). */
interface StandingsTypes {
  host: { screen: 'scores'; key: string; standings: Standing[]; last: boolean };
  player: { screen: 'scores'; key: string; players: number } & Partial<Standing>;
  audience: { screen: 'wait'; key: string };
}

/**
 * Small base class for round based games: one pending step at a time (`after`), which the host
 * can skip with "Weiter" (`skip`), "go on when everybody is done" (`waitFor`), plus score keeping
 * with tie-aware standings.
 */
export class RoundGame<G = {}, S = Settings> implements GameInstance<G> {
  ctx: GameCtx<G>;
  /** the normalized settings */
  s: S;
  /** pid → points */
  scores = new Map<string, number>();
  cancel: (() => void) | null = null;
  pending: (() => void) | null = null;
  phase: string = 'init';
  /** the simulation of a real-time game (while it runs, a pause ends with a countdown) */
  loop: RealtimeLoop | null = null;
  #gate: {
    phase: string;
    done: (pid: string) => boolean;
    ms: number;
    then: () => void;
    who?: () => Iterable<string>;
  } | null = null;

  constructor(ctx: GameCtx<G>, settings: S) {
    this.ctx = ctx;
    this.s = settings;
  }

  start() {}

  /** Runs `fn` after `ms` (replaces the pending step). */
  after(ms: number, fn: () => void) {
    this.cancel?.();
    this.pending = fn;
    this.cancel = this.ctx.timer(ms, () => {
      this.pending = null;
      this.cancel = null;
      fn();
    });
  }

  /**
   * Goes on (`then` after `ms`) as soon as every online player is `done` – checked after each game
   * message and when somebody drops out (the room calls `settle`), once, while this phase lasts.
   * Nobody online: it waits (for the phase's own timer, or for them to come back). `who`: not all
   * players but these (e.g. the voters of a duel). Call it when the phase starts.
   *
   *   this.phase = 'write';
   *   this.after(this.s.writeTime * 1000, () => this.vote());   // the deadline
   *   this.waitFor((p) => this.lies.has(p), 800, () => this.vote());
   */
  waitFor(
    done: (pid: string) => boolean,
    ms: number,
    then: () => void,
    who?: () => Iterable<string>,
  ) {
    this.#gate = { phase: this.phase, done, ms, then, who };
  }

  settle() {
    const g = this.#gate;
    if (!g) return;
    if (g.phase !== this.phase) {
      this.#gate = null;
      return;
    }
    const online = g.who ? [...g.who()].filter((p) => this.ctx.isOnline(p)) : null;
    if (online ? online.length > 0 && online.every(g.done) : this.ctx.everyOnline(g.done)) {
      this.#gate = null;
      this.after(g.ms, g.then);
    }
  }

  /** Runs the pending step now (host pressed "Weiter"). */
  skip() {
    if (!this.pending) return;
    const fn = this.pending;
    this.cancel?.();
    this.pending = null;
    this.cancel = null;
    fn();
  }

  stopTimer() {
    this.cancel?.();
    this.cancel = null;
    this.pending = null;
  }

  addScore(pid: string, n: number) {
    this.scores.set(pid, (this.scores.get(pid) || 0) + n);
  }

  initScores() {
    for (const pid of this.ctx.participants()) if (!this.scores.has(pid)) this.scores.set(pid, 0);
  }

  standings(): Standing[] {
    return rankScores([...this.scores].map(([pid, score]) => ({ pid, score })));
  }

  /**
   * The standings between two rounds: on the TV, the own place on the phones (`Scores` /
   * `PlayerScores` of /js/ui/scores.js), the audience waits. `deltas`: the points of this round.
   */
  sendStandings(key: string, last: boolean, deltas?: Record<string, number>): Standing[] {
    this.phase = 'scores';
    const standings = this.standings().map((r) =>
      deltas ? { ...r, delta: deltas[r.pid] || 0 } : r,
    );
    const by = new Map(standings.map((r) => [r.pid, r]));
    const ctx = this.ctx as unknown as GameCtx<StandingsTypes>;
    ctx.host({ screen: 'scores', key, standings, last });
    ctx.allPlayers((pid) => ({ screen: 'scores', key, ...by.get(pid), players: standings.length }));
    ctx.audience({ screen: 'wait', key });
    return standings;
  }

  /**
   * The game is over: the winner alone at the top (of three people or more) gets `achievement`. Saves and
   * hands the scores to the podium.
   */
  finishRanked(achievement: string) {
    this.phase = 'done';
    const standings = this.standings();
    const winners = standings.filter((r) => r.rank === 1 && r.score > 0);
    if (winners.length === 1 && this.rivals(winners[0].pid) >= 2)
      this.ctx.unlock(winners[0].pid, achievement);
    this.ctx.save();
    this.ctx.finish(standings.map((r) => ({ id: r.pid, score: r.score })));
  }

  /** How many people play against `pid` (in team play: all but the team's own). */
  rivals(pid: string): number {
    const { ctx } = this;
    const all = ctx.participants().reduce((n, p) => n + ctx.people(p).length, 0);
    return all - ctx.people(pid).length;
  }

  /** A player's name for the AI moderator. */
  pname(pid: string | null | undefined): string {
    return (pid && this.ctx.profile(pid)?.name) || '?';
  }

  /** The AI moderator may say something about the standings between rounds (rarely – they are on the TV). */
  modStandings(round: number, rounds: number, deltas?: Record<string, number>) {
    const st = this.standings();
    if (st.length < 2 || round >= rounds) return;
    const phase = this.phase;
    this.ctx.moderate({
      kind: 'standings',
      what: `Zwischenstand nach Runde ${round} von ${rounds}. Nur kurz: eine Auffälligkeit (Führung, Aufholjagd, Schlusslicht).`,
      facts: {
        stand: st.map((r) => ({
          platz: r.rank,
          name: this.pname(r.pid),
          punkte: r.score,
          dieseRunde: deltas?.[r.pid],
        })),
      },
      weight: 0.3,
      stale: () => this.phase !== phase,
    });
  }

  onHost(msg: HostMsg<G>) {
    if ((msg as { a?: unknown }).a === 'next') this.skip();
  }

  onReconnect(_pid: string) {}

  resumeLead(): number {
    return this.loop?.running ? RESUME_LEAD_MS : 0;
  }

  /** The names every game with a simulation uses for them. */
  whileHeld({ a }: { a?: unknown }): 'now' | 'later' | null {
    if (a === 'view' || a === 'radar' || a === 'watch') return 'now';
    return a === 'pad' || a === 'in' ? 'later' : null;
  }

  /**
   * After a pause: nobody holds a stick or a button any more (the phones built their pads again). A
   * game with a simulation adds its full views – the last ones may be from the start of the round.
   */
  onResume() {
    const game: GameInstance<G> = this;
    if (this.loop?.running) for (const pid of this.ctx.participants()) game.onLeave?.(pid);
  }

  dispose() {
    this.cancel?.();
  }
}

/** [{ pid, score }] → sorted best first with shared ranks for ties. */
export function rankScores<T extends { score: number }>(arr: T[]): (T & { rank: number })[] {
  const out = [...arr].sort((a, b) => b.score - a.score) as (T & { rank: number })[];
  let last: number | null = null;
  let rank = 0;
  out.forEach((r, i) => {
    if (r.score !== last) rank = i + 1;
    r.rank = rank;
    last = r.score;
  });
  return out;
}
