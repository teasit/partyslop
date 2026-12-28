import { RoundGame } from '../base.ts';
import type { GameDef } from '../../types.ts';
import type { Team } from '../../../shared/protocol.ts';
import { ShuffleBag } from '../../../shared/kit/loot.ts';
import { FOODS, type Food, type FoodKind } from '../../../shared/games/halbe-foods.ts';
import {
  BOARD,
  MAX_PLAYERS,
  PERFECT,
  PER_CREW,
  POINTS,
  START,
  cutFood,
  moveEnds,
  offBy,
  pointsOf,
  shownAt,
  type Crew as CrewInfo,
  type CrewRow,
  type CutRow,
  type EndMove,
  type Ends,
  type HalbeSettings,
  type HalbeTypes,
  type MyKnife,
} from '../../../shared/games/halbe.ts';
import { halbeBot } from './bot.ts';

const INTRO_MS = 14_000;
/** the last one locked in: a breath before the knives come down */
const LOCKED_MS = 700;
/** how long the result stays once every cut was shown */
const LOOK_MS = 5_500;
/** achievements: a steady hand – so many cuts in a row at most this far off (percent) */
const STEADY = 3;
const STEADY_OFF = 1;
/** … and a piece so small that it is an insult (percent) */
const CRUMB = 5;

interface Crew {
  /** null: a player alone */
  team: Team | null;
  color: string;
  members: string[];
  score: number;
  ends: Ends;
  /** who holds which end; one player holds both */
  held: [string | null, string | null];
  locked: [boolean, boolean];
  /** good cuts in a row */
  steady: number;
}

/** The moves of a message, as far as they make sense: at most one per end, on the board. */
export function cleanMoves(raw: unknown): EndMove[] {
  if (!Array.isArray(raw)) return [];
  const out: EndMove[] = [];
  for (const m of raw.slice(0, 2)) {
    if (!Array.isArray(m)) continue;
    const [i, x, y] = m;
    if ((i !== 0 && i !== 1) || out.some((o) => o[0] === i)) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const on = (v: number) => Math.max(0, Math.min(BOARD, v));
    out.push([i, on(x), on(y)]);
  }
  return out;
}

/**
 * "Halbe-Halbe": everybody gets the same piece of food and one straight cut through two points.
 * A player alone sets both, a pair one each. Whoever is nearest to 50 : 50 wins the round.
 */
class Halbe extends RoundGame<HalbeTypes, HalbeSettings> {
  crews: Crew[];
  round = 0;
  bag = new ShuffleBag<FoodKind>(FOODS, Math.random);
  food: Food = { kind: 'steak', seed: 1 };
  endsAt = 0;
  /** achievements of this round, told once its cuts were shown */
  news: [pid: string, id: string][] = [];

  constructor(ctx: Halbe['ctx'], s: HalbeSettings) {
    super(ctx, s);
    const teams = ctx.teams();
    const crew = (members: string[], team: Team | null): Crew => ({
      team,
      color: team?.color ?? ctx.profile(members[0])?.color ?? '#3ee0d0',
      members,
      score: 0,
      ends: START,
      held: [null, null],
      locked: [false, false],
      steady: 0,
    });
    this.crews = teams.length
      ? teams.map((t) => crew(t.members, t))
      : ctx.participants().map((pid) => crew([pid], null));
  }

  // -------------------------------------------------------------------- rounds

  override start() {
    this.phase = 'intro';
    const { rounds, cutTime } = this.s;
    const sizes = this.crews.map((c) => c.members.length);
    const view = {
      screen: 'intro' as const,
      key: 'intro',
      rounds,
      cutTime,
      pairs: sizes.some((n) => n > 1),
      singles: sizes.includes(1),
      alone: sizes.length === 1,
    };
    this.ctx.host({ ...view, endsAt: Date.now() + INTRO_MS });
    this.ctx.allPlayers(() => view);
    this.ctx.audience(view);
    this.after(INTRO_MS, () => this.nextRound());
  }

  nextRound() {
    this.tellNews();
    this.round++;
    this.phase = 'aim';
    this.food = { kind: this.bag.next(), seed: 1 + Math.floor(Math.random() * 1e9) };
    for (const c of this.crews) {
      c.ends = START;
      c.locked = [false, false];
      c.held = this.hands(c);
    }
    const ms = this.s.cutTime * 1000;
    this.endsAt = Date.now() + ms;
    this.broadcast();
    this.after(ms + this.ctx.grace(), () => this.cut());
    this.waitFor(
      (pid) => this.isDone(pid),
      LOCKED_MS,
      () => this.cut(),
    );
  }

  /** Who holds which end: a pair one each (they swap every round), alone both. */
  hands(c: Crew): Crew['held'] {
    const here = c.members.filter((p) => this.ctx.isOnline(p)).slice(0, PER_CREW);
    if (!here.length) return [null, null];
    const [a, b = a] = here;
    return this.round % 2 ? [a, b] : [b, a];
  }

