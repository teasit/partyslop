/**
 * Effects for 3D party games, on the GPU particles of PixiJS 3D (one draw call per kind, no CPU
 * work per particle):
 *
 *   const fx = new Effects(view.root);
 *   fx.explode(x, groundY, z);          // fireball, fire, smoke, sparks, dirt, shockwave, scorch
 *   fx.puff(x, groundY, z);             // dust: a landing, somebody appearing
 *   fx.stars(x, headY, z);              // dizzy stars / a soul leaving: down for a while
 *   fx.splash(x, waterY, z);            // into the water; also sparkle, confetti, muzzle, freeze,
 *                                       // heal, electric, portal, beam (see the README)
 *   const smoke = fx.trail({ color: 0xffd23f });   // smoke.at(x, y, z) every frame, smoke.stop()
 *   shakeCamera(view.camera, shake.update(dt), 0.4);   // with Shake from ../shake.ts
 *
 * The particles step themselves (pixi's shared ticker), so they also run in offscreen stages that
 * render on demand (several views of one scene, photos).
 */
import { Texture } from '/vendor/pixi.mjs';
import {
  ConeShape,
  ParticleSystem3D,
  PointShape,
  SphereShape,
  type ParticleSystem3DOptions,
} from './pixi3d-extras.js';
import { Container3D, FlatMaterial, Mesh3D, type Camera3D } from './pixi3d.js';
import { Geo } from './geo.js';
import { Bursts, nearest, type XYZ } from './scene.js';
import type { ShakeOffset } from '../shake.js';

// ------------------------------------------------------------------ textures (made once)

const cache = new Map<string, Texture>();

/** A small texture painted once and shared by everybody who asks for the same key. */
export function canvasTexture(
  key: string,
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
  pixel = false,
) {
  let t = cache.get(key);
  // (a stage that is destroyed takes its textures with it)
  if (t && !t.destroyed && !t.source?.destroyed) return t;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  t = Texture.from(c);
  if (pixel) nearest(t);
  cache.set(key, t);
  return t;
}

/** a soft round dot (fire, smoke) */
export function softDot(): Texture {
  return canvasTexture('soft', 64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
}

/** a chunky pixel blob (sparks, dirt, stars – fits the pixel look) */
export function pixelDot(): Texture {
  return canvasTexture(
    'pixel',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(2, 0, 4, 8);
      g.fillRect(0, 2, 8, 4);
      g.fillRect(1, 1, 6, 6);
    },
    true,
  );
}

/** a thin ring (the shockwave on the ground) */
export function ringTexture(): Texture {
  return canvasTexture('ring', 64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,0)');
    r.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
}

/** a four-pointed star */
export function starTexture(): Texture {
  return canvasTexture(
    'star',
    9,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(4, 0, 1, 9);
      g.fillRect(0, 4, 9, 1);
      g.fillRect(3, 2, 3, 5);
      g.fillRect(2, 3, 5, 3);
    },
    true,
  );
}

/** a plus sign (healing) */
function plusTexture(): Texture {
  return canvasTexture(
    'plus',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(3, 1, 2, 6);
      g.fillRect(1, 3, 6, 2);
    },
    true,
  );
}

/** a splinter (ice) */
function shardTexture(): Texture {
  return canvasTexture(
    'shard',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(3, 0, 1, 8);
      g.fillRect(2, 2, 3, 5);
      g.fillStyle = '#c8d8e8';
      g.fillRect(4, 3, 1, 4);
    },
    true,
  );
}

/** a slip of paper (confetti) */
function paperTexture(): Texture {
  return canvasTexture(
    'paper',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(1, 2, 6, 4);
    },
    true,
  );
}

// ------------------------------------------------------------------ particles

/** so long a new system is drawn although it is empty (s): its shader is built with the first picture */
const WARM_S = 1;

type Life = number | readonly [number, number] | ((...a: never[]) => number);
/** the longest life there can be (s); a function could say anything */
function longest(life: Life): number {
  if (typeof life === 'function') return Infinity;
  return typeof life === 'number' ? life : Math.max(life[0], life[1]);
}

/**
 * Particles that come in bursts (`spawn`, no `emitRate`): stepped and drawn only while some of them
 * live. An empty system would cost a draw call with another shader in every frame.
 */
