/**
 * What a model is: a named function that draws into a `Sculpt`, with the few things a game wants to
 * know (how big, how much room it blocks, what may be coloured) and parts that move. Models are
 * grouped in packs (./packs/<pack>.ts), one file each.
 *
 * The same model becomes a mesh in a 3D game (client/js/common/3d/models.ts) and a pixel sprite in
 * a 2D game (./bake.ts, client/js/common/model-sprites.ts).
 */
import { rng } from '../rng.ts';
import { Mesh, type RGB } from './mesh.ts';
import { rgb, Sculpt, type Color, type V3 } from './sculpt.ts';

export interface ModelOptions {
  /** another copy that differs a little (default 1) */
  seed?: number;
  /** the colour of the tintable parts: a team, a player */
  tint?: number;
  /** which of the model's `variants` (default 0) */
  variant?: number;
}

/** What a model's `build` gets besides the sculpt. */
export interface BuildContext {
  /** 0 … 1, repeatable for the seed */
  rnd: () => number;
  /** between a and b, repeatable */
  range: (a: number, b: number) => number;
  /** one of a list, repeatable */
  pick: <T>(list: readonly T[]) => T;
  /** the tint, or the model's own colour */
  tint: RGB;
  variant: number;
}

/** How a part moves: every motion is a function of the time, so all screens show the same. */
export type Motion =
  /** turns (rad / s) */
  | { kind: 'spin'; axis?: 'x' | 'y' | 'z'; speed: number }
  /** up and down (m), once in `period` s */
  | { kind: 'bob'; height: number; period: number; phase?: number }
  /** swings by ± angle (rad) */
  | { kind: 'sway'; axis?: 'x' | 'y' | 'z'; angle: number; period: number; phase?: number }
  /** back and forth from the start to `to` (m) */
  | { kind: 'slide'; to: V3; period: number; phase?: number }
  /** grows and shrinks by ± amount (share) */
  | { kind: 'pulse'; amount: number; period: number; phase?: number }
  /** round a circle (m) without turning, as the cabins of a Ferris wheel (rad / s; `phase`: turns) */
  | { kind: 'orbit'; axis?: 'x' | 'y' | 'z'; r: number; speed: number; phase?: number }
  /** visible for `on` (share) of every `period` s */
  | { kind: 'blink'; period: number; on?: number; phase?: number };

export interface ModelPart {
  /** where its own origin is: the axis it turns around */
  at?: V3;
  build(s: Sculpt, c: BuildContext): void;
  motion: Motion | Motion[];
}

export interface Model {
  /** kebab-case, unique over all packs */
  id: string;
  /** for searching: what it is, where it belongs */
  tags: string[];
  /** the still part */
  build(s: Sculpt, c: BuildContext): void;
  parts?: ModelPart[];
  /**
   * the room it blocks on the ground, for collisions: a circle (`r`) or a box (`w` × `d`), and how
   * high; nothing: walk (or drive) through it
   */
  solid?: { r: number; h?: number } | { w: number; d: number; h?: number };
  /** may be coloured (a team, a player): the default colour of those parts */
  tint?: Color;
  /** how many `variant`s there are (default 1) */
  variants?: number;
  /** it hangs on walls or floats in the air: no contact shadow, may reach below y = 0 */
  free?: boolean;
}

/** Declares a model (checks its type, keeps its name short in the pack). */
export const model = (id: string, m: Omit<Model, 'id'>): Model => ({ id, ...m });

/** A set of models that belong together. A pack file exports one as `PACK`. */
export interface ModelPack {
  id: string;
  title: string;
  /** one sentence: for what kind of game */
  about: string;
  models: Model[];
  /** little scenes that show the models together (the gallery) */
  scenes?: SceneDef[];
}

export interface Placed extends ModelOptions {
  model: Model;
  x: number;
  y?: number;
  z: number;
  /** around y (rad) */
  turn?: number;
  scale?: number;
}

export interface SceneDef {
  id: string;
  title: string;
  /** half the width of the ground (m) */
  size: number;
  ground: number;
  sky: number;
  night?: boolean;
  /** the camera looks at the middle: turned (rad), raised (rad) and how far away (m) */
  view?: { yaw?: number; pitch?: number; dist?: number };
  items: Placed[];
}

export interface BuiltPart {
  at: V3;
  motion: Motion[];
  solid: Mesh;
  glow: Mesh;
}

export interface BuiltModel {
  solid: Mesh;
  glow: Mesh;
  parts: BuiltPart[];
}

function contextOf(m: Model, o: ModelOptions, salt = 0): BuildContext {
  const rnd = rng(((o.seed ?? 1) * 7919 + salt * 104729) >>> 0);
  return {
    rnd,
    range: (a, b) => a + (b - a) * rnd(),
    pick: (list) => list[Math.floor(rnd() * list.length)],
    tint: rgb(o.tint ?? m.tint ?? 0xffffff),
    variant: (o.variant ?? 0) % (m.variants ?? 1),
  };
}

/** Builds the meshes of a model. */
export function buildModel(m: Model, o: ModelOptions = {}): BuiltModel {
  const s = new Sculpt({ ground: !m.free });
  m.build(s, contextOf(m, o));
  return {
    solid: s,
    glow: s.lit,
    parts: (m.parts ?? []).map((p, i) => {
      const q = new Sculpt({ ground: false });
      p.build(q, contextOf(m, o, i + 1));
      return {
        at: p.at ?? [0, 0, 0],
        motion: Array.isArray(p.motion) ? p.motion : [p.motion],
        solid: q,
        glow: q.lit,
      };
    }),
  };
}

