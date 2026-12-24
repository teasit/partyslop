/**
 * The 3D view of a phone in Schnappschuss Spektakel: the forest seen from behind the own avatar,
 * first person while the shutter is held (the photo frame is an HTML overlay of player.ts).
 *
 * The own player is predicted: the phone runs the same `step()` as the server on its own pad
 * every frame, so walking answers at once. The phone owns the heading: the stick's x and the
 * drag-to-look zone turn it here (slower while zoomed in), and it goes to the server with the pad
 * (`h`). The server's position only corrects drift (and snaps after a respawn). The others are
 * drawn one tick behind, interpolated.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { ChaseCam, Stage3D, shakeCamera } from '/js/common/3d/index.js';
import { Shake } from '/js/common/shake.js';
import { Forest3D, forestStage, AVATAR_H, SHAKE_RANGE } from './world3d.js';
import { RunnerTicks } from './runners.js';
import { groundCanvas } from './ground.js';
import {
  heightAt,
  photo,
  statusOf,
  step,
  turnRate,
  wrap180,
  MAP_H,
  MAP_W,
  EYE,
  FOV_V,
  SPEED_BOOST,
  STUNNED,
  TINY_SCALE,
  TINY_SPEED,
  type GrenadeRow,
  type Hazard,
  type Mover,
  type Pickup,
  type SnapMap,
  type Target,
  type TickRow,
} from '/shared/games/snapshot.js';
import { TILT_MAX, type PadState } from '/shared/controller.js';

export interface PhoneRunner {
  pid: string;
  name: string;
  color: number;
  look: AvatarLook;
}

export interface PhoneStageOptions {
  map: SnapMap;
  me: string;
  order: string[];
  runners: PhoneRunner[];
  /** the current pad of this phone */
  pad(): PadState;
  /** the shutter is held: first person */
  aiming(): boolean;
  /** drag-to-look since the last frame: degrees to turn (+ = right) */
  look?(): number;
  /** the heading the phone chose this frame (sent with the pad) */
  heading?(yaw: number): void;
  /**
   * Aiming by touch instead of the tilt: the pitch follows the slope ahead, plus what was dragged
   * up or down (degrees since the last frame, + = up). Not given / null: the pad's pitch (tilt).
   */
  touchPitch?(): number | null;
  /** the pitch computed in touch aiming (sent with the pad) */
  pitch?(p: number): void;
}

