import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import {
  BIG,
  MODES,
  R_BOARD,
  REACTION,
  SCATTER,
  checkout,
  fieldCentre,
  hitAt,
  hitLabel,
  parseHit,
  inABed,
  landing,
  startScore,
  targetAt,
  x01Step,
  MISS,
  type DartThrow,
  type DartsEffect,
  type DartsMsg,
  type DartsPhase,
  type DartsRow,
  type DartsSettings,
  type DartsTurn,
  type DartsTypes,
  type Hit,
  type Difficulty,
  type ThrowInput,
} from '../../../shared/games/darts.ts';
import type { GameDef } from '../../types.ts';
import type { SchemaField } from '../../../shared/protocol.ts';
import { dartsBot } from './bot.ts';

const INTRO_MS = 12_000;
/** the dart in the air on the TV */
const FLY_MS = 700;
/** how long the TV shows what the dart did, before the next one */
const SHOW_MS = { none: 900, small: 1600, big: 3400 };
/** the turn's total on the TV, then the darts are pulled */
const TURN_END_MS = 2400;
const END_MS = 7_000;
/** offline players throw (automatically) after this long */
const OFFLINE_MS = 2_500;

const gauss = () => {
  const u = Math.random() || 1e-9;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Player {
  pid: string;
  score: number;
  darts: number;
  /** points scored (x01: start − rest, busts count nothing) */
  scored: number;
  out: number | null;
  best: number;
  turns: number[];
  /** where the player aimed last (the next dart starts there) */
  aim: [number, number];
}

/**
 * Darts: everybody throws three darts per turn, one after the other. The phone picks a field and is
 * thrown like a dart (motion sensors); the server decides where the dart lands (target + the
 * throw's errors + scatter) and keeps the score; the TV shows the flight, the crowd and the big
 * moments.
 */
export class Darts extends RoundGame<DartsTypes, DartsSettings> {
  order: string[];
  players = new Map<string, Player>();
  idx = 0;
  round = 0;
  turn: DartsTurn | null = null;
  last: DartThrow | null = null;
  /** the darts in the board (stay there until the next turn starts) */
  board: DartThrow[] = [];
  dartId = 0;
  turnCancel: (() => void) | null = null;
  lastAim = new Map<string, number>();
  override phase: DartsPhase | 'intro' | 'init' = 'init';

  constructor(ctx: Darts['ctx'], s: DartsSettings) {
    super(ctx, s);
    this.order = shuffle(ctx.participants());
    const start = startScore(s.mode);
    for (const pid of this.order)
      this.players.set(pid, {
        pid,
        score: start,
        darts: 0,
        scored: 0,
        out: null,
        best: 0,
        turns: [],
        aim: fieldCentre(20, 3),
      });
  }

  override start() {
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      mode: this.s.mode,
      rounds: this.s.rounds,
      doubleOut: this.s.doubleOut,
      order: this.order,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro' }));
    this.after(INTRO_MS, () => this.beginTurn());
  }

  get current(): string {
    return this.order[this.idx];
  }

  get x01() {
    return this.s.mode !== 'score';
  }

  // ------------------------------------------------------------------ flow

  beginTurn() {
    const pid = this.current;
    const p = this.players.get(pid)!;
    this.board = [];
    this.turn = {
      pid,
      round: this.round,
      dart: 0,
      hits: [],
      startScore: p.score,
      startedAt: 0,
      endsAt: 0,
      route: null,
      aim: p.aim,
      steady: false,
    };
    this.beginDart();
  }

  /** The next dart of the turn: a clock; the target from the last dart (or the checkout route). */
  beginDart() {
    const tn = this.turn!;
    const pid = tn.pid;
    const p = this.players.get(pid)!;
    this.phase = 'aim';
    const ms = this.ctx.isOnline(pid) ? this.s.throwTime * 1000 : OFFLINE_MS;
    const now = Date.now();
    tn.startedAt = now;
    tn.endsAt = now + ms;
    tn.steady = false;
    tn.route = this.x01 ? checkout(p.score, 3 - tn.dart, this.s.doubleOut) : null;
    // a finish is on: the route's next field is the target (the player can pick another)
    if (tn.route) {
      const h = parseHit(tn.route[0]);
      p.aim = fieldCentre(h.n, h.m);
    }
    tn.aim = p.aim;
    this.turnCancel?.();
    this.turnCancel = this.ctx.timer(ms, () => this.autoThrow(pid));
    this.broadcast();
  }

  /** Time is up (or the player is gone): a hurried dart at their target. */
  autoThrow(pid: string) {
    this.turnCancel = null;
    const p = this.players.get(pid);
    if (!p) return;
    const input: ThrowInput = {
      power: 1 + gauss() * 0.2,
      timing: gauss() * 50,
      side: gauss() * 2,
      shake: 1,
      swipe: false,
    };
    this.throwFor(pid, p.aim, input, true);
  }

  /** A dart of the current player: where it lands, what it scores, what happens next. */
  throwFor(pid: string, aim: [number, number], input: ThrowInput, auto = false) {
    const tn = this.turn;
    if (this.phase !== 'aim' || !tn || pid !== tn.pid) return;
    this.turnCancel?.();
    this.turnCancel = null;
    const { ctx } = this;
    const p = this.players.get(pid)!;
    p.aim = aim;
    const pt = landing(aim, input, this.s.difficulty, [gauss(), gauss()]);
    const offBoard = Math.hypot(pt[0], pt[1]) > R_BOARD;
    const hit: Hit = offBoard ? MISS : hitAt(pt[0], pt[1]);
    p.darts++;
    ctx.stat(pid, 'darts');

    let bust = false;
    let out = false;
    if (this.x01) {
      const r = x01Step(p.score, hit, this.s.doubleOut);
      bust = r.bust;
      out = r.out;
      if (bust) p.score = tn.startScore;
      else p.score = r.rest;
      if (out) p.out = p.darts;
    } else p.score += hit.pts;

    const hits = [...tn.hits.map((d) => d.hit), hit];
    const sum = hits.reduce((a, h) => a + h.pts, 0);
    const turnScore = bust ? 0 : sum;
    const lastDart = tn.dart === 2 || bust || out;
    const effect = effectOf(hit, hits, tn.dart, sum, bust, out);

    // achievements and stats
    if (hit.m === 3) ctx.stat(pid, 'triples');
    if (hit.n === 25) ctx.stat(pid, 'bulls');
    if (hit.n === 25 && hit.m === 2) ctx.unlock(pid, 'bullseye');
    if (tn.dart === 2 && sum === 180) {
      ctx.stat(pid, 'oneeighties');
      ctx.unlock(pid, 'ton80');
    }
    if (out && tn.startScore >= 100) ctx.unlock(pid, 'high_finish');
    if (out && hit.n === 1 && hit.m === 2) ctx.unlock(pid, 'madhouse');
    if (tn.dart === 2 && hits.every((h) => !h.m) && !auto) ctx.unlock(pid, 'wall');

    const d: DartThrow = {
      id: ++this.dartId,
      pid,
      dart: tn.dart,
      aim,
      at: [Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10],
      hit,
      turnScore,
      score: p.score,
      bust,
      out,
      effect,
      pose: REACTION[effect ?? 'none'],
      input,
      auto,
    };
    tn.hits.push(d);
    this.board = [...tn.hits];
    this.last = d;
    this.phase = 'fly';
    this.moderateDart(d, tn);
    this.broadcast();
    const show = !effect ? SHOW_MS.none : BIG.has(effect) ? SHOW_MS.big : SHOW_MS.small;
    this.after(FLY_MS + show, () => {
      if (lastDart) return this.endTurn();
      tn.dart++;
      this.beginDart();
    });
  }

  moderateDart(d: DartThrow, tn: DartsTurn) {
    const name = this.pname(d.pid);
    const what: Partial<Record<DartsEffect, string>> = {
      oneEighty: `${name} wirft 180 – die Höchstpunktzahl mit drei Darts!`,
      checkout: `${name} checkt aus (von ${tn.startScore}) und ist fertig!`,
      bigFish: `${name} checkt 170 aus – der Big Fish, das höchste Finish überhaupt!`,
      bust: `${name} überwirft sich (Bust) – die ganze Aufnahme zählt nicht.`,
      bullseye: `${name} trifft das Bullseye.`,
      bed: `${name} hat alle drei Darts im selben Feld (${hitLabel(d.hit)}).`,
    };
    const text = d.effect ? what[d.effect] : undefined;
    if (!text) return;
    const big = d.effect === 'oneEighty' || d.effect === 'bigFish' || d.effect === 'checkout';
    this.ctx.moderate({
      kind: `darts_${d.effect}`,
      what: text,
      facts: { spieler: name, aufnahme: d.turnScore },
      weight: big ? 0.9 : 0.35,
      stale: () => this.last?.id !== d.id,
    });
  }

  endTurn() {
    const tn = this.turn!;
    const p = this.players.get(tn.pid)!;
    const total = tn.hits.some((d) => d.bust) ? 0 : tn.hits.reduce((a, d) => a + d.hit.pts, 0);
    p.scored += total;
    p.best = Math.max(p.best, total);
    p.turns = [...p.turns, total].slice(-5);
    if (total >= 100) this.ctx.stat(tn.pid, 'tons');
    this.phase = 'turnEnd';
    this.turn = null;
    this.broadcast();
    this.after(TURN_END_MS, () => this.nextTurn());
  }

  nextTurn() {
    this.idx++;
    if (this.idx >= this.order.length) {
      this.idx = 0;
      this.round++;
      // x01: the round of the first finish is played to its end, then it's over
      const someoneOut = [...this.players.values()].some((p) => p.out !== null);
      if (someoneOut || this.round >= this.s.rounds) return this.gameOver();
    }
    this.beginTurn();
  }

  /** Ranking: x01 by the rest (finished first, by fewer darts), points hunt by points. */
  ranked(): Player[] {
    const ps = [...this.players.values()];
    if (!this.x01) return ps.sort((a, b) => b.score - a.score);
    return ps.sort(
      (a, b) => a.score - b.score || (a.out ?? Infinity) - (b.out ?? Infinity) || b.best - a.best,
    );
  }

  gameOver() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.turn = null;
    this.board = [];
    const { ctx } = this;
    this.broadcast();
    const ranked = this.ranked();
    const start = startScore(this.s.mode);
    this.after(END_MS, () => {
      let rank = 0;
      ctx.finish(
        ranked.map((p, i) => {
          const prev = ranked[i - 1];
          const same =
            prev && prev.score === p.score && (!this.x01 || (prev.out ?? -1) === (p.out ?? -1));
          if (!same) rank = i + 1;
          const label = !this.x01
            ? ctx.t('darts.label.points', { n: p.score })
            : p.out !== null
              ? ctx.t('darts.label.out', { n: p.out })
              : ctx.t('darts.label.rest', { n: p.score });
          return { id: p.pid, score: this.x01 ? start - p.score : p.score, rank, label };
        }),
      );
    });
  }

  // ------------------------------------------------------------------ views

  row(pid: string): DartsRow {
    const p = this.players.get(pid)!;
    return {
      pid,
      score: p.score,
      darts: p.darts,
      // during a turn the darts of it count too (x01: what came off the rest)
      avg: p.darts ? Math.round(((this.scoredNow(p) * 3) / p.darts) * 10) / 10 : 0,
      out: p.out,
      best: p.best,
      turns: p.turns,
    };
  }

  scoredNow(p: Player) {
    const tn = this.turn ?? null;
    const lastTurn = this.phase === 'fly' || this.phase === 'aim' ? tn : null;
    if (!lastTurn || lastTurn.pid !== p.pid) return p.scored;
    const live = lastTurn.hits.some((d) => d.bust)
      ? 0
      : lastTurn.hits.reduce((a, d) => a + d.hit.pts, 0);
    return p.scored + live;
  }

  broadcast() {
    const rows = this.order.map((pid) => this.row(pid));
    const phase: DartsPhase = this.phase === 'intro' || this.phase === 'init' ? 'aim' : this.phase;
    const done = phase === 'done';
    this.ctx.host({
      screen: 'board',
      key: 'board',
      phase,
      mode: this.s.mode,
      doubleOut: this.s.doubleOut,
      rounds: this.s.rounds,
      round: Math.min(this.round, this.s.rounds - 1),
      order: this.order,
      rows,
      turn: this.turn,
      last: this.last,
      board: this.board,
      caller: this.s.caller,
    });
    const ranked = this.ranked().map((p) => p.pid);
    const tn = this.turn;
    this.ctx.allPlayers((pid) => {
      const row = rows.find((r) => r.pid === pid) || this.row(pid);
      if (tn && tn.pid === pid && (phase === 'aim' || phase === 'fly')) {
        return {
          screen: 'throw',
          key: `throw-${tn.round}-${this.idx}`,
          ready: phase === 'aim',
          mode: this.s.mode,
          doubleOut: this.s.doubleOut,
          round: tn.round,
          rounds: this.s.rounds,
          dart: tn.dart,
          row,
          turnScore: tn.hits.some((d) => d.bust) ? 0 : tn.hits.reduce((a, d) => a + d.hit.pts, 0),
          hits: tn.hits,
          startedAt: tn.startedAt,
          endsAt: tn.endsAt,
          route: tn.route,
          aim: tn.aim,
          last: this.last?.pid === pid ? this.last : null,
        };
      }
      return {
        screen: 'wait',
        key: 'wait',
        turn: tn?.pid ?? null,
        row,
        mode: this.s.mode,
        rank: ranked.indexOf(pid) + 1,
        done,
      };
    });
  }

  // --------------------------------------------------------------- messages

  onPlayer(pid: string, msg: DartsMsg) {
    if (!msg || typeof msg !== 'object') return;
    const tn = this.turn;
    if (this.phase !== 'aim' || !tn || pid !== tn.pid) return;
    if (msg.a === 'grip') {
      const state = msg.state;
      if (state !== 'hold' && state !== 'steady' && state !== 'cancel') return;
      tn.steady = state === 'steady';
      this.ctx.hostEvent({ e: 'grip', pid, state });
      return;
    }
    const x = Number(msg.x);
    const y = Number(msg.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // the target is always the middle of a field
    const aim = targetAt(x, y) ?? this.players.get(pid)!.aim;
    if (msg.a === 'aim') {
      const now = Date.now();
      if (now - (this.lastAim.get(pid) || 0) < 40) return;
      this.lastAim.set(pid, now);
      tn.aim = aim;
      this.players.get(pid)!.aim = aim;
      this.ctx.hostEvent({ e: 'aim', pid, x: aim[0], y: aim[1] });
      this.broadcast();
    } else if (msg.a === 'throw') {
      const input = cleanInput(msg);
      if (input) this.throwFor(pid, aim, input);
    }
  }

  onJoin() {
    // the order is fixed – late joiners watch
    return false;
  }

  onLeave(pid: string) {
    // the player at the oche left: throw for them soon
    if (this.phase === 'aim' && this.turn?.pid === pid) {
      this.turnCancel?.();
      this.turn.endsAt = Date.now() + OFFLINE_MS;
      this.turnCancel = this.ctx.timer(OFFLINE_MS, () => this.autoThrow(pid));
      this.broadcast();
    }
  }

  override dispose() {
    super.dispose();
    this.turnCancel?.();
  }
}

/** Checks what a phone measured (every field, clamped to sane ranges). */
export function cleanInput(raw: unknown): ThrowInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (k: string, lo: number, hi: number) => {
    const v = Number(r[k]);
    return Number.isFinite(v) ? clamp(v, lo, hi) : null;
  };
  const power = num('power', 0, 4);
  const timing = num('timing', -500, 500);
  const side = num('side', -60, 60);
  const shake = num('shake', 0, 1);
  if (power === null || timing === null || side === null || shake === null) return null;
  return { power, timing, side, shake, swipe: r.swipe === true };
}

