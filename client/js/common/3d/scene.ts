/**
 * Building blocks for 3D party games on top of PixiJS 3D:
 *
 * - `Props`: many copies of a few shapes (trees, rocks …) in one BatchedMesh3D; copies near a line
 *   can be hidden (the chase camera looks through the forest)
 * - `Billboard`: a player as a camera-facing sprite of the pixel avatar (front, back, lying), with
 *   a node for 3D attachments (a camera, a hat, a ball …)
 * - `Bursts`: flashes, explosions, puffs – growing and fading spheres
 * - `chaseCamera` / `firstPerson`: the two cameras of a third-person game
 */
import { Texture } from '/vendor/pixi.mjs';
import { avatarTexture } from '../avatar-texture.js';
import { AvatarSprite, type Look } from '../pixel.js';
import { eyeAngle, turnRound, viewFor, type Clip } from '/shared/avatar/rig.js';
import type { Pose, View } from '/shared/items.js';
import {
  BatchedMesh3D,
  Container3D,
  FlatMaterial,
  Matrix4,
  Mesh3D,
  RenderPassBit,
  SphereGeometry,
  Sprite3D,
  type Camera3D,
  type Geometry3D,
} from './pixi3d.js';

/** any material a batched slot takes (Phong, Flat, Standard …) */
type AnyMaterial = Parameters<BatchedMesh3D['setMaterialAt']>[1];

const D2R = Math.PI / 180;

/** Pixel art stays pixel art. */
export function nearest(t: Texture): Texture {
  t.source.scaleMode = 'nearest';
  return t;
}

export interface XZ {
  x: number;
  z: number;
}

export interface XYZ extends XZ {
  y: number;
}

const UP: XYZ = { x: 0, y: 1, z: 0 };

// ------------------------------------------------------------------ props

export interface Prop {
  x: number;
  y: number;
  z: number;
  /** index into the shapes */
  shape: number;
  scale?: number;
  /** turned around y (radians) */
  turn?: number;
}

/** Many copies of a few static shapes, one draw call; single copies can be hidden. */
export class Props {
  mesh: BatchedMesh3D;
  items: Prop[];
  hidden: Uint8Array;

  constructor(shapes: Geometry3D[], material: AnyMaterial, items: Prop[]) {
    this.items = items;
    this.hidden = new Uint8Array(items.length);
    this.mesh = new BatchedMesh3D({ size: Math.max(1, items.length) });
    const m = new Matrix4();
    items.forEach((p, i) => {
      const s = p.scale ?? 1;
      m.makeScale(s, s, s);
      if (p.turn) m.multiply(new Matrix4().makeRotationY(p.turn));
      m.setPosition({ x: p.x, y: p.y, z: p.z });
      this.mesh.setGeometryAt(i, shapes[p.shape % shapes.length]);
      this.mesh.setMaterialAt(i, material);
      this.mesh.setMatrixAt(i, m);
      // without a pass a slot is never drawn
      this.mesh.setPassesAt(i, RenderPassBit.OPAQUE);
    });
  }

  /** Hides the copies within `r` of the segment a→b (a = b: around a point); `null` shows all. */
  hideNear(a: XZ | null, b: XZ = a ?? { x: 0, z: 0 }, r = 1.9) {
    const dx = b.x - (a?.x ?? 0),
      dz = b.z - (a?.z ?? 0);
    const len2 = dx * dx + dz * dz || 1;
    this.items.forEach((c, i) => {
      let hide = 0;
      if (a) {
        const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2));
        const px = a.x + dx * t - c.x,
          pz = a.z + dz * t - c.z;
        hide = px * px + pz * pz < r * r ? 1 : 0;
      }
      if (hide === this.hidden[i]) return;
      this.hidden[i] = hide;
      this.mesh.setVisibleAt(i, !hide);
    });
  }
}

// ------------------------------------------------------------------ billboards

/**
 * The figure tipped over around its feet by `fall` (0 upright … 1 flat on the ground, head to the
 * right), into a canvas twice as wide as the figure is tall: the feet stay at the bottom middle,
 * so the sprite keeps its anchor and its pixel size.
 */
