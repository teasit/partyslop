import { RoundGame } from '../base.ts';
import { shuffle } from '../../util.ts';
import { cleanPad, NEUTRAL_PAD, type PadState } from '../../../shared/controller.ts';
import {
  buildMaze,
  mazeSize,
  openYaw,
  photo,
  step,
  sumGain,
  sumPts,
  BOOST_MS,
  DAZZLE_MS,
  MAZE_SIZES,
  POINTS,
  SAFE_MS,
  SPEED_BOOST,
  TICK_MS,
  type Album,
  type Maze,
  type MazeRef,
  type Mover,
  type PhotoInfo,
  type SnapMsg,
  type SnapSettings,
  type SnapTypes,
  type TickRow,
} from '../../../shared/games/snapshot.ts';
import type { GameDef } from '../../types.ts';
import { RealtimeLoop } from '../../kit/loop.ts';
import { History, lerp, lerpDeg } from '../../kit/history.ts';
import { snapshotBot } from './bot.ts';

/** lag compensation: a photo looks back at most this far (ms) */
const REWIND_MS = 250;

const INTRO_MS = 12_000;
/** "Zeit um!" on the TV before the slideshow */
const DONE_MS = 3_500;
/** slideshow: the points count up, then the picture stays */
const RATE_MS = 2_000;
const HOLD_MS = 3_000;
const FINAL_MS = 6_000;
/** the TV keeps the last photos */
const PHOTOS_KEPT = 6;
/** the telephoto badge: at most this many points for being close, at least this many for the middle */
const TELE = { near: POINTS.near / 2, aim: POINTS.aim * 0.9 };

interface Runner extends Mover {
  pid: string;
  pad: PadState;
  /** looking through the camera (shutter held) */
  aiming: boolean;
  readyAt: number;
  /** the best photo of every other player: its points */
  album: Album;
  shots: number;
  /** how often this player was on a photo of somebody else */
  seen: number;
  /** photographed: no moving, no photos until then … */
  dazzledUntil: number;
  /** … and not on another photo until then */
  safeUntil: number;
  /** caught somebody: faster until then */
  fastUntil: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Schnappschuss Spektakel: all players run through a hedge maze at the same time. The server
 * simulates everybody (shared/games/snapshot.ts) at 20 ticks per second from the pads of the phones
 * and decides who is on a photo. At the end a slideshow with the best photo of every player.
 */
class Snapshot extends RoundGame<SnapTypes, SnapSettings> {
  maze: Maze;
  ref: MazeRef;
  order: string[];
  runners = new Map<string, Runner>();
  endsAt = 0;
  photos: PhotoInfo[] = [];
  photoId = 0;
  /** where everybody stood in the last second – a photo shows what the photographer saw */
  poses = new History<{ x: number; y: number; yaw: number }>((a, b, k) => ({
    x: lerp(a.x, b.x, k),
    y: lerp(a.y, b.y, k),
    yaw: lerpDeg(a.yaw, b.yaw, k),
  }));
  /** the simulation: TICK_MS steps with the time that really passed (timers fire late under load) */
  override loop = new RealtimeLoop(this.ctx, TICK_MS, (dt, now) => this.tick(dt, now), {
    while: () => this.phase === 'play',
  });
  stopRound: (() => void) | null = null;
  // slideshow
  show: PhotoInfo[] = [];
  idx = 0;
  stage: 'rate' | 'hold' = 'rate';
  paused: string | null = null;
  final = false;
  totals: Record<string, number> = {};

  constructor(ctx: Snapshot['ctx'], s: SnapSettings) {
    super(ctx, s);
    this.order = shuffle(ctx.participants());
    this.ref = {
      seed: Math.floor(Math.random() * 1e9),
      size: mazeSize(s.maze, this.order.length),
    };
    this.maze = buildMaze(this.ref.seed, this.ref.size);
    // the first spawns are the furthest apart
    const spawns = shuffle(this.maze.spawns.slice(0, this.order.length));
    this.order.forEach((pid, i) => {
      const { x, y } = spawns[i % spawns.length];
      this.runners.set(pid, {
        pid,
        x,
        y,
        yaw: openYaw(this.maze, x, y),
        moving: false,
        aiming: false,
        pad: { ...NEUTRAL_PAD },
        readyAt: 0,
        album: {},
        shots: 0,
        seen: 0,
        dazzledUntil: 0,
        safeUntil: 0,
        fastUntil: 0,
      });
      this.scores.set(pid, 0);
    });
  }