  crewOf(pid: string): Crew | undefined {
    return this.crews.find((c) => c.members.includes(pid));
  }

  /** Everything the player holds is locked in (or they hold nothing). */
  isDone(pid: string): boolean {
    const c = this.crewOf(pid);
    return !c || c.held.every((p, i) => p !== pid || c.locked[i]);
  }

  // --------------------------------------------------------------------- input

  onPlayer(pid: string, msg: HalbeTypes['playerMsg']) {
    if (!msg || (msg.a !== 'aim' && msg.a !== 'lock')) return;
    if (this.phase !== 'aim' || msg.round !== this.round) return;
    if (this.ctx.actedAt(pid) > this.endsAt) return;
    const c = this.crewOf(pid);
    if (!c) return;
    const open = (i: number) => c.held[i] === pid && !c.locked[i];
    const moves = cleanMoves(msg.moves).filter(([i]) => open(i));
    if (moves.length) {
      c.ends = moveEnds(c.ends, moves);
      const partner = c.members.filter((p) => p !== pid);
      if (partner.length)
        this.ctx.playerEvent(partner, {
          e: 'ends',
          moves: moves.map(([i]) => [i, c.ends[i].x, c.ends[i].y]),
        });
    }
    if (msg.a !== 'lock' || !(open(0) || open(1))) return;
    c.locked = [c.locked[0] || open(0), c.locked[1] || open(1)];
    this.broadcast();
    this.ctx.hostEvent({ e: 'locked', pid });
  }

  /** Somebody is gone for good: their partner takes over the end they still held. */
  onLeave(pid: string) {
    if (this.phase !== 'aim') return;
    const c = this.crewOf(pid);
    const heir = c?.members.find((p) => p !== pid && this.ctx.isOnline(p)) ?? null;
    if (!c?.held.includes(pid)) return;
    c.held = [0, 1].map((i) => (c.held[i] === pid && !c.locked[i] ? heir : c.held[i])) as [
      string | null,
      string | null,
    ];
    this.broadcast();
  }

  // --------------------------------------------------------------------- views

  info(c: Crew): CrewInfo {
    return { name: c.team?.name ?? null, color: c.color, members: c.members, score: c.score };
  }

