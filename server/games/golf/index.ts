import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { autoSwing, dropFrom, fairwayDrop, launchOf, simulate } from './sim.ts';
import { golfBot } from './bot.ts';
import {
  CALIB_SWINGS,
  CLUBS,
  GIMME,
  MAX_OVER,
  PUTTER,
  REACTION,
  SHOT_FPS,
  aimFrom,
  diagnose,
  makeHole,
  makeRange,
  parOf,
  recommendClub,
  scoreName,
  surfaceAt,
  toParText,
  type BallState,
  type GolfCard,
  type GolfMsg,
  type GolfPhase,
  type GolfRelief,
  type GolfSettings,
  type GolfTurn,
  type GolfTypes,
  type Hole,
  type PracticeLite,
  type RangeProgress,
  type PracticeShot,
  type ShotLite,
  type ShotResult,
  type Wind,
} from '../../../shared/games/golf.ts';
import { TRACE_MS, type GolfSwing, type SwingTrace } from '../../../shared/golf-swing.ts';
import type { Pose } from '../../../shared/items.ts';
import type { GameDef } from '../../types.ts';
import type { SchemaField } from '../../../shared/protocol.ts';

/** the driving range before the round: calibrate, warm up, say "ready" – this long at most */
const CALIB_MS = 240_000;
/** one practice shot per player at most this often */
const PRACTICE_MS = 1_200;
/** the practice range (flat, nothing in the way) */
const RANGE = makeRange();
const CALM: Wind = { speed: 0, dir: 0 };
const FLYOVER_MS = 6_500;
/** after the ball came to rest */
const REST_MS = 2_600;
/** extra time to celebrate a holed ball */
const HOLED_MS = 2_600;
const CARD_MS = 8_000;
const END_MS = 7_000;
/** offline players play automatically after this long */
const OFFLINE_MS = 2_500;
/** a player still swinging when the time runs out gets this much longer */
const GRACE_MS = 4_000;

/**
 * Golf: a round over a few generated holes. Everybody tees off (honour: the best score of the last
 * hole first), then the player farthest from the pin plays. The phone measures the swing
 * (shared/golf-swing.ts), the server flies the ball (sim.ts) and keeps the score, the TV replays it.
 */
class Golf extends RoundGame<GolfTypes, GolfSettings> {
  order: string[];
  seed = Math.floor(Math.random() * 1e9);
  holeN = 0;
  hole!: Hole;
  pars: number[];
  wind: Wind = { speed: 0, dir: 0 };
  balls = new Map<string, BallState>();
  /** each player's last shot, without the flight: shown on the phone while waiting */
  lastShot = new Map<string, ShotLite>();
  /** strokes per hole per player */
  scores2 = new Map<string, (number | null)[]>();
  calibrated = new Set<string>();
  lefty = new Map<string, boolean>();
  turn: GolfTurn | null = null;
  shot: ShotResult | null = null;
  shotId = 0;
  turnCancel: (() => void) | null = null;
  /** the player is swinging (live poses arrive): don't cut the swing off at the end of the time */
  swingingAt = 0;
  lastPose = 0;
  lastAim = 0;
  /** the tee order of the current hole */
  teeOrder: string[];
  water = new Map<string, number>();
  /** who may drop on the fairway at their next turn, and where */
  relief = new Map<string, { why: GolfRelief['why']; cost: 0 | 1; to: [number, number] }>();
  /** counts the drops: a turn after a drop is a new screen on the phone */
  drops = 0;
  endsAt: number | null = null;
  /** the range: the last practice shot of each player, when they last shot or swung */
  practice = new Map<string, PracticeShot>();
  practiceAt = new Map<string, number>();
  poseAt = new Map<string, number>();
  practiceId = 0;
  progress = new Map<string, RangeProgress>();

  constructor(ctx: Golf['ctx'], s: GolfSettings) {
    super(ctx, s);
    this.order = shuffle(ctx.participants());
    this.teeOrder = [...this.order];
    this.pars = Array.from({ length: s.holes }, (_, i) => parOf(this.seed, i));
    for (const pid of this.order) this.scores2.set(pid, Array(s.holes).fill(null));
  }

