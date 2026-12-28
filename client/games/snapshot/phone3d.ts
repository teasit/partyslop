/**
 * The 3D view of a phone in Schnappschuss Spektakel: the maze seen from behind the own avatar,
 * first person while the shutter is held (the photo frame is an HTML overlay of player.tsx).
 *
 * The own player is predicted: the phone runs the same `step()` as the server on its own pad
 * every frame, so walking answers at once. The phone owns the heading: the stick turns it here
 * (slower while aiming; pulled back, it turns round), and it goes to the server with the pad (`h`).
 * The server's position only corrects drift. The others are drawn one tick behind, interpolated.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { Stage3D, type ChaseCam } from '/js/common/3d/index.js';
import { wrapDeg, type PadState } from '/shared/controller.js';
import {
  photo,
  step,
  turnRate,
  TurnRound,
  AIM_TURN,
  FOV_V,
  SPEED_BOOST,
  type Album,
  type Caught,
  type Maze,
  type Mover,
  type TickRow,
} from '/shared/games/snapshot.js';
import { Garden3D, gardenStage, AVATAR_H } from './world3d.js';
import { RunnerTicks } from './runners.js';

export interface PhoneRunner {
  pid: string;
  name: string;
  color: number;
  look: AvatarLook;
}

export interface PhoneStageOptions {
  maze: Maze;
  me: string;
  order: string[];
  runners: PhoneRunner[];
  /** the current pad of this phone */
  pad(): PadState;
  /** the shutter is held: first person */
  aiming(): boolean;
  /** the heading the phone chose this frame (sent with the pad) */
  heading(yaw: number): void;
}

/** the photo frame takes this share of the screen height in first person (or 92 % of the width) */
export const FRAME_H = 0.8;

/** The size of the photo frame on a screen (16:9). */
export function frameSize(w: number, h: number) {
  let fh = h * FRAME_H,
    fw = (fh * 16) / 9;
  if (fw > w * 0.92) {
    fw = w * 0.92;
    fh = (fw * 9) / 16;
  }
  return { fw, fh };
}

export class PhoneStage {
  stage: Stage3D;
  ready: Promise<void>;
  o: PhoneStageOptions;
  garden!: Garden3D;
  chase!: ChaseCam;
  ticks = new RunnerTicks();
  me: Mover = { x: 0, y: 0, yaw: 0, moving: false };
  /** the server knows where we are */
  synced = false;
  idx: number;
  /** first person right now (for the overlay) */
  first = false;
  private round = new TurnRound();

  constructor(parent: HTMLElement, o: PhoneStageOptions) {
    this.o = o;
    this.idx = o.order.indexOf(o.me);
    this.stage = new Stage3D(gardenStage({ parent, scale: 'auto' }));
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.garden = new Garden3D(o.maze, this.stage);
      this.chase = this.garden.chaseCam();
      for (const r of o.runners) {
        this.garden.addPlayer(r.pid, r.look);
        if (r.pid !== o.me) this.stage.tags.add(r.pid, r.name, { color: r.color });
      }
      this.garden.warm(() => this.stage.app.render());
      this.stage.onFrame((dt) => this.frame(dt));
    });
  }

  push(rows: TickRow[]) {
    this.ticks.push(rows);
    const s = rows[this.idx];
    if (!s) return;
    const err = Math.hypot(s[0] - this.me.x, s[1] - this.me.y);
    if (!this.synced || err > 3) {
      Object.assign(this.me, { x: s[0], y: s[1], yaw: s[2] });
      this.synced = true;
      this.chase?.reset();
    } else if (err > 0.6) {
      // drift: pull softly towards the server
      this.me.x += (s[0] - this.me.x) * 0.25;
      this.me.y += (s[1] - this.me.y) * 0.25;
    }
  }

  /**
   * What a photo would catch right now – for the quality bar (the server decides, from where
   * everybody really is; here the others are where the last ticks put them).
   */
  preview(album: Album): Caught[] {
    const k = this.ticks.k();
    const others = this.o.order.flatMap((pid, i) => {
      const l = pid === this.o.me ? null : this.ticks.lookOf(i, k);
      return l ? [{ pid, ...l }] : [];
    });
    return photo(this.o.maze, this.me, others, album).caught;
  }

  flash(pid: string) {
    const r = pid === this.o.me ? null : this.ticks.cur[this.o.order.indexOf(pid)];
    if (r) this.garden?.flash(r[0], r[1]);
  }

  /** Somebody I caught: stars. */
  stars(pid: string) {
    const r = this.ticks.cur[this.o.order.indexOf(pid)];
    if (r) this.garden?.stars(r[0], r[1]);
  }

  frame(dt: number) {
    if (!this.synced) return;
    const g = this.garden;
    const mine = this.ticks.lookOf(this.idx, 1);
    const still = !!mine?.dazzled;
    // the own player, predicted from the own pad; the heading is ours
    const pad = this.o.pad();
    const aiming = this.o.aiming() && !still;
    const turned = this.round.update(pad, dt);
    if (still || aiming) this.round.stop();
    else this.me.yaw += turned;
    if (still) this.me.moving = false;
    else {
      this.me.yaw = wrapDeg(this.me.yaw + turnRate(pad.x) * (aiming ? AIM_TURN : 1) * dt);
      const speed = mine?.fast ? SPEED_BOOST : 1;
      step(this.o.maze, this.me, { ...pad, h: this.me.yaw }, dt, { speed, aiming });
    }
    this.o.heading(this.me.yaw);
    if (this.first && !aiming) this.chase.reset();
    this.first = aiming;

    const { x, y, yaw, moving } = this.me;
    const cam = g.view.camera;
    if (aiming) {
      // the 16:9 photo frame of the overlay covers exactly what the photo gets
      const { width: w, height: h } = this.stage.app.screen;
      const { fh } = frameSize(w, h);
      const half = (FOV_V * Math.PI) / 360;
      g.firstPerson(x, y, yaw, (Math.atan((Math.tan(half) * h) / fh) * 360) / Math.PI);
    } else this.chase.update(cam, x, y, yaw, 0);
    g.look();

    // everybody (whom the camera sees)
    const k = this.ticks.k();
    this.o.order.forEach((pid, i) => {
      g.walk(pid, dt);
      if (pid === this.o.me) {
        g.setPlayer(pid, aiming ? null : { ...mine, x, y, yaw, moving });
        return;
      }
      const l = this.ticks.lookOf(i, k);
      const seen = !!l && g.sees(l.x, l.y);
      g.setPlayer(pid, seen ? l : null);
      const at = seen ? { x: l.x, y: AVATAR_H + 0.35, z: l.y } : null;
      this.stage.tags.place(
        pid,
        at,
        at ? Math.hypot(at.x - cam.position.x, at.z - cam.position.z) : 0,
      );
    });
    g.setLean(!!this.stage.quality?.lean);
    g.update(dt);
  }

  destroy() {
    this.stage.destroy();
  }
}