  broadcast() {
    const crews = this.crews.map((c): CrewRow => ({
      ...this.info(c),
      done: c.members.filter((p) => c.held.includes(p) && this.isDone(p)),
    }));
    const view = {
      screen: 'aim' as const,
      key: `r${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      food: this.food,
      endsAt: this.endsAt,
      crews,
    };
    const knife = (pid: string): MyKnife | null => {
      const crew = this.crews.findIndex((c) => c.members.includes(pid));
      if (crew < 0) return null;
      const { ends, held, locked } = this.crews[crew];
      return { crew, ends, held, mine: [0, 1].filter((i) => held[i] === pid), locked };
    };
    this.ctx.host(view);
    this.ctx.allPlayers((pid) => ({ ...view, my: knife(pid) }));
    this.ctx.audience({ ...view, my: null });
  }

  // ------------------------------------------------------------------- the cut

  /** All knives come down: measured, compared and shown, the best one last. */
  cut() {
    if (this.phase !== 'aim') return;
    this.phase = 'result';
    const cuts = this.crews.map((c) => {
      const percent = cutFood(this.food, c.ends);
      return percent > 0 && percent < 100 ? { percent, off: offBy(percent) } : null;
    });
    const nearest = Math.min(...cuts.map((x) => x?.off ?? Infinity));
    const several = this.crews.length > 1;
    // the worst first; those who missed before all others
    const order = this.crews
      .map((_, i) => i)
      .sort((a, b) => (cuts[b]?.off ?? Infinity) - (cuts[a]?.off ?? Infinity) || a - b);
    const record = this.record;
    const rows = this.crews.map((c, i): CutRow => {
      const x = cuts[i];
      const best = several && !!x && x.off === nearest;
      const points = (x ? pointsOf(x.off) : 0) + (best ? POINTS.closest : 0);
      c.score += points;
      this.reward(c, x, best);
      return {
        ...this.info(c),
        ends: c.ends,
        percent: x?.percent ?? null,
        points,
        best,
        turn: order.indexOf(i),
      };
    });
    const last = this.round >= this.s.rounds;
    if (last && record !== null && this.crews[0].score > record) {
      (this.ctx.data().records ??= {})[this.recordKey] = this.crews[0].score;
      this.ctx.save();
    }
    const ms = shownAt(this.crews.length - 1) + LOOK_MS;
    const view = {
      screen: 'result' as const,
      key: `e${this.round}`,
      round: this.round,
      rounds: this.s.rounds,
      food: this.food,
      crews: rows,
      last,
      record,
    };
    this.ctx.host({ ...view, endsAt: Date.now() + ms });
    this.ctx.allPlayers(() => view);
    this.ctx.audience(view);
    this.after(ms, () => (last ? this.finish() : this.nextRound()));
    // a message over the picture would give the result away
    this.ctx.timer(shownAt(this.crews.length - 1) + 600, () => this.tellNews());
    this.comment(rows);
  }

  /** Statistics and achievements of a cut (null: missed). */
  reward(c: Crew, x: { percent: number; off: number } | null, best: boolean) {
    const { ctx } = this;
    const hands = new Set(c.held.filter((p) => p !== null));
    // nobody touched the knife: neither good nor bad
    const tried = c.locked.some(Boolean) || c.ends !== START;
    c.steady = x && x.off <= STEADY_OFF ? c.steady + 1 : 0;
    for (const pid of hands) {
      if (x) ctx.stat(pid, 'cuts');
      if (best) ctx.stat(pid, 'closest');
      if (x && x.off <= PERFECT) this.news.push([pid, 'perfect']);
      if (c.steady === STEADY) this.news.push([pid, 'steady']);
      if (x && Math.min(x.percent, 100 - x.percent) < CRUMB) this.news.push([pid, 'crumb']);
      if (!x && tried) this.news.push([pid, 'air']);
    }
  }

  tellNews() {
    for (const [pid, id] of this.news.splice(0)) this.ctx.unlock(pid, id);
  }

  nameOf(c: CrewInfo): string {
    return c.name ?? c.members.map((p) => this.pname(p)).join(', ');
  }

  comment(rows: CutRow[]) {
    const { round } = this;
    const food = this.ctx.t(`halbe.foods.${this.food.kind}`);
    const pair = (p: number) => [p, 100 - p].map((v) => v.toFixed(1).replace('.', ',')).join(' : ');
    this.ctx.moderate({
      kind: 'cut',
      what: 'Ein Lebensmittel wurde mit einem Schnitt geteilt, möglichst genau 50:50. Kommentiere das Ergebnis ganz kurz und mit Augenzwinkern.',
      facts: {
        essen: food,
        runde: `${round} von ${this.s.rounds}`,
        schnitte: rows.map((r) => ({
          wer: this.nameOf(r),
          verhaeltnis: r.percent === null ? 'daneben geschnitten' : pair(r.percent),
          amNaechsten: r.best || undefined,
        })),
      },
      weight: 0.45,
      stale: () => this.round !== round || this.phase !== 'result',
    });
  }

  // ------------------------------------------------------------------- the end

  get recordKey(): string {
    return `${this.s.rounds}:${this.crews[0].members.length}`;
  }

  /** Without opponents: the best result so far. */
  get record(): number | null {
    return this.crews.length > 1 ? null : this.ctx.data().records?.[this.recordKey] || 0;
  }

  finish() {
    this.tellNews();
    this.phase = 'done';
    const { ctx } = this;
    ctx.save();
    const teams = this.crews.flatMap((c) => (c.team ? [{ id: c.team.id, score: c.score }] : []));
    ctx.finish(
      this.crews.flatMap((c) => c.members.map((id) => ({ id, score: c.score }))),
      // one crew alone has nobody to win against
      teams.length > 1 ? { teams } : {},
    );
  }
}

const halbe: GameDef<HalbeSettings, HalbeTypes> = {
  id: 'halbe',
  bot: halbeBot,
  order: 215,
  beta: true,
  demo: { rounds: 4, cutTime: 10 },
  moderator: {
    talk: 0.5,
    about:
      'Halbe-Halbe: Alle bekommen das gleiche Stück Essen und genau einen geraden Schnitt durch zwei Punkte. Wer am nächsten an 50:50 teilt, gewinnt die Runde. Zu zweit im Team setzt jeder einen der beiden Punkte.',
  },
  icon: '🔪',
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  minutes: 4,
  difficulty: 1,
  // every phone shows its own board
  screen: 'own',
  party: { rounds: 5 },
  audience: true,
  // one team alone: two friends without opponents
  teams: { min: 1, max: MAX_PLAYERS, minPerTeam: 1, maxPerTeam: PER_CREW, optional: true },
  achievements: [
    { id: 'perfect', icon: '🎯' },
    { id: 'steady', icon: '🔪' },
    { id: 'crumb', icon: '🐜', secret: true },
    { id: 'air', icon: '💨', secret: true },
  ],
  stats: ['cuts', 'closest'],

  settingsSchema({ i18n: { t } }) {
    return [
      { key: 'rounds', type: 'number', min: 3, max: 15, step: 1, default: 8 },
      { key: 'cutTime', type: 'number', min: 8, max: 45, step: 1, default: 20, unit: 's' },
      { key: 'how', type: 'info', icon: '🔪', text: t('halbe.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Halbe(ctx, settings);
  },
};
export default halbe;