  override start() {
    this.phase = 'calib';
    this.endsAt = Date.now() + CALIB_MS;
    // bots calibrate at once (bot.ts), phones without sensors confirm the meter
    this.broadcast();
    this.after(CALIB_MS, () => this.startHole(0));
    this.checkCalibrated();
  }

  checkCalibrated() {
    if (this.phase !== 'calib') return;
    const open = this.order.filter((pid) => this.ctx.isOnline(pid) && !this.calibrated.has(pid));
    if (!open.length) this.after(1_500, () => this.startHole(0));
  }

  // ------------------------------------------------------------------ holes

  startHole(n: number) {
    this.holeN = n;
    this.hole = makeHole(this.seed, n);
    this.phase = 'flyover';
    this.turn = null;
    this.shot = null;
    this.relief.clear();
    const r = Math.random();
    this.wind = this.s.wind
      ? { speed: Math.round(r * r * 8 * 10) / 10, dir: Math.round(Math.random() * 360 - 180) }
      : { speed: 0, dir: 0 };
    for (const pid of this.order)
      this.balls.set(pid, {
        pid,
        x: 0,
        y: 0,
        lie: 'tee',
        strokes: 0,
        holed: false,
        picked: false,
      });
    // honour: the best score of the last hole tees off first
    if (n > 0) {
      const prev = this.teeOrder;
      this.teeOrder = [...prev].sort(
        (a, b) =>
          (this.scores2.get(a)![n - 1] ?? 99) - (this.scores2.get(b)![n - 1] ?? 99) ||
          prev.indexOf(a) - prev.indexOf(b),
      );
    }
    this.endsAt = Date.now() + FLYOVER_MS;
    this.broadcast();
    this.after(FLYOVER_MS, () => this.nextTurn());
  }

  /** Who plays next: everybody tees off first, then the ball farthest from the pin. */
  nextTurn() {
    const open = this.teeOrder.filter((pid) => {
      const b = this.balls.get(pid)!;
      return !b.holed && !b.picked;
    });
    if (!open.length) return this.holeEnd();
    const onTee = open.filter((pid) => this.balls.get(pid)!.strokes === 0);
    const pid = onTee.length
      ? onTee[0]
      : open.map((p) => ({ p, d: this.dist(this.balls.get(p)!) })).sort((a, b) => b.d - a.d)[0].p;
    this.beginTurn(pid);
  }

  dist(b: { x: number; y: number }) {
    return Math.hypot(this.hole.pin[0] - b.x, this.hole.pin[1] - b.y);
  }

  beginTurn(pid: string) {
    this.phase = 'aim';
    this.shot = null;
    const b = this.balls.get(pid)!;
    const dist = this.dist(b);
    const club = recommendClub(dist, b.lie);
    const relief = this.relief.get(pid);
    const ms = this.ctx.isOnline(pid) ? this.s.shotTime * 1000 : OFFLINE_MS;
    this.turn = {
      pid,
      endsAt: Date.now() + ms,
      strokes: b.strokes,
      lie: b.lie,
      dist: Math.round(dist * 10) / 10,
      club,
      recommended: club,
      aimBase: Math.round(aimFrom(this.hole, b.x, b.y, club) * 10) / 10,
      aim: 0,
      lefty: this.lefty.get(pid) ?? false,
      relief: relief
        ? {
            why: relief.why,
            cost: relief.cost,
            dist: Math.round(this.dist({ x: relief.to[0], y: relief.to[1] })),
          }
        : null,
    };
    this.endsAt = this.turn.endsAt;
    this.swingingAt = 0;
    this.armTimer(ms);
    this.broadcast();
  }