function fallInto(src: HTMLCanvasElement, c: HTMLCanvasElement, fall: number) {
  const H = src.height,
    W = src.width;
  if (c.width !== H * 2 || c.height !== H) {
    c.width = H * 2;
    c.height = H;
  }
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  const a = fall * (Math.PI / 2);
  // lying, the body's middle (not its back) rests on the ground line
  g.translate(H, H - Math.sin(a) * (W / 2) * 0.9);
  g.rotate(a);
  g.drawImage(src, -W / 2, -H);
}

/**
 * The look of somebody knocked out (blown up …) `t` seconds ago, back after `total` seconds:
 * falls over with a bounce, sooty, blinks before coming back. Feed it into a BillboardPose.
 */
export function knockout(t: number, total: number): { fall: number; tint: number; alpha: number } {
  // 0.35 s falling faster and faster, then a small bounce on the ground (0.25 s)
  let fall = 1;
  if (t < 0.35) fall = (t / 0.35) ** 2;
  else if (t < 0.6) fall = 1 - 0.12 * Math.sin(((t - 0.35) / 0.25) * Math.PI);
  const left = total - t;
  const blink = left < 0.9 && Math.floor(left * 10) % 2 === 0;
  return { fall, tint: 0x5a5048, alpha: blink ? 0.35 : 1 };
}

export interface BillboardPose {
  x: number;
  /** the ground under the feet */
  y: number;
  z: number;
  /** degrees; 0 looks along +x, 90 along +z. Or, in a seat that tilts (a kart in a loop), the
   * seat's directions: unit vectors at right angles; `eye` then needs its `y` */
  yaw: number | { fwd: XYZ; up: XYZ };
  /** where the viewing camera is (picks the front or the back of the avatar) */
  eye: XZ & { y?: number };
  moving?: boolean;
  dt?: number;
  /** walking bobs faster */
  pace?: number;
  scale?: number;
  /** flat on the ground (= fall 1) */
  lying?: boolean;
  /** tipping over: 0 upright … 1 flat (see knockout()) */
  fall?: number;
  alpha?: number;
  tint?: number;
  /** what the body does instead of standing or walking ('sit' in a kart) and its time (see the rig) */
  clip?: Clip;
  clipT?: number;
  /** an emotion acted out (over walking and sitting: by the upper body) */
  emote?: Pose | null;
  /** turned round to the camera, 0 … 1 (see turnAt() of the rig): the seat stays as it is */
  look?: number;
}

/**
 * A player's avatar (an AvatarSprite of the platform) always facing the camera around its own up
 * axis (vertical, or the seat's: see `yaw`), seen from the side it shows the camera: front, back or the side (facing left or right),
 * walking while it moves. `node` turns with the yaw: attachments look along local +z. `crop`: only
 * the top part of the figure (0.62: from the waist up, sitting in a boat); `height` is then the
 * height of that part.
 */
export class Billboard {
  node = new Container3D();
  sprite: Sprite3D;
  /** turns with the figure; put 3D attachments here */
  gear = new Container3D();
  avatar: AvatarSprite;
  /** tipping over: a picture of its own, made when it falls for the first time */
  private lying: { canvas: HTMLCanvasElement; tex: Texture; fall: number; version: number } | null =
    null;
  walk = 0;
  height: number;
  view: { view: View; mirror: boolean } | undefined;
  /** over which shoulder it turns round to the camera (0: it doesn't) */
  private shoulder: -1 | 0 | 1 = 0;
  private tint = -1;
  private crop: number;

  constructor(look: Look, height: number, { crop = 1 }: { crop?: number } = {}) {
    this.avatar = new AvatarSprite(look);
    this.height = height;
    this.crop = crop;
    this.avatar.set({ view: 'front' });
    this.sprite = new Sprite3D({
      texture: this.upright(),
      billboardMode: 'cylindrical',
      anchor: { x: 0.5, y: 1 },
      alphaMode: 'mask',
      alphaCutoff: 0.5,
      height,
    });
    this.node.addChild(this.sprite, this.gear);
  }

  /** The standing texture: the whole picture, or its top part (see `crop`). */
  private upright(): Texture {
    return avatarTexture(this.avatar, this.crop);
  }

