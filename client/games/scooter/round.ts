/**
 * A running round on a screen: takes the server's news and moves everything in the scene to "now",
 * the same for the TV and the phones. A phone moves its own car with its own thumb at once, not
 * only when the server's answer is back.
 */
import { Predictor } from '/js/common/predict.js';
import type { Emote } from '/shared/protocol.js';
import {
  CAR_R,
  driveFor,
  NO_STICK,
  radiusAt,
  unpackCar,
  type Car,
  type RoundView,
  type ScooterEvent,
  type Stick,
} from '/shared/games/scooter.js';
import type { Rider, ScooterScene } from './scene.js';

interface Moved {
  car: Car;
  stick: Stick;
}

/** the own car runs ahead of the server by the way there, at most this much (ms) */
const MAX_WAY = 120;
/** the thumb's last positions are kept this long (ms) */
const HISTORY_MS = 700;

export const riderOf = (
  player: (pid: string) => Rider['look'] & { name: string; color: string },
  pid: string,
): Rider => {
  const p = player(pid);
  return { pid, name: p.name, color: p.color || '#ffd23f', look: p };
};

export class Round {
  view: RoundView;
  scene: ScooterScene;
  /** who fell */
  out = new Set<string>();
  /** the own car as it is drawn (null: none, or fallen) */
  mine: Car | null = null;
  private now: () => number;
  private me: number;
  private pre: Predictor<Moved>;
  private thumb: { at: number; s: Stick }[] = [];
  /** how long the way to the server is (ms) */
  way = 0;

  constructor(scene: ScooterScene, view: RoundView, now: () => number, me?: string) {
    this.scene = scene;
    this.view = view;
    this.now = now;
    this.me = me ? view.order.indexOf(me) : -1;
    this.pre = new Predictor<Moved>(now, {
      advance: (s, dt, i) => (i === this.me ? this.drive(s, dt) : this.coast(s, dt)),
      pos: (s) => [s.car.x, s.car.y],
      // (halfway across the platform is no correction)
      snap: 6,
    });
    this.rows(view.cars, now());
    scene.ready.then(() => scene.built && scene.setChips(this.view.chips));
  }

  /** A new view: after a pause (the start moved) or a reconnect. */
  update(view: RoundView) {
    this.view = view;
    this.rows(view.cars, this.now());
    if (this.scene.built) this.scene.setChips(view.chips);
  }

  private rows(rows: number[][], stamp: number) {
    rows.forEach((r, i) => {
      const s = unpackCar(r);
      if (!s.car.alive) this.out.add(this.view.order[i]);
      this.pre.set(i, s, stamp);
    });
  }

  /** before the start nobody moves */
  private running(dt: number) {
    return Math.min(dt, Math.max(0, (this.now() - this.view.goAt) / 1000));
  }

  private coast({ car, stick }: Moved, dt: number): Moved {
    const c = { ...car };
    driveFor(c, stick, this.running(dt));
    return { car: c, stick };
  }

  /** The own car: the server's state is as old as the way down and knows the thumb of the way up. */
  private drive({ car }: Moved, dt: number): Moved {
    const c = { ...car };
    const all = this.running(dt + this.way / 1000);
    const end = this.now();
    const start = end - all * 1000;
    let stick: Stick = NO_STICK;
    let i = 0;
    for (let left = all; left > 1e-4;) {
      const at = start + (all - left) * 1000;
      while (i < this.thumb.length && this.thumb[i].at <= at) stick = this.thumb[i++].s;
      const step = Math.min(1 / 60, left);
      driveFor(c, stick, step);
      left -= step;
    }
    return { car: c, stick };
  }

  /** The own thumb right now, every frame. */
  steer(s: Stick) {
    const at = this.now();
    // (the controller goes on writing into its state)
    this.thumb.push({ at, s: { x: s.x, y: s.y, b: s.b } });
    while (this.thumb.length > 1 && this.thumb[0].at < at - HISTORY_MS) this.thumb.shift();
  }

  /** Seconds since the start signal (negative: before it). */
  get t() {
    return (this.now() - this.view.goAt) / 1000;
  }

  get left() {
    return this.view.order.length - this.out.size;
  }

  event(e: ScooterEvent, stamp = this.now()) {
    const { scene } = this;
    if (e.e === 'tick') {
      this.rows(e.p, stamp);
      if (e.c) {
        this.view = { ...this.view, chips: e.c };
        if (scene.built) scene.setChips(e.c);
      }
      return;
    }
    if (e.e === 'out') this.out.add(e.pid);
    if (!scene.built) return;
    const own = (pid: string) => this.me >= 0 && this.view.order[this.me] === pid;
    if (e.e === 'boost') scene.boost(e.pid, e.n);
    else if (e.e === 'hit') scene.hit(e.x, e.y, e.v, own(e.a) || own(e.b));
    else if (e.e === 'chip') scene.chip(e.pid);
    else if (e.e === 'out') scene.fall(e.pid, e.x, e.y, e.vx, e.vy);
    else if (e.e === 'won') scene.won(e.pids);
  }

  /** Every frame, before the camera: all cars to where they are now. */
  frame(dt: number) {
    const { scene, view } = this;
    scene.rings(this.t, view.shrink);
    this.mine = null;
    const cars = view.order.map((pid, i) => {
      if (this.out.has(pid)) return null;
      const m = this.pre.get(i);
      return m && { ...m.s.car, x: m.x, y: m.y };
    });
    const own = cars[this.me];
    if (own) {
      // (what the server hasn't told yet: nobody drives into anybody)
      for (const c of cars) {
        if (!c || c === own) continue;
        const [dx, dy] = [own.x - c.x, own.y - c.y];
        const d = Math.hypot(dx, dy);
        if (d >= 2 * CAR_R || d < 0.01) continue;
        own.x += (dx / d) * (2 * CAR_R - d);
        own.y += (dy / d) * (2 * CAR_R - d);
      }
      this.mine = own;
    }
    view.order.forEach((pid, i) => scene.car(pid, cars[i] ?? null, dt));
  }

  /** How close the own car is to the edge: 0 (far away) … 1 (on it). */
  get edge() {
    if (!this.mine) return 0;
    const r = radiusAt(this.view.r0, Math.max(0, this.t), this.view.shrink);
    return Math.max(0, Math.min(1, 1 - (r - Math.hypot(this.mine.x, this.mine.y)) / 2.2));
  }

  emote(pid: string, emote: Emote) {
    return this.scene.built && this.scene.emote(pid, emote);
  }
}