  /**
   * After a shot: may the ball go to the fairway? By the Rules of Golf the water (rule 17) and an
   * unplayable ball (rule 19) cost one stroke, a ball out of bounds two when it is dropped at the
   * fairway instead of played again (model local rule E-5). `shoot` has counted the first stroke
   * of the water and of out of bounds already.
   */
  offerRelief(b: BallState, penalty: ShotResult['penalty'], ref: [number, number]) {
    this.relief.delete(b.pid);
    if (b.holed || b.picked) return;
    const why = penalty ?? (b.lie === 'deep' ? 'deep' : null);
    // the drop beside the water may be on the fairway already
    if (!why || b.lie === 'fairway') return;
    const cost = why === 'water' ? 0 : 1;
    // the extra stroke would end the hole: nothing to gain
    if (b.strokes + cost >= this.hole.par + MAX_OVER) return;
    const to = fairwayDrop(this.hole, ref);
    if (to) this.relief.set(b.pid, { why, cost, to });
  }

  /** The player at turn drops the ball on the fairway and plays on from there. */
  drop(pid: string) {
    const r = this.relief.get(pid);
    if (!r) return;
    this.relief.delete(pid);
    const b = this.balls.get(pid)!;
    b.strokes += r.cost;
    [b.x, b.y] = r.to;
    b.lie = surfaceAt(this.hole, b.x, b.y);
    this.drops++;
    this.beginTurn(pid);
  }

  armTimer(ms: number) {
    this.turnCancel?.();
    this.turnCancel = this.ctx.timer(ms, () => {
      this.turnCancel = null;
      const t = this.turn;
      if (!t || this.phase !== 'aim') return;
      // mid-swing: a moment longer
      if (Date.now() - this.swingingAt < 800 && this.ctx.isOnline(t.pid)) {
        this.armTimer(GRACE_MS);
        return;
      }
      this.autoShot(t.pid);
    });
  }

  autoShot(pid: string) {
    const t = this.turn;
    if (!t || t.pid !== pid) return;
    this.shoot(pid, autoSwing(t.club, t.dist, 0.45), null, true);
  }

