/**
 * Vollgas – the lands with a file of their own: their ground, water and plants as meshes, the curtain
 * over a secret shortcut, and what moves. What stands around the track is planned by the file of the
 * same name in shared/games/kart/lands/.
 */
import type { Container3D, Geo, RGB, Stage3D } from '/js/common/3d/index.js';
import type { LowPolyMaterial } from '../lowpoly.js';
import type { Track } from '/shared/games/kart/track.js';
import type { LandName } from '/shared/games/kart/lands/index.js';
import { city } from './city.js';
import { jungle } from './jungle.js';
import { reef } from './reef.js';
import { snow } from './snow.js';
import { space } from './space.js';

export interface LandCtx {
  t: Track;
  /** what stands still: lit, and glowing by itself */
  g: Geo;
  glow: Geo;
  /** the level of the ground (`relief: 'hills'`: its lowest) … */
  y: number;
  /** … and its height at a place */
  floor: (x: number, z: number) => number;
  /** repeatable, 0 … 1 */
  rnd: () => number;
  /** a slow device: fewer triangles */
  lean: boolean;
  /** no road within `r` metres, nothing else standing there? */
  free: (x: number, z: number, r: number) => boolean;
  /** `n` things somewhere beside the track, `r` metres from its barriers */
  scatter: (n: number, r: number, put: (x: number, z: number, k: number) => void) => void;
}

/** The mouth of a secret shortcut. */
export interface Mouth {
  g: Geo;
  glow: Geo;
  t: Track;
  /** a point: `m` metres further in, `d` to the left of its middle, `h` above its road */
  at: (m: number, d: number, h: number) => number[];
  /** from the middle to its barrier (m) */
  half: number;
  rnd: () => number;
}

/** What moves in a land, for a scene: made once, then called every frame. */
export interface LandLive {
  tick?(dt: number): void;
  /** before every picture (the TV takes several per frame): the camera stands there */
  view?(x: number, y: number, z: number): void;
  destroy?(): void;
}

export interface Land {
  shapes?(c: LandCtx): void;
  /** hides the way into a secret shortcut; karts drive through (default: strips of leaves) */
  curtain?(m: Mouth): void;
  /** the colours of the hills (`relief: 'hills'`) by height and steepness (0 flat … 1 upright) */
  hill?(y: number, steep: number, rnd: number): RGB;
  /** the three colours of the ground on a `mud` shortcut (default: brown) */
  mud?: [number, number, number];
  /** its `shapes` hold up the raised roads: no plain pillars under them */
  ownPillars?: boolean;
  live?(o: {
    stage: Stage3D;
    root: Container3D;
    mat: LowPolyMaterial;
    t: Track;
    lean: boolean;
  }): LandLive;
}

export const LANDS: Record<LandName, Land> = { snow, jungle, reef, city, space };

/** The land of a track, if it has a file of its own. */
export const landOf = (t: Track): Land | undefined => LANDS[t.def.theme.land as LandName];
