/**
 * The training mode of Kanu-Cup: no race. One tester's boat lies on its spot in the river, the TV
 * and the phone show how to move the phone (left, right, taking turns), the tester paddles like
 * that for a few seconds while the phone records its sensors, and then keeps the recording (it is
 * saved, training.ts) or deletes it and does the test again. A round is one test of each kind.
 */
import { RoundGame } from '../base.ts';
import type { HostMsg } from '../../types.ts';
import {
  pull,
  stepOnSpot,
  stroke,
  trainingSpot,
  KANU_TESTS,
  REC_MAX_SAMPLES,
  STROKE_GAP_MS,
  TICK_MS,
  type Boat,
  type BoatInfo,
  type Calibration,
  type KanuMsg,
  type KanuPlayerView,
  type KanuRecHead,
  type KanuSettings,
  type KanuTypes,
} from '../../../shared/games/kanu.ts';
import { saveTraining } from '../../kit/training.ts';
import { PullLimit } from './pulls.ts';
import { cleanPiece, type KanuTrainingFile, type StrokeFate } from './training.ts';

/** the paddle is set up: a moment to read it */
const READY_MS = 1_500;
/** the animation of the movement before the tester paddles */
const DEMO_MS = 5_000;
const PADDLE_MS = 10_000;
/** markers and logged strokes per recording at most */
const MAX_MARKS = 1000;
const MAX_CALS = 20;

