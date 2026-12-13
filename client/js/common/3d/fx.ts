/**
 * Effects for 3D party games, on the GPU particles of PixiJS 3D (one draw call per kind, no CPU
 * work per particle):
 *
 *   const fx = new Effects(view.root);
 *   fx.explode(x, groundY, z);          // fireball, fire, smoke, sparks, dirt, shockwave, scorch
 *   fx.puff(x, groundY, z);             // dust: a landing, somebody appearing
 *   fx.stars(x, headY, z);              // dizzy stars / a soul leaving: down for a while
 *   shakeCamera(view.camera, shake.update(dt), 0.4);   // with Shake from ../shake.ts
 *
 * The particles step themselves (pixi's shared ticker), so they also run in offscreen stages that
 * render on demand (several views of one scene, photos).
 */
import { Texture } from '/vendor/pixi.mjs';
import { ConeShape, ParticleSystem3D, SphereShape } from './pixi3d-extras.js';
import type { Camera3D, Container3D } from './pixi3d.js';
import { Bursts, nearest } from './scene.js';
import type { ShakeOffset } from '../shake.js';

// ------------------------------------------------------------------ textures (made once)

const cache = new Map<string, Texture>();

function canvasTexture(
  key: string,
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
  pixel = false,
) {
  let t = cache.get(key);
  if (t) return t;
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
function ringTexture(): Texture {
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
function starTexture(): Texture {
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

// ------------------------------------------------------------------ effects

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
    this.smoke = new ParticleSystem3D({
      parent,
      texture: soft,
      capacity: 160,
      emitRate: 0,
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
    this.fire = new ParticleSystem3D({
      parent,
      texture: soft,
      capacity: 160,
      emitRate: 0,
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
    this.sparks = new ParticleSystem3D({
      parent,
      texture: px,
      capacity: 200,
      emitRate: 0,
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
    this.dirt = new ParticleSystem3D({
      parent,
      texture: px,
      capacity: 160,
      emitRate: 0,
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
    this.ring = new ParticleSystem3D({
      parent,
      texture: ringTexture(),
      capacity: 8,
      emitRate: 0,
      blendMode: 'add',
      billboard: 'horizontal',
      life: 0.5,
      size: 0.6,
      sizeEnd: 10,
      alpha: 0.85,
      alphaEnd: 0,
      color: 0xfff0c0,
    });
    this.scorchMarks = new ParticleSystem3D({
      parent,
      texture: soft,
      capacity: 12,
      emitRate: 0,
      blendMode: 'normal',
      billboard: 'horizontal',
      life: 9,
      size: 4.2,
      alpha: 0.7,
      alphaEnd: 0,
      color: 0x1a120c,
    });
    this.dust = new ParticleSystem3D({
      parent,
      texture: soft,
      capacity: 80,
      emitRate: 0,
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
    this.starry = new ParticleSystem3D({
      parent,
      texture: starTexture(),
      capacity: 60,
      emitRate: 0,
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

  /** The bursts still need a step every frame (the particles step themselves). */
  update(dt: number) {
    this.bursts.update(dt);
  }

  destroy() {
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
