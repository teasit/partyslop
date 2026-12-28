/**
 * The hedge maze of Schnappschuss Spektakel in 3D (PixiJS 3D), built from the 3D kit
 * (client/js/common/3d). Used by the phones (the view behind the own avatar, first person while
 * aiming), by the TV (every player's view) and for the photos.
 *
 * World axes: maze x → x, maze y → z, height → y (right-handed, y up). A yaw of 0° looks along +x,
 * 90° along +z – as on the plan, where y points down.
 *
 * All that stands is a handful of meshes: hedges and scenery are merged. High over the hedges, one
 * landmark per corner (`LANDMARKS`) and the sun tell where one is.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { Texture } from '/vendor/pixi.mjs';
import {
  Billboard,
  ChaseCam,
  Container3D,
  Effects,
  Environment,
  FlatMaterial,
  Geo,
  Matrix4,
  Mesh3D,
  ModelKit,
  PhongMaterial,
  firstPerson,
  lineGrid,
  moodStage,
  MOODS,
  nearest,
  rgbOf,
  shade,
  type Geometry3D,
  type Mood,
  type Stage3D,
  type StageOptions,
  type View3D,
} from '/js/common/3d/index.js';
import { rng } from '/shared/rng.js';
import type { Placed } from '/shared/models/model.js';
import { castleTower, windmill } from '/shared/models/packs/battlefield.js';
import { lantern } from '/shared/models/packs/basics.js';
import { waterTower } from '/shared/models/packs/city.js';
import {
  giantTree,
  leafyTree,
  parkBench,
  sunflower,
  wildFlowers,
} from '/shared/models/packs/nature.js';
import { scarecrow } from '/shared/models/packs/seasons.js';
import type { Box } from '/shared/kit/geom.js';
import {
  freeSpots,
  lineOfSight,
  EYE,
  HEDGE_H,
  type Maze,
  type MazeProp,
} from '/shared/games/snapshot.js';
import { groundCanvas } from './plan.js';
import { fountain, gnome, topiary } from './models.js';

const D2R = Math.PI / 180;
/** the height of a player sprite (m) */
export const AVATAR_H = 1.9;

/** a sunny park: the sky of `day` over a green land with hills and woods at the horizon */
const MOOD: Mood = {
  ...MOODS.day,
  horizon: [
    { kind: 'hills', color: 0x5f9a6a, accent: 0x86bf78, height: 7, haze: 0.3, seed: 2 },
    { kind: 'forest', color: 0x2f7a4a, accent: 0x57a55c, height: 4.5, haze: 0.12 },
  ],
  ground: { kind: 'land', tile: 'grass', shape: 'hills', height: 5 },
  water: undefined,
};

/** The light and the haze of the garden for a Stage3D. */
export function gardenStage(o: {
  parent?: HTMLElement;
  width?: number;
  height?: number;
  scale?: number | 'auto';
}): StageOptions {
  return { ...o, ...moodStage(MOOD), fov: 50, near: 0.2 };
}

// ------------------------------------------------------------------ what stands

const LEAVES_M = 2;
let leaves: Texture | null = null;
/** Leaves for the hedges, shades of grey: the colour comes from the mesh. */
function leafTexture(): Texture {
  if (leaves && !leaves.destroyed && !leaves.source.destroyed) return leaves;
  const N = 48;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const grey = (v: number) => (g.fillStyle = `rgb(${v}, ${v}, ${v})`);
  grey(190);
  g.fillRect(0, 0, N, N);
  const r = rng(11);
  for (let i = 0; i < 330; i++) {
    const [x, y] = [Math.floor(r() * N), Math.floor(r() * N)];
    const v = i < 90 ? 150 : 185 + Math.floor(r() * 3) * 22;
    // a leaf: three pixels and a shadow under it, wrapped around the edges
    for (const [dx, dy, d] of [
      [0, 1, -45],
      [1, 1, -45],
      [0, 0, 0],
      [1, 0, 0],
      [1, -1, 12],
    ]) {
      grey(v + d);
      g.fillRect((x + dx + N) % N, (y + dy + N) % N, 1, 1);
    }
  }
  leaves = nearest(Texture.from(c, true));
  leaves.source.style.addressMode = 'repeat';
  return leaves;
}

