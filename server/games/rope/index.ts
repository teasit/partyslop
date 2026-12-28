import { RoundGame } from '../base.ts';
import { cleanPad } from '../../../shared/controller.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import type { GameDef } from '../../types.ts';
import { ropeBot } from './bot.ts';
import {
  backTo,
  BTN_WALK,
  CLEAN_PTS,
  CONTROLS,
  COUNTDOWN_MS,
  FALL_S,
  HURRY_S,
  makeCourse,
  makeTroubles,
  MAX_PLAYERS,
  newWalker,
  packWalker,
  PHONE_EVERY,
  PLACE_PTS,
  ROPE_PTS,
  ropeAt,
  ROPES,
  ropesDone,
  ROUND_S,
  stepWalker,
  TICK_MS,
  WARN_S,
  WINDS,
  type Course,
  type RopeSettings,
  type RopeTypes,
  type RoundResult,
  type Trouble,
  type Walker,
} from '../../../shared/games/rope.ts';

const INTRO_MS = 16_000;
const BREAK_MS = 9000;
/** leaning this far and still not falling counts as saved, once upright again */
const BRINK = 0.85;
const SAVES = 3;
/** falls in one round that are an achievement – with the far roof reached all the same */
const STUBBORN = 5;

/** What the game keeps about a player during a round. */
interface Run {
  pid: string;
  s: Walker;
  falls: number;
  saves: number;
  brink: boolean;
  /** ropes crossed: the best so far (a fall never takes one away) */
  ropes: number;
  time: number | null;
  place: number;
}

/**
 * Drahtseilakt: a race over three ropes from roof to roof, everybody on their own rope. The balancing
 * act is shared/games/rope.ts; this class runs the rounds, the falls and the places around it.
 */
