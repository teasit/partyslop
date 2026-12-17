import { RoundGame } from '../base.ts';
import type { GameDef, HostMsg } from '../../types.ts';
import type { SchemaField } from '../../../shared/protocol.ts';
import {
  boatLen,
  buildCourse,
  gateX,
  laneX,
  placePoints,
  pull,
  stepBoat,
  stroke,
  toGo,
  MAX_BOATS,
  MAX_CREW,
  STROKE_GAP_MS,
  TICK_MS,
  type BoatInfo,
  type BoatRow,
  type BoatState,
  type Course,
  type KanuMsg,
  type KanuPlayerView,
  type KanuSettings,
  type KanuTypes,
  type RaceResult,
  type TeamScore,
} from '../../../shared/games/kanu.ts';
import { kanuBot } from './bot.ts';
import { PullLimit } from './pulls.ts';
import { KanuTraining } from './practice.ts';
import { trainingRow } from './training.ts';

const INTRO_MS = 12_000;
/** at most this long for the calibration (the host can go on earlier) */
const CALIB_MS = 90_000;
/** everybody ready: a moment to see it on the TV */
const READY_MS = 2_000;
/** the countdown before the start */
const COUNTDOWN_MS = 4_000;
/** after the last boat is through */
const AFTER_MS = 2_500;
const RESULT_MS = 12_000;
/** players' paddle positions are sent on with the ticks */
const PHONE_EVERY = 5;

const r2 = (n: number) => Math.round(n * 100) / 100;

interface Crew {
  info: BoatInfo;
  boat: BoatState;
  score: number;
}

/**
 * Kanu-Cup: every team is one boat, every phone a paddle. The server simulates the boats on the
 * course (shared/games/kanu.ts) 20 times a second, the TV draws them in split screen.
 */
class Kanu extends RoundGame<KanuTypes, KanuSettings> {
  crews: Crew[] = [];
  teamOf = new Map<string, Crew>();
  ready = new Set<string>();
  buttons = new Set<string>();
  race = 0;
  course: Course | null = null;
  goAt = 0;
  endsAt = 0;
  calibEndsAt = 0;
  results: RaceResult[] = [];
  lastStroke = new Map<string, number>();
  pulls = new Map<string, PullLimit>();
  strokes: [string, number][] = [];
  lean = new Map<string, number>();
  tickN = 0;
  stopTick: (() => void) | null = null;
  stopRace: (() => void) | null = null;
  ending = false;
  /** per player: strokes this game (stats) */
  strokeCount = new Map<string, number>();