/** What a dart did – the biggest thing wins. `sum` = the turn so far incl. this dart. */
export function effectOf(
  hit: Hit,
  hits: Hit[],
  dart: number,
  sum: number,
  bust: boolean,
  out: boolean,
): DartsEffect | null {
  if (out) return sum === 170 && hits.length === 3 ? 'bigFish' : 'checkout';
  if (bust) return 'bust';
  if (dart === 2 && sum === 180) return 'oneEighty';
  if (hit.n === 25 && hit.m === 2) return 'bullseye';
  if (dart === 2 && inABed(hits)) return 'bed';
  if (hit.n === 20 && hit.m === 3) return 'triple20';
  if (dart === 2 && sum >= 100) return 'ton';
  if (hit.n === 25) return 'bull';
  if (hit.m === 3) return 'triple';
  if (hit.m === 2) return 'double';
  if (hit.m === 0) return 'miss';
  return null;
}

const darts: GameDef<DartsSettings, DartsTypes> = {
  id: 'darts',
  order: 155,
  demo: { mode: 'score', rounds: 2, throwTime: 15 },
  moderator: {
    talk: 0.4,
    about:
      'Darts: Das Handy ist der Pfeil – man wählt ein Feld, hält das Handy wie einen Dart und wirft es mit einer echten Wurfbewegung (ohne loszulassen). Drei Darts pro Aufnahme.',
  },
  bot: dartsBot,
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  icon: '🎯',
  minPlayers: 1,
  maxPlayers: 8,
  needs: ['motion'],
  achievements: [
    { id: 'ton80', icon: '💯' },
    { id: 'bullseye', icon: '🎯' },
    { id: 'high_finish', icon: '🏁' },
    { id: 'madhouse', icon: '🤪', secret: true },
    { id: 'wall', icon: '🧱', secret: true },
  ],
  stats: ['darts', 'triples', 'bulls', 'oneeighties', 'tons'],

  settingsSchema({ config, i18n }) {
    const t = i18n.t;
    const secure = config.httpsPort > 0 || config.publicUrl.startsWith('https://');
    const fields: SchemaField[] = [
      {
        key: 'mode',
        type: 'select',
        default: '301',
        options: MODES.map((v) => ({ value: v, label: t(`darts.mode.${v}`) })),
      },
      { key: 'rounds', type: 'number', min: 1, max: 20, step: 1, default: 8 },
      { key: 'doubleOut', type: 'bool', default: false },
      {
        key: 'difficulty',
        type: 'select',
        default: 'normal',
        options: (Object.keys(SCATTER) as Difficulty[]).map((v) => ({
          value: v,
          label: t(`darts.difficulty.${v}`),
        })),
      },
      { key: 'throwTime', type: 'number', min: 10, max: 60, step: 5, default: 25, unit: 's' },
      { key: 'caller', type: 'bool', default: true },
      { key: 'how', type: 'info', icon: '📱', text: t('darts.settings.how') },
    ];
    if (!secure)
      fields.push({
        key: 'sensors',
        type: 'info',
        icon: '⚠️',
        text: t('darts.noHttps'),
        warn: true,
      });
    return fields;
  },

  create(ctx, settings) {
    return new Darts(ctx, settings);
  },
};
export default darts;
