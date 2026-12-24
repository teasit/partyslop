/**
 * Waves of opponents. `planWave` buys them with a budget that grows, `WaveDirector` sends them in
 * and says when a wave is beaten, `Pacer` makes the next one harder or easier by how it went.
 *
 *   const rules: WaveRules<'rat' | 'wasp' | 'troll' | 'dragon'> = {
 *     foes: {
 *       rat: { cost: 1 },
 *       wasp: { cost: 2, from: 2 },
 *       troll: { cost: 6, from: 4, weight: 0.5, max: 3 },
 *       dragon: { cost: 30, boss: true },
 *     },
 *     bossEvery: 5,
 *   };
 *   const waves = new WaveDirector(rules, { players: 4, rnd });
 *   // every step:
 *   for (const e of waves.step(now, foes.length)) {
 *     if (e.e === 'spawn') foes.push(makeFoe(e.kind, pickSpawn(gates, players, rnd)));
 *     if (e.e === 'clear') waves.report({ health: 0.8, downs: 1 });   // optional: pacing
 *   }
 */
import { clamp } from './geom.ts';
import { pickWeighted, shuffled } from './loot.ts';

export interface Foe {
  /** what it takes from the budget */
  cost: number;
  /** the first wave it appears in (default 1) */
  from?: number;
  /** how often, compared with the others (default 1) */
  weight?: number;
  /** the most of them in one wave */
  max?: number;
  /** comes alone at the head of a boss wave, never bought */
  boss?: boolean;
}

export interface WaveRules<K extends string> {
  foes: Record<K, Foe>;
  /** the budget of wave n (default: 6 + 4 per wave, 70 % + 30 % per player) */
  budget?: (n: number, players: number) => number;
  /** every how many waves a boss comes (default 5; 0: never) */
  bossEvery?: number;
  /** the share of the budget that is left beside a boss (default 0.6) */
  bossShare?: number;
  /** ms between two of them in wave n (default: 1400, getting faster down to 300) */
  every?: (n: number, players: number) => number;
}

export interface Wave<K> {
  n: number;
  boss: K | null;
  /** who comes when (ms since the start of the wave), in order */
  queue: { kind: K; at: number }[];
}

const defaultBudget = (n: number, players: number) => (6 + 4 * n) * (0.7 + 0.3 * players);
const defaultEvery = (n: number, players: number) =>
  Math.max(300, 1400 - 80 * n) / (0.7 + 0.3 * players);

/** Wave number `n` (from 1). `skill` 1 = normal: the budget is multiplied with it (see `Pacer`). */
export function planWave<K extends string>(
  rules: WaveRules<K>,
  n: number,
  o: { players: number; rnd: () => number; skill?: number },
): Wave<K> {
  const { players, rnd, skill = 1 } = o;
  const kinds = Object.keys(rules.foes) as K[];
  const bosses = kinds.filter((k) => rules.foes[k].boss && (rules.foes[k].from ?? 1) <= n);
  const every = rules.bossEvery ?? 5;
  const boss =
    every > 0 && n % every === 0 && bosses.length ? bosses[(n / every - 1) % bosses.length] : null;
  let left =
    (rules.budget ?? defaultBudget)(n, players) * skill * (boss ? (rules.bossShare ?? 0.6) : 1);
  const count = {} as Record<K, number>;
  const bought: K[] = [];
  const common = kinds.filter((k) => !rules.foes[k].boss && (rules.foes[k].from ?? 1) <= n);
  while (bought.length < 500) {
    const can = common.filter(
      (k) => rules.foes[k].cost <= left && (count[k] ?? 0) < (rules.foes[k].max ?? Infinity),
    );
    if (!can.length) break;
    const k = pickWeighted(
      rnd(),
      can.map((c) => [c, rules.foes[c].weight ?? 1] as const),
    );
    bought.push(k);
    count[k] = (count[k] ?? 0) + 1;
    left -= rules.foes[k].cost;
  }
  // even the smallest budget sends somebody
  if (!bought.length && !boss && common.length)
    bought.push(common.reduce((a, b) => (rules.foes[b].cost < rules.foes[a].cost ? b : a)));
  // the cheap ones first (a gentle start), then mixed
  const mixed = shuffled(bought, rnd);
  const start = Math.min(3, mixed.length);
  const byCost = [...mixed].sort((a, b) => rules.foes[a].cost - rules.foes[b].cost);
  const first = byCost.slice(0, start);
  for (const k of first) mixed.splice(mixed.indexOf(k), 1);
  const order = [...first, ...mixed];
  if (boss) order.splice(start, 0, boss);
  const gap = (rules.every ?? defaultEvery)(n, players);
  let at = 0;
  const queue = order.map((kind, i) => {
    if (i) at += gap * (0.6 + rnd() * 0.8);
    return { kind, at: Math.round(at) };
  });
  return { n, boss, queue };
}