  /** Flies the ball of the player at turn and plays it on the TV. */
  shoot(pid: string, swing: GolfSwing, trace: SwingTrace | null, auto = false) {
    const t = this.turn;
    if (this.phase !== 'aim' || !t || t.pid !== pid) return;
    this.turnCancel?.();
    this.turnCancel = null;
    const { ctx } = this;
    const h = this.hole;
    const b = this.balls.get(pid)!;
    const from: [number, number] = [b.x, b.y];
    const fromLie = b.lie;
    const aim = t.aimBase + t.aim;
    const { launch, clubKmh, power } = launchOf(swing, t.club, b.lie, aim);
    const res = simulate(h, from, launch, this.wind);
    let strokes = b.strokes + 1;
    let next: [number, number] = res.to;
    if (res.penalty === 'water') {
      strokes++;
      next = dropFrom(h, res.splash ?? res.to, from);
      const w = (this.water.get(pid) || 0) + 1;
      this.water.set(pid, w);
      if (w === 3) ctx.unlock(pid, 'splash');
    } else if (res.penalty === 'oob') {
      strokes++;
      next = from;
    }
    let holed = res.holed;
    const restDist = Math.hypot(h.pin[0] - res.to[0], h.pin[1] - res.to[1]);
    const gimme = !holed && !res.penalty && restDist < GIMME;
    if (gimme) {
      strokes++;
      holed = true;
    }
    let outcome: ShotResult['outcome'] = null;
    let picked = false;
    if (holed) outcome = scoreName(strokes, h.par);
    else if (strokes >= h.par + MAX_OVER) {
      picked = true;
      outcome = 'picked';
    }
    b.strokes = picked ? h.par + MAX_OVER : strokes;
    b.holed = holed;
    b.picked = picked;
    b.x = holed ? h.pin[0] : next[0];
    b.y = holed ? h.pin[1] : next[1];
    b.lie = holed ? 'green' : surfaceAt(h, b.x, b.y);
    if (holed || picked) this.scores2.get(pid)![this.holeN] = b.strokes;
    this.offerRelief(b, res.penalty, res.splash ?? res.to);

    // stats and achievements
    ctx.stat(pid, 'shots');
    const total = Math.round(res.total);
    if (holed && !gimme && strokes === 1) {
      ctx.unlock(pid, 'hole_in_one');
      ctx.stat(pid, 'holeInOnes');
    }
    if (outcome && outcome !== 'picked' && strokes - h.par <= -1) ctx.stat(pid, 'birdies');
    if (outcome && outcome !== 'picked' && strokes - h.par <= -2) ctx.unlock(pid, 'eagle');
    if (!auto && fromLie === 'tee' && t.club === 0 && !res.penalty && total >= 230)
      ctx.unlock(pid, 'long_drive');
    if (res.holed && fromLie !== 'green' && fromLie !== 'fringe' && t.club !== PUTTER)
      ctx.unlock(pid, 'chip_in');

    // how the golfer takes it
    let pose: Pose = 'idle';
    if (outcome && outcome !== 'picked') pose = REACTION[outcome];
    else if (picked) pose = 'angry';
    else if (res.penalty === 'water') pose = 'sad';
    else if (res.penalty === 'oob') pose = 'angry';
    else if (restDist < 3) pose = 'happy';
    else if (res.lie === 'bunker') pose = 'surprised';
    else if (res.lie === 'deep' || res.lie === 'rough') pose = 'thinking';
    else if (res.lie === 'fairway' || res.lie === 'green') pose = 'proud';

    const ballKmh = Math.round(launch.speed * 3.6);
    this.shot = {
      id: ++this.shotId,
      pid,
      club: t.club,
      from,
      fromLie,
      frames: res.frames,
      events: res.events,
      landAt: res.landAt,
      to: res.to,
      lie: res.lie,
      holed,
      penalty: res.penalty,
      next: [b.x, b.y],
      carry: Math.round(res.carry),
      total,
      ballKmh,
      clubKmh,
      swing: auto ? null : swing,
      trace: auto ? null : trace,
      auto,
      strokes: b.strokes,
      outcome,
      gimme,
      pose,
      aim,
      why: auto
        ? null
        : diagnose({
            swing,
            club: t.club,
            fromLie,
            from,
            aim,
            land: res.land,
            to: res.penalty === 'water' ? (res.splash ?? res.to) : res.to,
            dist: t.dist,
            power,
            wind: this.wind,
            holed: res.holed,
          }),
    };
    {
      const { frames: _f, events: _e, trace: _t, ...lite } = this.shot;
      this.lastShot.set(pid, lite);
    }
    this.moderateShot(this.shot);
    this.turn = null;
    this.phase = 'flight';
    this.endsAt = null;
    this.broadcast();
    const swingMs = trace ? Math.max(0, trace.th.length - trace.impact) * TRACE_MS : 0;
    const flyMs = (res.frames.length / 3 / SHOT_FPS) * 1000;
    this.after(swingMs + flyMs + REST_MS + (outcome ? HOLED_MS : 0), () => this.nextTurn());
  }

  moderateShot(s: ShotResult) {
    const big = s.outcome && s.outcome !== 'par' && s.outcome !== 'bogey';
    if (!big && !s.penalty && s.total < 220) return;
    this.ctx.moderate({
      kind: 'shot',
      what: s.outcome
        ? `${this.pname(s.pid)} hat das Loch beendet: ${s.outcome}${s.gimme ? ' (geschenkter Putt)' : ''}.`
        : s.penalty
          ? `${this.pname(s.pid)} hat den Ball ${s.penalty === 'water' ? 'ins Wasser' : 'ins Aus'} geschlagen.`
          : `${this.pname(s.pid)} hat einen ${s.total}-Meter-Schlag gemacht.`,
      facts: { schlaege: s.strokes, meter: s.total, loch: this.holeN + 1 },
      weight: s.outcome === 'holeInOne' || s.outcome === 'eagle' ? 1 : 0.35,
      stale: () => this.phase !== 'flight',
    });
  }

  holeEnd() {
    this.phase = 'card';
    this.turn = null;
    this.shot = null;
    const last = this.holeN >= this.s.holes - 1;
    this.endsAt = Date.now() + (last ? END_MS : CARD_MS);
    if (last) return this.gameOver();
    this.broadcast();
    this.after(CARD_MS, () => this.startHole(this.holeN + 1));
  }

