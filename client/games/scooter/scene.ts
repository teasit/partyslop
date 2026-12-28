/**
 * The 3D scene of Autoscooter for both screens: the TV looks straight down on the whole platform and
 * never moves, a phone follows its own car. What happens comes from ./round.ts.
 */
import {
  Billboard,
  ChaseCam,
  Container3D,
  Effects,
  FlatMaterial,
  Geo,
  Mesh3D,
  ModelKit,
  Sky3D,
  Sprite3D,
  Stage3D,
  asWritten,
  moodStage,
  rgbOf,
  rotate,
  shakeCamera,
  type Geometry3D,
  type ModelNode,
  type Trail,
} from '/js/common/3d/index.js';
import { avatarTexture } from '/js/common/avatar-texture.js';
import { HeadEmotes } from '/js/common/head-emotes.js';
import { Shake } from '/js/common/shake.js';
import type { Look } from '/js/common/pixel.js';
import type { Emote } from '/shared/protocol.js';
import {
  MAX_CHARGE,
  sliding,
  speedOf,
  TURN,
  type Car,
  type ChipRow,
} from '/shared/games/scooter.js';
import { bumperCar } from '/shared/models/packs/fairground.js';
import { coin } from '/shared/models/packs/pickups.js';
import { buildFair, GROUND_Y, Platform } from './arena.js';

export interface Rider {
  pid: string;
  name: string;
  /** #rrggbb */
  color: string;
  look: Look;
}

/** `top`: the TV, straight from above; `chase`: a phone, behind the car of `me` */
export type SceneView = 'top' | 'chase';

const DEG = 180 / Math.PI;
/** the TV: how much of the picture's height the platform's radius takes */
const TOP_FOV = 40;
const TOP_ROOM = 1.14;
/** the head of a driver on the TV (m) */
const TOKEN_H = 1.25;
const FALL_G = 15;
/** other names are shown up to this distance on a phone (m) */
const NAME_DIST = 30;

/** Light on the floor: faces in a warm colour, each with how strong it is (0 … 1). */
function lightMesh(faces: [pts: number[][], k: number][]): Geometry3D {
  const g = new Geo();
  for (const [pts, k] of faces) {
    const from = g.count;
    g.poly(pts, rgbOf(0xffd98a));
    for (let i = from; i < g.count; i++) g.col[i * 4 + 3] = k;
  }
  return g.build();
}

/** The headlamps (`far` metres long), brightest at the car: where it looks. */
function beamMesh(far: number) {
  const N = 5;
  const z = (i: number) => 0.8 + (i * far) / N;
  const w = (i: number) => 0.34 + (z(i) - 0.8) * 0.36;
  return lightMesh(
    Array.from({ length: N }, (_, i) => [
      [
        [-w(i), 0.04, z(i)],
        [w(i), 0.04, z(i)],
        [w(i + 1), 0.04, z(i + 1)],
        [-w(i + 1), 0.04, z(i + 1)],
      ],
      0.42 * (1 - i / N) ** 1.3,
    ]),
  );
}

/** … and a chip */
const haloMesh = () =>
  lightMesh(
    [0.95, 0.62].map((r, k) => [
      Array.from({ length: 14 }, (_, i) => {
        const a = (-i / 14) * Math.PI * 2;
        return [Math.cos(a) * r, 0.05 + k * 0.01, Math.sin(a) * r];
      }),
      0.22,
    ]),
  );

interface Chip {
  holder: Container3D;
  coin: ModelNode;
}

interface Fall {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
}

interface CarNode {
  rider: Rider;
  model: ModelNode;
  /** phones: the driver in the seat; TV: only the head, upright in the picture */
  driver: Billboard;
  token: Sprite3D | null;
  /** the chips on board */
  charge: Container3D[];
  fire: Trail | null;
  /** the boost burns so much longer (s) */
  burn: number;
  a: number;
  x: number;
  y: number;
  z: number;
  fall: Fall | null;
  shown: boolean;
  emote: Emote | null;
  emoteT: number;
}

export class ScooterScene {
  stage: Stage3D;
  ready: Promise<void>;
  /** there is something to draw into */
  built = false;
  private view: SceneView;
  private R: number;
  private riders: Rider[];
  private me: string | null;
  private box: HTMLElement;
  private kit!: ModelKit;
  private sky: Sky3D | null = null;
  private platform!: Platform;
  private fx!: Effects;
  private cars = new Map<string, CarNode>();
  private chips = new Map<number, Chip>();
  private light!: FlatMaterial;
  private beam!: Geometry3D;
  private halo!: Geometry3D;
  private heads = new HeadEmotes();
  private shake = new Shake();
  private chase = new ChaseCam({ ground: () => 0, back: 4.8, head: 1.5, ahead: 7 });
  private yaw: number | null = null;
  private rear = false;
  private fov = 56;
  private t = 0;

