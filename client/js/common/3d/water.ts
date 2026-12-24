/**
 * Water and other liquids as one low-poly mesh: a sea with waves, a calm lagoon, lava, slime, ice.
 *
 *   const sea = new Water(stage.view.root, 'sea', { ground: isle.height });   // foam at the shore
 *   stage.onFrame((dt) => sea.update(dt));
 *   sea.float(boat, x, z, turn);             // it bobs and leans with the waves
 *
 * The GPU moves the vertices (shared/scenery/waves.ts has the same formula for `heightAt`), so a
 * frame costs a few numbers. The mesh has small triangles in the middle and reaches the horizon.
 * `ground` gives the depth: turquoise shallows, smaller waves and a foam rim where the land begins.
 */
import {
  WAVES,
  shoaling,
  waveHeight,
  waveReach,
  waveTerms,
  type Wave,
} from '/shared/scenery/waves.js';
import type { HeightFn } from '/shared/scenery/terrain.js';
import type { LiquidName } from '/shared/scenery/moods.js';
import { C } from '/shared/models/palette.js';
import { NOISE, colorUniform, shaderBit } from './bits.js';
import { gridLines, lineGrid } from './geo.js';
import { Mesh3D, PhongMaterial, type Container3D } from './pixi3d.js';
import { rotate } from './models.js';

/** What the surface looks like, over its colours. */
type Pattern = 'water' | 'lava' | 'slime' | 'ice';

export interface LiquidLook {
  pattern: Pattern;
  waves: readonly Wave[];
  deep: number;
  shallow: number;
  /** wave crests, bubbles, cracks */
  light: number;
  /** the rim at the shore */
  foam: number;
  /** metres until it is as dark as it gets */
  depth?: number;
  /** shines by itself, 0 … 1 */
  glow?: number;
  /** highlights of the sun, 0 … 1 */
  shine?: number;
}

export const LIQUIDS: Record<LiquidName, LiquidLook> = {
  sea: {
    pattern: 'water',
    waves: WAVES.sea,
    deep: 0x1f6ac0,
    shallow: 0x46c8e0,
    light: 0x5cb4f0,
    foam: 0xffffff,
    shine: 0.5,
  },
  lagoon: {
    pattern: 'water',
    waves: WAVES.sea,
    deep: 0x2090dc,
    shallow: 0x5cecdc,
    light: 0x74ccf8,
    foam: 0xffffff,
    depth: 5,
    shine: 0.45,
  },
  dusk: {
    pattern: 'water',
    waves: WAVES.sea,
    deep: 0x7a3c8c,
    shallow: 0xf08a8a,
    light: 0xffb07a,
    foam: 0xfff0d0,
    shine: 0.9,
  },
  night: {
    pattern: 'water',
    waves: WAVES.sea,
    deep: 0x1c2a72,
    shallow: 0x3a68b0,
    light: 0x5478d0,
    foam: 0xc8d8ff,
    shine: 0.9,
  },
  storm: {
    pattern: 'water',
    waves: WAVES.storm,
    deep: 0x2c4a5e,
    shallow: 0x5a8890,
    light: 0x6c94a0,
    foam: 0xe8f4f4,
    shine: 0.3,
  },
  lake: {
    pattern: 'water',
    waves: WAVES.lake,
    deep: 0x2a7ab0,
    shallow: 0x62b8cc,
    light: 0x64b0dc,
    foam: 0xd8f4ff,
    depth: 2.4,
    shine: 0.6,
  },
  lava: {
    pattern: 'lava',
    waves: WAVES.thick,
    deep: 0x6a1e24,
    shallow: 0xb02e1c,
    light: C.lava,
    foam: C.yellow,
    glow: 0.85,
  },
  slime: {
    pattern: 'slime',
    waves: WAVES.thick,
    deep: 0x4c9a2a,
    shallow: 0x8ed43a,
    light: 0xd4ff6a,
    foam: 0xe8ff9a,
    glow: 0.3,
    shine: 0.8,
  },
  ice: {
    pattern: 'ice',
    waves: WAVES.still,
    deep: 0x5aa8dc,
    shallow: 0xa8e0f4,
    light: 0xf0fcff,
    foam: 0xffffff,
    depth: 3,
    shine: 0.8,
  },
  syrup: {
    pattern: 'water',
    waves: WAVES.thick,
    deep: 0xf078c0,
    shallow: 0xffb4dc,
    light: 0xffd0ec,
    foam: 0xffffff,
    shine: 0.9,
  },
};

