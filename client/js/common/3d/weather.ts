/**
 * Weather around the camera on GPU particles: rain, snow, leaves, dust, embers, fireflies …
 *
 *   const rain = new Weather(stage.view, 'rain', { ground: isle.height });
 *   stage.onFrame((dt) => rain.update(dt));     // it follows the camera
 *   rain.amount = 0.3;                          // it eases off
 *
 * One draw call (rain: two, with the splashes on the ground). The particles fill a box around the
 * camera and stay where they are in the world when it moves on.
 */
import { Ticker } from '/vendor/pixi.mjs';
import { C } from '/shared/models/palette.js';
import type { WeatherKind } from '/shared/scenery/moods.js';
import type { HeightFn } from '/shared/scenery/terrain.js';
import { shaderBit } from './bits.js';
import { canvasTexture, pixelDot, softDot, starTexture } from './fx.js';
import { ParticleSystem3D, type ParticleSystem3DOptions } from './pixi3d-extras.js';
import type { View3D } from './pixi3d.js';

export type { WeatherKind } from '/shared/scenery/moods.js';

/** a falling leaf swings and turns, a firefly wanders and glows up and down */
const flutter = shaderBit({
  name: 'weatherFlutter',
  uniforms: { swing: 'f32', pulse: 'f32' },
  // the particle's own number comes from where it was born
  vertex: `
    float own = fract(sin(dot(aPosition.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2832;
    float a = particleAge * (0.9 + own * 0.12) + own;
    position = vec4(
      position.x + sin(a * 1.7) * material.swing,
      position.y + sin(a * 2.3 + own) * material.swing * 0.35,
      position.z + cos(a * 1.3) * material.swing,
      1.0);
    float fade = min(1.0, min(particleProgress * 6.0, (1.0 - particleProgress) * 6.0));
    float beat = 1.0 - material.pulse * (0.5 + 0.5 * sin(a * 2.6));
    particleColor = vec4(particleColor.rgb, particleColor.a * fade * beat);
  `,
});
const streak = () =>
  canvasTexture(
    'streak',
    32,
    (g, s) => {
      const r = g.createLinearGradient(0, 0, 0, s);
      r.addColorStop(0, 'rgba(255,255,255,0)');
      r.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = r;
      g.fillRect(s / 2 - 1, 0, 1, s);
    },
    true,
  );
const flake = () =>
  canvasTexture(
    'flake',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(3, 1, 2, 6);
      g.fillRect(1, 3, 6, 2);
      g.fillRect(2, 2, 4, 4);
    },
    true,
  );
const leaf = () =>
  canvasTexture(
    'leaf',
    12,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(3, 4, 6, 4);
      g.fillRect(5, 2, 4, 6);
      g.fillRect(9, 1, 2, 3);
      g.fillStyle = 'rgba(200,200,200,1)';
      g.fillRect(2, 8, 2, 2);
      g.fillRect(4, 7, 2, 1);
      g.fillRect(6, 5, 1, 2);
      g.fillRect(7, 4, 2, 1);
    },
    true,
  );
const bubble = () =>
  canvasTexture(
    'bubble',
    12,
    (g) => {
      g.fillStyle = 'rgba(255,255,255,.95)';
      for (const [x, y, w, h] of [
        [4, 0, 4, 1],
        [4, 11, 4, 1],
        [0, 4, 1, 4],
        [11, 4, 1, 4],
        [2, 1, 2, 1],
        [8, 1, 2, 1],
        [1, 2, 1, 2],
        [10, 2, 1, 2],
        [1, 8, 1, 2],
        [10, 8, 1, 2],
        [2, 10, 2, 1],
        [8, 10, 2, 1],
        [3, 3, 2, 2],
      ])
        g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,.22)';
      g.fillRect(2, 2, 8, 8);
    },
    true,
  );
const scrap = () =>
  canvasTexture(
    'scrap',
    8,
    (g) => {
      g.fillStyle = '#fff';
      g.fillRect(1, 2, 6, 4);
    },
    true,
  );
const ripple = () =>
  canvasTexture(
    'ripple',
    16,
    (g) => {
      g.fillStyle = '#fff';
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        g.fillRect(Math.round(7.5 + Math.cos(a) * 6.5), Math.round(7.5 + Math.sin(a) * 6.5), 1, 1);
      }
    },
    true,
  );

interface Kind extends Omit<ParticleSystem3DOptions, 'texture' | 'shape' | 'capacity' | 'parent'> {
  texture: () => ReturnType<typeof softDot>;
  /** particles per second */
  rate: number;
  life: [number, number];
  /** where they are born: the box around the camera (half width, from … to over the camera) */
  box: [number, number, number];
  /** one of these colours each */
  colors?: number[];
  velocity: [number, number, number];
  /** m / s of difference */
  spread?: number;
  swing?: number;
  pulse?: number;
}