export class Rope extends RoundGame<RopeTypes, RopeSettings> {
  round = 0;
  course: Course;
  runs: Run[] = [];
  troubles: Trouble[] = [];
  /** the next trouble to announce */
  next = 0;
  /** seconds since the round began (a pause stops it: it only moves with the loop) */
  t = 0;
  seed = 0;
  goAt = 0;
  endsAt = 0;
  tickN = 0;
  home = 0;
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.step(dt, now), {
    while: () => this.phase === 'play',
  });

  constructor(ctx: Rope['ctx'], s: RopeSettings) {
    super(ctx, s);
    this.course = makeCourse(s.length);
    this.initScores();
  }

  // ------------------------------------------------------------------ flow

  override start() {
    this.phase = 'intro';
    const { rounds, control } = this.s;
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      rounds,
      control,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', control }));
    this.after(INTRO_MS, () => this.startRound());
  }

  startRound() {
    this.round++;
    const now = Date.now();
    this.goAt = now + COUNTDOWN_MS;
    this.endsAt = this.goAt + ROUND_S * 1000;
    this.t = 0;
    this.next = 0;
    this.tickN = 0;
    this.home = 0;
    this.seed = Math.floor(Math.random() * 2 ** 31);
    this.troubles = makeTroubles(this.seed, ROUND_S, this.s.wind, this.round);
    this.runs = this.ctx.participants().map((pid) => ({
      pid,
      s: { ...newWalker(), off: !this.ctx.isOnline(pid) },
      falls: 0,
      saves: 0,
      brink: false,
      ropes: 0,
      time: null,
      place: 0,
    }));
    this.phase = 'play';
    this.broadcast();
    this.loop.start(now);
  }

  step(dt: number, now: number) {
    if (now >= this.goAt && dt > 0) {
      // the step the round begins in counts from the start signal only
      const sec = Math.min(dt, (now - this.goAt) / 1000);
      this.runs.forEach((r, i) => this.move(r, i, sec));
      this.t += sec;
      this.announce();
    }
    this.ctx.hostEvent({ e: 'tick', t: this.t, p: this.runs.map((r) => packWalker(r.s)) });
    if (this.tickN++ % PHONE_EVERY === 0) this.tellPhones();
    if (now >= this.endsAt || this.allHome()) this.endRound();
  }

  /** Nobody left on the ropes (a phone that is gone is not waited for). */
  allHome(): boolean {
    return this.home > 0 && this.runs.every((r) => r.time !== null || r.s.off);
  }

  move(r: Run, lane: number, dt: number) {
    const before = r.s;
    if (before.fell > FALL_S) {
      r.s = {
        ...newWalker(),
        d: backTo(this.course, before.d),
        pole: before.pole,
        walk: before.walk,
        off: before.off,
      };
      return;
    }
    const s = (r.s = stepWalker(before, dt, this.t, this.course, this.troubles, lane));
    if (r.time !== null) return;
    if (s.fell && !before.fell) {
      r.falls++;
      r.brink = false;
      this.ctx.hostEvent({ e: 'fall', pid: r.pid });
      this.ctx.playerEvent(r.pid, { e: 'fall' });
      return;
    }
    if (Math.abs(s.a) > BRINK) r.brink = !s.fell;
    else if (r.brink && Math.abs(s.a) < 0.3) {
      r.brink = false;
      if (++r.saves === SAVES) this.ctx.unlock(r.pid, 'brink');
    }
    r.ropes = Math.max(r.ropes, ropesDone(this.course, s.d));
    if (s.d >= this.course.goal) this.arrive(r, this.t + dt);
  }

  arrive(r: Run, time: number) {
    r.time = Math.round(time * 100) / 100;
    r.place = ++this.home;
    const at = { place: r.place, time: r.time };
    this.ctx.hostEvent({ e: 'home', pid: r.pid, ...at });
    this.ctx.playerEvent(r.pid, { e: 'home', ...at });
    if (r.place === 1) this.endsAt = Math.min(this.endsAt, Date.now() + HURRY_S * 1000);
    this.broadcast();
  }

  /** The next gust or shake: everybody hears of it at the same moment. */
  announce() {
    const x = this.troubles[this.next];
    if (!x || this.t < x.at - WARN_S) return;
    this.next++;
    this.ctx.hostEvent({ e: 'trouble', x });
    this.ctx.broadcastEvent({ e: 'trouble', x, in: Math.round((x.at - this.t) * 1000) });
  }

  /** Places right now: who is there, then by the way they came. */
  places(): Map<string, number> {
    const way = (r: Run) => (r.time === null ? r.s.d : 1e6 - r.time);
    const order = [...this.runs].sort((a, b) => way(b) - way(a));
    return new Map(order.map((r, i) => [r.pid, i + 1]));
  }

  tellPhones() {
    const places = this.places();
    for (const { pid, s } of this.runs)
      this.ctx.playerEvent(pid, {
        e: 'tick',
        a: Math.round(s.a * 1000) / 1000,
        w: Math.round(s.w * 1000) / 1000,
        togo: Math.max(0, Math.ceil(this.course.goal - s.d)),
        place: places.get(pid) ?? 0,
        fell: Math.round(s.fell * 100) / 100,
        roof: ropeAt(this.course, s.d) < 0,
      });
  }

  endRound() {
    if (this.phase !== 'play') return;
    this.loop.stop();
    this.phase = 'break';
    const places = this.places();
    this.results = this.runs
      .map((r) => {
        const there = r.time !== null;
        const pts = there
          ? (PLACE_PTS[r.place - 1] ?? 0) + (r.falls ? 0 : CLEAN_PTS)
          : r.ropes * ROPE_PTS;
        return {
          pid: r.pid,
          place: places.get(r.pid)!,
          time: r.time,
          falls: r.falls,
          ropes: r.ropes,
          pts,
        };
      })
      .sort((a, b) => a.place - b.place);
    for (const r of this.results) {
      this.addScore(r.pid, r.pts);
      if (r.falls) this.ctx.stat(r.pid, 'falls', r.falls);
      if (r.ropes) this.ctx.stat(r.pid, 'ropes', r.ropes);
      if (r.time === null) continue;
      if (!r.falls && this.s.wind === 'storm') this.ctx.unlock(r.pid, 'storm');
      if (r.falls >= STUBBORN) this.ctx.unlock(r.pid, 'stubborn');
    }
    const last = this.round >= this.s.rounds;
    this.broadcastBreak(last);
    const best = this.results[0];
    if (best && best.time !== null)
      this.ctx.moderate({
        kind: 'round_end',
        weight: 0.4,
        stale: () => this.phase !== 'break',
        what: `Runde ${this.round} auf dem Drahtseil ist vorbei.`,
        facts: {
          sieger: this.pname(best.pid),
          sekunden: Math.round(best.time),
          stuerze: Object.fromEntries(this.results.map((r) => [this.pname(r.pid), r.falls])),
        },
      });
    this.after(BREAK_MS, () => (last ? this.finishRanked('star') : this.startRound()));
  }

  // ------------------------------------------------------------------ views

  results: RoundResult[] = [];

  broadcast() {
    if (this.phase !== 'play') return;
    const { round, goAt, endsAt } = this;
    const { rounds, length, control } = this.s;
    const base = { screen: 'play' as const, key: `r${round}`, round, rounds, goAt, endsAt, length };
    const x = this.troubles[this.next - 1];
    this.ctx.host({
      ...base,
      order: this.runs.map((r) => r.pid),
      rows: this.runs.map((r) => packWalker(r.s)),
      finished: this.runs
        .filter((r) => r.time !== null)
        .sort((a, b) => a.place - b.place)
        .map((r) => [r.pid, r.time!]),
      trouble: x && this.t < x.at + x.dur ? x : null,
      seed: this.seed,
    });
    this.ctx.allPlayers((pid) => {
      const r = this.runs.find((q) => q.pid === pid);
      const done = r && r.time !== null ? { place: r.place, time: r.time } : null;
      return { ...base, me: pid, control, done };
    });
  }

  broadcastBreak(last: boolean) {
    const { round } = this;
    const key = `b${round}`;
    const standings = this.standings();
    this.ctx.host({
      screen: 'break',
      key,
      round,
      rounds: this.s.rounds,
      endsAt: Date.now() + BREAK_MS,
      results: this.results,
      standings,
      last,
    });
    this.ctx.allPlayers((pid) => {
      const mine = standings.find((r) => r.pid === pid);
      return {
        screen: 'break',
        key,
        result: this.results.find((r) => r.pid === pid) ?? null,
        total: mine?.score ?? 0,
        rank: mine?.rank ?? 0,
        last,
      };
    });
  }

  // ------------------------------------------------------------------ input

  onPlayer(pid: string, msg: RopeTypes['playerMsg']) {
    if (!msg || typeof msg !== 'object' || msg.a !== 'pad') return;
    const pad = cleanPad(msg);
    const r = this.runs.find((q) => q.pid === pid);
    if (!pad || !r || this.phase !== 'play') return;
    r.s = { ...r.s, pole: pad.x, walk: (pad.b & BTN_WALK) !== 0, off: false };
  }

  override onHost(msg: { a?: unknown }) {
    // "Weiter" skips the intro and the break – never a running round
    if (msg?.a === 'next' && this.phase !== 'play') this.skip();
  }

  onLeave(pid: string) {
    const r = this.runs.find((q) => q.pid === pid);
    // nobody falls because their phone lost the connection: the walker waits
    if (r) r.s = { ...r.s, v: 0, pole: 0, walk: false, off: !this.ctx.isOnline(pid) };
  }

  override onReconnect(pid: string) {
    const r = this.runs.find((q) => q.pid === pid);
    if (r) r.s = { ...r.s, off: false };
    this.broadcast();
  }

  override onResume() {
    super.onResume();
    this.broadcast();
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
  }
}

