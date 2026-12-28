import { RoundGame, rankScores } from '../base.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { World, type WorldEvent } from './world.ts';
import { snakeBot } from './bot.ts';
import {
  boostSeconds,
  BOOST_TIMES,
  BTN_BOOST,
  COUNTDOWN_MS,
  FULL_EVERY,
  KILL_PTS,
  MAX_PLAYERS,
  PHONE_EVERY,
  PLACE_PTS,
  SLEEP_MS,
  TICK_MS,
  type RoundResult,
  type SnakeMsg,
  type SnakeSettings,
  type SnakeTypes,
} from '../../../shared/games/snake.ts';
import type { GameDef } from '../../types.ts';
import { RealtimeLoop } from '../../kit/loop.ts';

const INTRO_MS = 12_000;
const BREAK_MS = 9000;
/** achievements */
const GIANT_MASS = 400;
const HUNTER_KILLS = 5;
/** a kill worth a word from the moderator */
const BIG_KILL = 150;

/**
 * Schlangengrube: one arena for everybody (up to 16) on the TV, the phone is the stick and
 * the boost button – and shows the pit around its own snake if the player wants it (`viewers`). Rounds on time; the longest snake at the end wins the round, every kill
 * scores extra. The simulation is world.ts; this class runs the rounds around it.
 */