/** the colour `c` of each pattern: `cell` = the pixel on the surface, `n` = its random number */
const PATTERNS: Record<Pattern, string> = {
  water: `
    float h = (vPosition.y - material.level) / material.tall;
    c = mix(c, material.light.rgb, 0.55 * step(0.22 + n * 0.3, h) + 0.3 * step(0.62 + n * 0.25, h));
    float tick = floor(material.time * 1.6 + n * 9.0);
    float glint = step(0.9935, rnd(cell + vec2(tick * 0.37, tick * 0.73))) * near;
    c = mix(c, material.foam.rgb, glint * 0.8);
    float swell = noise(cell * 0.42 + vec2(material.time * 0.16, material.time * 0.1));
    float ripple = step(0.475, swell) * step(swell, 0.505) * near;
    c = mix(c, material.light.rgb, ripple * 0.6);
  `,
  lava: `
    vec2 q = cell * 0.34 + vec2(material.time * 0.05, material.time * 0.03);
    float v = noise(q) * 0.62 + noise(q * 2.3 + vec2(5.0, 9.0)) * 0.38;
    float seam = 1.0 - abs(v - 0.5) * 9.0;
    float pulse = 0.14 * sin(material.time * 0.9 + cell.x * 0.35 + cell.y * 0.2);
    float heat = floor(clamp(seam + pulse + (n - 0.5) * 0.3, 0.0, 1.0) * 4.0 + 0.5) / 4.0;
    c = mix(c, material.light.rgb, min(1.0, heat * 1.5));
    c = mix(c, material.foam.rgb, step(0.9, heat) * 0.85);
  `,
  slime: `
    float v = noise(cell * 0.3 + vec2(material.time * 0.08, 0.0));
    c = mix(c, material.light.rgb, 0.35 * step(0.6 + n * 0.08, v));
    vec2 cellId = floor(cell / 1.75);
    float r0 = rnd(cellId);
    float life = fract(material.time * (0.16 + 0.2 * r0) + r0 * 7.0);
    vec2 mid = (cellId + vec2(0.3 + 0.4 * r0, 0.3 + 0.4 * fract(r0 * 13.0))) * 1.75;
    float size = (0.18 + 0.42 * fract(r0 * 31.0)) * life * step(0.45, fract(r0 * 57.0));
    float far = distance(cell + vec2(0.06, 0.06), mid);
    float ring = step(far, size) * step(size - 0.17, far);
    c = mix(c, material.light.rgb, step(far, size) * 0.4);
    c = mix(c, material.foam.rgb, ring * 0.8 * near);
  `,
  ice: `
    float v = noise(cell * 0.24);
    float w = noise(cell * 0.15 + vec2(40.0, 11.0));
    c = mix(c, material.light.rgb, 0.4 * step(0.55 + n * 0.08, w));
    float crack = step(abs(v - 0.5), 0.013) + step(abs(w - 0.42), 0.009);
    c = mix(c, material.foam.rgb, min(1.0, crack) * 0.8);
    c = mix(c, material.foam.rgb, step(0.985, n) * 0.5 * near);
  `,
};

const liquidBit = (p: Pattern) =>
  shaderBit({
    name: `liquid-${p}`,
    uniforms: {
      time: 'f32',
      level: 'f32',
      tall: 'f32',
      depth: 'f32',
      glow: 'f32',
      shift: 'vec2<f32>',
      deep: 'vec4<f32>',
      shallow: 'vec4<f32>',
      light: 'vec4<f32>',
      foam: 'vec4<f32>',
      waveA: 'vec4<f32>',
      waveB: 'vec4<f32>',
      waveC: 'vec4<f32>',
      waveD: 'vec4<f32>',
    },
    header: NOISE,
    // uv: the depth of the water and how much it may wave here
    vertex: `
      vec2 w = position.xz + material.shift;
      float h = material.waveA.w * sin(dot(w, material.waveA.xy) + material.waveA.z * material.time)
        + material.waveB.w * sin(dot(w, material.waveB.xy) + material.waveB.z * material.time)
        + material.waveC.w * sin(dot(w, material.waveC.xy) + material.waveC.z * material.time)
        + material.waveD.w * sin(dot(w, material.waveD.xy) + material.waveD.z * material.time);
      position = vec4(position.x, position.y + h * uv.y, position.z, 1.0);
    `,
    fragment: `
      vec2 cell = floor(vPosition.xz * 5.0) / 5.0;
      float n = rnd(cell * 5.0);
      float near = 1.0 - smoothstep(26.0, 60.0, distance(uCameraPosition.xyz, vPosition));
      float d = vUV.x;
      float dark = clamp(floor(d / material.depth * 5.0 + 0.5 + (n - 0.5) * 0.7 * near) / 5.0, 0.0, 1.0);
      vec3 c = mix(material.shallow.rgb, material.deep.rgb, dark);
      ${PATTERNS[p]}
      float lap = 0.5 + 0.5 * sin(material.time * 1.1 + noise(cell * 0.5) * 6.0);
      float rim = step(d, 0.1 + 0.2 * lap + n * 0.12);
      float roll = fract(d * 0.42 + material.time * 0.11 + noise(cell * 0.7) * 0.4);
      float line = step(0.86, roll) * step(d, 2.1) * step(n, 1.25 - d * 0.42) * ${p === 'water' ? '1.0' : '0.0'};
      c = mix(c, material.foam.rgb, max(rim, line * 0.75));
      vec3 lit = decodeColor(c);
      albedo = lit * (1.0 - material.glow);
      emissive = lit * material.glow;
    `,
  });