const rope: GameDef<RopeSettings, RopeTypes> = {
  id: 'rope',
  order: 193,
  minutes: 5,
  difficulty: 2,
  beta: true,
  demo: { rounds: 1, length: 12 },
  moderator: {
    talk: 0.3,
    about:
      'Drahtseilakt: Alle balancieren gleichzeitig auf Seilen von Hochhaus zu Hochhaus, das Handy ist die Balancierstange. Windböen von links und rechts und ein schlackerndes Seil bringen sie aus dem Gleichgewicht. Wer kippt, stürzt ab und fängt beim letzten Dach wieder an. Wer zuerst drüben ist, gewinnt die Runde.',
  },
  icon: '🎪',
  minPlayers: 1,
  maxPlayers: MAX_PLAYERS,
  screen: 'shared',
  achievements: [
    { id: 'star', icon: '🌟' },
    { id: 'brink', icon: '😅' },
    { id: 'storm', icon: '🌪️' },
    { id: 'stubborn', icon: '🪂', secret: true },
  ],
  stats: ['ropes', 'falls'],
  bot: ropeBot,

  settingsSchema({ i18n }) {
    const pick = (key: string, values: readonly string[]) => ({
      key,
      type: 'select' as const,
      default: values[0],
      options: values.map((value) => ({ value, label: i18n.t(`rope.${key}.${value}`) })),
    });
    return [
      { key: 'rounds', type: 'number', min: 1, max: 6, step: 1, default: 3 },
      { ...pick('wind', WINDS), default: 'windy' },
      { key: 'length', type: 'number', min: 12, max: 30, step: 3, default: 18, unit: 'm' },
      pick('control', CONTROLS),
      { key: 'how', type: 'info', icon: '📱', text: i18n.t('rope.settings.how', { n: ROPES }) },
    ];
  },

  create(ctx, settings) {
    return new Rope(ctx, {
      ...settings,
      wind: WINDS.includes(settings.wind) ? settings.wind : 'windy',
      control: CONTROLS.includes(settings.control) ? settings.control : 'free',
    });
  },
};
export default rope;