  /** The picture tipped over by `fall`. */
  private fallen(fall: number): Texture {
    const f = Math.round(fall * 40) / 40;
    const src = this.avatar.frame ?? this.avatar.canvas;
    let l = this.lying;
    if (!l) {
      const canvas = document.createElement('canvas');
      fallInto(src, canvas, f);
      const tex = nearest(Texture.from(canvas, true));
      l = this.lying = { canvas, tex, fall: f, version: this.avatar.version };
    } else if (l.fall !== f || l.version !== this.avatar.version) {
      fallInto(src, l.canvas, f);
      l.tex.source.update();
      l.fall = f;
      l.version = this.avatar.version;
    }
    return l.tex;
  }

  /** The avatar paints itself when its pictures arrive: show them, also while nobody calls `set`. */
  refresh() {
    if (this.sprite.texture !== this.lying?.tex) this.sprite.texture = this.upright();
  }

  set(p: BillboardPose | null) {
    this.node.visible = !!p;
    if (!p) return;
    const s = p.scale ?? 1;
    this.walk = p.moving ? this.walk + (p.dt ?? 0) : 0;
    this.node.position.set(p.x, p.y, p.z);
    this.node.scale.set(s);
    let fwd: XYZ,
      up = UP;
    if (typeof p.yaw === 'number') {
      const rad = p.yaw * D2R;
      fwd = { x: Math.cos(rad), y: 0, z: Math.sin(rad) };
    } else ({ fwd, up } = p.yaw);
    // the sprite's billboard turns around the node's up axis
    this.node.lookAt({ x: p.x + fwd.x, y: p.y + fwd.y, z: p.z + fwd.z }, up);
    const eye = { x: p.eye.x - p.x, y: (p.eye.y ?? p.y) - p.y, z: p.eye.z - p.z };
    const rel = eyeAngle(fwd, up, eye);
    const look = p.look ?? 0;
    if (!look) this.shoulder = 0;
    else this.shoulder ||= rel < 0 ? -1 : 1;
    const turn = turnRound(rel, look, this.shoulder || 1);
    this.view = viewFor(turn.rel, this.view);
    const fall = p.lying ? 1 : Math.max(0, Math.min(1, p.fall ?? 0));
    const down = fall > 0.001;
    if (down) {
      this.avatar.set({ view: 'front', mirror: false, clip: null, emote: null });
    } else
      this.avatar.set({
        view: this.view.view,
        mirror: this.view.mirror,
        clip: p.clip ?? (p.moving ? 'walk' : null),
        t: p.clip ? (p.clipT ?? 0) : this.walk,
        speed: (p.pace ?? 11) / 11,
        emote: p.emote ?? null,
      });
    const tex = down ? this.fallen(fall) : this.upright();
    if (this.sprite.texture !== tex) this.sprite.texture = tex;
    const h = this.height;
    const width = h * (tex.width / tex.height) * (down ? 1 : turn.width);
    this.sprite.setSize({ width, height: h });
    const alpha = p.alpha ?? 1;
    this.sprite.alpha = alpha;
    this.sprite.alphaMode = alpha < 1 ? 'blend' : 'mask';
    this.gear.visible = !down && alpha === 1;
    // (a tint uploads the material, also the same one again)
    const tint = p.tint ?? 0xffffff;
    if (tint !== this.tint) this.sprite.tint = this.tint = tint;
  }
}

// ------------------------------------------------------------------ bursts

interface Burst {
  mesh: Mesh3D;
  mat: FlatMaterial;
  t: number;
  life: number;
  size: number;
  colors: [number, number];
}

/** Growing, fading spheres: flashes, fireballs, puffs. Call `update(dt)` every frame. */
export class Bursts {
  geo = new SphereGeometry({ radius: 1, widthSegments: 12, heightSegments: 8 });
  list: Burst[] = [];
  /** burst ones, for the next explosion */
  private pool: Burst[] = [];
  parent: Container3D;

  constructor(parent: Container3D) {
    this.parent = parent;
  }