  override start() {
    const teams = this.ctx.teams().filter((t) => t.members.length);
    const list = teams.length
      ? teams.slice(0, MAX_BOATS)
      : // no teams (shouldn't happen – Kanu is a team game): everybody in one boat
        [{ id: 0, name: 'Kanu', color: '#ff4057', members: this.ctx.participants() }];
    this.crews = list.map((t, lane) => ({
      info: {
        team: t.id,
        name: t.name,
        color: t.color,
        lane,
        crew: t.members.slice(0, MAX_CREW),
      },
      boat: this.freshBoat(lane, Math.min(MAX_CREW, t.members.length)),
      score: 0,
    }));
    for (const c of this.crews) for (const pid of c.info.crew) this.teamOf.set(pid, c);
    this.initScores();
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      endsAt: Date.now() + INTRO_MS,
      races: this.s.races,
      length: this.s.length,
      boats: this.boats(),
    });
    this.ctx.allPlayers((pid) => ({ screen: 'intro', key: 'intro', team: this.infoOf(pid) }));
    this.after(INTRO_MS, () => this.calibrate());
  }

  freshBoat(lane: number, crew: number): BoatState {
    return {
      x: 0,
      y: 0,
      h: 0,
      v: 0,
      side: 0,
      w: 0,
      lane,
      crew: Math.max(1, crew),
      finished: null,
      buoyHits: 0,
      boomHits: 0,
      bumpCool: 0,
    };
  }

  boats(): BoatInfo[] {
    return this.crews.map((c) => c.info);
  }

  infoOf(pid: string): BoatInfo | null {
    return this.teamOf.get(pid)?.info ?? null;
  }

  // ------------------------------------------------------------------ calibration

  calibrate() {
    this.phase = 'calib';
    this.calibEndsAt = Date.now() + CALIB_MS;
    this.after(CALIB_MS, () => this.startRace());
    this.calibViews();
    this.checkReady();
  }

  calibViews() {
    this.ctx.host({
      screen: 'calib',
      key: 'calib',
      endsAt: this.calibEndsAt,
      boats: this.boats(),
      ready: [...this.ready],
      buttons: [...this.buttons],
    });
    this.ctx.allPlayers((pid) => ({
      screen: 'calib',
      key: 'calib',
      team: this.infoOf(pid),
      ready: this.ready.has(pid),
    }));
  }

  /** Everybody (online) is ready: start soon. */
  checkReady() {
    if (this.phase !== 'calib') return;
    const online = this.ctx.onlineParticipants().filter((p) => this.teamOf.has(p));
    if (online.length && online.every((p) => this.ready.has(p)))
      this.after(READY_MS, () => this.startRace());
  }

  // ------------------------------------------------------------------ the race

  startRace() {
    this.race++;
    this.phase = 'race';
    this.ending = false;
    const seed = (Math.random() * 2 ** 31) | 0;
    const c = buildCourse(seed, this.s.length, this.crews.length);
    this.course = c;
    for (const crew of this.crews) {
      const b = this.freshBoat(crew.info.lane, crew.boat.crew);
      b.y = -boatLen(b.crew) / 2 - 0.3;
      b.x = laneX(c, crew.info.lane, 0);
      crew.boat = b;
    }
    this.lean.clear();
    this.strokes = [];
    this.goAt = Date.now() + COUNTDOWN_MS;
    this.endsAt = this.goAt + this.s.timeLimit * 1000;
    this.stopTimer();
    // the race is not a pending step: "Weiter" on the TV doesn't end it
    this.stopRace?.();
    this.stopRace = this.ctx.timer(this.endsAt - Date.now(), () => this.endRace());
    this.raceViews();
    this.loop();
  }

  raceViews() {
    const c = this.course!;
    const finished: Record<number, number> = {};
    for (const crew of this.crews)
      if (crew.boat.finished !== null) finished[crew.info.team] = crew.boat.finished;
    this.ctx.host({
      screen: 'race',
      key: `race${this.race}`,
      race: this.race,
      races: this.s.races,
      seed: c.seed,
      length: c.length,
      boats: this.boats(),
      rows: this.rows(),
      goAt: this.goAt,
      endsAt: this.endsAt,
      finished,
    });
    this.ctx.allPlayers((pid) => this.raceView(pid));
  }

  raceView(pid: string): KanuPlayerView {
    const mine = this.teamOf.get(pid);
    return {
      screen: 'race',
      key: `race${this.race}`,
      team: mine?.info ?? null,
      race: this.race,
      races: this.s.races,
      length: this.course!.length,
      goAt: this.goAt,
      endsAt: this.endsAt,
      finished: mine?.boat.finished ?? null,
    };
  }

  rows(): BoatRow[] {
    return this.crews.map((c) => [
      c.info.team,
      r2(c.boat.x),
      r2(c.boat.y),
      Math.round(c.boat.h * 1000),
      Math.round(c.boat.v * 100),
      c.boat.finished !== null ? 1 : 0,
    ]);
  }

  loop() {
    this.stopTick?.();
    this.stopTick = this.ctx.timer(TICK_MS, () => {
      if (this.phase !== 'race') return;
      this.tick(TICK_MS / 1000);
      this.loop();
    });
  }

  tick(dt: number) {
    const c = this.course!;
    const now = Date.now();
    const t = now - this.goAt;
    for (const crew of this.crews) {
      const b = crew.boat;
      if (t < 0) continue;
      const ev = stepBoat(c, b, dt, t);
      if (ev.bump) {
        this.ctx.hostEvent({ e: 'bump', team: crew.info.team, kind: ev.bump });
        for (const pid of crew.info.crew) this.ctx.playerEvent(pid, { e: 'bump', kind: ev.bump });
      }
      if (ev.finished) this.finishBoat(crew);
    }
    this.ctx.hostEvent({
      e: 'tick',
      b: this.rows(),
      s: this.strokes,
      l: [...this.lean].map(([pid, v]) => [pid, Math.round(v * 100)]),
    });
    this.strokes = [];
    if (++this.tickN % PHONE_EVERY === 0) this.phoneTicks();
  }

  /** Every phone: its boat (metres to go, speed, place, where the target lies). */
  phoneTicks() {
    const c = this.course!;
    const order = this.placing();
    for (const crew of this.crews) {
      const b = crew.boat;
      const place = order.indexOf(crew) + 1;
      const ev = {
        e: 'boat' as const,
        togo: Math.round(toGo(c, b)),
        v: Math.round(b.v * 10) / 10,
        place,
        aim: Math.round(aimOf(c, b) * 100) / 100,
      };
      for (const pid of crew.info.crew) this.ctx.playerEvent(pid, ev);
    }
  }

  /** The boats in their order right now: through the gate by time, then by metres to go. */
  placing(): Crew[] {
    const c = this.course!;
    return [...this.crews].sort((a, b) => {
      const fa = a.boat.finished,
        fb = b.boat.finished;
      if (fa !== null && fb !== null) return fa - fb;
      if (fa !== null) return -1;
      if (fb !== null) return 1;
      return toGo(c, a.boat) - toGo(c, b.boat);
    });
  }

  finishBoat(crew: Crew) {
    const place = this.crews.filter((c) => c.boat.finished !== null).length;
    this.ctx.hostEvent({
      e: 'finish',
      team: crew.info.team,
      time: crew.boat.finished!,
      place,
    });
    this.ctx.allPlayers((pid) => this.raceView(pid));
    if (crew.boat.boomHits === 0 && crew.boat.buoyHits === 0)
      for (const pid of crew.info.crew) this.ctx.unlock(pid, 'clean');
    if (this.crews.every((c) => c.boat.finished !== null) && !this.ending) {
      this.ending = true;
      this.stopRace?.();
      this.stopRace = this.ctx.timer(AFTER_MS, () => this.endRace());
    }
  }

  endRace() {
    if (this.phase !== 'race') return;
    this.phase = 'result';
    this.stopTick?.();
    this.stopRace?.();
    const c = this.course!;
    const order = this.placing();
    this.results = order.map((crew, i) => {
      const done = crew.boat.finished !== null;
      const pts = placePoints(i + 1, this.crews.length, done);
      crew.score += pts;
      for (const pid of crew.info.crew) {
        this.addScore(pid, pts);
        if (done) this.ctx.stat(pid, 'gates');
      }
      return {
        team: crew.info.team,
        place: i + 1,
        time: crew.boat.finished,
        short: done ? 0 : Math.round(toGo(c, crew.boat)),
        pts,
        boomHits: crew.boat.boomHits,
        buoyHits: crew.boat.buoyHits,
      };
    });
    // a single paddler beat a crew
    const first = order[0];
    if (
      first.boat.finished !== null &&
      first.info.crew.length === 1 &&
      this.crews.some((c) => c !== first && c.info.crew.length > 1)
    )
      this.ctx.unlock(first.info.crew[0], 'solo');
    for (const crew of this.crews)
      if (crew.boat.boomHits >= 5) for (const pid of crew.info.crew) this.ctx.unlock(pid, 'bonk');
    const last = this.race >= this.s.races;
    const endsAt = Date.now() + RESULT_MS;
    this.ctx.host({
      screen: 'result',
      key: `result${this.race}`,
      race: this.race,
      races: this.s.races,
      length: c.length,
      results: this.results,
      teams: this.teamScores(),
      boats: this.boats(),
      last,
      endsAt,
    });
    this.ctx.allPlayers((pid) => this.resultView(pid));
    const winner = order[0];
    if (winner.boat.finished !== null)
      this.ctx.moderate({
        kind: 'race',
        what: `Rennen ${this.race} von ${this.s.races} ist vorbei. ${winner.info.name} war zuerst durchs Tor.`,
        facts: {
          ergebnis: this.results.map((r) => ({
            team: this.crews.find((c) => c.info.team === r.team)?.info.name,
            platz: r.place,
            sekunden: r.time !== null ? Math.round(r.time / 100) / 10 : null,
            gegenDenBaumstamm: r.boomHits,
          })),
        },
        weight: 0.5,
        stale: () => this.phase !== 'result',
      });
    this.after(RESULT_MS, () => (last ? this.finishGame() : this.startRace()));
  }

  resultView(pid: string): KanuPlayerView {
    const mine = this.teamOf.get(pid);
    return {
      screen: 'result',
      key: `result${this.race}`,
      team: mine?.info ?? null,
      result: this.results.find((r) => r.team === mine?.info.team) ?? null,
      boats: this.crews.length,
      last: this.race >= this.s.races,
    };
  }

  teamScores(): TeamScore[] {
    return this.crews.map((c) => ({
      team: c.info.team,
      name: c.info.name,
      color: c.info.color,
      members: c.info.crew,
      score: c.score,
    }));
  }

  finishGame() {
    this.phase = 'done';
    for (const [pid, n] of this.strokeCount) this.ctx.stat(pid, 'strokes', n);
    const solo = this.crews.length === 1;
    this.ctx.finish(
      [...this.scores].map(([pid, score]) => ({
        id: pid,
        score,
        label: this.ctx.t('kanu.label', { n: score }),
      })),
      solo ? undefined : { teams: this.teamScores().map((t) => ({ id: t.team, score: t.score })) },
    );
  }

  // ------------------------------------------------------------------ the phones

  onPlayer(pid: string, msg: KanuMsg) {
    if (!msg || typeof msg !== 'object') return;
    const crew = this.teamOf.get(pid);
    if (!crew) return;
    switch (msg.a) {
      case 'ready': {
        if (this.ready.has(pid) && this.buttons.has(pid) === !!msg.buttons) return;
        this.ready.add(pid);
        if (msg.buttons) this.buttons.add(pid);
        else this.buttons.delete(pid);
        if (this.phase === 'calib') {
          this.calibViews();
          this.checkReady();
        }
        break;
      }
      case 'recal': {
        // only matters while the others wait; in a race the boat simply goes on
        this.ready.delete(pid);
        if (this.phase === 'calib') this.calibViews();
        break;
      }
      case 'stroke': {
        if (this.phase !== 'race') return;
        const side = Number(msg.side) < 0 ? -1 : 1;
        // when the player paddled, not when it arrived: strokes that bunch up on the way still count
        const at = this.ctx.actedAt(pid);
        if (at < this.goAt) return;
        const p = Number(msg.p);
        if (at - (this.lastStroke.get(pid) || 0) < STROKE_GAP_MS - 30) return;
        this.lastStroke.set(pid, at);
        if (crew.boat.finished !== null) return;
        stroke(crew.boat, side, Number.isFinite(p) ? p : 1, this.aboard(crew));
        this.countStroke(pid, side);
        break;
      }
      case 'pull': {
        if (this.phase !== 'race') return;
        const side = Number(msg.side) < 0 ? -1 : 1;
        const at = this.ctx.actedAt(pid);
        if (at < this.goAt || crew.boat.finished !== null) return;
        let limit = this.pulls.get(pid);
        if (!limit) this.pulls.set(pid, (limit = new PullLimit()));
        const d = limit.take(msg.d, at);
        if (!d) return;
        pull(crew.boat, side, d, this.aboard(crew));
        // the TV shows and the stats count a stroke when it begins
        if (msg.start !== true || at - (this.lastStroke.get(pid) || 0) < STROKE_GAP_MS - 30) return;
        this.lastStroke.set(pid, at);
        this.countStroke(pid, side);
        break;
      }
      case 'lean': {
        const v = Number(msg.v);
        if (Number.isFinite(v)) this.lean.set(pid, Math.max(-1.5, Math.min(1.5, v)));
        break;
      }
      default:
    }
  }

  /** The paddlers who are online (a dropped phone doesn't slow the boat). */
  aboard(crew: Crew) {
    return Math.max(1, crew.info.crew.filter((m) => this.ctx.isOnline(m)).length);
  }

  countStroke(pid: string, side: -1 | 1) {
    this.strokes.push([pid, side]);
    this.strokeCount.set(pid, (this.strokeCount.get(pid) || 0) + 1);
  }

  override onHost(msg: HostMsg<KanuTypes>) {
    // "Weiter" during a race ends it (e.g. a boat that will never make it)
    if ((msg as { a?: unknown }).a === 'next' && this.phase === 'race') this.endRace();
    else super.onHost(msg);
  }

  onJoin() {
    // the boats are manned: late joiners watch
    return false;
  }

  onLeave(pid: string) {
    this.lean.delete(pid);
    this.checkReady();
  }

  override onReconnect(pid: string) {
    if (this.phase === 'calib') this.calibViews();
    void pid;
  }

  override dispose() {
    super.dispose();
    this.stopTick?.();
    this.stopRace?.();
  }
}

