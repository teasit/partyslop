/**
 * Grounds for 3D worlds: endless land in every tile of shared/scenery/tiles.ts, islands with a beach,
 * the neon grid of the eighties.
 *
 *   const land = landGround({ tile: 'sand', height: dunes({ height: 3, flat: 14 }) });
 *   const isle = islandGround({ size: 40, seed: 3, look: 'tropic', paths: [{ points: [[0, 0], [14, 9]] }] });
 *   stage.view.root.addChild(isle.mesh);
 *   crate.y = isle.height(x, z);
 *
 * The height functions are plain maths (shared/scenery/terrain.ts): a server uses the same ones.
 */
import type { Texture } from '/vendor/pixi.mjs';
import { C } from '/shared/models/palette.js';
import {
  ISLAND_LOOKS,
  landTint,
  paintIsland,
  type IslandLook,
  type IslandLookName,
  type Path,
} from '/shared/scenery/paint.js';
import {
  islandShape,
  level,
  levelled,
  type HeightFn,
  type IslandOptions,
} from '/shared/scenery/terrain.js';
import { TILE_M, tilePixels, type TileKind } from '/shared/scenery/tiles.js';
import { NOISE, colorUniform, shaderBit } from './bits.js';
import { gridLines, lineGrid } from './geo.js';
import { FlatMaterial, Mesh3D, PhongMaterial } from './pixi3d.js';
import { pixelTexture } from './sky3d.js';

const tiles = new Map<string, Texture>();

/** A ground tile as a texture that repeats every TILE_M (4) metres of `uv = metres / TILE_M`. */
export function tileTexture(
  kind: TileKind,
  { seed = 1, tint }: { seed?: number; tint?: number } = {},
) {
  const key = `${kind}|${seed}|${tint ?? ''}`;
  let t = tiles.get(key);
  if (!t || t.destroyed || t.source.destroyed) {
    const p = tilePixels(kind, seed, tint);
    t = pixelTexture({ w: p.size, h: p.size, data: p.data });
    crisp(t);
    t.source.style.addressMode = 'repeat';
    tiles.set(key, t);
  }
  return t;
}

/** Pixels near by, calm in the distance. */
function crisp(t: Texture) {
  t.source.autoGenerateMipmaps = true;
  t.source.style.magFilter = 'nearest';
  t.source.style.minFilter = 'linear';
  t.source.style.mipmapFilter = 'linear';
}

/** A lit material with a ground tile (its geometry wants `uv = metres / TILE_M`). */
export const tileMaterial = (kind: TileKind, o: { seed?: number; tint?: number } = {}) =>
  new PhongMaterial({
    baseColorTexture: tileTexture(kind, o),
    vertexColors: true,
    flatShading: true,
    specularStrength: 0.03,
    shininess: 4,
  });

export interface LandGroundOptions {
  tile: TileKind;
  seed?: number;
  tint?: number;
  /** default: level at 0 */
  height?: HeightFn;
  /** half the width of the part with small triangles (m) */
  core?: number;
  /** their size (m) */
  step?: number;
  /** how far it reaches (m) */
  far?: number;
}

export interface Ground {
  mesh: Mesh3D;
  height: HeightFn;
}

/** Land to the horizon. */
export function landGround(o: LandGroundOptions): Ground {
  const height = o.height ?? level;
  const core = o.core ?? 48;
  const lines = gridLines(core, o.step ?? (o.height ? 1.6 : 6), o.far ?? 760);
  const geometry = lineGrid(lines, lines, {
    height,
    uv: (x, z) => [x / TILE_M, z / TILE_M],
    // big soft patches: the tile does not look like a tile
    color: (x, z) => {
      const k = landTint(x, z, o.seed) ** 2.2;
      return [k, k, k];
    },
    alternate: true,
  });
  return { mesh: new Mesh3D({ geometry, material: tileMaterial(o.tile, o) }), height };
}

export interface IslandGroundOptions extends IslandOptions {
  look?: IslandLookName | IslandLook;
  paths?: Path[];
  /** level places for buildings */
  places?: { x: number; z: number; r: number; y?: number }[];
  /** pixels of its picture along one side */
  texels?: number;
}

