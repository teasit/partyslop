/**
 * A sky for a 3D world: a dithered gradient, sun, moon and planets, stars that twinkle, drifting
 * low-poly clouds, northern lights and what stands on the horizon (data: shared/scenery/moods.ts).
 *
 *   const sky = new Sky3D(stage.view, 'sunset');
 *   stage.onFrame((dt) => sky.update(dt));      // after the camera was placed; it goes along
 *
 * A ball around the camera, three to five draw calls. Nothing in it is lit or fogged; the fog of the
 * mood has the colour of the horizon, so the land melts into it.
 */
import { Texture } from '/vendor/pixi.mjs';
import { Mesh } from '/shared/models/mesh.js';
import { rng } from '/shared/rng.js';
import { MOODS, type Mood, type MoodName } from '/shared/scenery/moods.js';
import { horizon } from '/shared/scenery/horizon.js';
import {
  auroraMesh,
  cloudMesh,
  paintSky,
  rayMesh,
  skyBodies,
  skyDir,
  starMesh,
} from '/shared/scenery/sky.js';
import { asWritten, shaderBit } from './bits.js';
import { geometryOf } from './geo.js';
import {
  Container3D,
  FlatMaterial,
  Geometry3D,
  Mesh3D,
  type Camera3D,
  type View3D,
} from './pixi3d.js';
import { nearest } from './scene.js';

/** A picture of plain pixels as a texture. */
export function pixelTexture(p: { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }) {
  const c = document.createElement('canvas');
  c.width = p.w;
  c.height = p.h;
  c.getContext('2d')!.putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
  return nearest(Texture.from(c));
}

const twinkle = shaderBit({
  name: 'skyTwinkle',
  uniforms: { time: 'f32' },
  fragment: `
    float t = 0.5 + 0.5 * sin(material.time * (1.1 + fract(vUV.x * 7.0) * 2.4) + vUV.x);
    alpha *= 1.0 - vUV.y * t;
  `,
});

/** curtains and shafts of light: brightness that wanders along them (uv = along, up) */
const shimmer = shaderBit({
  name: 'skyShimmer',
  uniforms: { time: 'f32' },
  fragment: `
    float a = sin(vUV.x * 0.55 + material.time * 0.5) * 0.5 + 0.5;
    float b = sin(vUV.x * 1.7 - material.time * 0.8 + a * 2.0) * 0.5 + 0.5;
    float c = floor((0.25 + 0.75 * a * (0.5 + 0.5 * b)) * 8.0 + 0.5) / 8.0;
    alpha *= c;
  `,
});

/** an all-round ball seen from inside; u: the azimuth, v: from the top down */
function dome(): Geometry3D {
  const U = 48,
    V = 24;
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= V; j++)
    for (let i = 0; i <= U; i++) {
      pos.push(...skyDir((i / U) * 360, 90 - (j / V) * 180));
      uv.push(i / U, j / V);
      if (i < U && j < V) {
        const a = j * (U + 1) + i;
        idx.push(a, a + 1, a + U + 1, a + 1, a + U + 2, a + U + 1);
      }
    }
  return new Geometry3D({
    positions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  });
}

export interface SkyOptions {
  /** turns the sky (degrees): 0 = the sun towards −z */
  turn?: number;
}

export class Sky3D {
  node = new Container3D();
  mood: Mood;
  /** seconds */
  t = 0;
  /** how fast everything drifts */
  speed = 1;
  private view: View3D;
  private clouds: Mesh3D | null = null;
  private moving: FlatMaterial[] = [];
  private meteor: Mesh3D | null = null;
  private meteorAt = { t: 1e9, next: 2 };
  private bolt: Mesh3D[] = [];
  private flashAt = { t: 1e9, next: 2.5 };
  private rnd = rng(77);
  private textures: Texture[] = [];

  constructor(view: View3D, mood: MoodName | Mood, { turn = 0 }: SkyOptions = {}) {
    this.view = view;
    const m = (this.mood = typeof mood === 'string' ? MOODS[mood] : mood);
    const tex = pixelTexture(paintSky({ below: m.fog.color, ...m.sky }));
    this.textures.push(tex);
    this.node.addChild(
      new Mesh3D({
        geometry: dome(),
        material: new FlatMaterial({ baseColorTexture: tex, doubleSided: true, fog: false }),
      }),
    );
    // everything that stands still in one mesh
    const g = new Mesh();
    skyBodies(g, m.bodies ?? []);
    horizon(g, m.horizon, { hazeColor: m.fog.color, sunAz: m.light.sun.az });
    this.still(g);
    if (m.clouds?.count) this.clouds = this.still(cloudMesh(m.clouds, m.light.sun));
    if (m.stars) this.light(starMesh(m.stars, 5, m.round ? -90 : 2), twinkle);
    if (m.aurora) this.light(auroraMesh(m.aurora), shimmer);
    if (m.rays) this.light(rayMesh(m.rays), shimmer);
    if (m.meteors) this.meteor = this.light(streak(), null);
    if (m.lightning)
      for (let i = 0; i < 3; i++) {
        const b = this.still(boltMesh(i + 1));
        b.visible = false;
        this.bolt.push(b);
      }
    this.node.rotation.y = (-turn * Math.PI) / 180;
    view.root.addChild(this.node);
    this.update(0);
  }