  gameOver() {
    this.phase = 'done';
    this.turn = null;
    this.endsAt = null;
    this.broadcast();
    const cards = this.order.map((pid) => this.card(pid));
    this.after(END_MS, () =>
      this.ctx.finish(
        cards.map((c) => ({
          id: c.pid,
          score: -c.total,
          rank: 1 + cards.filter((o) => o.total < c.total).length,
          label: this.ctx.t('golf.label', { n: c.total, par: toParText(c.toPar) }),
        })),
      ),
    );
  }

  // ------------------------------------------------------------------ views

  card(pid: string): GolfCard {
    const holes = this.scores2.get(pid) || [];
    let total = 0;
    let toPar = 0;
    holes.forEach((s, i) => {
      if (s === null) return;
      total += s;
      toPar += s - this.pars[i];
    });
    return { pid, holes: [...holes], total, toPar };
  }

  get coursePhase(): GolfPhase {
    return this.phase === 'calib' ? 'flyover' : (this.phase as GolfPhase);
  }

  broadcast() {
    const { ctx } = this;
    const compass = this.s.compass;
    if (this.phase === 'calib') {
      const lite = (p: PracticeShot): PracticeLite => {
        const { frames: _f, trace: _t, ...rest } = p;
        return rest;
      };
      ctx.host({
        screen: 'calib',
        key: 'calib',
        endsAt: this.endsAt ?? Date.now(),
        players: this.order,
        done: [...this.calibrated],
        holes: this.s.holes,
        last: [...this.practice.values()].map(lite),
        progress: [...this.progress.values()],
      });
      ctx.allPlayers((pid) => {
        const p = this.practice.get(pid);
        return {
          screen: 'calib',
          key: 'calib',
          done: this.calibrated.has(pid),
          compass,
          last: p ? lite(p) : null,
        };
      });
      return;
    }
    const cards = this.order.map((pid) => this.card(pid));
    ctx.host({
      screen: 'course',
      key: `hole-${this.holeN}`,
      seed: this.seed,
      hole: this.holeN,
      holes: this.s.holes,
      phase: this.coursePhase,
      endsAt: this.endsAt,
      balls: this.order.map((pid) => ({ ...this.balls.get(pid)! })),
      turn: this.turn,
      shot: this.phase === 'flight' ? this.shot : null,
      cards,
      pars: this.pars,
      wind: this.wind,
      order: this.order,
    });
    const par = this.hole.par;
    ctx.allPlayers((pid) => {
      const card = cards.find((c) => c.pid === pid) || this.card(pid);
      if (this.turn?.pid === pid)
        return {
          screen: 'turn',
          key: `turn-${this.holeN}-${this.shotId}-${this.drops}`,
          hole: this.holeN,
          par,
          turn: this.turn,
          wind: this.wind,
          compass,
        };
      if (this.phase === 'flight' && this.shot?.pid === pid) {
        return {
          screen: 'shot',
          key: `shot-${this.shot.id}`,
          shot: this.lastShot.get(pid)!,
          par,
          card,
        };
      }
      return {
        screen: 'wait',
        key: 'wait',
        turn: this.turn?.pid ?? (this.phase === 'flight' ? (this.shot?.pid ?? null) : null),
        hole: this.holeN,
        holes: this.s.holes,
        par,
        ball: this.balls.get(pid) ?? null,
        card,
        done: this.phase === 'done',
        compass,
        last: this.lastShot.get(pid) ?? null,
      };
    });
  }

  // ------------------------------------------------------------------ messages