const bits = new Map<Pattern, ReturnType<typeof shaderBit>>();
const bitOf = (p: Pattern) => {
  let b = bits.get(p);
  if (!b) bits.set(p, (b = liquidBit(p)));
  return b;
};

export interface WaterOptions {
  /** its rest level (m) */
  y?: number;
  /** the ground: shallows, smaller waves and foam where it comes up through the water */
  ground?: HeightFn;
  /** a pond or a pool: half the width of the square; default: to the horizon */
  half?: number;
  /** half the width of the part with small triangles (m) */
  core?: number;
  /** their size (m) */
  step?: number;
  waves?: readonly Wave[];
}

export class Water {
  mesh: Mesh3D;
  look: LiquidLook;
  /** seconds; the same clock on two screens shows the same waves */
  t = 0;
  waves: readonly Wave[];
  y: number;
  private ground: HeightFn | null;
  private material: PhongMaterial;
  private cell: number;

  constructor(parent: Container3D, look: LiquidName | LiquidLook, o: WaterOptions = {}) {
    const l = (this.look = typeof look === 'string' ? LIQUIDS[look] : look);
    this.waves = o.waves ?? l.waves;
    this.y = o.y ?? 0;
    this.ground = o.ground ?? null;
    const step = (this.cell = o.step ?? 1.7);
    const lines = o.half ? gridLines(o.half, step, o.half) : gridLines(o.core ?? 44, step, 760);
    const inner = o.half ?? o.core ?? 44;
    // far out the triangles are too big for waves
    const calm = (x: number, z: number) => {
      const q = Math.max(Math.abs(x), Math.abs(z)) / inner;
      return o.half ? 1 : Math.max(0, Math.min(1, 1.6 - q * 0.6));
    };
    const geometry = lineGrid(lines, lines, {
      height: () => 0,
      uv: (x, z) => {
        const d = this.depthAt(x, z);
        return [d, shoaling(d) * calm(x, z)];
      },
      alternate: true,
    });
    const mat = (this.material = new PhongMaterial({
      flatShading: true,
      shininess: 34,
      specularStrength: l.shine ?? 0.1,
      extraBits: [bitOf(l.pattern)],
    }));
    const d = mat.data;
    d.level = this.y;
    d.tall = Math.max(0.05, waveReach(this.waves));
    d.depth = l.depth ?? 4;
    d.glow = l.glow ?? 0;
    for (const k of ['deep', 'shallow', 'light', 'foam'] as const) d[k] = colorUniform(l[k]);
    (['waveA', 'waveB', 'waveC', 'waveD'] as const).forEach((k, i) => {
      d[k] = this.waves[i] ? waveTerms(this.waves[i]) : [0, 0, 0, 0];
    });
    this.mesh = new Mesh3D({ geometry, material: mat });
    this.mesh.position.y = this.y;
    parent.addChild(this.mesh);
  }

  /** How deep the water is (m; negative: land). */
  depthAt(x: number, z: number) {
    return this.ground ? Math.max(-3, Math.min(30, this.y - this.ground(x, z))) : 30;
  }

  /** The height of the surface. */
  heightAt(x: number, z: number, t = this.t): number {
    return this.y + waveHeight(this.waves, x, z, t) * shoaling(this.depthAt(x, z));
  }

  /** Puts something on the water: up and down with it and leaning with its slope. */
  float(node: Container3D, x: number, z: number, turn = 0, { size = 1.5, sink = 0 } = {}) {
    const s = Math.sin(turn) * size,
      c = Math.cos(turn) * size;
    const [front, back] = [this.heightAt(x + s, z + c), this.heightAt(x - s, z - c)];
    const [left, right] = [this.heightAt(x + c, z - s), this.heightAt(x - c, z + s)];
    node.position.set(x, (front + back + left + right) / 4 - sink, z);
    rotate(node, Math.atan2(back - front, size * 2), turn, Math.atan2(left - right, size * 2));
  }

  /**
   * Seconds since the last frame. `at`: on a long journey over open water (no `ground`) the mesh
   * goes along, the waves stay where they are.
   */
  update(dt: number, at?: { x: number; z: number }) {
    this.t += dt;
    this.material.data.time = this.t;
    if (!at || this.ground) return;
    // whole pairs of cells: the pattern of the triangles does not swim
    const s = this.cell * 2;
    const [x, z] = [Math.round(at.x / s) * s, Math.round(at.z / s) * s];
    this.mesh.position.set(x, this.y, z);
    this.material.data.shift = [x, z];
  }

  destroy() {
    this.mesh.destroy();
    this.material.destroy();
  }
}