/** The hedges as one mesh: clipped blocks with a chamfered top. */
function hedgeMesh(m: Maze): Geo {
  const g = new Geo();
  // (one colour for all: where hedges meet, their sides lie in the same plane)
  const c = rgbOf(0x41a249);
  const top = rgbOf(0x6cc65c);
  for (const b of m.hedges) {
    const e = HEDGE_H - 0.16;
    const k = 0.14;
    g.box(b.x0 - 0.05, 0, b.y0 - 0.05, b.x1 + 0.05, 0.35, b.y1 + 0.05, shade(c, 0.78));
    g.box(b.x0, 0.35, b.y0, b.x1, e, b.y1, c, top);
    g.box(b.x0 + k, e, b.y0 + k, b.x1 - k, HEDGE_H, b.y1 - k, shade(top, 0.95), shade(top, 1.08));
  }
  // the leaves: a texture laid on from all sides, a repeat every LEAVES_M metres
  for (let i = 0; i < g.pos.length / 3; i++) {
    const [x, y, z] = g.pos.slice(i * 3, i * 3 + 3);
    const [nx, ny] = [Math.abs(g.nor[i * 3]), Math.abs(g.nor[i * 3 + 1])];
    g.uv[i * 2] = (nx > 0.5 ? z : x) / LEAVES_M;
    g.uv[i * 2 + 1] = (ny > 0.5 ? z : -y) / LEAVES_M;
  }
  return g;
}

/** the turn of a model (it looks along +z) that looks along a yaw */
const facing = (yaw: number) => Math.PI / 2 - yaw * D2R;

function propModels(p: MazeProp, seed: number): Placed[] {
  const at = { x: p.x, z: p.y, turn: facing(p.yaw), seed };
  switch (p.kind) {
    case 'bench':
      return [{ ...at, model: parkBench, scale: 0.95 }];
    case 'gnome':
      return [{ ...at, model: gnome, scale: 1.1 }];
    case 'topiary':
      return [{ ...at, model: topiary }];
    case 'scarecrow':
      return [{ ...at, model: scarecrow }];
    case 'sunflowers': {
      const [dx, dz] = [Math.sin(p.yaw * D2R), Math.cos(p.yaw * D2R)];
      return [-0.65, -0.2, 0.25, 0.7].map((k, i) => ({
        model: sunflower,
        x: p.x + dx * k,
        z: p.y + dz * k,
        turn: at.turn,
        seed: seed + i,
      }));
    }
  }
}

/** One thing to recognize at each corner, outside of the maze: north-west, -east, south-west, -east. */
function landmarks(m: Maze): Placed[] {
  const D = 5;
  return [
    { model: windmill, x: -D, z: -D, scale: 2.1, tint: 0xff4057 },
    { model: castleTower, x: m.w + D, z: -D, scale: 2, tint: 0x9a5cff },
    { model: giantTree, x: -D, z: m.h + D, scale: 1.25, variant: 1 },
    { model: waterTower, x: m.w + D, z: m.h + D, scale: 1.35, tint: 0x3a8bff },
  ].map((p) => ({ ...p, turn: Math.atan2(m.w / 2 - p.x, m.h / 2 - p.z) }));
}

/** The landmarks, and trees around the maze. */
function scenery(m: Maze): Placed[] {
  const r = rng(m.seed ^ 0x3d1);
  const out: Placed[] = landmarks(m);
  const tree = (tx: number, tz: number) =>
    out.push({
      model: leafyTree,
      x: tx + (r() - 0.5) * 3,
      z: tz + (r() - 0.5) * 3,
      seed: 1 + Math.floor(r() * 4),
      scale: 0.9 + r() * 0.5,
      turn: r() * 6,
    });
  for (let t = 6; t < m.w - 4; t += 7) for (const z of [-6, m.h + 6]) tree(t, z);
  for (let t = 6; t < m.h - 4; t += 7) for (const tx of [-6, m.w + 6]) tree(tx, t);
  return out;
}

/** What stands in the passages, with its place: lanterns at the corners of the square, the props. */
function standing(m: Maze): { models: Placed[]; box: Box }[] {
  const { x, y } = m.fountain;
  const lanterns = [-1, 1].flatMap((dx) =>
    [-1, 1].map((dz) => {
      const [lx, ly] = [x + dx * 3.2, y + dz * 3.2];
      const box = { x0: lx - 0.2, y0: ly - 0.2, x1: lx + 0.2, y1: ly + 0.2 };
      return { models: [{ model: lantern, x: lx, z: ly }], box };
    }),
  );
  return [
    ...lanterns,
    ...m.props.map((p, i) => ({ models: propModels(p, i + 1), box: m.blocks[i] })),
  ];
}