  override start() {
    this.phase = 'intro';
    this.ctx.host({
      screen: 'intro',
      key: 'intro',
      maze: this.ref,
      endsAt: Date.now() + INTRO_MS,
      duration: this.s.duration,
      cooldown: this.s.cooldown,
    });
    this.ctx.allPlayers(() => ({ screen: 'intro', key: 'intro', cooldown: this.s.cooldown }));
    this.after(INTRO_MS, () => this.go());
  }

  go() {
    this.phase = 'play';
    this.endsAt = Date.now() + this.s.duration * 1000;
    // the round is not a pending step: "Weiter" on the TV must not end it
    this.stopRound = this.ctx.timer(this.s.duration * 1000, () => this.timeUp());
    this.broadcast();
    this.loop.start();
  }

  // ------------------------------------------------------------------ the simulation

  tick(dt: number, now = Date.now()) {
    for (const r of this.runners.values()) {
      // a player whose phone dropped stands still, a dazzled one too
      const active = this.ctx.isOnline(r.pid) && now >= r.dazzledUntil;
      // holding the shutter: looking through the camera (the TV shows it)
      r.aiming = active && !!(r.pad.b & 1);
      if (active)
        step(this.maze, r, r.pad, dt, {
          speed: now < r.fastUntil ? SPEED_BOOST : 1,
          aiming: r.aiming,
        });
      else r.moving = false;
      this.poses.record(r.pid, { x: r.x, y: r.y, yaw: r.yaw }, now);
    }
    // the phones draw everybody, the TV every player's view
    const tick = { e: 'tick' as const, s: this.rows(now) };
    this.ctx.broadcastEvent(tick);
    this.ctx.hostEvent(tick);
  }

  rows(now = Date.now()): TickRow[] {
    return this.order.map((pid) => {
      const r = this.runners.get(pid)!;
      const dazzled = now < r.dazzledUntil;
      return [
        r2(r.x),
        r2(r.y),
        Math.round(r.yaw),
        +r.moving,
        +(now >= r.readyAt && !dazzled),
        +r.aiming,
        +dazzled,
        +(now < r.safeUntil),
        +(now < r.fastUntil),
      ];
    });
  }

  // ------------------------------------------------------------------ photos

  shoot(pid: string) {
    const r = this.runners.get(pid);
    const now = Date.now();
    if (!r || this.phase !== 'play' || now < r.readyAt || now < r.dazzledUntil) return;
    r.readyAt = now + this.s.cooldown * 1000;
    r.shots++;
    const { ctx } = this;
    // lag compensation: the others where the photographer's phone showed them (one tick of
    // interpolation and half a round trip behind) – at most REWIND_MS back
    const seen = now - Math.min(REWIND_MS, ctx.viewAge(pid, TICK_MS));
    const others = [...this.runners.values()]
      .filter((t) => t !== r)
      .map((t) => ({ ...t, ...this.poses.at(t.pid, seen), safe: now < t.safeUntil }));
    const { caught, safe } = photo(this.maze, r, others, r.album);
    const gain = sumGain(caught);
    ctx.stat(pid, 'photos');
    if (caught.length) {
      ctx.stat(pid, 'snaps', caught.length);
      r.fastUntil = now + BOOST_MS;
    }
    for (const c of caught) {
      const t = this.runners.get(c.pid)!;
      t.dazzledUntil = now + DAZZLE_MS;
      t.safeUntil = t.dazzledUntil + SAFE_MS;
      t.aiming = false;
      t.seen++;
      r.album[c.pid] = Math.max(r.album[c.pid] ?? 0, c.pts);
      ctx.playerEvent(c.pid, { e: 'snapped', by: pid, front: c.front });
    }
    if (gain) this.addScore(pid, gain);
    if (caught.length >= 3) ctx.unlock(pid, 'group_shot');
    if (caught.length && Object.keys(r.album).length === this.runners.size - 1)
      ctx.unlock(pid, 'paparazzi');
    if (caught.some((c) => c.near <= TELE.near && c.aim >= TELE.aim)) ctx.unlock(pid, 'sniper');
    const info: PhotoInfo = {
      id: ++this.photoId,
      pid,
      x: r2(r.x),
      y: r2(r.y),
      yaw: Math.round(r.yaw * 2) / 2,
      caught,
      pts: sumPts(caught),
      gain,
      scene: others.map((t) => [t.pid, r2(t.x), r2(t.y), Math.round(t.yaw)]),
    };
    r.aiming = false;
    this.photos.push(info);
    ctx.hostEvent({ e: 'photo', ...info });
    ctx.broadcastEvent({ e: 'flash', pid });
    ctx.playerEvent(pid, { e: 'shot', caught, safe });
    this.broadcast();
  }