  constructor(o: {
    parent: HTMLElement;
    view: SceneView;
    r0: number;
    riders: Rider[];
    me?: string;
  }) {
    this.view = o.view;
    this.R = o.r0;
    this.riders = o.riders;
    this.me = o.me ?? null;
    this.box = o.parent;
    const top = o.view === 'top';
    this.stage = new Stage3D({
      parent: o.parent,
      scale: 'auto',
      key: top ? 'scooter-tv' : 'scooter',
      ...moodStage('night'),
      background: top ? 0x14303c : 0x36458e,
      // from above everything is far away: no haze
      ...(top && { fog: false as const }),
      // the platform lies in floodlight
      sky: 0xa8a4f0,
      groundLight: 0x6a5a9a,
      sun: {
        color: 0xffe8d0,
        intensity: 2.1,
        from: { x: -30, y: 70, z: 40 },
        to: { x: 0, y: 0, z: 0 },
      },
      fov: top ? TOP_FOV : 56,
      near: 0.3,
      far: 800,
    });
    this.ready = this.stage.ready.then(() => {
      if (!this.stage.destroyed) this.build();
    });
  }

  private get lean() {
    return this.stage.quality?.lean ?? false;
  }

  private build() {
    const { root } = this.stage.view;
    this.kit = new ModelKit(root);
    if (this.view === 'chase') this.sky = new Sky3D(this.stage.view, 'night');
    buildFair(root, this.kit, this.R, this.lean);
    this.platform = new Platform(root, this.kit, this.R);
    this.fx = new Effects(root);
    this.light = new FlatMaterial({
      baseColor: 0xffffff,
      alphaMode: 'blend',
      doubleSided: true,
      extraBits: [asWritten],
    });
    this.beam = beamMesh(this.view === 'top' ? 2.6 : 5);
    this.halo = haloMesh();
    for (const r of this.riders) this.addCar(r);
    this.built = true;
  }

  private addCar(rider: Rider) {
    const tint = parseInt(rider.color.slice(1), 16);
    const model = this.kit.add(bumperCar, { tint });
    model.node.visible = false;
    model.node.addChild(new Mesh3D({ geometry: this.beam, material: this.light }));
    const top = this.view === 'top';
    const driver = new Billboard(rider.look, 0.95);
    let token: Sprite3D | null = null;
    if (top)
      token = new Sprite3D({
        texture: avatarTexture(driver.avatar, 0.6),
        billboardMode: 'spherical',
        anchor: { x: 0.5, y: 0.5 },
        alphaMode: 'mask',
        alphaCutoff: 0.5,
        height: TOKEN_H,
      });
    this.stage.view.root.addChild(token ?? driver.node);
    if (rider.pid !== this.me)
      this.stage.tags.add(rider.pid, rider.name, { color: tint, size: top ? this.tagSize() : 16 });
    // small coins on the deck behind the driver: how much boost there is
    const charge = Array.from({ length: MAX_CHARGE }, (_, i) => {
      const n = new Container3D();
      n.position.set((i - 1) * 0.36, 0.66, -0.6);
      n.scale.set(top ? 0.62 : 0.42);
      model.node.addChild(n);
      const g = this.kit.add(coin, { y: -0.5 }, n);
      g.node.visible = false;
      return g.node;
    });
    this.cars.set(rider.pid, {
      rider,
      model,
      driver,
      token,
      charge,
      fire: null,
      burn: 0,
      a: 0,
      x: 0,
      y: 0,
      z: 0,
      fall: null,
      shown: false,
      emote: null,
      emoteT: 0,
    });
  }

  /** a name on the TV: as big as the other small text there */
  private tagSize() {
    return Math.max(12, Math.round(this.box.clientHeight * 0.026));
  }

  // ------------------------------------------------------------------ what there is

  /** A car as it is now (null: it is not up there, or falls by itself). */
  car(pid: string, c: Car | null, dt: number) {
    const n = this.cars.get(pid);
    if (!n) return;
    if (c && !n.fall) {
      n.x = c.x;
      n.y = 0;
      n.z = c.y;
      n.a = c.a;
      n.shown = true;
      n.charge.forEach((m, i) => (m.visible = i < c.charge));
      n.burn = sliding(c) ? n.burn - dt : 0;
      if (n.burn > 0 && speedOf(c) > 4) {
        n.fire ??= this.fx.trail({
          kind: 'fire',
          color: 0xffe68a,
          end: 0xff4f9a,
          size: this.view === 'top' ? 0.9 : 0.6,
          life: 0.45,
          rate: this.lean ? 25 : 60,
        });
        n.fire.at(n.x - Math.cos(c.a) * 0.9, 0.35, n.z - Math.sin(c.a) * 0.9);
      } else this.quench(n);
    } else if (n.fall) this.drop(n, n.fall, dt);
    else n.shown = false;
    this.show(n, dt, c);
  }