/** Flowers at the feet of the hedges. */
function flowers(m: Maze): Placed[] {
  const r = rng(m.seed ^ 0x99);
  return freeSpots(m).flatMap((p) => {
    if (r() > 0.45) return [];
    const [sx, sz] = [r() < 0.5 ? -1 : 1, r() < 0.5 ? -1 : 1];
    return [
      {
        model: wildFlowers,
        x: p.x + sx * 1.15,
        z: p.y + sz * 1.15,
        seed: 1 + Math.floor(r() * 5),
        variant: Math.floor(r() * 4),
        scale: 0.8,
      },
    ].filter((f) => !m.hedges.some((b) => f.x > b.x0 && f.x < b.x1 && f.z > b.y0 && f.z < b.y1));
  });
}

// ------------------------------------------------------------------ the players

export interface Look {
  x: number;
  y: number;
  yaw: number;
  moving: boolean;
  /** looking through the camera (the shutter is held) */
  aiming?: boolean;
  dazzled?: boolean;
  /** can't be photographed right now */
  safe?: boolean;
  fast?: boolean;
}

interface Body {
  fig: Billboard;
  /** seconds walked since the figure was drawn last (nobody looked) */
  dt: number;
}

/** The garden of a maze, built into the view of a Stage3D. */
export class Garden3D {
  maze: Maze;
  view: View3D;
  env: Environment;
  bodies = new Map<string, Body>();
  fx: Effects;
  private kit: ModelKit;
  /** what a camera could end up in: then it is left out of the view */
  private standing: { node: Container3D; box: Box }[];
  /** left out on slow devices */
  private extras = new Container3D();
  private camGeo: Geometry3D;
  private camMat = new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    flatShading: true,
    doubleSided: true,
  });
  private clock = 0;

  constructor(maze: Maze, stage: Stage3D) {
    this.maze = maze;
    this.view = stage.view;
    const { root } = stage.view;
    this.env = new Environment(stage, MOOD, { seed: 3, flat: 90 });
    this.fx = new Effects(root);
    const kit = (this.kit = new ModelKit(root));

    // the gravel lies a little over the land
    const span = (len: number) => Array.from({ length: 9 }, (_, i) => (i / 8) * len);
    root.addChild(
      new Mesh3D({
        geometry: lineGrid(span(maze.w), span(maze.h), {
          height: () => 0.04,
          uv: (x, z) => [x / maze.w, z / maze.h],
          flat: true,
        }),
        material: new FlatMaterial({
          baseColorTexture: nearest(Texture.from(groundCanvas(maze), true)),
        }),
      }),
      new Mesh3D({
        geometry: kit.geometry(hedgeMesh(maze))!,
        material: new PhongMaterial({
          baseColorTexture: leafTexture(),
          vertexColors: true,
          shininess: 4,
          specularStrength: 0.02,
        }),
      }),
    );
    kit.scenery(scenery(maze));
    this.standing = standing(maze).map(({ models, box }) => {
      const node = new Container3D();
      root.addChild(node);
      new ModelKit(node).scenery(models);
      return { node, box };
    });
    kit.add(fountain, { x: maze.fountain.x, z: maze.fountain.y });
    root.addChild(this.extras);
    const more = new ModelKit(this.extras);
    more.scenery(flowers(maze));

    // the giant camera in the players' hands
    const cb = new Geo();
    cb.box(-0.36, -0.22, -0.18, 0.36, 0.22, 0.18, rgbOf(0x2b2b30), rgbOf(0x45454c));
    cb.box(0.12, 0.22, -0.1, 0.32, 0.34, 0.08, rgbOf(0xe8e8f0)); // the flash
    cb.box(-0.3, 0.22, -0.08, -0.12, 0.29, 0.06, rgbOf(0xd02a2a)); // the shutter button
    cb.box(-0.16, -0.16, 0.18, 0.16, 0.16, 0.4, rgbOf(0x18181c)); // the lens
    cb.box(-0.12, -0.12, 0.4, 0.12, 0.12, 0.42, rgbOf(0x3a78c0));
    this.camGeo = cb.build();
  }

  /** A slow device leaves the flowers out. */
  setLean(lean: boolean) {
    this.extras.visible = !lean;
  }

  /** A camera behind a player that stays under the top of the hedges: no peeking over them. */
  chaseCam(): ChaseCam {
    return new ChaseCam({
      ground: () => 0,
      head: 1.12,
      back: 3.6,
      fovV: 58,
      blocked: (x, _y, z) =>
        this.maze.hedges.some(
          (b) => x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.y0 - 0.25 && z < b.y1 + 0.25,
        ),
    });
  }

  /** A player (the avatar is painted when its pictures have arrived). */
  addPlayer(pid: string, look: AvatarLook) {
    if (this.bodies.has(pid)) return;
    const fig = new Billboard(look, AVATAR_H);
    const cam = new Mesh3D({ geometry: this.camGeo, material: this.camMat });
    cam.position.set(0, 1.0, 0.42);
    fig.gear.addChild(cam);
    this.view.root.addChild(fig.node);
    this.bodies.set(pid, { fig, dt: 0 });
  }

  /** the camera of `sees()`: where it is, where it looks, how far to the side it sees */
  private eye = { m: new Matrix4(), x: 0, z: 0, yaw: 0, half: 0 };

  /** Call it when the camera of a view has its place: `sees()` answers for this camera. */
  look() {
    const { camera: cam, width, height } = this.view;
    const e = this.eye;
    const m = cam.getGlobalTransform(e.m).elements;
    [e.x, e.z] = [m[12], m[14]];
    // a camera looks along its −z
    e.yaw = Math.atan2(-m[10], -m[8]);
    // a little more than the picture: a name reaches further than its player
    e.half = Math.atan((Math.tan((cam.fov * D2R) / 2) * width) / height) + 0.15;
    this.env.follow(cam);
    for (const { node, box: b } of this.standing)
      node.visible = !(
        e.x > b.x0 - 0.4 &&
        e.x < b.x1 + 0.4 &&
        e.z > b.y0 - 0.4 &&
        e.z < b.y1 + 0.4
      );
  }

  /** Does the camera see somebody at (x, y) – in its picture, no hedge in between? */
  sees(x: number, y: number): boolean {
    const e = this.eye;
    const d = Math.hypot(x - e.x, y - e.z);
    if (d < 2.5) return true;
    const off = Math.atan2(y - e.z, x - e.x) - e.yaw;
    if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > e.half) return false;
    // (either shoulder: half a figure looks around the corner of a hedge)
    const [sx, sy] = [(-(y - e.z) / d) * 0.5, ((x - e.x) / d) * 0.5];
    return [-1, 0, 1].some((k) =>
      lineOfSight(this.maze, { x: e.x, y: e.z }, { x: x + sx * k, y: y + sy * k }),
    );
  }

  /** Time passes for a player's walk: once per frame, however many views show them (or none). */
  walk(pid: string, dt: number) {
    const b = this.bodies.get(pid);
    if (b) b.dt += dt;
  }

  /** Places a player for the camera of `look()`; null: not in this view. */
  setPlayer(pid: string, l: Look | null) {
    const b = this.bodies.get(pid);
    if (!b) return;
    if (!l) return b.fig.set(null);
    const walked = b.dt;
    b.dt = 0;
    // safe for a moment: blinking
    const blink = l.safe && !l.dazzled && Math.floor(this.clock * 7) % 2 === 0;
    b.fig.set({
      x: l.x,
      y: 0.04,
      z: l.y,
      yaw: l.yaw,
      eye: { x: this.eye.x, z: this.eye.z },
      moving: l.moving,
      dt: walked,
      pace: l.fast ? 16 : 11,
      alpha: blink ? 0.35 : 1,
      tint: l.dazzled ? 0xffffaa : 0xffffff,
    });
  }

  /** Somebody's flash: a white glow at their camera. */
  flash(x: number, y: number) {
    this.fx.bursts.add(x, 1.1, y, 1.6, 0.3, [0xffffff, 0xfff8e0]);
  }

  /** Somebody was photographed: stars over their head. */
  stars(x: number, y: number) {
    this.fx.stars(x, 1.8, y, 10);
  }

  /**
   * Draws everything once that turns up during a round, before it begins (`render` draws the view;
   * nobody gets to see it): the graphics chip has to build a shader for each kind of thing, and on a
   * weak device the picture stops for a moment while it does.
   */
  warm(render: () => void) {
    const { x, y } = this.maze.spawns[0];
    this.firstPerson(x, y, 0, 50);
    this.look();
    this.flash(x + 2, y);
    this.stars(x + 2, y);
    const [first] = this.bodies.keys();
    // (a blinking player is see-through: another shader)
    for (const safe of [false, true]) {
      if (first) this.setPlayer(first, { x: x + 2, y, yaw: 180, moving: false, safe });
      render();
    }
    this.fx.update(5);
    if (first) this.setPlayer(first, null);
    // until the first tick: the maze from above
    firstPerson(this.view.camera, this.maze.w / 2, 24, this.maze.h + 14, -90, -48, 50);
  }

  update(dt: number) {
    this.clock += dt;
    this.kit.update(dt);
    this.fx.update(dt);
  }

  /** The camera right where the player's camera is. */
  firstPerson(x: number, y: number, yaw: number, fovV: number) {
    firstPerson(this.view.camera, x, EYE, y, yaw, 0, fovV);
  }
}