  // ------------------------------------------------------------------ the end: slideshow

  timeUp() {
    if (this.phase !== 'play') return;
    this.phase = 'done';
    this.loop.stop();
    for (const r of this.runners.values()) {
      r.moving = false;
      r.pad = { ...NEUTRAL_PAD };
    }
    // never caught on camera in a game with at least three players
    if (this.order.length >= 3)
      for (const r of this.runners.values())
        if (r.seen === 0 && r.shots > 0) this.ctx.unlock(r.pid, 'invisible');
    this.broadcast();
    // the best photo of every player, the winner's last
    this.show = this.order
      .flatMap((pid) => {
        const mine = this.photos.filter((p) => p.pid === pid && p.pts);
        return mine.length ? [mine.reduce((a, p) => (p.pts > a.pts ? p : a))] : [];
      })
      .sort((a, b) => this.scoreOf(a.pid) - this.scoreOf(b.pid));
    this.after(DONE_MS, () => (this.show.length ? this.showPhoto(0) : this.showFinal()));
  }

  scoreOf(pid: string) {
    return this.scores.get(pid) || 0;
  }

  showPhoto(i: number) {
    this.phase = 'show';
    this.idx = i;
    this.stage = 'rate';
    this.paused = null;
    this.broadcastShow();
    this.after(RATE_MS, () => this.rated());
  }

  rated() {
    const { pid } = this.show[this.idx];
    this.totals[pid] = this.scoreOf(pid);
    this.stage = 'hold';
    this.broadcastShow();
    this.after(HOLD_MS, () => this.nextPhoto());
  }

  nextPhoto() {
    if (this.idx + 1 < this.show.length) this.showPhoto(this.idx + 1);
    else this.showFinal();
  }

  showFinal() {
    this.phase = 'show';
    this.final = true;
    this.paused = null;
    for (const pid of this.order) this.totals[pid] = this.scoreOf(pid);
    this.broadcastShow();
    const { ctx } = this;
    this.after(FINAL_MS, () =>
      ctx.finish(
        this.order.map((pid) => {
          const score = this.scoreOf(pid);
          return { id: pid, score, label: ctx.t('snapshot.label', { n: score }) };
        }),
      ),
    );
  }

  /** "Stop" from a phone: the picture stays until somebody presses again. */
  togglePause(pid: string) {
    if (this.phase !== 'show' || this.final) return;
    if (!this.paused) {
      this.paused = pid;
      this.stopTimer();
      this.broadcastShow();
      return;
    }
    this.paused = null;
    if (this.stage === 'rate') this.rated();
    else {
      this.broadcastShow();
      this.after(1200, () => this.nextPhoto());
    }
  }

  override onHost(msg: { a?: unknown }) {
    if (msg?.a !== 'next') return;
    // "Weiter" on the TV also ends a pause
    if (this.phase === 'show' && this.paused) {
      this.paused = null;
      if (this.stage === 'rate') this.rated();
      else this.nextPhoto();
      return;
    }
    this.skip();
  }

  // ------------------------------------------------------------------ views