/** touch aiming: metres ahead and behind for the slope, how far the drag may move off it */
const SLOPE_D = 3;
const AIM_OFF_MAX = 40;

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
  forest!: Forest3D;
  chase!: ChaseCam;
  ticks: RunnerTicks;
  grenades: GrenadeRow[] = [];
  me: Mover = { x: 0, y: 0, yaw: 0, pitch: 0, moving: false };
  /** the pitch the camera shows: eased towards the pad's (the tilt moves in small steps) */
  viewPitch = 0;
  /** touch aiming: the slope of the terrain ahead (eased) and the dragged offset (degrees) */
  slope = 0;
  aimOff = 0;
  /** the server knows where we are */
  synced = false;
  idx: number;
  /** name tags: can the eye see the head? (checked every few frames) */
  seen = new Map<string, boolean>();
  frameN = 0;
  /** first person right now (for the overlay) */
  first = false;
  shake = new Shake();

  constructor(parent: HTMLElement, o: PhoneStageOptions) {
    this.o = o;
    this.idx = o.order.indexOf(o.me);
    this.ticks = new RunnerTicks(o.order);
    this.stage = new Stage3D(forestStage({ parent, scale: 'auto' }));
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.forest = new Forest3D(o.map, this.stage.view, { ground: groundCanvas(o.map) });
      this.chase = new ChaseCam({
        ground: (x, z) => this.forest.ground(x, z),
        blocked: this.forest.blocked,
      });
      for (const r of o.runners) {
        this.forest.addPlayer(r.pid, r.look);
        if (r.pid !== o.me) this.stage.tags.add(r.pid, r.name, { color: r.color });
      }
      this.forest.warm(() => this.stage.app.render());
      this.stage.onFrame((dt) => this.frame(dt));
    });
  }

  push(rows: TickRow[], grenades: GrenadeRow[]) {
    this.grenades = grenades;
    for (const i of this.ticks.push(rows)) this.forest?.knocked(rows[i][0], rows[i][1]);
    const s = rows[this.idx];
    if (!s) return;
    const err = Math.hypot(s[0] - this.me.x, s[1] - this.me.y);
    if (!this.synced || err > 3.5) {
      // the start, or a respawn after a grenade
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
   * What a photo would score right now – the preview for the quality bar (the server decides, from
   * where everybody really is; here the others are where the last ticks put them).
   */
  shotPoints(album: Set<string>): number {
    const k = this.ticks.k();
    const others: Target[] = [];
    this.o.order.forEach((pid, i) => {
      if (pid === this.o.me) return;
      const l = this.ticks.lookOf(i, k);
      if (!l || l.status === 'cloak' || l.status === 'down') return;
      const scale = l.status === 'tiny' ? TINY_SCALE : 1;
      others.push({ pid, x: l.x, y: l.y, yaw: l.yaw, pitch: l.pitch, moving: l.moving, scale });
    });
    return photo(this.o.map, this.me, others, album).caught.reduce((a, c) => a + c.pts, 0);
  }

  setPickups(p: Pickup[]) {
    this.ready.then(() => this.forest?.setPickups(p));
  }

  setHazards(h: Hazard[]) {
    this.ready.then(() => this.forest?.setHazards(h));
  }

  flash(pid: string) {
    const i = this.o.order.indexOf(pid);
    const r = pid === this.o.me ? null : this.ticks.cur[i];
    if (r && this.forest) this.forest.flash(r[0], r[1]);
  }

  /** A grenade went off: the explosion, and the view shakes the closer it was. Returns the distance. */
  boom(x: number, y: number): number {
    this.forest?.boom(x, y);
    const d = Math.hypot(x - this.me.x, y - this.me.y);
    this.shake.add(this.shake.near(d, SHAKE_RANGE));
    return d;
  }

  /** Back at a spawn: there at once, facing the middle of the map, with a puff. */
  respawn(x: number, y: number) {
    Object.assign(this.me, {
      x,
      y,
      yaw: (Math.atan2(MAP_H / 2 - y, MAP_W / 2 - x) * 180) / Math.PI,
    });
    this.chase?.reset();
    this.forest?.appear(x, y);
  }

  frame(dt: number) {
    if (!this.synced) return;
    const f = this.forest;
    const mine = this.ticks.cur[this.idx];
    const status = mine ? statusOf(mine[7]) : null;
    const dazzled = mine?.[9] === 1;
    const stunned = dazzled || (!!status && STUNNED.includes(status));
    // the own player, predicted from the own pad; the heading is ours (stick x, drag-to-look)
    const pad = this.o.pad();
    const aiming = this.o.aiming() && !stunned;
    const lookDeg = this.o.look?.() ?? 0;
    if (!stunned) {
      // through the camera, everything turns slower: fine aiming
      const fine = aiming ? 0.55 : 1;
      this.me.yaw = wrap180(this.me.yaw + (turnRate(pad.x) * dt + lookDeg) * fine);
    }
    const speed = status === 'speed' ? SPEED_BOOST : status === 'tiny' ? TINY_SPEED : 1;
    let p = pad.p;
    const drag = this.o.touchPitch?.() ?? null;
    if (drag !== null) {
      // touch aiming: parallel to the slope ahead; the dragged offset springs back after the photo
      const r = (this.me.yaw * Math.PI) / 180;
      const dx = Math.cos(r) * SLOPE_D,
        dy = Math.sin(r) * SLOPE_D;
      const seed = this.o.map.seed;
      const rise =
        heightAt(this.me.x + dx, this.me.y + dy, seed) -
        heightAt(this.me.x - dx, this.me.y - dy, seed);
      const slope = (Math.atan2(rise, 2 * SLOPE_D) * 180) / Math.PI;
      this.slope += (slope - this.slope) * (1 - Math.exp(-dt * 4));
      if (!stunned) this.aimOff = Math.max(-AIM_OFF_MAX, Math.min(AIM_OFF_MAX, this.aimOff + drag));
      if (!aiming) this.aimOff *= Math.exp(-dt * 2.5);
      p = Math.round(Math.max(-TILT_MAX, Math.min(TILT_MAX, this.slope + this.aimOff)) * 2) / 2;
      this.o.pitch?.(p);
    }
    step(this.o.map, this.me, { x: 0, y: stunned ? 0 : pad.y, p, h: this.me.yaw }, dt, speed);
    this.o.heading?.(this.me.yaw);
    // ~80 ms to follow: the steps of the tilt glide, a real movement is there at once
    this.viewPitch += (this.me.pitch - this.viewPitch) * (1 - Math.exp(-dt * 12));
    const pitch = this.viewPitch;
    if (this.first && !aiming) this.chase.reset();
    this.first = aiming;

    // the camera
    const cam = f.view.camera;
    const { width: w, height: h } = this.stage.app.screen;
    if (aiming) {
      // first person: the 16:9 photo frame of the overlay covers exactly what the photo gets
      const { fh } = frameSize(w, h);
      const half = ((FOV_V / 2) * Math.PI) / 180;
      const fov = (2 * Math.atan((Math.tan(half) * h) / fh) * 180) / Math.PI;
      f.firstPerson(this.me.x, this.me.y, this.me.yaw, pitch, fov);
    } else {
      const at = this.chase.update(cam, this.me.x, this.me.y, this.me.yaw, pitch);
      f.firs.hideNear(at, { x: this.me.x, z: this.me.y });
    }
    shakeCamera(cam, this.shake.update(dt), aiming ? 0.25 : 0.5);
    const eye = { x: cam.position.x, y: cam.position.z };
    const eyeH = aiming ? f.ground(this.me.x, this.me.y) + EYE : cam.position.y;

    // everybody (whom the camera sees)
    f.look();
    const k = this.ticks.k();
    const check = this.frameN++ % 6 === 0;
    this.o.order.forEach((pid, i) => {
      f.walk(pid, dt);
      if (pid === this.o.me) {
        const l = this.ticks.lookOf(i, 1);
        f.setPlayer(
          pid,
          aiming || !l
            ? null
            : {
                ...l,
                x: this.me.x,
                y: this.me.y,
                yaw: this.me.yaw,
                pitch,
                aiming: false,
                moving: this.me.moving,
              },
          eye,
        );
        return;
      }
      const l = this.ticks.lookOf(i, k);
      const h = l ? f.feet(pid, l) : 0;
      if (!l || !f.sees(l.x, h, l.y)) {
        f.setPlayer(pid, null, eye);
        this.stage.tags.place(pid, null);
        this.seen.delete(pid);
        return;
      }
      f.setPlayer(pid, l, eye);
      // the name above the head: not for the cloaked, not through the fog, not through trees and walls
      const d = Math.hypot(l.x - eye.x, l.y - eye.y);
      const head = h + AVATAR_H * (l.status === 'tiny' ? 0.6 : 1) + 0.35;
      if (check || !this.seen.has(pid))
        this.seen.set(pid, d < 8 || f.clear(eye.x, eyeH, eye.y, l.x, head - 0.3, l.y));
      const show = l.status !== 'cloak' && d < 55 && this.seen.get(pid);
      this.stage.tags.place(pid, show ? { x: l.x, y: head, z: l.y } : null, d);
    });
    f.setGrenades(this.grenades);
    f.setLean(!!this.stage.quality?.lean);
    f.update(dt);
  }

  destroy() {
    this.stage.destroy();
  }
}