export class BurstParticles extends ParticleSystem3D {
  private life: number;
  /** when the last one is gone (on the system's clock) */
  private gone = WARM_S;

  constructor(o: ParticleSystem3DOptions) {
    super({ ...o, emitRate: 0 });
    this.life = longest(o.life ?? 1);
  }

  override spawn(...[n, o]: Parameters<ParticleSystem3D['spawn']>) {
    this.gone = Math.max(
      this.gone,
      this.time + (o?.life === undefined ? this.life : longest(o.life)),
    );
    this.visible = this.autoUpdate = true;
    super.spawn(n, o);
  }

  override update(...a: Parameters<ParticleSystem3D['update']>) {
    super.update(...a);
    if (this.time > this.gone) this.visible = this.autoUpdate = false;
  }
}

// ------------------------------------------------------------------ effects

export interface TrailOptions {
  color?: number;
  /** its colour at the end */
  end?: number;
  /** m */
  size?: number;
  /** how long it stays (s) */
  life?: number;
  /** puffs per second */
  rate?: number;
  /** `smoke` hangs in the air and grows, `fire` and `magic` glow, `pixels` fall down */
  kind?: 'smoke' | 'fire' | 'magic' | 'pixels';
}

/** What a moving thing leaves behind it. */
export interface Trail {
  /** where the thing is now; call it every frame */
  at(x: number, y: number, z: number): void;
  /** no more of it (what is there fades) */
  stop(): void;
}

/** the colours of a party */
const PARTY = [0xff4f9a, 0xffd23f, 0x3ef2ff, 0x6fdc4a, 0x8a5cff, 0xff9a3c];

/** Something made of a mesh that lives for a moment (beams, lightning, portals). */
interface Moment {
  node: Container3D;
  t: number;
  life: number;
  step(k: number, t: number): void;
}

export interface ExplosionOptions {
  /** 1 = a hand grenade (about 3 m); scales every part */
  size?: number;
  /** leave a dark mark on the ground (default true) */
  scorch?: boolean;
}

/** Explosions, dust and stars in one scene (each kind a particle system that is reused). */
export class Effects {
  parent: Container3D;
  bursts: Bursts;
  fire: ParticleSystem3D;
  smoke: ParticleSystem3D;
  sparks: ParticleSystem3D;
  dirt: ParticleSystem3D;
  ring: ParticleSystem3D;
  scorchMarks: ParticleSystem3D;
  dust: ParticleSystem3D;
  starry: ParticleSystem3D;