  onPlayer(pid: string, msg: GolfMsg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.a === 'calib') {
      this.lefty.set(pid, msg.lefty === true);
      if (msg.sensors === false) this.progress.set(pid, { pid, n: 0, cal: true, meter: true });
      if (this.calibrated.has(pid)) return;
      this.calibrated.add(pid);
      if (this.phase === 'calib') {
        this.broadcast();
        this.checkCalibrated();
      }
      return;
    }
    if (this.phase === 'calib') return this.onRange(pid, msg);
    const t = this.turn;
    if (this.phase !== 'aim' || !t || t.pid !== pid) return;
    switch (msg.a) {
      case 'club': {
        const c = Math.round(Number(msg.club));
        if (!Number.isFinite(c) || c < 0 || c >= CLUBS.length || c === t.club) return;
        const b = this.balls.get(pid)!;
        t.club = c;
        t.aimBase = Math.round(aimFrom(this.hole, b.x, b.y, c) * 10) / 10;
        this.ctx.hostEvent({ e: 'club', pid, club: c, aimBase: t.aimBase });
        this.broadcast();
        break;
      }
      case 'aim': {
        const a = Number(msg.aim);
        const now = Date.now();
        if (!Number.isFinite(a) || now - this.lastAim < 40) return;
        this.lastAim = now;
        t.aim = Math.round(Math.max(-45, Math.min(45, a)) * 10) / 10;
        this.ctx.hostEvent({ e: 'aim', pid, aim: t.aim });
        break;
      }
      case 'pose': {
        const th = Number(msg.th);
        const now = Date.now();
        const st = msg.st;
        if (!Number.isFinite(th) || now - this.lastPose < 35) return;
        if (st !== 'idle' && st !== 'settle' && st !== 'address' && st !== 'swing') return;
        this.lastPose = now;
        if (st === 'swing') this.swingingAt = now;
        this.ctx.hostEvent({
          e: 'pose',
          pid,
          th: Math.max(-400, Math.min(400, Math.round(th))),
          st,
        });
        break;
      }
      case 'swing': {
        const s = cleanSwing(msg.swing);
        if (s) this.shoot(pid, s, cleanTrace(msg.trace));
        break;
      }
      case 'drop':
        this.drop(pid);
        break;
      default:
    }
  }

  /** On the range: everybody swings at once – live poses for the TV, practice shots. */
  onRange(pid: string, msg: GolfMsg) {
    const now = Date.now();
    if (msg.a === 'pose') {
      const th = Number(msg.th);
      const st = msg.st;
      if (!Number.isFinite(th) || now - (this.poseAt.get(pid) ?? 0) < 35) return;
      if (st !== 'idle' && st !== 'settle' && st !== 'address' && st !== 'swing') return;
      this.poseAt.set(pid, now);
      this.ctx.hostEvent({ e: 'pose', pid, th: Math.max(-400, Math.min(400, Math.round(th))), st });
      return;
    }
    if (msg.a === 'progress') {
      const n = Math.max(0, Math.min(CALIB_SWINGS, Math.round(Number(msg.n)) || 0));
      this.progress.set(pid, { pid, n, cal: msg.cal === true, meter: msg.meter === true });
      this.broadcast();
      return;
    }
    if (msg.a !== 'practice') return;
    const swing = cleanSwing(msg.swing);
    const club = Math.round(Number(msg.club));
    if (!swing || !Number.isFinite(club) || club < 0 || club >= PUTTER) return;
    if (now - (this.practiceAt.get(pid) ?? 0) < PRACTICE_MS) return;
    this.practiceAt.set(pid, now);
    const { launch, clubKmh, power } = launchOf(swing, club, 'tee', 0);
    const res = simulate(RANGE, [0, 0], launch, CALM);
    const shot: PracticeShot = {
      id: ++this.practiceId,
      pid,
      club,
      frames: res.frames,
      landAt: res.landAt,
      carry: Math.round(res.carry),
      total: Math.round(res.total),
      ballKmh: Math.round(launch.speed * 3.6),
      clubKmh,
      swing,
      trace: cleanTrace(msg.trace),
      // on the range the goal is a full shot with that club, straight ahead
      why: diagnose({
        swing,
        club,
        fromLie: 'tee',
        from: [0, 0],
        aim: 0,
        land: res.land,
        to: res.to,
        dist: CLUBS[club].carry,
        power,
        wind: CALM,
        holed: false,
      }),
    };
    this.practice.set(pid, shot);
    this.ctx.hostEvent({ e: 'practice', shot });
    this.broadcast();
  }

  onJoin() {
    // the order is fixed – late joiners watch
    return false;
  }

  onLeave(pid: string) {
    if (this.phase === 'calib') return this.checkCalibrated();
    if (this.phase === 'aim' && this.turn?.pid === pid) {
      this.turn.endsAt = Date.now() + OFFLINE_MS;
      this.endsAt = this.turn.endsAt;
      this.turnCancel?.();
      this.turnCancel = this.ctx.timer(OFFLINE_MS, () => this.autoShot(pid));
      this.broadcast();
    }
  }

  override dispose() {
    super.dispose();
    this.turnCancel?.();
  }
}

