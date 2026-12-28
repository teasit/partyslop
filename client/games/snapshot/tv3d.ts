/**
 * The TV of Schnappschuss Spektakel: every player's view of the maze side by side (split
 * screen) – behind their avatar like on their phone, through their camera while they aim.
 *
 * One Garden3D in a MultiView of the 3D kit (one WebGL context and one canvas, the views rendered
 * one after another into their parts of it). The ticks are played out by a TickQueue (even on a jittery
 * Wi-Fi) and drawn one tick behind, interpolated; there is no prediction on the TV.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { MultiView, type ChaseCam } from '/js/common/3d/index.js';
import { TickQueue } from '/js/common/ticks.js';
import { FOV_V, type Maze, type TickRow } from '/shared/games/snapshot.js';
import { Garden3D, gardenStage, AVATAR_H, type Look } from './world3d.js';
import { RunnerTicks } from './runners.js';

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
  order: string[];
  mv: MultiView;
  garden!: Garden3D;
  ticks = new RunnerTicks();
  queue: TickQueue<TickRow[]>;
  chase: ChaseCam[] = [];
  /** this frame's look of every player (also for the overlays of the page) */
  looks: (Look | null)[] = [];

  constructor(o: { maze: Maze; order: string[]; runners: TvRunner[]; serverNow: () => number }) {
    this.order = o.order;
    this.queue = new TickQueue(o.serverNow);
    this.mv = new MultiView(
      { ...gardenStage(viewSize(o.order.length)), back: BACK },
      o.order.length,
      'snapshot-tv',
    );
    this.mv.ready.then(() => {
      const stage = this.mv.stage;
      if (stage.destroyed) return;
      this.garden = new Garden3D(o.maze, stage);
      for (const r of o.runners) {
        this.garden.addPlayer(r.pid, r.look);
        stage.tags.add(r.pid, r.name, { color: r.color, size: 14 });
        this.chase.push(this.garden.chaseCam());
      }
      this.garden.warm(() => stage.app.render());
      this.mv.start({
        frame: (dt) => this.frame(dt),
        view: (i) => this.view(i),
      });
    });
  }

  /** A tick from the server (`stamp`: the server's clock when it was sent). */
  push(s: TickRow[], stamp?: number) {
    this.queue.push(s, stamp);
  }

  private at(pid: string) {
    return this.ticks.cur[this.order.indexOf(pid)];
  }

  /** Somebody took a photo: a glow at their camera, stars over whom they caught. */
  flash(pid: string, caught: string[]) {
    const r = this.at(pid);
    if (r) this.garden?.flash(r[0], r[1]);
    for (const c of caught) {
      const t = this.at(c);
      if (t) this.garden?.stars(t[0], t[1]);
    }
  }

  private frame(dt: number) {
    if (!this.garden) return;
    for (const s of this.queue.due()) this.ticks.push(s);
    const k = this.ticks.k();
    this.looks = this.order.map((_, i) => this.ticks.lookOf(i, k));
    // the walking animation moves on once per frame, not once per view
    this.order.forEach((pid) => this.garden.walk(pid, dt));
    this.garden.setLean(this.mv.quality.lean);
    this.garden.env.update(dt);
    this.garden.update(dt);
  }

  /** Before view i renders: the camera of player i, everybody seen from there. */
  private view(i: number) {
    const g = this.garden;
    const l = this.looks[i];
    if (!l) return;
    // through the camera the view is 16:9 like the photo: exactly what the photo would get
    if (l.aiming) {
      g.firstPerson(l.x, l.y, l.yaw, FOV_V);
      this.chase[i].reset();
    } else this.chase[i].update(g.view.camera, l.x, l.y, l.yaw, 0);
    g.look();
    const { tags } = this.mv.stage;
    const { x, z } = g.view.camera.position;
    this.order.forEach((pid, j) => {
      const o = this.looks[j];
      if (!o || (j === i ? l.aiming : !g.sees(o.x, o.y))) {
        g.setPlayer(pid, null);
        tags.place(pid, null);
        return;
      }
      g.setPlayer(pid, o);
      // the name over the head: not your own
      const at = j === i ? null : { x: o.x, y: AVATAR_H + 0.35, z: o.y };
      tags.place(pid, at, Math.hypot(o.x - x, o.y - z));
    });
  }

  destroy() {
    this.mv.destroy();
  }
}