  constructor(parent: Container3D) {
    this.parent = parent;
    this.bursts = new Bursts(parent);
    const soft = softDot(),
      px = pixelDot();
    this.smoke = new BurstParticles({
      parent,
      texture: soft,
      capacity: 160,
      blendMode: 'normal',
      shape: new SphereShape({ radius: 0.6 }),
      life: [1.4, 2.6],
      speed: [0.6, 2.2],
      size: [0.9, 1.6],
      sizeEnd: [3.2, 4.6],
      alpha: 0.75,
      alphaEnd: 0,
      color: 0x4a4440,
      colorEnd: 0xb4aea4,
      gravity: -1.1,
      drag: 1.6,
    });
    this.fire = new BurstParticles({
      parent,
      texture: soft,
      capacity: 160,
      blendMode: 'add',
      shape: new SphereShape({ radius: 0.35 }),
      life: [0.3, 0.65],
      speed: [2, 6],
      size: [1.2, 2.2],
      sizeEnd: [0.3, 0.6],
      alpha: 1,
      alphaEnd: 0,
      color: 0xfff2a8,
      colorEnd: 0xff3a00,
      gravity: -3,
      drag: 3,
    });
    this.sparks = new BurstParticles({
      parent,
      texture: px,
      capacity: 200,
      blendMode: 'add',
      shape: new SphereShape({ radius: 0.2 }),
      life: [0.4, 1],
      speed: [6, 13],
      size: [0.12, 0.2],
      sizeEnd: 0,
      color: 0xffe68a,
      colorEnd: 0xff5a1c,
      gravity: 11,
      drag: 0.6,
    });
    this.dirt = new BurstParticles({
      parent,
      texture: px,
      capacity: 160,
      blendMode: 'normal',
      shape: new ConeShape({ angle: 55, radius: 0.4 }),
      life: [0.8, 1.4],
      speed: [4, 9],
      size: [0.16, 0.32],
      sizeEnd: [0.1, 0.2],
      color: 0x4a3420,
      gravity: 14,
      drag: 0.4,
    });
    this.ring = new BurstParticles({
      parent,
      texture: ringTexture(),
      capacity: 8,
      blendMode: 'add',
      billboard: 'horizontal',
      life: 0.5,
      size: 0.6,
      sizeEnd: 10,
      alpha: 0.85,
      alphaEnd: 0,
      color: 0xfff0c0,
    });
    this.scorchMarks = new BurstParticles({
      parent,
      texture: soft,
      capacity: 12,
      blendMode: 'normal',
      billboard: 'horizontal',
      life: 9,
      size: 4.2,
      alpha: 0.7,
      alphaEnd: 0,
      color: 0x1a120c,
    });
    this.dust = new BurstParticles({
      parent,
      texture: soft,
      capacity: 80,
      blendMode: 'normal',
      shape: new ConeShape({ angle: 80, radius: 0.5 }),
      life: [0.5, 0.9],
      speed: [1, 2.5],
      size: [0.4, 0.7],
      sizeEnd: [1, 1.5],
      alpha: 0.6,
      alphaEnd: 0,
      color: 0xd8cfb8,
      gravity: -0.4,
      drag: 3,
    });
    this.starry = new BurstParticles({
      parent,
      texture: starTexture(),
      capacity: 60,
      blendMode: 'add',
      shape: new ConeShape({ angle: 25, radius: 0.25 }),
      life: [0.8, 1.4],
      speed: [0.6, 1.4],
      size: [0.18, 0.3],
      sizeEnd: 0.05,
      alpha: 1,
      alphaEnd: 0,
      color: 0xfff6b0,
      colorEnd: 0xffb040,
      gravity: -0.5,
      drag: 1.2,
    });
  }

  /** A blast at a point on the ground (y = the ground there). */
  explode(x: number, y: number, z: number, o: ExplosionOptions = {}) {
    const k = o.size ?? 1;
    const at = (h: number) => ({ x, y: y + h * k, z });
    // the white-hot core and the fireball (growing spheres), then everything that flies
    this.bursts.add(x, y + 0.7 * k, z, 2.2 * k, 0.18, [0xffffff, 0xfff4c0]);
    this.bursts.add(x, y + 0.9 * k, z, 3.6 * k, 0.55, [0xffe070, 0xff6a10]);
    this.fire.spawn(Math.round(40 * k), { position: at(0.6) });
    this.smoke.spawn(Math.round(26 * k), { position: at(0.8) });
    this.sparks.spawn(Math.round(46 * k), { position: at(0.5) });
    this.dirt.spawn(Math.round(34 * k), { position: at(0.15) });
    this.ring.spawn(1, { position: at(0.12) });
    if (o.scorch !== false) this.scorchMarks.spawn(1, { position: { x, y: y + 0.08, z } });
  }

  /** A puff of dust (a landing, somebody appearing). */
  puff(x: number, y: number, z: number, n = 14) {
    this.dust.spawn(n, { position: { x, y: y + 0.1, z } });
  }

  /** A few stars rising (dizzy, a soul leaving). */
  stars(x: number, y: number, z: number, n = 8) {
    this.starry.spawn(n, { position: { x, y, z } });
  }

  // ---- the systems below are made when they are first needed

  private more = new Map<string, ParticleSystem3D>();
  private moments: Moment[] = [];
  private trails: { sys: ParticleSystem3D; due: number; rate: number; from: XYZ; to: XYZ }[] = [];

  private system(key: string, make: () => ParticleSystem3DOptions): ParticleSystem3D {
    let s = this.more.get(key);
    if (!s) {
      s = new BurstParticles({ parent: this.parent, ...make() });
      this.more.set(key, s);
    }
    return s;
  }

