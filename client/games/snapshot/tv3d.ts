/**
 * The TV of Schnappschuss Spektakel: every player's view of the forest side by side (split
 * screen) – behind their avatar like on their phone, through their camera while they aim.
 *
 * One Forest3D in a MultiView of the 3D kit (one WebGL context and one canvas, the views rendered
 * one after another into their parts of it). The ticks are played out by a TickQueue (even on a jittery
 * Wi-Fi) and drawn one tick behind, interpolated; there is no prediction on the TV. Explosions
 * shake every view by how close it was.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { ChaseCam, MultiView, shakeCamera } from '/js/common/3d/index.js';
import { Shake, type ShakeOffset } from '/js/common/shake.js';
import { TickQueue } from '/js/common/ticks.js';
import { Forest3D, forestStage, AVATAR_H, SHAKE_RANGE, type Look } from './world3d.js';
import { groundCanvas } from './ground.js';
import { RunnerTicks } from './runners.js';
import {
  FOV_V,
  type GrenadeRow,
  type Hazard,
  type Pickup,
  type SnapMap,
  type TickRow,
} from '/shared/games/snapshot.js';

export interface TvRunner {
  pid: string;
  name: string;
  color: number;
  look: AvatarLook;
}

/** The render size of one view (pixels, scaled up pixelated): fewer pixels for more players. */
export function viewSize(n: number): { width: number; height: number } {
  if (n <= 2) return { width: 640, height: 360 };
  if (n <= 4) return { width: 512, height: 288 };
  return { width: 400, height: 225 };
}

/** the page behind the views (snapshot.css) */
const BACK = 0x08120b;

export class TvStage {
  map: SnapMap;
  order: string[];
  mv: MultiView;
  forest!: Forest3D;
  ticks: RunnerTicks;
  queue: TickQueue<{ s: TickRow[]; g: GrenadeRow[] }>;
  chase: ChaseCam[] = [];
  shakes: Shake[];
  /** this frame's shake of every view */
  offsets: ShakeOffset[];
  /** this frame's look of every player (also for the overlays of the page) */
  looks: (Look | null)[] = [];
  /** name tags: can view i see player j? (checked every few renders) */
  seen: Map<string, boolean>[];
  renders: number[];

  constructor(o: { map: SnapMap; order: string[]; runners: TvRunner[]; serverNow: () => number }) {
    this.map = o.map;
    this.order = o.order;
    this.ticks = new RunnerTicks(o.order);
    this.queue = new TickQueue(o.serverNow);
    this.shakes = o.order.map(() => new Shake());
    this.offsets = o.order.map(() => ({ x: 0, y: 0, roll: 0 }));
    this.seen = o.order.map(() => new Map());
    // (not all of them check in the same frame)
    this.renders = o.order.map((_, i) => i);
    this.mv = new MultiView(
      {
        ...forestStage({ ...viewSize(o.order.length), fog: { near: 26, far: 75 } }),
        back: BACK,
      },
      o.order.length,
      'snapshot-tv',
    );
    this.mv.ready.then(() => {
      const stage = this.mv.stage;
      if (stage.destroyed) return;
      this.forest = new Forest3D(o.map, stage.view, { ground: groundCanvas(o.map) });
      for (const r of o.runners) {
        this.forest.addPlayer(r.pid, r.look);
        stage.tags.add(r.pid, r.name, { color: r.color, size: 14 });
        this.chase.push(
          new ChaseCam({
            ground: (x, z) => this.forest.ground(x, z),
            blocked: this.forest.blocked,
          }),
        );
      }
      this.forest.warm(() => stage.app.render());
      this.mv.start({
        frame: (dt) => this.frame(dt),
        view: (i) => this.view(i),
      });
    });
  }

  /** A tick from the server (`stamp`: the server's clock when it was sent). */
  push(s: TickRow[], g: GrenadeRow[], stamp?: number) {
    this.queue.push({ s, g }, stamp);
  }