/** Checks a swing from a phone (every field, clamped to sane ranges). */
export function cleanSwing(raw: unknown): GolfSwing | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (k: string, lo: number, hi: number) => {
    const v = Number(r[k]);
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
  };
  const rate = num('rate', 0, 40);
  const face = num('face', -90, 90);
  const path = num('path', -90, 90);
  const contact = num('contact', 0, 1);
  const top = num('top', 0, 400);
  const follow = num('follow', 0, 400);
  const tempo = num('tempo', 0.1, 20);
  if (
    rate === null ||
    face === null ||
    path === null ||
    contact === null ||
    top === null ||
    follow === null ||
    tempo === null
  )
    return null;
  const strike = r.strike === 'thin' || r.strike === 'fat' ? r.strike : 'pure';
  const out: GolfSwing = {
    rate,
    face,
    path,
    contact,
    strike,
    top,
    follow,
    tempo,
    lefty: r.lefty === true,
  };
  if (r.meter === true) out.meter = true;
  return out;
}

export function cleanTrace(raw: unknown): SwingTrace | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.th) || r.th.length < 2) return null;
  const th = r.th
    .slice(0, 400)
    .map((v) => Math.max(-400, Math.min(400, Math.round(Number(v) || 0))));
  const impact = Math.max(0, Math.min(th.length - 1, Math.round(Number(r.impact) || 0)));
  return { th, impact };
}

const golf: GameDef<GolfSettings, GolfTypes> = {
  id: 'golf',
  order: 157,
  demo: { holes: 1, shotTime: 20 },
  moderator: {
    talk: 0.35,
    about:
      'Golf: Das Handy ist der Schläger – man schwingt es wie einen Golfschläger, der Avatar schlägt auf dem Fernseher mit. Wenig Schläge sind gut.',
  },
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  icon: '⛳',
  // shots are replayed physics on the TV: no pause
  pausable: false,
  minPlayers: 1,
  maxPlayers: 8,
  minutes: 15,
  difficulty: 2,
  screen: 'shared',
  party: { holes: 2 },
  needs: ['motion'],
  achievements: [
    { id: 'hole_in_one', icon: '🎯' },
    { id: 'eagle', icon: '🦅' },
    { id: 'long_drive', icon: '🚀' },
    { id: 'chip_in', icon: '🪄' },
    { id: 'splash', icon: '💦', secret: true },
  ],
  stats: ['shots', 'birdies', 'holeInOnes'],
  bot: golfBot,

  settingsSchema({ config, i18n }) {
    const t = i18n.t;
    const secure = config.httpsPort > 0 || config.publicUrl.startsWith('https://');
    const fields: SchemaField[] = [
      { key: 'holes', type: 'number', min: 1, max: 9, step: 1, default: 3 },
      { key: 'shotTime', type: 'number', min: 20, max: 90, step: 5, default: 45, unit: 's' },
      { key: 'wind', type: 'bool', default: true },
      { key: 'compass', type: 'bool', default: false },
      { key: 'how', type: 'info', icon: '📱', text: t('golf.settings.how') },
    ];
    if (!secure)
      fields.push({
        key: 'sensors',
        type: 'info',
        icon: '⚠️',
        text: t('golf.noHttps'),
        warn: true,
      });
    return fields;
  },

  create(ctx, settings) {
    return new Golf(ctx, settings);
  },
};
export default golf;