  private still(m: Mesh): Mesh3D {
    const mesh = new Mesh3D({
      geometry: geometryOf(m),
      material: new FlatMaterial({ extraBits: [asWritten], doubleSided: true, fog: false }),
    });
    this.node.addChild(mesh);
    return mesh;
  }

  private light(m: Mesh, bit: ReturnType<typeof shaderBit> | null): Mesh3D {
    const material = new FlatMaterial({
      doubleSided: true,
      fog: false,
      alphaMode: 'blend',
      extraBits: bit ? [asWritten, bit] : [asWritten],
    });
    if (bit) this.moving.push(material);
    const mesh = new Mesh3D({ geometry: geometryOf(m), material });
    this.node.addChild(mesh);
    return mesh;
  }

  /**
   * Every frame, and before each view of a split screen: the sky goes along with the camera.
   * Returns how bright a lightning is right now (0 … 1).
   */
  update(dt: number, cam: Camera3D = this.view.camera): number {
    this.t += dt;
    const p = cam.position;
    this.node.position.set(p.x, p.y, p.z);
    this.node.scale.set(cam.far * 0.92);
    for (const m of this.moving) m.data.time = this.t % 3600;
    const { clouds, meteors, lightning } = this.mood;
    if (this.clouds) this.clouds.rotation.y -= (dt * this.speed * (clouds?.speed ?? 0.3)) / 57.3;
    if (this.meteor && meteors) {
      const a = this.meteorAt;
      a.t += dt;
      if (a.t > a.next) {
        a.t = 0;
        a.next = meteors * (0.5 + this.rnd());
        this.meteor.rotation.y = (this.rnd() - 0.5) * 1.6;
      }
      const k = a.t / 0.8;
      this.meteor.visible = k < 1;
      // it slides down along its own line
      this.meteor.rotation.z = 0.35 - k * 0.5;
      this.meteor.material.alpha = Math.sin(Math.min(1, k) * Math.PI);
    }
    if (!lightning) return 0;
    const f = this.flashAt;
    f.t += dt;
    if (f.t > f.next) {
      f.t = 0;
      f.next = lightning * (0.4 + 1.2 * this.rnd());
      const at = Math.floor(this.rnd() * this.bolt.length);
      this.bolt.forEach((b, i) => {
        b.visible = i === at;
        b.rotation.y = (this.rnd() - 0.5) * 1.8;
      });
    }
    // two flashes, close together
    if (f.t > 0.4) for (const b of this.bolt) b.visible = false;
    return f.t < 0.09 ? 1 : f.t < 0.16 ? 0.15 : f.t < 0.4 ? 0.8 * (1 - (f.t - 0.16) / 0.24) : 0;
  }

  destroy() {
    this.node.destroy({ children: true });
    for (const t of this.textures) t.destroy(true);
  }
}

/** a shooting star: a long thin wedge towards −z */
function streak(): Mesh {
  const g = new Mesh();
  const r = 0.97;
  const at = (a: number, e: number, al: number) => {
    const p = skyDir(a, e);
    const v = g.vert(p[0] * r, p[1] * r, p[2] * r, [0, 1, 0], [1, 1, 1]);
    g.col[v * 4 + 3] = al;
  };
  at(-99, 34.6, 0);
  at(-90, 31.75, 1);
  at(-89.7, 32, 1);
  at(-90, 32.25, 1);
  g.idx.push(0, 1, 2, 0, 2, 3);
  return g;
}

/** lightning from the clouds to the horizon, towards −z */
function boltMesh(seed: number): Mesh {
  const g = new Mesh();
  const r = rng(seed * 71);
  const line = (az: number, el: number, to: number, w: number, fork: number) => {
    while (el > to) {
      const [a1, e1] = [az + (r() - 0.5) * 4.4, el - 1.2 - r() * 2.4];
      const q = [
        [az - w, el],
        [az + w, el],
        [a1 + w, e1],
        [a1 - w, e1],
      ].map(([a, e]) => skyDir(a, e).map((v) => v * 0.9));
      g.poly(q, [1, 1, 0.92]);
      if (r() < fork) line(a1, e1, e1 - 5 - r() * 5, w * 0.6, 0);
      [az, el] = [a1, e1];
    }
  };
  line(-90, 30, -1, 0.24, 0.35);
  return g;
}