  setPickups(p: Pickup[]) {
    this.mv.ready.then(() => this.forest?.setPickups(p));
  }

  setHazards(h: Hazard[]) {
    this.mv.ready.then(() => this.forest?.setHazards(h));
  }

  /** Somebody's flash went off: a glow at their camera. */
  flash(pid: string) {
    const r = this.ticks.cur[this.order.indexOf(pid)];
    if (r && this.forest) this.forest.flash(r[0], r[1]);
  }

  /** A grenade went off: the explosion, and every view shakes by how close it was. */
  boom(x: number, y: number) {
    this.forest?.boom(x, y);
    this.ticks.cur.forEach((r, i) => {
      const s = this.shakes[i];
      s.add(s.near(Math.hypot(r[0] - x, r[1] - y), SHAKE_RANGE));
    });
  }

  /** Somebody is back at a spawn. */
  respawn(pid: string, x: number, y: number) {
    this.forest?.appear(x, y);
    this.chase[this.order.indexOf(pid)]?.reset();
  }

  private frame(dt: number) {
    if (!this.forest) return;
    for (const t of this.queue.due()) {
      for (const i of this.ticks.push(t.s)) this.forest.knocked(t.s[i][0], t.s[i][1]);
      this.forest.setGrenades(t.g);
    }
    const k = this.ticks.k();
    this.looks = this.order.map((_, i) => this.ticks.lookOf(i, k));
    this.offsets = this.shakes.map((s) => s.update(dt));
    // the walking animation moves on once per frame, not once per view
    this.order.forEach((pid) => this.forest.walk(pid, dt));
    this.forest.setLean(this.mv.quality.lean);
    this.forest.update(dt);
  }

  /** Before view i renders: the camera of player i, everybody seen from there. */
  private view(i: number) {
    const f = this.forest;
    const l = this.looks[i];
    const cam = f.view.camera;
    const stage = this.mv.stage;
    if (!l) return;
    const aiming = l.aiming && l.status !== 'down';
    if (aiming) {
      // the view is 16:9 like the photo: exactly what the photo would get
      f.firstPerson(l.x, l.y, l.yaw, l.pitch, FOV_V);
    } else {
      const at = this.chase[i].update(cam, l.x, l.y, l.yaw, l.pitch);
      f.firs.hideNear(at, { x: l.x, z: l.y });
    }
    shakeCamera(cam, this.offsets[i], aiming ? 0.25 : 0.5);
    f.look();
    const eye = { x: cam.position.x, y: cam.position.z };
    const eyeH = cam.position.y;
    const check = this.renders[i]++ % 6 === 0;
    const seen = this.seen[i];
    for (let j = 0; j < this.order.length; j++) {
      const pid = this.order[j];
      const lj = this.looks[j];
      const h = lj ? f.feet(pid, lj) : 0;
      if (!lj || !f.sees(lj.x, h, lj.y)) {
        f.setPlayer(pid, null, eye);
        stage.tags.place(pid, null);
        seen.delete(pid);
        continue;
      }
      f.setPlayer(pid, j === i && aiming ? null : lj, eye);
      // the name over the head: not your own, not the cloaked, not through fog, trees and walls
      const d = Math.hypot(lj.x - eye.x, lj.y - eye.y);
      if (j === i || lj.status === 'cloak' || d >= 50) {
        stage.tags.place(pid, null);
        continue;
      }
      const head = h + AVATAR_H * (lj.status === 'tiny' ? 0.6 : 1) + 0.35;
      if (check || !seen.has(pid))
        seen.set(pid, d < 8 || f.clear(eye.x, eyeH, eye.y, lj.x, head - 0.3, lj.y));
      stage.tags.place(pid, seen.get(pid) ? { x: lj.x, y: head, z: lj.y } : null, d);
    }
  }

  destroy() {
    this.mv.destroy();
  }
}