  /** colours: the first while young, the second after 30 % of the life */
  add(x: number, y: number, z: number, size: number, life: number, colors: [number, number]) {
    let b = this.pool.pop();
    if (!b) {
      const mat = new FlatMaterial({ alphaMode: 'blend', fog: false });
      const mesh = new Mesh3D({ geometry: this.geo, material: mat });
      this.parent.addChild(mesh);
      b = { mesh, mat, t: 0, life, size, colors };
    }
    Object.assign(b, { t: 0, life, size, colors });
    b.mat.baseColor = colors[0];
    b.mat.alpha = 0.85;
    b.mesh.position.set(x, y, z);
    b.mesh.scale.set(0.3);
    b.mesh.visible = true;
    this.list.push(b);
  }

  update(dt: number) {
    if (!this.list.length) return;
    this.list = this.list.filter((b) => {
      b.t += dt;
      const k = b.t / b.life;
      b.mesh.scale.set(0.3 + k * b.size);
      b.mat.alpha = Math.max(0, 0.85 * (1 - k));
      b.mat.baseColor = k < 0.3 ? b.colors[0] : b.colors[1];
      if (k < 1) return true;
      b.mesh.visible = false;
      this.pool.push(b);
      return false;
    });
  }
}

// ------------------------------------------------------------------ cameras

/** The camera at an eye point, looking along yaw and pitch (degrees). */
export function firstPerson(
  cam: Camera3D,
  x: number,
  eyeY: number,
  z: number,
  yaw: number,
  pitch: number,
  fovV: number,
) {
  const r = yaw * D2R,
    p = pitch * D2R;
  cam.fov = fovV;
  cam.zoom = 1;
  cam.position.set(x, eyeY, z);
  cam.lookAt({
    x: x + Math.cos(r) * Math.cos(p),
    y: eyeY + Math.sin(p),
    z: z + Math.sin(r) * Math.cos(p),
  });
}

export interface ChaseOptions {
  /** the length of the boom behind the target (m), default 4.6 */
  back?: number;
  /** the target's head (m above its ground) */
  head?: number;
  /** how far ahead the camera looks (m), default 10 */
  ahead?: number;
  fovV?: number;
  /** the ground height anywhere */
  ground(x: number, z: number): number;
  /** a camera position is blocked (walls, roofs): the boom ends before it */
  blocked?(x: number, y: number, z: number): boolean;
}

/**
 * A third-person camera behind and above a target, following softly. The target stands in the
 * lower third of the picture, feet included; pitch tilts the view.
 */
export class ChaseCam {
  pos = { x: 0, y: 0, z: 0 };
  init = false;
  o: ChaseOptions;

  constructor(o: ChaseOptions) {
    this.o = o;
  }

  /** Jump instead of gliding (start, respawn). */
  reset() {
    this.init = false;
  }

  /** Places the camera; returns its ground position (for hiding props in between). */
  update(cam: Camera3D, x: number, z: number, yaw: number, pitch: number): XZ {
    const o = this.o;
    const r = yaw * D2R;
    const gy = o.ground(x, z);
    const head = gy + (o.head ?? 1.7);
    // from the target outwards: the boom never reaches through a thin wall to the free side behind it
    let back = o.blocked ? Math.min(1, o.back ?? 4.6) : (o.back ?? 4.6);
    for (let b = back; o.blocked && b <= (o.back ?? 4.6); b += 0.2) {
      if (o.blocked(x - Math.cos(r) * b, head + 1.2 + b * 0.12, z - Math.sin(r) * b)) break;
      back = b;
    }
    const cx = x - Math.cos(r) * back,
      cz = z - Math.sin(r) * back;
    const cy = Math.max(head + 0.65 + back * 0.12 - pitch * 0.03, o.ground(cx, cz) + 0.6);
    const k = this.init ? 0.35 : 1;
    this.init = true;
    this.pos.x += (cx - this.pos.x) * k;
    this.pos.y += (cy - this.pos.y) * k;
    this.pos.z += (cz - this.pos.z) * k;
    cam.fov = o.fovV ?? 50;
    cam.zoom = 1;
    cam.position.set(this.pos.x, this.pos.y, this.pos.z);
    const t = o.ahead ?? 10;
    cam.lookAt({
      x: x + Math.cos(r) * t,
      y: gy + 0.6 + Math.tan(pitch * D2R) * t,
      z: z + Math.sin(r) * t,
    });
    return { x: this.pos.x, z: this.pos.z };
  }
}