  private quench(n: CarNode) {
    n.fire?.stop();
    n.fire = null;
  }

  private drop(n: CarNode, f: Fall, dt: number) {
    if (!n.shown) return;
    f.t += dt;
    f.vy -= FALL_G * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    n.x = f.x;
    n.y = f.y;
    n.z = f.z;
    n.a += 4 * dt;
    if (f.y > GROUND_Y) return;
    n.shown = false;
    this.fx.puff(f.x, GROUND_Y, f.z, 16);
    this.fx.stars(f.x, GROUND_Y + 0.6, f.z, 8);
  }

  private show(n: CarNode, dt: number, c: Car | null) {
    const { node } = n.model;
    const cam = this.stage.view.camera.position;
    node.visible = n.shown;
    const own = n.rider.pid === this.me;
    if (n.emote && (n.emoteT -= dt) <= 0) n.emote = null;
    if (!n.shown) {
      if (n.token) n.token.visible = false;
      else n.driver.set(null);
      this.stage.tags.place(n.rider.pid, null);
      return;
    }
    node.position.set(n.x, n.y, n.z);
    const tip = n.fall ? Math.min(0.9, n.fall.t * 1.6) : 0;
    rotate(node, tip, Math.PI / 2 - n.a, 0);
    // on the TV things that fall get smaller faster than they would: it reads better
    const small = n.fall && this.view === 'top' ? Math.max(0.35, 1 - n.fall.t * 0.9) : 1;
    node.scale.set(small);
    if (n.token) {
      n.token.visible = true;
      n.token.texture = avatarTexture(n.driver.avatar, 0.6);
      n.driver.avatar.set({ view: 'front', emote: n.emote?.emotion ?? null });
      const h = TOKEN_H * small;
      n.token.setSize({ width: (h * n.token.texture.width) / n.token.texture.height, height: h });
      n.token.position.set(n.x - Math.cos(n.a) * 0.15, n.y + 1.3, n.z - Math.sin(n.a) * 0.15);
    } else
      n.driver.set({
        x: n.x - Math.cos(n.a) * 0.12,
        y: n.y + 0.42,
        z: n.z - Math.sin(n.a) * 0.12,
        yaw: n.a * DEG,
        eye: cam,
        clip: 'sit',
        clipT: c ? Math.max(-1, Math.min(1, c.w)) : 0,
        fall: n.fall ? Math.min(1, n.fall.t * 1.5) : 0,
        look: n.emote ? 1 : 0,
        emote: n.emote?.emotion ?? null,
      });
    if (own) return;
    const dist = Math.hypot(cam.x - n.x, cam.y - n.y, cam.z - n.z);
    if (n.token) this.stage.tags.place(n.rider.pid, { x: n.x, y: 1.3, z: n.z - 0.95 }, 9);
    else
      this.stage.tags.place(
        n.rider.pid,
        dist < NAME_DIST && !n.fall ? { x: n.x, y: n.y + 1.75, z: n.z } : null,
        dist,
      );
  }

  setChips(list: ChipRow[]) {
    const seen = new Set<number>();
    const top = this.view === 'top';
    for (const [id, x, y] of list) {
      seen.add(id);
      if (this.chips.has(id)) continue;
      const holder = new Container3D();
      holder.position.set(x, 0, y);
      holder.addChild(new Mesh3D({ geometry: this.halo, material: this.light }));
      const c = this.kit.add(coin, { scale: top ? 2 : 1.35 }, holder);
      // (seen from above it would only show its edge)
      if (top) {
        rotate(c.node, -1.1, 0, 0);
        c.node.position.set(0, 0.5, 0.9);
      }
      c.t = id * 0.7;
      this.stage.view.root.addChild(holder);
      this.chips.set(id, { holder, coin: c });
      if (this.t > 0.5) this.fx.sparkle(x, 0.6, y, { n: 6 });
    }
    for (const [id, c] of this.chips)
      if (!seen.has(id)) {
        this.kit.remove(c.coin);
        c.holder.destroy({ children: true });
        this.chips.delete(id);
      }
  }

  /** The rings of the platform, `t` seconds after the start. */
  rings(t: number, shrink: boolean) {
    this.platform.update(t, shrink);
  }

  // ------------------------------------------------------------------ what happens

  boost(pid: string, n: number) {
    const c = this.cars.get(pid);
    if (!c || !c.shown) return;
    c.burn = 0.35 + n * 0.2;
    this.fx.puff(c.x - Math.cos(c.a), 0.1, c.z - Math.sin(c.a), 6 + n * 3);
    if (pid === this.me) this.shake.add(0.12 * n);
  }