/** Where a moving part is: moved from its `at`, turned (rad) and scaled. */
export interface PartPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  visible: boolean;
}

const TAU = Math.PI * 2;

/** The pose of a part `t` seconds after the start. */
export function poseAt(motions: Motion[], t: number, out?: PartPose): PartPose {
  const p = out ?? ({} as PartPose);
  p.x = p.y = p.z = p.rx = p.ry = p.rz = 0;
  p.scale = 1;
  p.visible = true;
  for (const m of motions) {
    if (m.kind === 'spin') {
      p[`r${m.axis ?? 'y'}`] += (m.speed * t) % TAU;
      continue;
    }
    if (m.kind === 'orbit') {
      // the same way round as `spin`: together they look like one thing
      const a = m.speed * t + (m.phase ?? 0) * TAU;
      const [c, s] = [Math.cos(a) * m.r, Math.sin(a) * m.r];
      if (m.axis === 'x') [p.y, p.z] = [p.y + c, p.z + s];
      else if (m.axis === 'z') [p.x, p.y] = [p.x + c, p.y + s];
      else [p.z, p.x] = [p.z + c, p.x + s];
      continue;
    }
    const k = t / m.period + (m.phase ?? 0);
    const wave = Math.sin(k * TAU);
    if (m.kind === 'bob') p.y += wave * m.height;
    else if (m.kind === 'sway') p[`r${m.axis ?? 'z'}`] += wave * m.angle;
    else if (m.kind === 'pulse') p.scale *= 1 + wave * m.amount;
    else if (m.kind === 'slide') {
      const f = (1 - Math.cos(k * TAU)) / 2;
      p.x += m.to[0] * f;
      p.y += m.to[1] * f;
      p.z += m.to[2] * f;
    } else p.visible = p.visible && k - Math.floor(k) < (m.on ?? 0.5);
  }
  return p;
}

/** Adds a mesh to another one, placed: moved, turned (x, then y, then z, as PartPose) and scaled. */
export function addMesh(to: Mesh, from: Mesh, p: Partial<PartPose>) {
  const k = p.scale ?? 1;
  const [cx, sx] = [Math.cos(p.rx ?? 0), Math.sin(p.rx ?? 0)];
  const [cy, sy] = [Math.cos(p.ry ?? 0), Math.sin(p.ry ?? 0)];
  const [cz, sz] = [Math.cos(p.rz ?? 0), Math.sin(p.rz ?? 0)];
  const turn = (x: number, y: number, z: number): V3 => {
    // z, then x, then y: as Sculpt.put
    const [x1, y1] = [x * cz - y * sz, x * sz + y * cz];
    const [y2, z2] = [y1 * cx - z * sx, y1 * sx + z * cx];
    return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy];
  };
  const base = to.count;
  for (let i = 0; i < from.count; i++) {
    const q = turn(from.pos[i * 3] * k, from.pos[i * 3 + 1] * k, from.pos[i * 3 + 2] * k);
    const n = turn(from.nor[i * 3], from.nor[i * 3 + 1], from.nor[i * 3 + 2]);
    to.pos.push(q[0] + (p.x ?? 0), q[1] + (p.y ?? 0), q[2] + (p.z ?? 0));
    to.nor.push(n[0], n[1], n[2]);
  }
  // one by one: a spread of a long list overflows the stack
  for (const v of from.col) to.col.push(v);
  for (const v of from.uv) to.uv.push(v);
  for (const v of from.idx) to.idx.push(base + v);
}

/** A model with its parts where they are at time `t`, as two meshes (for sprites, for still scenery). */
export function stillOf(m: Model, o: ModelOptions = {}, t = 0): { solid: Mesh; glow: Mesh } {
  const b = buildModel(m, o);
  const solid = new Mesh();
  const glow = new Mesh();
  addMesh(solid, b.solid, {});
  addMesh(glow, b.glow, {});
  for (const part of b.parts) {
    const p = poseAt(part.motion, t);
    if (!p.visible) continue;
    p.x += part.at[0];
    p.y += part.at[1];
    p.z += part.at[2];
    addMesh(solid, part.solid, p);
    addMesh(glow, part.glow, p);
  }
  return { solid, glow };
}

/** Many placed models as two meshes: a whole level in two draw calls (moving parts stand still). */
export function mergePlaced(list: Placed[], t = 0): { solid: Mesh; glow: Mesh } {
  const solid = new Mesh();
  const glow = new Mesh();
  const cache = new Map<string, { solid: Mesh; glow: Mesh }>();
  for (const p of list) {
    const key = `${p.model.id}|${p.seed}|${p.tint}|${p.variant}`;
    let b = cache.get(key);
    if (!b) cache.set(key, (b = stillOf(p.model, p, t)));
    const at = { x: p.x, y: p.y ?? 0, z: p.z, ry: p.turn ?? 0, scale: p.scale ?? 1 };
    addMesh(solid, b.solid, at);
    addMesh(glow, b.glow, at);
  }
  return { solid, glow };
}

export interface Bounds {
  min: V3;
  max: V3;
}

export function boundsOf(...meshes: Mesh[]): Bounds {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes)
    for (let i = 0; i < m.pos.length; i++) {
      const a = i % 3;
      min[a] = Math.min(min[a], m.pos[i]);
      max[a] = Math.max(max[a], m.pos[i]);
    }
  return { min, max };
}