/** An island: sand at the water (y = 0), green on top, rock on the slopes. */
export function islandGround(
  o: IslandGroundOptions = {},
): Ground & { inland: HeightFn; half: number } {
  const shape = islandShape(o);
  const height = o.places ? levelled(shape.height, o.places) : shape.height;
  // out to where the sea floor is deep
  const half = shape.size * 0.68;
  const look: IslandLook = typeof o.look === 'object' ? o.look : ISLAND_LOOKS[o.look ?? 'tropic'];
  const p = paintIsland(shape, look, {
    half,
    size: o.texels ?? 512,
    paths: o.paths,
    height,
    seed: o.seed,
  });
  const tex = pixelTexture({ w: p.size, h: p.size, data: p.data });
  crisp(tex);
  const n = 56;
  const lines = Array.from({ length: n + 1 }, (_, i) => -half + (i / n) * half * 2);
  const geometry = lineGrid(lines, lines, {
    height,
    uv: (x, z) => [(x + half) / (half * 2), (z + half) / (half * 2)],
    alternate: true,
  });
  const material = new PhongMaterial({
    baseColorTexture: tex,
    flatShading: true,
    specularStrength: 0.03,
    shininess: 4,
  });
  return { mesh: new Mesh3D({ geometry, material }), height, inland: shape.inland, half };
}

const neonBit = shaderBit({
  name: 'neonGrid',
  uniforms: {
    scroll: 'f32',
    hills: 'f32',
    flatHalf: 'f32',
    line: 'vec4<f32>',
    fill: 'vec4<f32>',
  },
  header: NOISE,
  // uv: the place in cells; the mesh moves by less than a cell, the hills move on by whole ones
  vertex: `
    float row = uv.y - floor(material.scroll);
    float side = clamp((abs(position.x) - material.flatHalf) / 24.0, 0.0, 1.0);
    float peak = rnd(vec2(uv.x + 71.0, row + 313.0));
    float up = material.hills * side * (0.25 + 0.75 * side) * (0.2 + peak);
    position = vec4(position.x, position.y + up, position.z, 1.0);
  `,
  fragment: `
    vec2 g = abs(fract(vUV - vec2(0.5, 0.5)) - vec2(0.5, 0.5));
    vec2 w = fwidth(vUV);
    vec2 wide = vec2(0.022, 0.022) + w * 0.6;
    float a = 1.0 - smoothstep(0.4, 1.0, g.x / wide.x);
    float b = 1.0 - smoothstep(0.4, 1.0, g.y / wide.y);
    float core = max(a, b) * min(1.0, 0.09 / max(w.x, w.y));
    float glow = max(1.0 - g.x * 5.0, 1.0 - g.y * 5.0);
    float halo = floor(clamp(glow, 0.0, 1.0) * 4.0) / 4.0 * 0.32;
    vec3 c = mix(material.fill.rgb, material.line.rgb, clamp(core + halo, 0.0, 1.0));
    albedo = decodeColor(c);
  `,
});

export interface NeonGridOptions {
  line?: number;
  fill?: number;
  /** m */
  cell?: number;
  /** wire mountains left and right (m high), 0: level */
  hills?: number;
  /** the level strip in the middle (m) */
  road?: number;
  /** m / s towards +z */
  speed?: number;
}

/** The glowing grid of the eighties, rushing towards the camera. */
export class NeonGrid implements Ground {
  mesh: Mesh3D;
  speed: number;
  /** level in the middle; the wire mountains are only a picture */
  height: HeightFn = level;
  private t = 0;
  private cell: number;
  private material: FlatMaterial;

  constructor(o: NeonGridOptions = {}) {
    const cell = (this.cell = o.cell ?? 2);
    this.speed = o.speed ?? 0;
    const line = (n: number) => Array.from({ length: n * 2 + 1 }, (_, i) => (i - n) * cell);
    const geometry = lineGrid(line(60), line(110), {
      height: level,
      uv: (x, z) => [x / cell, z / cell],
    });
    this.material = new FlatMaterial({ extraBits: [neonBit] });
    const d = this.material.data;
    d.line = colorUniform(o.line ?? C.pink);
    d.fill = colorUniform(o.fill ?? 0x1a0a3a);
    d.hills = o.hills ?? 0;
    d.flatHalf = (o.road ?? 34) / 2;
    this.mesh = new Mesh3D({ geometry, material: this.material });
    this.update(0);
  }

  update(dt: number) {
    this.t += (dt * this.speed) / this.cell;
    // the random hills repeat after a while; that keeps the numbers small
    const t = this.t % 512;
    this.material.data.scroll = t;
    this.mesh.position.z = (t - Math.floor(t)) * this.cell;
  }
}