  hit(x: number, y: number, v: number, mine: boolean) {
    const n = Math.min(26, Math.round(4 + v * 1.6));
    this.fx.sparkle(x, 0.6, y, { color: 0xffe68a, n });
    if (v > 6) this.fx.stars(x, 0.9, y, 6);
    if (mine) this.shake.add(Math.min(0.75, v / 18));
  }

  chip(pid: string) {
    const c = this.cars.get(pid);
    if (c?.shown) this.fx.sparkle(c.x, 0.8, c.z, { n: 14 });
  }

  /** Over the edge, on with the speed it had. */
  fall(pid: string, x: number, y: number, vx: number, vy: number) {
    const n = this.cars.get(pid);
    if (!n || n.fall) return;
    this.quench(n);
    n.shown = true;
    // (at least a bit outwards, or it would fall through the platform)
    const d = Math.hypot(x, y) || 1;
    const out = (vx * x + vy * y) / d;
    const push = Math.max(0, 2.4 - out);
    n.fall = {
      x,
      y: 0,
      z: y,
      vx: vx + (x / d) * push,
      vy: 1.6,
      vz: vy + (y / d) * push,
      t: 0,
    };
  }

  won(pids: string[]) {
    for (const pid of pids) {
      const c = this.cars.get(pid);
      if (c?.shown) this.fx.confetti(c.x, 1.2, c.z, { n: this.lean ? 40 : 90 });
    }
  }

  emote(pid: string, emote: Emote): boolean {
    const n = this.cars.get(pid);
    if (!n?.shown) return false;
    n.emote = emote;
    n.emoteT = 2.4;
    this.heads.show(this.box, pid, emote);
    return true;
  }

  // ------------------------------------------------------------------ the cameras

  /** TV: straight from above, always the same. */
  top() {
    const cam = this.stage.view.camera;
    const { width, height } = this.stage.app.screen;
    // (a picture that is higher than wide: as far away as the width needs)
    const room = (this.R * TOP_ROOM) / Math.min(1, width / height);
    cam.position.set(0, room / Math.tan((TOP_FOV / 2 / 180) * Math.PI), 0);
    cam.lookAt({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  }

  /** Phone: behind the own car. `rear`: in front of it, looking back. */
  follow(c: Car, dt: number, rear: boolean) {
    // it turns after the nose: a car that is hit and spins doesn't spin the picture
    const to = c.a;
    if (this.yaw === null) this.yaw = to;
    const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
    this.yaw += d * Math.min(1, dt * (c.daze > 0 || Math.abs(c.w) > TURN + 0.3 ? 2.5 : 8));
    if (rear !== this.rear) this.chase.reset();
    this.rear = rear;
    const v = speedOf(c);
    this.fov += (56 + Math.min(16, v * 1.1) - this.fov) * Math.min(1, dt * 5);
    this.chase.o.fovV = this.fov;
    const cam = this.stage.view.camera;
    this.chase.update(cam, c.x, c.y, this.yaw * DEG + (rear ? 180 : 0), -4);
    shakeCamera(cam, this.shake.update(dt), 0.45);
  }

  /** Phone without a car: slowly round the platform. */
  overview(dt: number) {
    const cam = this.stage.view.camera;
    const a = 0.7 + this.t * 0.07;
    const d = this.R * 1.45;
    const to = { x: Math.cos(a) * d, y: this.R * 0.85, z: Math.sin(a) * d };
    // (from where the car fell it glides up there)
    const k = this.yaw === null ? 1 : Math.min(1, dt * 1.8);
    const p = cam.position;
    cam.position.set(p.x + (to.x - p.x) * k, p.y + (to.y - p.y) * k, p.z + (to.z - p.z) * k);
    cam.lookAt({ x: 0, y: 0, z: 0 });
    cam.fov = 56;
    this.shake.update(dt);
  }

  /** Every frame, after the cars and the camera. */
  tick(dt: number) {
    this.t += dt;
    this.sky?.update(dt);
    this.kit.update(dt);
    this.fx.update(dt);
    const { width, height } = this.stage.app.screen;
    this.heads.update((pid) => {
      const n = this.cars.get(pid);
      if (!n?.shown) return 'hidden';
      const p = this.stage.view.worldToScreen({
        x: n.x,
        y: n.y + 1.9,
        z: n.z - (this.view === 'top' ? 1.3 : 0),
      });
      return p ? [(p.x / width) * 100, (p.y / height) * 100] : 'hidden';
    });
  }

  destroy() {
    for (const n of this.cars.values()) this.quench(n);
    this.fx?.destroy();
    this.heads.clear();
    this.stage.destroy();
  }
}