  broadcast() {
    if (this.phase === 'show') return this.broadcastShow();
    const done = this.phase === 'done';
    this.ctx.host({
      screen: 'field',
      key: 'field',
      maze: this.ref,
      endsAt: this.endsAt,
      order: this.order,
      scores: Object.fromEntries(this.order.map((pid) => [pid, this.scoreOf(pid)])),
      albums: Object.fromEntries(
        this.order.map((pid) => [pid, { ...this.runners.get(pid)!.album }]),
      ),
      photos: this.photos.slice(-PHOTOS_KEPT),
      done,
    });
    this.ctx.allPlayers((pid) => {
      const r = this.runners.get(pid)!;
      return {
        screen: 'play',
        key: done ? 'done' : 'play',
        me: pid,
        maze: this.ref,
        order: this.order,
        endsAt: this.endsAt,
        score: this.scoreOf(pid),
        readyAt: r.readyAt,
        cooldown: this.s.cooldown,
        album: { ...r.album },
        others: this.order.filter((p) => p !== pid),
        done,
      };
    });
  }

  broadcastShow() {
    this.ctx.host({
      screen: 'show',
      key: 'show',
      maze: this.ref,
      order: this.order,
      photos: this.show,
      idx: this.idx,
      stage: this.stage,
      paused: this.paused,
      totals: { ...this.totals },
      final: this.final,
    });
    const p = this.final ? undefined : this.show[this.idx];
    const rated = !!p && this.stage === 'hold';
    this.ctx.allPlayers((pid) => ({
      screen: 'show',
      key: 'show',
      owner: p?.pid ?? '',
      idx: this.idx,
      count: this.show.length,
      caught: rated ? p.caught : [],
      pts: rated ? p.pts : 0,
      paused: this.paused,
      final: this.final,
      total: this.scoreOf(pid),
    }));
  }

  onPlayer(pid: string, msg: SnapMsg) {
    if (!msg || typeof msg !== 'object') return;
    const r = this.runners.get(pid);
    if (!r) return;
    if (msg.a === 'pad') {
      const pad = cleanPad(msg);
      if (pad) r.pad = pad;
    } else if (msg.a === 'shoot') this.shoot(pid);
    else if (msg.a === 'stop') this.togglePause(pid);
  }

  onLeave(pid: string) {
    const r = this.runners.get(pid);
    if (r) r.pad = { ...NEUTRAL_PAD };
  }

  override onReconnect() {
    if (this.phase !== 'intro' && this.phase !== 'init') this.broadcast();
  }

  override onResume() {
    super.onResume();
    if (this.phase === 'play') this.broadcast();
  }

  override dispose() {
    super.dispose();
    this.loop.stop();
    this.stopRound?.();
  }
}

const snapshot: GameDef<SnapSettings, SnapTypes> = {
  id: 'snapshot',
  bot: snapshotBot,
  order: 160,
  demo: { duration: 45, cooldown: 4, maze: 'auto' },
  moderator: {
    talk: 0.35,
    about:
      'Schnappschuss Spektakel: Alle laufen gleichzeitig mit riesigen Kameras durch ein Heckenlabyrinth und versuchen, die anderen zu fotografieren – je näher, je mittiger und am besten von vorne, desto mehr Punkte.',
  },
  /** BETA: only in :beta images (or with BETA_GAMES=1), marked with a badge */
  beta: true,
  icon: '📸',
  // real-time movement: no pause
  minPlayers: 2,
  maxPlayers: 8,
  minutes: 4,
  difficulty: 2,
  screen: 'shared',
  achievements: [
    { id: 'paparazzi', icon: '🗞️' },
    { id: 'group_shot', icon: '👨‍👩‍👧' },
    { id: 'sniper', icon: '🔭' },
    { id: 'invisible', icon: '🫥', secret: true },
  ],
  stats: ['photos', 'snaps'],

  settingsSchema({ i18n: { t } }) {
    return [
      { key: 'duration', type: 'number', min: 45, max: 300, step: 15, default: 90, unit: 's' },
      { key: 'cooldown', type: 'number', min: 2, max: 10, step: 1, default: 5, unit: 's' },
      {
        key: 'maze',
        type: 'select',
        default: 'auto',
        options: (['auto', ...MAZE_SIZES] as const).map((v) => ({
          value: v,
          label: t(`snapshot.maze.${v}`),
          desc: t(`snapshot.mazeDesc.${v}`),
        })),
      },
      { key: 'how', type: 'info', icon: '📱', text: t('snapshot.settings.how') },
    ];
  },

  create(ctx, settings) {
    return new Snapshot(ctx, settings);
  },
};
export default snapshot;