/**
 * Where the boat should head (radians from its heading, + to the right): towards the gate on the
 * last metres, otherwise along the middle of its lane a bit ahead.
 */
export function aimOf(c: Course, b: BoatState): number {
  const ahead = 14;
  const ty = Math.min(c.length + 2, b.y + ahead);
  const near = c.length - b.y < 35;
  const tx = near ? gateX(c, b.lane) : laneX(c, b.lane, ty);
  const want = Math.atan2(tx - b.x, ty - b.y);
  let d = want - b.h;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return d;
}

const kanu: GameDef<KanuSettings, KanuTypes> = {
  id: 'kanu',
  order: 155,
  icon: '🛶',
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  // boats on the water in real time: no pause
  pausable: false,
  minPlayers: 1,
  maxPlayers: MAX_BOATS * MAX_CREW,
  teams: { min: 1, max: MAX_BOATS, minPerTeam: 1 },
  solo: (settings) => settings.training === true,
  needs: ['motion'],
  screen: 'shared',
  moderator: {
    talk: 0.3,
    about:
      'Kanu-Cup: Teams paddeln in Kanus um die Wette, jedes Handy ist ein Paddel. Am Ende muss man durch ein enges Tor im Baumstamm.',
  },
  achievements: [
    { id: 'solo', icon: '🛶' },
    { id: 'clean', icon: '🎯' },
    { id: 'bonk', icon: '🪵', secret: true },
  ],
  stats: ['strokes', 'gates'],
  bot: kanuBot,
  training: { row: trainingRow },

  settingsSchema({ config, i18n }) {
    const t = i18n.t;
    const secure = config.httpsPort > 0 || config.publicUrl.startsWith('https://');
    const fields: SchemaField[] = [
      { key: 'races', type: 'number', min: 1, max: 5, step: 1, default: 2 },
      { key: 'length', type: 'number', min: 60, max: 400, step: 20, default: 140, unit: 'm' },
      { key: 'timeLimit', type: 'number', min: 60, max: 300, step: 30, default: 150, unit: 's' },
      { key: 'how', type: 'info', icon: '📱', text: t('kanu.settings.how') },
      // training mode: no race, one tester paddles as told (practice.ts; data on the admin page)
      { key: 'training', type: 'bool', default: false },
      { key: 'trainingInfo', type: 'info', icon: '🧪', text: t('kanu.settings.trainingInfo') },
    ];
    if (!secure)
      fields.push({
        key: 'sensors',
        type: 'info',
        icon: '⚠️',
        text: t('kanu.noHttps'),
        warn: true,
      });
    return fields;
  },

  create(ctx, settings) {
    return settings.training ? new KanuTraining(ctx, settings) : new Kanu(ctx, settings);
  },
};
export default kanu;