const KINDS: Record<WeatherKind, Kind> = {
  rain: {
    texture: streak,
    rate: 900,
    life: [0.7, 0.9],
    box: [17, 7, 14],
    velocity: [2.5, -19, 0],
    spread: 0.6,
    size: [0.9, 1.5],
    billboard: 'cylindrical',
    alpha: [0.35, 0.65],
    color: 0xcfe4f4,
  },
  snow: {
    texture: flake,
    rate: 150,
    life: [7, 9],
    box: [17, 1, 11],
    velocity: [0.35, -1.25, 0.1],
    spread: 0.3,
    size: [0.07, 0.17],
    color: 0xffffff,
    swing: 0.35,
  },
  leaves: {
    texture: leaf,
    rate: 13,
    life: [7, 10],
    box: [17, 1, 9],
    velocity: [1.1, -0.95, 0.3],
    spread: 0.5,
    size: [0.24, 0.42],
    spin: [-2.4, 2.4],
    startRotation: [0, 6.28],
    colors: [0xe0702a, 0xf0a030, 0xc8402a, 0xffd23f, 0xa85a28],
    swing: 0.8,
  },
  petals: {
    texture: leaf,
    rate: 14,
    life: [8, 11],
    box: [17, 1, 9],
    velocity: [0.7, -0.75, 0.2],
    spread: 0.4,
    size: [0.16, 0.28],
    spin: [-2, 2],
    startRotation: [0, 6.28],
    colors: [0xffffff, 0xffa8d0, 0xff7ab8, 0xffe0ee],
    swing: 0.9,
  },
  dust: {
    texture: softDot,
    rate: 26,
    life: [4, 7],
    box: [20, -3, 4],
    velocity: [4.2, 0.1, 0.8],
    spread: 0.8,
    size: [1.2, 4.5],
    alpha: [0.05, 0.16],
    colors: [0xffe4b8, 0xf0c890],
    swing: 0.5,
  },
  embers: {
    texture: pixelDot,
    rate: 70,
    life: [3, 5.5],
    box: [17, -6, 4],
    velocity: [0.7, 1.5, 0.1],
    spread: 0.6,
    size: [0.04, 0.12],
    blendMode: 'add',
    colors: [0xffd23f, 0xff9a3c, 0xff5a1c],
    swing: 0.5,
    pulse: 0.6,
  },
  fireflies: {
    texture: softDot,
    rate: 12,
    life: [5, 9],
    box: [17, -4, 0.5],
    velocity: [0, 0.05, 0],
    spread: 0.25,
    size: [0.16, 0.34],
    blendMode: 'add',
    colors: [0xd8ff6a, 0xf4ff9a, 0xb0ff5a],
    swing: 1.1,
    pulse: 1,
  },
  confetti: {
    texture: scrap,
    rate: 70,
    life: [5, 8],
    box: [15, 1, 9],
    velocity: [0.2, -1.6, 0],
    spread: 0.5,
    size: [0.12, 0.24],
    spin: [-7, 7],
    startRotation: [0, 6.28],
    colors: [C.pink, C.yellow, C.cyan, C.green, C.violet, C.orange],
    swing: 0.5,
  },
  bubbles: {
    texture: bubble,
    rate: 16,
    life: [6, 9],
    box: [15, -7, 1],
    velocity: [0, 1.05, 0],
    spread: 0.25,
    size: [0.08, 0.36],
    alpha: [0.5, 0.9],
    color: 0xd8f8ff,
    swing: 0.35,
  },
  stars: {
    texture: starTexture,
    rate: 16,
    life: [5, 8],
    box: [16, 1, 9],
    velocity: [0.4, -1.3, 0],
    spread: 0.3,
    size: [0.16, 0.38],
    spin: [-1.2, 1.2],
    blendMode: 'add',
    colors: [0xffffff, 0xffe68a, 0x9af0ff, 0xffa8e0],
    swing: 0.4,
    pulse: 0.6,
  },
  spores: {
    texture: softDot,
    rate: 26,
    life: [5, 8],
    box: [16, -5, 3],
    velocity: [0.25, 0.4, 0.1],
    spread: 0.25,
    size: [0.1, 0.3],
    blendMode: 'add',
    alpha: [0.4, 0.9],
    colors: [0xc8ff4a, 0x9af07a, 0xf4ff9a],
    swing: 0.8,
    pulse: 0.5,
  },
};