/** The phone's recording of a test, as its pieces come in. */
interface Rec {
  head: KanuRecHead;
  parts: number;
  samples: number[][];
  events: { t: number; e: string }[];
  cals: { t: number; cal: Calibration }[];
  /** the last piece is there */
  done: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export class KanuTraining extends RoundGame<KanuTypes, KanuSettings> {
  tester = '';
  info!: BoatInfo;
  spot = trainingSpot();
  boat: Boat = { x: this.spot.x, y: this.spot.y, h: this.spot.h, v: 0, side: 0, w: 0 };
  ready = false;
  buttons = false;
  /** the test of this round (index of KANU_TESTS) */
  at = 0;
  /** every attempt has its own number: recordings and answers of an older one are ignored */
  run = 0;
  goAt = 0;
  endsAt = 0;
  rec: Rec | null = null;
  log: [number, number, StrokeFate][] = [];
  saved = 0;
  strokeCount = 0;
  lastStroke = 0;
  limit = new PullLimit();
  /** every pull the boat took: [when, side, metres] */
  pulled: [number, number, number][] = [];
  strokes: [string, number][] = [];
  lean = 0;
  saveState: 'idle' | 'saving' | 'failed' = 'idle';
  stopTick: (() => void) | null = null;
  over = false;

  override start() {
    this.tester = this.ctx.participants()[0];
    this.info = {
      team: 0,
      name: this.pname(this.tester),
      color: '#ff4057',
      lane: 0,
      crew: [this.tester],
    };
    this.phase = 'calib';
    this.calibViews();
  }

  calibViews() {
    this.ctx.host({
      screen: 'calib',
      key: 'calib',
      endsAt: null,
      boats: [this.info],
      ready: this.ready ? [this.tester] : [],
      buttons: this.buttons ? [this.tester] : [],
    });
    this.ctx.player(this.tester, {
      screen: 'calib',
      key: 'calib',
      team: this.info,
      ready: this.ready,
    });
  }

  // ------------------------------------------------------------------ the tests

  startTest() {
    this.phase = 'test';
    this.run++;
    this.rec = null;
    this.log = [];
    this.pulled = [];
    this.limit = new PullLimit();
    this.lastStroke = 0;
    this.saveState = 'idle';
    this.goAt = Date.now() + DEMO_MS;
    this.endsAt = this.goAt + PADDLE_MS;
    this.views();
    if (!this.stopTick) this.nextTick();
    // strokes of the last moment may still be on their way
    this.after(this.endsAt - Date.now() + this.ctx.grace(), () => this.review());
  }

  review() {
    this.stopTimer();
    this.phase = 'review';
    this.views();
  }

  /** The next test, or the end of the round. */
  next() {
    this.rec = null;
    if (++this.at < KANU_TESTS.length) return this.startTest();
    this.phase = 'done';
    this.views();
  }

  views() {
    const test = KANU_TESTS[Math.min(this.at, KANU_TESTS.length - 1)];
    const which = { test, n: this.at + 1, total: KANU_TESTS.length };
    const times = { goAt: this.goAt, endsAt: this.endsAt };
    const step = this.phase as 'test' | 'review' | 'done';
    this.ctx.host({
      screen: 'training',
      key: 'training',
      step,
      boat: this.info,
      row: this.row(),
      ...which,
      ...times,
      saved: this.saved,
    });
    this.ctx.player(this.tester, this.testerView(step, which, times));
  }

  testerView(
    step: 'test' | 'review' | 'done',
    which: { test: (typeof KANU_TESTS)[number]; n: number; total: number },
    times: { goAt: number; endsAt: number },
  ): KanuPlayerView {
    const run = this.run;
    if (step === 'test')
      return { screen: 'test', key: `test${run}`, team: this.info, run, ...which, ...times };
    if (step === 'done') return { screen: 'trained', key: `trained${run}`, saved: this.saved };
    const count = (side: number) => this.log.filter((s) => s[1] === side && s[2] === 'ok').length;
    return {
      screen: 'review',
      key: `review${run}`,
      run,
      ...which,
      left: count(-1),
      right: count(1),
      state: this.saveState !== 'idle' ? this.saveState : this.rec?.done ? 'ready' : 'waiting',
    };
  }

  row(): [number, number, number, number, number, number] {
    const b = this.boat;
    return [0, r2(b.x), r2(b.y), Math.round(b.h * 1000), Math.round(b.v * 100), 0];
  }

  nextTick() {
    this.stopTick = this.ctx.timer(TICK_MS, () => {
      const dt = TICK_MS / 1000;
      const b = this.boat;
      stepOnSpot(b, this.spot, dt);
      // before the tester paddles the boat turns back downstream
      if (this.phase === 'test' && Date.now() < this.goAt) {
        const off = Math.atan2(Math.sin(b.h - this.spot.h), Math.cos(b.h - this.spot.h));
        b.h -= off * Math.min(1, dt * 2);
      }
      this.ctx.hostEvent({
        e: 'tick',
        b: [this.row()],
        s: this.strokes,
        l: [[this.tester, Math.round(this.lean * 100)]],
      });
      this.strokes = [];
      this.nextTick();
    });
  }

  // ------------------------------------------------------------------ the phone

  onPlayer(pid: string, msg: KanuMsg) {
    if (pid !== this.tester || !msg || typeof msg !== 'object') return;
    switch (msg.a) {
      case 'ready':
        this.ready = true;
        this.buttons = msg.buttons === true;
        if (this.phase !== 'calib') return;
        this.calibViews();
        this.after(READY_MS, () => this.startTest());
        break;
      case 'recal':
        this.ready = false;
        if (this.phase !== 'calib') return;
        this.stopTimer();
        this.calibViews();
        break;
      case 'stroke':
        this.onStroke(Number(msg.side) < 0 ? -1 : 1, Number(msg.p));
        break;
      case 'pull':
        this.onPull(Number(msg.side) < 0 ? -1 : 1, msg.d, msg.start === true);
        break;
      case 'lean': {
        const v = Number(msg.v);
        if (Number.isFinite(v)) this.lean = Math.max(-1.5, Math.min(1.5, v));
        break;
      }
      case 'rec':
        this.onPiece(msg as unknown as Record<string, unknown>);
        break;
      case 'keep':
        if (this.answers(msg.run) && this.rec?.done) this.keep(this.rec);
        break;
      case 'drop':
        if (this.answers(msg.run)) this.startTest();
        break;
      case 'more':
        if (this.phase !== 'done') return;
        this.at = 0;
        this.startTest();
        break;
      case 'done':
        if (this.phase === 'done') this.finishTraining();
        break;
      default:
    }
  }

  /** The tester may decide about the recording of this run now. */
  answers(run: unknown) {
    return this.phase === 'review' && run === this.run && this.saveState !== 'saving';
  }

  onStroke(side: -1 | 1, power: number) {
    if (this.phase !== 'test') return;
    // when the tester paddled, not when it arrived (as in a race)
    const at = this.ctx.actedAt(this.tester);
    const gap = at - this.lastStroke < STROKE_GAP_MS - 30;
    const fate: StrokeFate =
      at < this.goAt ? 'early' : at > this.endsAt ? 'late' : gap ? 'gap' : 'ok';
    if (this.log.length < MAX_MARKS) this.log.push([at, side, fate]);
    if (fate !== 'ok') return;
    this.lastStroke = at;
    stroke(this.boat, side, Number.isFinite(power) ? power : 1, 1);
    this.strokes.push([this.tester, side]);
    this.strokeCount++;
  }

  /** A part of a stroke from the sensors; its beginning is logged as the stroke. */
  onPull(side: -1 | 1, metres: unknown, start: boolean) {
    if (this.phase !== 'test') return;
    const at = this.ctx.actedAt(this.tester);
    const fate: StrokeFate = at < this.goAt ? 'early' : at > this.endsAt ? 'late' : 'ok';
    if (start && this.log.length < MAX_MARKS) this.log.push([at, side, fate]);
    if (fate !== 'ok') return;
    const d = this.limit.take(metres, at);
    if (!d) return;
    pull(this.boat, side, d, 1);
    if (this.pulled.length < MAX_MARKS) this.pulled.push([at, side, d]);
    if (!start) return;
    this.strokes.push([this.tester, side]);
    this.strokeCount++;
  }

  /** A piece of the recording; the last one comes when the phone has left the test's screen. */
  onPiece(msg: Record<string, unknown>) {
    const piece = cleanPiece(msg);
    if (!piece || piece.run !== this.run) return;
    if (this.phase !== 'test' && this.phase !== 'review') return;
    if (piece.part === 0 && !this.rec?.done)
      this.rec = { head: piece.head!, parts: 0, samples: [], events: [], cals: [], done: false };
    const rec = this.rec;
    // pieces come in order (one socket); a gap: the rest is not added
    if (!rec || rec.done || piece.part !== rec.parts) return;
    rec.parts++;
    rec.samples.push(...piece.samples.slice(0, REC_MAX_SAMPLES - rec.samples.length));
    rec.events.push(...piece.events.slice(0, MAX_MARKS - rec.events.length));
    if (piece.cal && rec.cals.length < MAX_CALS) {
      const t = piece.events.find((e) => e.e === 'recal')?.t ?? rec.samples.at(-1)?.[0] ?? 0;
      rec.cals.push({ t, cal: piece.cal });
    }
    if (!piece.last) return;
    rec.done = true;
    if (this.phase === 'review') this.views();
  }

  keep(rec: Rec) {
    const { clock } = rec.head;
    const test = KANU_TESTS[this.at];
    const file: KanuTrainingFile = {
      v: 2,
      game: 'kanu',
      at: new Date().toISOString(),
      player: { id: this.tester, name: this.pname(this.tester) },
      device: { ua: rec.head.ua },
      test,
      run: this.run,
      head: rec.head,
      cals: rec.cals,
      goAt: this.goAt - clock,
      endsAt: this.endsAt - clock,
      samples: rec.samples,
      events: rec.events,
      strokes: this.log.map(([t, side, fate]) => [t - clock, side, fate]),
      pulls: this.pulled.map(([t, side, d]) => [t - clock, side, Math.round(d * 1000) / 1000]),
      cut: clock > this.goAt,
      label: { confirmed: true },
    };
    this.saveState = 'saving';
    this.views();
    saveTraining(this.ctx.config.dataDir, 'kanu', file, test).then(
      () => {
        if (this.over) return;
        this.saved++;
        this.next();
      },
      (e) => {
        console.warn('[kanu] training data not saved:', (e as Error).message);
        if (this.over) return;
        this.saveState = 'failed';
        this.views();
      },
    );
  }

  finishTraining() {
    this.ctx.stat(this.tester, 'strokes', this.strokeCount);
    this.ctx.finish([
      {
        id: this.tester,
        score: this.saved,
        label: this.ctx.t('kanu.training.saved', { n: this.saved }),
      },
    ]);
  }

  /** "Weiter" on the TV: on without waiting; an open recording is not kept. */
  override onHost(msg: HostMsg<KanuTypes>) {
    if ((msg as { a?: unknown }).a !== 'next') return;
    if (this.phase === 'calib') this.startTest();
    else if (this.phase === 'test') this.review();
    else if (this.phase === 'review' && this.saveState !== 'saving') this.next();
    else if (this.phase === 'done') this.finishTraining();
  }

  onJoin() {
    return false;
  }

  override dispose() {
    this.over = true;
    super.dispose();
    this.stopTick?.();
  }
}