class Snake extends RoundGame<SnakeTypes, SnakeSettings> {
  round = 0;
  world: World | null = null;
  goAt = 0;
  endsAt = 0;
  /** the simulation: TICK_MS steps while the round is played */
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });
  tickN = 0;
  offlineSince = new Map<string, number>();
  /** phones that show the pit; true: they need everything with the next tick */
  viewers = new Map<string, boolean>();
  /** bots: their phone ticks say what is around them (a phone has no use for it) */
  radar = new Set<string>();
  results: RoundResult[] = [];

  constructor(ctx: Snake['ctx'], s: SnakeSettings) {
    super(ctx, s);
    this.initScores();
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      rounds: this.s.rounds,
      passthrough: this.s.passthrough,
      walls: this.s.walls,
      boost: boostSeconds(this.s.boost),
    });
    this.ctx.allPlayers(() => ({
      screen: 'intro',
      key: 'intro',
      passthrough: this.s.passthrough,
      walls: this.s.walls,
      boost: boostSeconds(this.s.boost),
    }));
    this.after(INTRO_MS, () => this.startRound());
  }

  startRound() {
    this.round++;
    const pids = this.ctx.participants();
    const now = Date.now();
    this.goAt = now + COUNTDOWN_MS;
    this.endsAt = this.goAt + this.s.roundTime * 1000;
    this.world = new World({
      pids,
      food: this.s.food,
      seed: Math.floor(Math.random() * 2 ** 31),
      passthrough: this.s.passthrough,
      shape: this.s.shape,
      walls: this.s.walls,
      boost: boostSeconds(this.s.boost),
    });
    this.offlineSince.clear();
    this.tickN = 0;
    this.phase = 'play';
    this.broadcast();
    this.loop.start(now);
    this.ctx.moderate({
      kind: 'round',
      weight: 0.25,
      stale: () => Date.now() > this.goAt + 2000,
      what:
        `Runde ${this.round} von ${this.s.rounds} beginnt: ${pids.length} Schlangen in der Grube.` +
        (this.s.passthrough ? '' : ' Wer in den eigenen Körper fährt, crasht diesmal auch.') +
        (this.s.walls === 'wrap'
          ? ' Der Rand ist offen: Wer hinausfährt, kommt auf der anderen Seite wieder herein.'
          : ''),
    });
  }

  step(dt: number, now: number) {
    const w = this.world;
    if (!w) return;
    if (now >= this.goAt) {
      const ev = w.step(dt, now);
      this.sleepers(w, now, ev);
      this.handle(w, ev);
    }
    this.tickN++;
    const tick = w.tick(now, this.tickN % FULL_EVERY === 1);
    this.ctx.hostEvent({ e: 'tick', ...tick });
    let full = tick.full;
    for (const [pid, fresh] of this.viewers) {
      if (fresh) full ??= w.full();
      this.ctx.playerEvent(pid, { e: 'pit', ...tick, ...(fresh && { full }) });
      this.viewers.set(pid, false);
    }
    if (this.tickN % PHONE_EVERY === 0) {
      const ranks = w.ranks();
      for (const s of w.snakes)
        this.ctx.playerEvent(s.pid, {
          e: 'tick',
          ...w.phoneTick(s.pid, ranks.get(s.pid) ?? 0, this.radar.has(s.pid)),
        });
    }
    if (now >= this.endsAt) this.endRound();
  }

  /** Phones gone too long: their snake leaves the arena until they are back. */
  sleepers(w: World, now: number, ev: WorldEvent[]) {
    for (const s of w.snakes) {
      if (this.ctx.isOnline(s.pid)) {
        this.offlineSince.delete(s.pid);
        if (s.asleep) w.wake(s.pid, now);
        continue;
      }
      w.pad(s.pid, 0, 0, false);
      const since = this.offlineSince.get(s.pid) ?? now;
      this.offlineSince.set(s.pid, since);
      if (now - since >= SLEEP_MS) w.sleep(s.pid, ev);
    }
  }

  handle(w: World, events: WorldEvent[]) {
    for (const ev of events) {
      if (ev.e === 'spawn') {
        this.ctx.hostEvent(ev);
        this.ctx.playerEvent(ev.pid, { e: 'spawn' });
        continue;
      }
      // out
      this.ctx.hostEvent(ev);
      const { pid, mass, x, y } = ev;
      this.ctx.playerEvent(this.viewers.keys(), { e: 'crash', pid, mass, x, y });
      const s = w.byPid.get(ev.pid)!;
      this.ctx.playerEvent(ev.pid, {
        e: 'out',
        by: ev.by,
        how: ev.how,
        mass: ev.mass,
        backAt: s.backAt,
      });
      if (!ev.by) continue;
      this.ctx.playerEvent(ev.by, { e: 'kill', pid: ev.pid, mass: ev.mass });
      this.ctx.stat(ev.by, 'kills');
      const killer = w.byPid.get(ev.by);
      if (killer && killer.kills >= HUNTER_KILLS) this.ctx.unlock(ev.by, 'hunter');
      if (ev.mass >= BIG_KILL)
        this.ctx.moderate({
          kind: 'kill',
          weight: 0.35,
          stale: () => this.phase !== 'play',
          what: `Eine riesige Schlange ist gegen eine andere gekracht und zu Futter geworden.`,
          facts: { opfer: this.pname(ev.pid), laenge: ev.mass, verursacher: this.pname(ev.by) },
        });
    }
  }

  endRound() {
    if (this.phase !== 'play' || !this.world) return;
    this.loop.stop();
    this.phase = 'break';
    const w = this.world;
    const players = w.snakes.filter((s) => this.ctx.participants().includes(s.pid));
    const ranked = rankScores(players.map((s) => ({ s, score: Math.round(s.mass) })));
    this.results = ranked.map(({ s, rank }) => {
      const placePts = players.length > 1 && s.mass > 0 ? (PLACE_PTS[rank - 1] ?? 0) : 0;
      const pts = placePts + s.kills * KILL_PTS;
      return {
        pid: s.pid,
        place: rank,
        mass: Math.round(s.mass),
        peak: Math.round(s.peak),
        kills: s.kills,
        deaths: s.deaths,
        pts,
      };
    });
    for (const r of this.results) {
      this.addScore(r.pid, r.pts);
      const s = w.byPid.get(r.pid)!;
      this.ctx.stat(r.pid, 'eaten', s.eaten);
      if (r.peak >= GIANT_MASS) this.ctx.unlock(r.pid, 'giant');
      if (r.place === 1 && r.mass > 0 && players.length > 1) {
        this.ctx.stat(r.pid, 'wins');
        if (r.deaths === 0 && players.length >= 3) this.ctx.unlock(r.pid, 'untouchable');
      }
    }
    const next = this.round >= this.s.rounds ? 'end' : 'round';
    this.broadcastBreak(next);
    const winner = this.results[0];
    if (winner && winner.mass > 0)
      this.ctx.moderate({
        kind: 'round_end',
        weight: 0.4,
        stale: () => this.phase !== 'break',
        what: `Runde ${this.round} ist vorbei. Die längste Schlange gewinnt die Runde.`,
        facts: {
          sieger: this.pname(winner.pid),
          laenge: winner.mass,
          kills: winner.kills,
        },
      });
    this.after(BREAK_MS, () => (next === 'end' ? this.finishGame() : this.startRound()));
  }

  finishGame() {
    this.phase = 'done';
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('snake.label', { n: score }),
      })),
    );
  }

  // ------------------------------------------------------------------ views

  totals(): Record<string, number> {
    return Object.fromEntries([...this.scores]);
  }

  broadcast() {
    const w = this.world;
    if (this.phase !== 'play' || !w) return;
    const key = `r${this.round}`;
    this.ctx.host({
      screen: 'play',
      key,
      round: this.round,
      rounds: this.s.rounds,
      goAt: this.goAt,
      endsAt: this.endsAt,
      arena: w.arena,
      order: w.order,
      food: w.foodRows(),
      kills: Object.fromEntries(w.snakes.map((s) => [s.pid, s.kills])),
      scores: this.totals(),
    });
    this.ctx.allPlayers((pid) => ({
      screen: 'play',
      key,
      me: pid,
      round: this.round,
      rounds: this.s.rounds,
      goAt: this.goAt,
      endsAt: this.endsAt,
      color: this.ctx.profile(pid)?.color || '#3ee0d0',
      arena: w.arena,
      order: w.order,
    }));
  }

  broadcastBreak(next: 'round' | 'end') {
    const totals = this.totals();
    const standings = this.standings();
    const ranks = new Map(standings.map((r) => [r.pid, r.rank]));
    const top = standings.slice(0, 8);
    const key = `b${this.round}`;
    this.ctx.host({
      screen: 'break',
      key,
      round: this.round,
      rounds: this.s.rounds,
      endsAt: Date.now() + BREAK_MS,
      results: this.results,
      totals,
      next,
    });
    this.ctx.allPlayers((pid) => {
      const r = this.results.find((x) => x.pid === pid);
      return {
        screen: 'break',
        key,
        place: r?.place ?? null,
        pts: r?.pts ?? 0,
        total: totals[pid] || 0,
        rank: ranks.get(pid) ?? 0,
        top,
        next,
      };
    });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: SnakeMsg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.a === 'view') {
      if (msg.on === true) this.viewers.set(pid, true);
      else this.viewers.delete(pid);
      return;
    }
    if (msg.a === 'radar') this.radar.add(pid);
    if (msg.a !== 'pad') return;
    const pad = cleanPad(msg);
    if (!pad || this.phase !== 'play' || !this.world) return;
    this.world.pad(pid, pad.x, pad.y, (pad.b & BTN_BOOST) !== 0, this.ctx.actedAt(pid));
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro and the break – never a running round
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  onLeave(pid: string) {
    this.world?.pad(pid, 0, 0, false);
  }

  override onReconnect() {
    if (this.phase === 'play') this.broadcast();
  }

  override onResume() {
    super.onResume();
    this.broadcast();
  }

  timed() {
    return this.world ? [this.world] : [];
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

const snake: GameDef<SnakeSettings, SnakeTypes> = {
  id: 'snake',
  order: 195,
  public: true,
  demo: { rounds: 1, roundTime: 60, food: 'lots' },
  moderator: {
    talk: 0.3,
    about:
      'Schlangengrube: Alle steuern gleichzeitig eine Schlange durch eine Arena, fressen leuchtende Kugeln und wachsen. Wer mit dem Kopf in eine andere Schlange kracht, zerfällt zu Futter und startet klein neu. Am Ende jeder Runde gewinnt die längste Schlange, jeder Abschuss gibt Extrapunkte.',
  },
  icon: '🐍',
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  minutes: 5,
  difficulty: 1,
  // the phones can show the pit themselves (client/games/snake/player.tsx)
  screen: 'helps',
  party: { rounds: 2 },
  achievements: [
    { id: 'giant', icon: '🐉' },
    { id: 'hunter', icon: '🎯' },
    { id: 'untouchable', icon: '🛡️' },
  ],
  stats: ['wins', 'kills', 'eaten'],
  bot: snakeBot,

  settingsSchema({ i18n }) {
    const t = i18n.t;
    return [
      { key: 'rounds', type: 'number', min: 1, max: 8, step: 1, default: 3 },
      { key: 'roundTime', type: 'number', min: 60, max: 300, step: 30, default: 60, unit: 's' },
      {
        key: 'food',
        type: 'select',
        default: 'normal',
        options: (['few', 'normal', 'lots'] as const).map((v) => ({
          value: v,
          label: t(`snake.food.${v}`),
        })),
      },
      { key: 'passthrough', type: 'bool', default: false },
      {
        key: 'shape',
        type: 'select',
        default: 'rect',
        options: (['rect', 'round'] as const).map((v) => ({
          value: v,
          label: t(`snake.shape.${v}`),
        })),
      },
      {
        key: 'walls',
        type: 'select',
        default: 'wrap',
        options: (['death', 'wrap'] as const).map((v) => ({
          value: v,
          label: t(`snake.walls.${v}`),
        })),
      },
      {
        key: 'boost',
        type: 'select',
        default: '3',
        options: BOOST_TIMES.map((v) => ({
          value: v,
          label: v === 'inf' ? t('snake.boost.inf') : t('snake.boost.s', { n: v }),
        })),
      },
      { key: 'how', type: 'info', icon: '📱', text: t('snake.settings.how') },
    ];
  },

  create(ctx, settings) {
    const food = ['few', 'normal', 'lots'].includes(settings.food) ? settings.food : 'normal';
    return new Snake(ctx, {
      ...settings,
      food,
      passthrough: settings.passthrough === true,
      shape: settings.shape === 'round' ? 'round' : 'rect',
      walls: settings.walls === 'death' ? 'death' : 'wrap',
      boost: BOOST_TIMES.includes(settings.boost) ? settings.boost : '3',
    });
  },
};
export default snake;