export interface WaveReport {
  /** 0 … 1: what is left of the team's health */
  health: number;
  /** how often somebody went down in this wave */
  downs?: number;
  /** how long it took, compared with what was planned (1 = as planned) */
  slow?: number;
}

/** Makes it harder for a team that has an easy time, and easier for one that struggles. */
export class Pacer {
  /** the factor for the budget: `min` … `max` */
  skill = 1;
  readonly min: number;
  readonly max: number;

  constructor(o: { min?: number; max?: number } = {}) {
    this.min = o.min ?? 0.6;
    this.max = o.max ?? 1.7;
  }

  /** How a wave went; returns the new factor. It never jumps: 20 % per wave at most. */
  report(r: WaveReport): number {
    const good = (r.health - 0.5) * 0.4 - (r.downs ?? 0) * 0.08 - ((r.slow ?? 1) - 1) * 0.1;
    this.skill = clamp(this.skill * (1 + clamp(good, -0.2, 0.2)), this.min, this.max);
    return this.skill;
  }
}

export type WaveEvent<K> =
  | { e: 'wave'; n: number; boss: K | null; count: number }
  | { e: 'spawn'; kind: K; n: number }
  /** all of them are beaten; `last`: that was the final wave */
  | { e: 'clear'; n: number; last: boolean };

export interface DirectorOptions {
  players: number;
  rnd: () => number;
  /** the pause between two waves (default 6000) */
  breakMs?: number;
  /** the most opponents at the same time (default 45): the next ones wait */
  maxAlive?: number;
  /** waves to win (default 0: endless) */
  waves?: number;
  pacer?: Pacer;
}

/** Runs the waves; `step` says what happens now. */
export class WaveDirector<K extends string> {
  n = 0;
  phase: 'break' | 'fight' | 'over' = 'break';
  players: number;
  readonly pacer: Pacer;
  #rules: WaveRules<K>;
  #o: Required<Omit<DirectorOptions, 'pacer' | 'players'>>;
  #wave: Wave<K> | null = null;
  #sent = 0;
  /** the break ends / the wave began (null: the first step sets it) */
  #at: number | null = null;

  constructor(rules: WaveRules<K>, o: DirectorOptions) {
    this.#rules = rules;
    this.players = o.players;
    this.pacer = o.pacer ?? new Pacer();
    this.#o = {
      rnd: o.rnd,
      breakMs: o.breakMs ?? 6000,
      maxAlive: o.maxAlive ?? 45,
      waves: o.waves ?? 0,
    };
  }

  /** opponents of this wave that still have to come */
  get coming(): number {
    return this.phase === 'fight' ? this.#wave!.queue.length - this.#sent : 0;
  }

  /** When the break ends (for the countdown; null: no break, or not started yet). */
  get nextAt(): number | null {
    return this.phase === 'break' ? this.#at : null;
  }

  /** `alive`: opponents on the field right now. The first call starts the first break. */
  step(now: number, alive: number): WaveEvent<K>[] {
    const ev: WaveEvent<K>[] = [];
    if (this.phase === 'over') return ev;
    if (this.phase === 'break') {
      this.#at ??= now + this.#o.breakMs;
      if (now < this.#at) return ev;
      this.n++;
      this.#wave = planWave(this.#rules, this.n, {
        players: this.players,
        rnd: this.#o.rnd,
        skill: this.pacer.skill,
      });
      this.#sent = 0;
      this.#at = now;
      this.phase = 'fight';
      ev.push({ e: 'wave', n: this.n, boss: this.#wave.boss, count: this.#wave.queue.length });
    }
    const { queue } = this.#wave!;
    const t = now - this.#at!;
    while (
      this.#sent < queue.length &&
      alive < this.#o.maxAlive &&
      // nobody left to fight: the next one doesn't let them wait
      (queue[this.#sent].at <= t || alive === 0)
    ) {
      ev.push({ e: 'spawn', kind: queue[this.#sent++].kind, n: this.n });
      alive++;
    }
    if (this.#sent === queue.length && alive === 0) {
      const last = this.#o.waves > 0 && this.n >= this.#o.waves;
      ev.push({ e: 'clear', n: this.n, last });
      this.phase = last ? 'over' : 'break';
      this.#at = now + this.#o.breakMs;
    }
    return ev;
  }

  /** Tells the pacer how the last wave went. */
  report(r: WaveReport): number {
    return this.pacer.report(r);
  }
}