  /** Something falls into the water (or lava, slime: its colour) at the height of its surface. */
  splash(x: number, y: number, z: number, { size = 1, color = 0xd8f4ff } = {}) {
    const at = { x, y: y + 0.05, z };
    this.system('drops', () => ({
      texture: pixelDot(),
      capacity: 160,
      blendMode: 'normal',
      shape: new ConeShape({ angle: 28, radius: 0.35 }),
      life: [0.55, 1.05],
      speed: [2.6, 6.4],
      size: [0.1, 0.24],
      sizeEnd: 0.05,
      color: 0xffffff,
      gravity: 11,
    })).spawn(Math.round(46 * size), {
      position: at,
      color,
      size: [0.1 * Math.sqrt(size), 0.24 * Math.sqrt(size)],
    });
    this.dust.spawn(Math.round(6 * size), { position: at, color });
    const rings = this.system('rings', () => ({
      texture: ringTexture(),
      capacity: 24,
      blendMode: 'normal',
      billboard: 'horizontal',
      life: 0.9,
      size: 0.4,
      sizeEnd: 3,
      alpha: 0.9,
      alphaEnd: 0,
      color: 0xffffff,
    }));
    for (const [life, end] of [
      [0.7, 2],
      [1.2, 3.6],
    ])
      rings.spawn(1, { position: at, color, life, sizeEnd: end * size });
  }

  /** Something was picked up: glitter that bursts and rises. */
  sparkle(x: number, y: number, z: number, { color = 0xffe68a, n = 16 } = {}) {
    this.system('sparkle', () => ({
      texture: starTexture(),
      capacity: 160,
      blendMode: 'add',
      shape: new SphereShape({ radius: 0.25 }),
      life: [0.45, 0.9],
      speed: [1.4, 3.4],
      size: [0.22, 0.46],
      sizeEnd: 0.04,
      color: 0xffffff,
      gravity: -1.6,
      drag: 3.2,
      spin: [-4, 4],
    })).spawn(n, { position: { x, y, z }, color });
    this.ring.spawn(1, { position: { x, y, z }, color, life: 0.3, size: 0.3, sizeEnd: 2 });
  }

  /** A popper: paper flies up and sails down. */
  confetti(x: number, y: number, z: number, { n = 90, colors = PARTY } = {}) {
    const s = this.system('confetti', () => ({
      texture: paperTexture(),
      capacity: 500,
      blendMode: 'normal',
      alphaMode: 'mask',
      shape: new ConeShape({ angle: 32, radius: 0.15 }),
      life: [1.8, 3.4],
      speed: [6, 15],
      size: [0.14, 0.26],
      startRotation: [0, 6.28],
      spin: [-9, 9],
      gravity: 5.5,
      drag: 2.3,
    }));
    for (const color of colors)
      s.spawn(Math.round(n / colors.length), { position: { x, y, z }, color });
  }