export interface WeatherOptions {
  /** how strong, 0 … 1 (more is fine) */
  amount?: number;
  /** wind (m / s) on top of its own */
  wind?: { x: number; z: number };
  /** rain: where the drops hit (land, or the water around it) */
  ground?: HeightFn;
  /** the size of the box around the camera (share); bigger for a camera far above the game */
  spread?: number;
}

const stepOf = (seconds: number) => ({ deltaMS: seconds * 1000 }) as Ticker;

export class Weather {
  kind: WeatherKind;
  amount: number;
  wind: { x: number; z: number };
  private k: Kind;
  private view: View3D;
  private systems: ParticleSystem3D[] = [];
  private drops: ParticleSystem3D | null = null;
  private ground: HeightFn | null;
  private spread: number;
  /** particles that are due */
  private due: number[] = [];
  private at = { x: 0, y: 0, z: 0 };

  constructor(view: View3D, kind: WeatherKind, o: WeatherOptions = {}) {
    this.view = view;
    this.kind = kind;
    this.amount = o.amount ?? 1;
    this.wind = o.wind ?? { x: 0, z: 0 };
    this.ground = o.ground ?? null;
    this.spread = o.spread ?? 1;
    const k = (this.k = KINDS[kind]);
    const { texture, rate, colors, box: _b, velocity: _v, spread: _s, swing, pulse, ...rest } = k;
    // a system per tint would be a draw call each: the colour comes with each batch of particles
    const s = new ParticleSystem3D({
      ...rest,
      parent: view.root,
      texture: texture(),
      capacity: Math.ceil(rate * k.life[1] * Math.max(1, this.amount) * 1.1) + 8,
      emitRate: 0,
      color: colors?.[0] ?? k.color ?? 0xffffff,
      extraBits: swing || pulse ? [flutter] : [],
    });
    if (swing || pulse) {
      s.uniforms.swing = swing ?? 0;
      s.uniforms.pulse = pulse ?? 0;
    }
    this.systems.push(s);
    if (kind === 'rain' && o.ground)
      this.drops = new ParticleSystem3D({
        parent: view.root,
        texture: ripple(),
        capacity: 160,
        emitRate: 0,
        billboard: 'horizontal',
        life: [0.25, 0.4],
        size: 0.08,
        sizeEnd: [0.35, 0.6],
        alpha: 0.7,
        alphaEnd: 0,
        color: 0xe4f2fa,
      });
    // it has been raining for a while already
    this.follow();
    const steps = Math.ceil(k.life[1] / 0.1);
    for (let i = 0; i < steps; i++) {
      this.emit(0.1);
      s.update(stepOf(0.1));
    }
  }

  private follow() {
    const { x, y, z } = this.view.camera.position;
    this.at = { x, y, z };
  }

  private emit(dt: number) {
    const { k, at, spread, wind } = this;
    const [half, y0, y1] = k.box;
    const w = half * spread;
    const jitter = k.spread ?? 0;
    const near = (r: () => number, v: number) => v + (r() - 0.5) * 2 * jitter;
    const tints = k.colors ?? [undefined];
    tints.forEach((color, i) => {
      this.due[i] = (this.due[i] ?? 0) + (k.rate * this.amount * dt) / tints.length;
      const n = Math.floor(this.due[i]);
      if (!n) return;
      this.due[i] -= n;
      this.systems[0].spawn(n, {
        position: (r) => {
          // all around, but not right before the eye
          const a = r() * Math.PI * 2,
            q = 2.6 + (w - 2.6) * Math.sqrt(r());
          return {
            x: at.x + Math.cos(a) * q - k.velocity[0] * k.life[0] * 0.5,
            y: at.y + y0 + r() * (y1 - y0) * spread,
            z: at.z + Math.sin(a) * q - k.velocity[2] * k.life[0] * 0.5,
          };
        },
        velocity: (r) => ({
          x: near(r, k.velocity[0] + wind.x),
          y: near(r, k.velocity[1]),
          z: near(r, k.velocity[2] + wind.z),
        }),
        ...(color === undefined ? {} : { color }),
      });
    });
    const g = this.ground;
    if (this.drops && g)
      this.drops.spawn(Math.round(150 * this.amount * dt + Math.random()), {
        position: (r) => {
          const x = at.x + (r() - 0.5) * 2.4 * w,
            z = at.z + (r() - 0.5) * 2.4 * w;
          return { x, y: Math.max(0.05, g(x, z)) + 0.05, z };
        },
      });
  }

  /** Every frame (the particles move by themselves). `at`: around another point than the camera. */
  update(dt: number, at?: { x: number; y: number; z: number }) {
    if (at) this.at = at;
    else this.follow();
    if (dt > 0) this.emit(dt);
  }

  destroy() {
    for (const s of this.systems) s.destroy();
    this.drops?.destroy();
  }
}