  /** A shot leaves a barrel at `from` in direction `dir` (any length). */
  muzzle(from: XYZ, dir: XYZ, { size = 1, color = 0xffd23f } = {}) {
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const [dx, dy, dz] = [dir.x / l, dir.y / l, dir.z / l];
    const g = new Geo();
    // a star of flat blades, long towards the front
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const [px, py] = [-cy * 0.1, cx * 0.1];
      g.poly(
        [
          [px, py, 0],
          [cx * 0.42, cy * 0.42, 0.3],
          [-px, -py, 0],
        ],
        [1, 1, 1],
      );
    }
    for (const [ax, ay] of [
      [0.16, 0],
      [0, 0.16],
    ])
      g.poly(
        [
          [-ax, -ay, 0],
          [0, 0, 1.25],
          [ax, ay, 0],
        ],
        [1, 1, 1],
      );
    const node = this.flash(g, color);
    node.position.set(from.x, from.y, from.z);
    node.lookAt({ x: from.x + dx, y: from.y + dy, z: from.z + dz });
    node.scale.set(size);
    this.moments.push({
      node,
      t: 0,
      life: 0.07,
      step: (k) => node.scale.set(size * (0.8 + 0.5 * k)),
    });
    this.sparks.spawn(Math.round(5 * size), {
      position: from,
      velocity: (r) => ({
        x: dx * 9 + (r() - 0.5) * 4,
        y: dy * 9 + (r() - 0.5) * 4,
        z: dz * 9 + (r() - 0.5) * 4,
      }),
      life: [0.12, 0.3],
    });
    this.dust.spawn(3, {
      position: { x: from.x + dx * 0.3, y: from.y, z: from.z + dz * 0.3 },
      size: [0.2 * size, 0.4 * size],
      sizeEnd: [0.6 * size, 0.9 * size],
    });
  }

  /** a glowing mesh of this moment */
  private flash(g: Geo, color: number, alpha = 1): Mesh3D {
    const mesh = new Mesh3D({
      geometry: g.build(),
      material: new FlatMaterial({
        baseColor: color,
        vertexColors: true,
        doubleSided: true,
        alphaMode: 'blend',
        alpha,
        fog: false,
      }),
    });
    this.parent.addChild(mesh);
    return mesh;
  }

  /** A laser from one point to another: a white core in a coloured glow, sparks where it hits. */
  beam(from: XYZ, to: XYZ, { color = 0xff4f9a, width = 0.09, life = 0.22 } = {}) {
    const node = new Container3D();
    const tube = (r: number, c: number, alpha: number) => {
      const g = new Geo();
      g.tube(r, 6, [1, 1, 1]);
      const m = this.flash(g, c, alpha);
      node.addChild(m);
      return m;
    };
    const glow = [tube(width * 2.6, color, 0.28), tube(width * 1.5, color, 0.55)];
    const core = tube(width * 0.7, 0xffffff, 1);
    node.position.set(from.x, from.y, from.z);
    node.lookAt(to);
    const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    node.scale.set(1, 1, l);
    this.parent.addChild(node);
    this.moments.push({
      node,
      t: 0,
      life,
      step: (k) => {
        const w = 1 - k * k;
        node.scale.set(w, w, l);
        glow[0].material.alpha = 0.28 * w;
        glow[1].material.alpha = 0.55 * w;
        core.material.alpha = w;
      },
    });
    this.sparks.spawn(14, { position: to, color, colorEnd: color });
  }

  /** Lightning from one point to another, jumping for a moment. */
  electric(from: XYZ, to: XYZ, { color = 0xb8f6ff, width = 0.07, life = 0.35 } = {}) {
    const node = new Container3D();
    const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    const shapes = [0, 1, 2].map(() => {
      const g = new Geo();
      const n = Math.max(4, Math.round(l * 1.6));
      const bolt = (z0: number, z1: number, x: number, y: number, k: number, m: number) => {
        let p = [x, y, z0];
        for (let i = 1; i <= m; i++) {
          const wild = i < m ? 0.42 * k : 0;
          const q = [
            (Math.random() - 0.5) * 2 * wild + (k < 1 ? x * 2 : 0),
            (Math.random() - 0.5) * 2 * wild + (k < 1 ? y * 2 : 0),
            z0 + ((z1 - z0) * i) / m,
          ];
          for (const [a, b] of [
            [width * k, 0],
            [0, width * k],
          ])
            g.poly(
              [
                [p[0] - a, p[1] - b, p[2]],
                [p[0] + a, p[1] + b, p[2]],
                [q[0] + a, q[1] + b, q[2]],
                [q[0] - a, q[1] - b, q[2]],
              ],
              [1, 1, 1],
            );
          if (k === 1 && i < m && Math.random() < 0.3)
            bolt(q[2], Math.min(l, q[2] + l * 0.22), q[0], q[1], 0.6, 3);
          p = q;
        }
      };
      bolt(0, l, 0, 0, 1, n);
      const m = this.flash(g, color);
      node.addChild(m);
      return m;
    });
    node.position.set(from.x, from.y, from.z);
    node.lookAt(to);
    this.parent.addChild(node);
    this.moments.push({
      node,
      t: 0,
      life,
      step: (k, t) => {
        const at = Math.floor(t * 22) % 3;
        shapes.forEach((m, i) => {
          m.visible = i === at;
          m.material.alpha = 1 - k * 0.6;
        });
      },
    });
    for (const p of [from, to])
      this.sparks.spawn(9, {
        position: p,
        color,
        colorEnd: color,
        life: [0.2, 0.5],
        size: [0.08, 0.14],
      });
  }

  /** Frozen: cold mist and splinters. */
  freeze(x: number, y: number, z: number, { size = 1 } = {}) {
    const at = { x, y: y + 0.6 * size, z };
    this.system('shards', () => ({
      texture: shardTexture(),
      capacity: 120,
      blendMode: 'normal',
      alphaMode: 'mask',
      shape: new SphereShape({ radius: 0.5 }),
      life: [0.6, 1.2],
      speed: [2, 5],
      size: [0.2, 0.46],
      sizeEnd: 0.08,
      startRotation: [0, 6.28],
      spin: [-6, 6],
      color: 0xe4f8ff,
      gravity: 7,
      drag: 1.4,
    })).spawn(Math.round(24 * size), { position: at });
    this.smokeIn(at, 0xbfe4ff, Math.round(12 * size), size);
    this.ring.spawn(1, { position: at, color: 0x9adfff, sizeEnd: 5 * size });
    this.bursts.add(x, at.y, z, 1.3 * size, 0.3, [0xffffff, 0x9adfff]);
  }

  /** Healed: green pluses rise around somebody. */
  heal(x: number, y: number, z: number, { color = 0x6fdc4a, n = 18 } = {}) {
    this.system('heal', () => ({
      texture: plusTexture(),
      capacity: 80,
      blendMode: 'normal',
      alphaMode: 'mask',
      life: [0.8, 1.5],
      size: [0.28, 0.5],
      sizeEnd: 0.06,
      gravity: -0.8,
      drag: 0.6,
    })).spawn(n, {
      position: (r) => {
        const a = r() * Math.PI * 2;
        return { x: x + Math.cos(a) * 0.7, y: y + 0.1 + r() * 0.9, z: z + Math.sin(a) * 0.7 };
      },
      velocity: (r) => ({ x: 0, y: 0.7 + r() * 1.1, z: 0 }),
      color,
    });
    this.ring.spawn(1, { position: { x, y: y + 0.1, z }, color, sizeEnd: 3 });
  }

  private smokeIn(at: XYZ, color: number, n: number, size: number) {
    this.smoke.spawn(n, {
      position: at,
      color,
      colorEnd: 0xffffff,
      life: [0.6, 1.3],
      size: [0.5 * size, 0.9 * size],
      sizeEnd: [1.2 * size, 1.9 * size],
      alpha: 0.4,
    });
  }

  /**
   * A portal: a turning ring that opens, swallows sparks and closes after `life` seconds. It stands
   * upright at y = its middle, turned by `turn` (rad); `flat`: lies on the ground.
   */
  portal(
    x: number,
    y: number,
    z: number,
    { color = 0x8a5cff, rim = 0x3ef2ff, size = 1.1, life = 2.5, turn = 0, flat = false } = {},
  ) {
    const node = new Container3D();
    const rings = [0, 1, 2].map((i) => {
      const g = new Geo();
      const n = 18;
      for (let k = 0; k < n; k++) {
        const [a, b] = [(k / n) * Math.PI * 2, ((k + (i ? 1 : 0.62)) / n) * Math.PI * 2];
        const [r0, r1] = [
          [0.86, 1.06],
          [0.58, 0.84],
          [0, 0.62],
        ][i];
        // the arms of a whirl
        const w = [0, 0.5, 1.1][i];
        const p = (t: number, r: number, o: number) => [
          Math.cos(t + o) * r * size,
          Math.sin(t + o) * r * size,
          i * -0.03,
        ];
        const c = i && k % 3 === 0 ? 1.5 : i && k % 3 === 1 ? 0.7 : 1;
        g.poly([p(a, r0, w), p(b, r0, w), p(b, r1, 0), p(a, r1, 0)], [c, c, c]);
      }
      const m = this.flash(g, [rim, color, 0x241a4a][i], [1, 0.9, 0.85][i]);
      node.addChild(m);
      return m;
    });
    node.position.set(x, y, z);
    if (flat) node.rotation.x = -Math.PI / 2;
    else node.rotation.y = turn;
    this.parent.addChild(node);
    const suck = this.system('portal', () => ({
      texture: pixelDot(),
      capacity: 160,
      blendMode: 'add',
      shape: new PointShape(),
      life: [0.5, 0.9],
      size: [0.08, 0.18],
      sizeEnd: 0.02,
      color: 0xffffff,
    }));
    const [ct, st] = [Math.cos(turn), Math.sin(turn)];
    let due = 0,
      last = 0;
    this.moments.push({
      node,
      t: 0,
      life,
      step: (_, t) => {
        const open = Math.min(1, t / 0.25, (life - t) / 0.25);
        node.scale.set(Math.max(0.01, open * (1 + 0.04 * Math.sin(t * 9))));
        rings[0].rotation.z = t * 1.6;
        rings[1].rotation.z = -t * 3.4;
        due += (t - last) * 46 * open;
        last = t;
        const n = Math.floor(due);
        due -= n;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2,
            r = size * 1.45;
          const [u, v] = [Math.cos(a) * r, Math.sin(a) * r];
          const d = flat ? { x: u, y: 0.1, z: v } : { x: u * ct, y: v, z: -u * st };
          suck.spawn(1, {
            position: { x: x + d.x, y: y + d.y, z: z + d.z },
            // in along a spiral
            velocity: { x: -d.x * 1.3, y: -d.y * 1.3, z: -d.z * 1.3 },
            color: i % 2 ? rim : color,
          });
        }
      },
    });
  }

  /** What a rocket, a kart or a comet leaves behind it. */
  trail({
    color = 0xffffff,
    end,
    size = 0.35,
    life = 0.7,
    rate = 45,
    kind = 'smoke',
  }: TrailOptions = {}): Trail {
    const smoke = kind === 'smoke',
      falls = kind === 'pixels';
    const sys = new BurstParticles({
      parent: this.parent,
      texture: kind === 'magic' ? starTexture() : falls ? pixelDot() : softDot(),
      capacity: Math.ceil(rate * life * 1.4) + 4,
      blendMode: smoke || falls ? 'normal' : 'add',
      shape: new SphereShape({ radius: size * 0.25 }),
      life: [life * 0.7, life],
      speed: [0.1, falls ? 1.4 : 0.5],
      size: [size * 0.7, size],
      sizeEnd: smoke ? size * 2.4 : size * 0.1,
      alpha: smoke ? 0.6 : 1,
      alphaEnd: 0,
      color,
      colorEnd: end ?? (kind === 'fire' ? 0xff3a00 : color),
      gravity: falls ? 6 : smoke ? -0.5 : 0,
    });
    const t = { sys, due: 0, rate, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } };
    return {
      at: (x, y, z) => {
        t.to = { x, y, z };
        if (this.trails.includes(t)) return;
        t.from = t.to;
        this.trails.push(t);
      },
      stop: () => {
        this.trails = this.trails.filter((q) => q !== t);
        // what is there fades first
        this.moments.push({ node: sys, t: 0, life: life + 0.1, step: () => {} });
      },
    };
  }

  /** Every frame: the particles step themselves, the bursts, beams, portals and trails don't. */
  update(dt: number) {
    this.bursts.update(dt);
    for (const t of this.trails) {
      t.due += t.rate * dt;
      const n = Math.floor(t.due);
      t.due -= n;
      const { from, to } = t;
      // spread over the way since the last frame: no gaps behind something fast
      if (n)
        t.sys.spawn(n, {
          position: (_, i) => {
            const k = (i + 1) / n;
            return {
              x: from.x + (to.x - from.x) * k,
              y: from.y + (to.y - from.y) * k,
              z: from.z + (to.z - from.z) * k,
            };
          },
        });
      t.from = to;
    }
    this.moments = this.moments.filter((m) => {
      // everybody sees at least one picture of it, however slow the phone is
      const first = m.t === 0;
      m.t += dt;
      if (m.t < m.life || first) {
        m.step(Math.min(0.99, m.t / m.life), m.t);
        return true;
      }
      m.node.destroy({ children: true, geometry: true, material: true });
      return false;
    });
  }

  destroy() {
    for (const m of this.moments)
      m.node.destroy({ children: true, geometry: true, material: true });
    for (const t of this.trails) t.sys.destroy();
    for (const s of this.more.values()) s.destroy();
    for (const p of [
      this.fire,
      this.smoke,
      this.sparks,
      this.dirt,
      this.ring,
      this.scorchMarks,
      this.dust,
      this.starry,
    ])
      p.destroy();
  }
}

// ------------------------------------------------------------------ shake

/**
 * Moves a camera that was just placed (after its lookAt) by a shake offset (`Shake.update`):
 * up to `metres` at full trauma along all three axes – the picture jolts, the aim stays.
 */
export function shakeCamera(cam: Camera3D, o: ShakeOffset, metres = 0.35) {
  if (!o.x && !o.y && !o.roll) return;
  cam.position.x += o.x * metres;
  cam.position.y += o.y * metres;
  cam.position.z += o.roll * metres;
}
