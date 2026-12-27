/**
 * Vollgas – the 3D scene, shared by the phones (chase camera behind the own kart) and the TV (a
 * split screen: a chase camera behind every player, `views`): the static world (world.ts) under a
 * sky, what stands and moves around the track (shared/games/kart/decor.ts), item boxes, rockets,
 * oil, skid marks (skid.ts) and the karts (model.ts) with their drivers: the players' pixel avatars,
 * who sit at the wheel, turn round to the camera for an emote, and show how their race went once
 * they are home.
 *
 * The world and the karts share one material with cheap light (lowpoly.ts); the world is a few meshes,
 * of which only those in the picture are drawn. A frame uploads and draws only what there is: no
 * empty particle systems, no karts behind the camera.
 */
import {
  BurstParticles,
  Billboard,
  Container3D,
  Effects,
  FlatMaterial,
  Geo,
  Mesh3D,
  ModelKit,
  MOODS,
  MultiView,
  rotate,
  Sky3D,
  SphereGeometry,
  Stage3D,
  pixelDot,
  rgbOf,
  shakeCamera,
  softDot,
  type Geometry3D,
  type ShaderBit,
  type StageOptions,
} from '/js/common/3d/index.js';
import type { Look } from '/js/common/pixel.js';
import { landOf, type LandLive } from './lands/index.js';
import { HeadEmotes } from '/js/common/head-emotes.js';
import { Shake } from '/js/common/shake.js';
import {
  barrelGeometry,
  bazookaGeometry,
  brakeGeometry,
  crateGeometry,
  FRONT_AXLE,
  KartModel,
  PIPES,
  rocketGeometry,
  wheelGeometry,
} from './model.js';
import { JetModel, jetShapes, type JetShapes } from './jet.js';
import { OrbitalView, skeletonGeometry } from './orbital.js';
import { SkidMarks, type Skid } from './skid.js';
import { faceted, LowPolyMaterial } from './lowpoly.js';
import { CHEVRONS, padShapes, worldGeometry } from './world.js';
import { decorOf } from '/shared/games/kart/decor.js';
import type { Mover } from '/shared/games/kart/planner.js';
import type { Mesh } from '/shared/models/mesh.js';
import { DS, newFrame, type Track } from '/shared/games/kart/track.js';
import { newPose, poseOf, type Kart } from '/shared/games/kart/physics.js';
import { BAZOOKA_S } from '/shared/games/kart/bazooka.js';
import { burnoutAt } from '/shared/games/kart/burnout.js';
import { orbitalAt } from '/shared/games/kart/orbital.js';
import { JET_FIRE, JET_S, jetAt, type Jet } from '/shared/games/kart/jet.js';
import {
  FINISH_EMOJI,
  hazardAt,
  ROCKET_LOAD_MS,
  SHOCK_R,
  type FinishMood,
  type Hazard,
  type RaceTeam,
} from '/shared/games/kart.js';
import { turnAt } from '/shared/avatar/rig.js';
import type { Emote } from '/shared/protocol.js';

export interface Driver3D {
  pid: string;
  name: string;
  /** the kart's body and the name tag (in a team race: the team's) */
  color: number;
  /** in a team race: the driver's own colour, on nose, seat and wing */
  accent?: number;
  look: Look;
}

const MT_COLORS = [0xf4f0ff, 0x4a8cff, 0xff9a3c, 0xb36bff];
/** a trick: once around in this time (s) */
const TRICK_S = 0.55;
/** sparks, smoke and dust only for karts this close to the camera (m) */
const DUST_DIST = 45;
/** how much deeper a driver sits when seen from the front (m) */
const FRONT_DEEP = 0.2;
/** the flight over the track: how high, how far behind the place it shows and ahead of it (m) … */
const FLY_HIGH = 46;
const FLY_BACK = 45;
const FLY_AHEAD = 35;
/** … over how much of the road it is smoothed (m), and from when on it goes down to the grid (0 … 1) */
const FLY_SMOOTH = 80;
const FLY_DOWN = 0.82;
const smooth = (x: number) => {
  const q = Math.max(0, Math.min(1, x));
  return q * q * (3 - 2 * q);
};
/** an emote: the driver looks round for this long (s) */
const LOOK_S = 2;
/** … and shows over the driver up to this far away (m) */
const EMOTE_DIST = 60;
/** home: the driver has turned round after this long (s), and the emoji comes again this often */
const MOOD_TURN_S = 0.4;
const MOOD_EVERY_S = 3.4;
/** the name over a kart shows up to this far away (m) */
const NAME_DIST = 70;
/** the haze: from here on (m), and nothing is seen behind it */
const FOG = { near: 70, far: 210 };
/** a rocket needs this long (s) from the muzzle to its way along the road */
const MUZZLE_S = 0.3;
/** a puff of rocket smoke every … m */
const SMOKE_STEP = 0.7;
/** a kart this far behind the camera (m) is not in the picture: only its state goes on */
const BEHIND = 3;
/** item boxes turn up to this far away (m): beyond it nobody sees it */
const BOX_TURN_DIST = 110;
/** what may only show later in a race is in the picture for this long at the start, a dot in size (s) */
const WARM_S = 0.3;
/** a kart's hop on the road, not in step with the others' */
const BUMP_PHASE = 2.4;

/** The arrows of the boost pads: `light` runs along them (1: once through a pad), orange → yellow → white. */
const runningLight: ShaderBit = {
  name: 'kartRunningLight',
  bindings: { material: { light: 'f32' } },
  attributes: { aColor: 'float32x4' },
  interStage: { vGlow: 'vec3<f32>' },
  gl: {
    vertex: {
      end: `{
        // 1 where the light is, fading behind it
        float x = max(0.0, 1.0 - fract(material.light - aColor.r) * 1.5);
        vGlow = vec3(1.0, 0.44 + 0.56 * min(1.0, x * 1.4), 0.88 * max(0.0, x * 2.0 - 1.0));
      }`,
    },
    fragment: { material: 'albedo = decodeColor(vGlow);' },
  },
  gpu: {
    vertex: {
      end: `{
        let x = max(0.0, 1.0 - fract(material.light - input.aColor.r) * 1.5);
        output.vGlow = vec3<f32>(1.0, 0.44 + 0.56 * min(1.0, x * 1.4), 0.88 * max(0.0, x * 2.0 - 1.0));
      }`,
    },
    fragment: { material: 'albedo = decodeColor(input.vGlow);' },
  },
};
/** the afterburner: a cloud every … m, and that far behind the kart (m) */
const JET_SMOKE = 1.2;
const JET_TAIL = 6;
/** its camera: this far behind the kart and over the road (m) – three times the usual */
const JET_BACK = 21;
const JET_HIGH = 7.5;
/** … but it ducks under the gate over the start line: this much, from this far away on (m) */
const JET_DUCK = 3.7;
const JET_DUCK_FROM = 34;

interface KartNode {
  /** counts the karts */
  i: number;
  node: Container3D;
  model: KartModel;
  flames: Mesh3D[];
  sparks: Mesh3D[];
  sparkMat: FlatMaterial;
  shield: Mesh3D;
  shieldMat: FlatMaterial;
  /** the shockwave around the kart, and seconds since it started */
  wave: Mesh3D;
  waveMat: FlatMaterial;
  waveT: number;
  driver: Billboard;
  /** what an orbital strike leaves of the driver */
  bones: Mesh3D;
  zapped: boolean;
  /** the trick: seconds since the button */
  trickT: number;
  /** a drift looks a bit more sideways than it is (rad, + = left) */
  yaw: number;
  /** how high it revs on the grid, smoothed (0 … 1) */
  rev: number;
  /** parts of a particle left over from the last frame */
  dust: number;
  wasAir: boolean;
  /** the bazooka: seconds since the button (past BAZOOKA_S: folded away) */
  bazT: number;
  /** the afterburner (made when it is first used), and the metres since its last cloud (−1: not lit) */
  jet: JetModel | null;
  jetWay: number;
  /** the muzzle and the driver's head in the world */
  muzzle: P3;
  head: P3;
  /** metres from the camera */
  dist: number;
  /** the emote the driver acts out, and for how long already (s) */
  emote: Emote | null;
  emoteT: number;
  /**
   * home: how the race went, for how long already (s), where the emoji goes (a layer of the page)
   * and when it comes next (scene time, s)
   */
  mood: FinishMood | null;
  moodT: number;
  moodLayer: HTMLElement | null;
  moodNext: number;
  /** in the pictures right now (false: fallen, blinking, or behind every camera) */
  shown: boolean;
  /** the afterburner is on: never out of the picture */
  jetOn: boolean;
  /** the driver in the seat: where, how they lean and look (see `face`) */
  seat: Seat;
  /** split screen: the head in the driver's own picture (% of it; null: not in it) */
  headAt: [number, number] | null;
}

interface Seat {
  x: number;
  y: number;
  z: number;
  fwd: P3;
  up: P3;
  lean: number;
  look: number;
  act: Emote['emotion'] | null;
}

/** something of the decor that goes round in a circle */
interface Orbit {
  node: Container3D;
  m: Mover;
  /** where on its circle (rad) */
  a: number;
}

/** a camera: l its left; e, f: from where and which way the picture is taken */
const newCam = () => ({
  x: 0,
  y: 0,
  z: 0,
  ux: 0,
  uy: 1,
  uz: 0,
  lx: 1,
  ly: 0,
  lz: 0,
  slip: 0,
  ex: 0,
  ey: 0,
  ez: 0,
  fx: 0,
  fy: 0,
  fz: 1,
  fov: 0,
  init: false,
  /** it looks back */
  rear: false,
});
type Cam = ReturnType<typeof newCam>;

/** The models of the kit in the look of this scene: one material for what is lit and what glows. */
class LowPolyKit extends ModelKit {
  constructor(parent: Container3D, mat: LowPolyMaterial) {
    super(parent);
    this.solid = this.glow = mat;
  }

  override geometry(m: Mesh): Geometry3D | null {
    return m.idx.length ? faceted([{ mesh: m }])[0] : null;
  }

  override glowGeometry(m: Mesh): Geometry3D | null {
    return m.idx.length ? faceted([{ mesh: m, glow: true }])[0] : null;
  }
}

interface P3 {
  x: number;
  y: number;
  z: number;
}

interface HazardNode {
  node: Container3D;
  h: Hazard;
  /** rocket: where it was, and the metres since the last puff of smoke */
  at: P3 | null;
  way: number;
  flame?: Mesh3D;
  puddle?: Mesh3D;
  barrel?: Mesh3D;
}

const hex = (c: string | undefined) => parseInt((c || '#ff4f9a').slice(1, 7), 16);

/** The drivers of a race; in a team race their karts have the team's colour, with their own on it. */
export function driversOf(
  order: string[],
  teams: RaceTeam[],
  player: (pid: string) => Look & { name: string; color: string },
): Driver3D[] {
  return order.map((pid) => {
    const p = player(pid);
    const team = teams.find((tm) => tm.members.includes(pid));
    return {
      pid,
      name: p.name,
      look: p,
      color: hex(team?.color ?? p.color),
      ...(team ? { accent: hex(p.color) } : {}),
    };
  });
}

/** Where a kart is heard from the camera: metres, and −1 left … 1 right. */
export interface Heard {
  dist: number;
  pan: number;
}

/** a rainbow colour (h 0 … 1) */
function hue(h: number): number {
  const c = (o: number) =>
    Math.round(255 * Math.max(0, Math.min(1, Math.abs(((((h + o) % 1) + 1) % 1) * 6 - 3) - 1)));
  return (c(0) << 16) | (c(2 / 3) << 8) | c(1 / 3);
}

/** A rotation (basis: x = left, y = up, z = forward) as a quaternion. */
function quatOf(
  lx: number,
  ly: number,
  lz: number,
  ux: number,
  uy: number,
  uz: number,
  fx: number,
  fy: number,
  fz: number,
): [number, number, number, number] {
  const m00 = lx,
    m01 = ux,
    m02 = fx,
    m10 = ly,
    m11 = uy,
    m12 = fy,
    m20 = lz,
    m21 = uz,
    m22 = fz;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

const SPARK = { baseColor: 0xffffff, fog: false };
/** the shockwave: how long it runs (s), its colour */
const WAVE_S = 0.6;
const WAVE = { baseColor: 0x9af4ff, alphaMode: 'blend', alpha: 0.95, fog: false } as const;
const SHIELD = { baseColor: 0x3ee0d0, alphaMode: 'blend', alpha: 0.3, fog: false } as const;

/** Is a place more than BEHIND metres behind a camera? */
const behind = (c: Cam, x: number, y: number, z: number) =>
  (x - c.ex) * c.fx + (y - c.ey) * c.fy + (z - c.ez) * c.fz < -BEHIND;

/** a new colour goes to the graphics chip, the same one need not */
function paint(m: FlatMaterial, color: number) {
  if (m.baseColor !== color) m.baseColor = color;
}

/** The shockwave: a low wall around the kart, radius 1, thinner towards the top. */
function waveGeometry(): Geometry3D {
  const g = new Geo();
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const v = g.vert(x, 0, z, [x, 0, z], [1, 1, 1]);
    g.vert(x * 0.94, 1, z * 0.94, [x, 0, z], [1, 1, 1]);
    g.col[(v + 1) * 4 + 3] = 0;
    if (i) g.idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
  }
  return g.build();
}

/** The oil: a dark puddle with a shimmering rim, so it stands out on dark asphalt. */
function oilGeometry(): Geometry3D {
  const g = new Geo();
  const blob = (r: number, h: number, c: number, x = 0, z = 0) =>
    g.poly(
      Array.from({ length: 11 }, (_, i) => {
        const a = (-i / 11) * Math.PI * 2;
        const q = r * (1 + Math.sin(i * 2.7) * 0.16);
        return [x + Math.cos(a) * q, h, z + Math.sin(a) * q];
      }),
      rgbOf(c),
    );
  blob(1.85, 0, 0x8a5cff);
  blob(1.7, 0.012, 0x2a8ad8);
  blob(1.58, 0.024, 0x120a1a);
  blob(0.5, 0.036, 0x4a3a8a, 0.5, 0.45);
  blob(0.32, 0.048, 0x3ee0d0, 0.55, 0.5);
  blob(0.26, 0.036, 0xb0508a, -0.7, -0.35);
  return g.build();
}

export interface SceneOptions {
  /** where the canvas goes (not with `views`: mount `scene.multi`) */
  parent?: HTMLElement;
  track: Track;
  drivers: Driver3D[];
  /** the phone's own kart (no name tag, never hidden) */
  me?: string;
  /** item boxes on the track */
  items?: boolean;
  scale?: number | 'auto';
  /**
   * The TV's split screen: a picture from behind each of these drivers, all on one canvas (the
   * kit's MultiView: `scene.multi`); draw them with `look`.
   */
  views?: string[];
  /** … and the pixels of one of them */
  viewSize?: { width: number; height: number };
}

export class KartScene {
  stage: Stage3D;
  /** the split screen (`views`) */
  multi: MultiView | null = null;
  ready: Promise<void>;
  track: Track;
  karts = new Map<string, KartNode>();
  boxMeshes = new Map<number, Mesh3D>();
  hazNodes = new Map<number, HazardNode>();
  fx!: Effects;
  sparks!: BurstParticles;
  smoke!: BurstParticles;
  private skids!: SkidMarks;
  private orbital!: OrbitalView;
  private heads = new HeadEmotes();
  private pads: { chevrons: FlatMaterial; curtain: FlatMaterial } | null = null;
  private shake = new Shake();
  root!: Container3D;
  private geos!: Record<'rocket' | 'oil' | 'barrel' | 'flame', Geometry3D>;
  private flat!: FlatMaterial;
  mat!: LowPolyMaterial;
  private jetSmoke!: BurstParticles;
  private jetShapes!: JetShapes;
  /** made before the race, for the first kart that gets one */
  private spareJet: JetModel | null = null;
  /** the cameras: one, or one per picture of the split screen */
  cams: Cam[];
  /** … and the one whose picture is taken right now */
  cam: Cam;
  /** split screen: emotes over a head are this much smaller than on a whole screen */
  headZoom = 1;
  o: SceneOptions;
  t = 0;
  private pose = newPose();
  private boxTurn = 0;
  private warm: Container3D | null = null;
  private sky: Sky3D | null = null;
  private decor: LowPolyKit | null = null;
  private orbits: Orbit[] = [];
  /** what moves in the land (lands/) */
  private live: LandLive | null = null;
  /** moods that came before the karts were built */
  private early = new Map<string, { layer: HTMLElement; mood: FinishMood | null }>();

  constructor(o: SceneOptions) {
    this.o = o;
    this.track = o.track;
    const th = o.track.def.theme;
    const b = o.track.box;
    // the haze has the colour of the sky's horizon
    const haze = MOODS[th.mood ?? 'day'].fog.color;
    const stage: StageOptions = {
      background: haze,
      fog: { color: haze, ...FOG },
      sky: th.night ? 0xc8c2ff : 0xffffff,
      groundLight: th.night ? 0x5a4f9a : 0x6a5a7a,
      sun: {
        color: th.night ? 0xe0e4ff : 0xfff1d8,
        intensity: th.night ? 1.15 : 1.25,
        from: { x: b.x0 - 80, y: 160, z: b.z1 + 60 },
        to: { x: (b.x0 + b.x1) / 2, y: 0, z: (b.z0 + b.z1) / 2 },
      },
      fov: 62,
      near: 0.3,
      far: 260,
    };
    if (o.views) {
      this.multi = new MultiView(
        { ...stage, ...o.viewSize, back: 0x140c1c },
        o.views.length,
        'kart-tv',
      );
      this.stage = this.multi.stage;
    } else this.stage = new Stage3D({ parent: o.parent, scale: o.scale ?? 'auto', ...stage });
    this.cams = Array.from({ length: o.views?.length ?? 1 }, newCam);
    this.cam = this.cams[0];
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.build();
    });
  }

  private build() {
    const root = this.stage.view.root;
    this.root = root;
    const { sky, groundLight, sun } = this.stage.o;
    const mat = new LowPolyMaterial({
      sky: sky!,
      ground: groundLight!,
      sun: { color: 0xffffff, intensity: 1, ...sun! },
    });
    this.mat = mat;
    this.flat = new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, doubleSided: true });
    this.sky = new Sky3D(this.stage.view, this.track.def.theme.mood ?? 'day');
    const pads = padShapes(this.track);
    // what moves around the track: on a slow device only what flies, the rest stands still
    const lean = this.lean;
    for (const geometry of worldGeometry(this.track, pads.plate, lean))
      root.addChild(new Mesh3D({ geometry, material: mat }));
    this.decor = new LowPolyKit(root, mat);
    for (const m of decorOf(this.track).moving) {
      if (lean && !m.orbit) continue;
      const { node } = this.decor.add(m.model, m);
      if (m.orbit) this.orbits.push({ node, m, a: this.orbits.length * 2.1 });
    }
    this.fly(0);
    this.live =
      landOf(this.track)?.live?.({ stage: this.stage, root, mat, t: this.track, lean }) ?? null;
    this.skids = new SkidMarks(root, this.track);
    this.buildPads(root, pads);
    this.fx = new Effects(root);
    this.sparks = new BurstParticles({
      parent: root,
      texture: pixelDot(),
      capacity: 260,
      blendMode: 'add',
      color: 0xffffff,
      colorEnd: 0xffffff,
      life: [0.18, 0.42],
      size: [0.09, 0.16],
      sizeEnd: 0.02,
      gravity: 9,
      drag: 0.5,
    });
    this.smoke = new BurstParticles({
      parent: root,
      texture: softDot(),
      capacity: 260,
      blendMode: 'normal',
      life: [0.5, 1.1],
      speed: [0.1, 0.7],
      size: [0.3, 0.5],
      sizeEnd: [1, 1.6],
      alpha: 0.75,
      alphaEnd: 0,
      color: 0xfff0d8,
      colorEnd: 0x8a84a0,
      gravity: -0.5,
      drag: 1.5,
    });
    this.jetSmoke = new BurstParticles({
      parent: root,
      texture: softDot(),
      capacity: 220,
      blendMode: 'normal',
      life: [0.9, 1.7],
      speed: [0.3, 1.6],
      size: [1.1, 1.7],
      sizeEnd: [3.2, 4.6],
      alpha: 0.9,
      alphaEnd: 0,
      color: 0xffffff,
      colorEnd: 0xa8a0c0,
      gravity: -0.8,
      drag: 1.2,
    });
    const bg = crateGeometry();
    const f = newFrame();
    for (const b of this.track.boxes) {
      const m = new Mesh3D({ geometry: bg, material: mat });
      const p = this.track.toWorld(b.s, b.d, 1, f);
      m.position.set(p.x, p.y, p.z);
      root.addChild(m);
      this.boxMeshes.set(b.id, m);
    }
    const flameGeo = new Geo();
    // two cones into each other, the tip at the back
    for (const [r, l, c] of [
      [0.13, 0.75, 0xff6a1c],
      [0.08, 0.45, 0xfff3a0],
    ])
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2,
          b = ((i + 1) / 6) * Math.PI * 2;
        flameGeo.poly(
          [
            [Math.cos(a) * r, Math.sin(a) * r, 0],
            [Math.cos(b) * r, Math.sin(b) * r, 0],
            [0, 0, -l],
          ],
          rgbOf(c),
        );
      }
    const flameG = flameGeo.build();
    this.geos = {
      rocket: rocketGeometry(),
      oil: oilGeometry(),
      barrel: barrelGeometry(),
      flame: flameG,
    };
    const sparkG = new SphereGeometry({ radius: 0.075, widthSegments: 6, heightSegments: 4 });
    const shieldG = new SphereGeometry({ radius: 1.3, widthSegments: 14, heightSegments: 10 });
    const waveG = waveGeometry();
    const waveMaterial = () => new FlatMaterial({ ...WAVE, vertexColors: true, doubleSided: true });
    const bonesG = skeletonGeometry();
    const flameMat = new FlatMaterial({
      baseColor: 0xffffff,
      vertexColors: true,
      doubleSided: true,
      fog: false,
    });
    const brake = brakeGeometry();
    const lampMat = { baseColor: 0xffffff, vertexColors: true, fog: false };
    const brakes = [
      { geometry: brake.lamps, material: new FlatMaterial(lampMat) },
      {
        geometry: brake.halo,
        material: new FlatMaterial({
          ...lampMat,
          alphaMode: 'blend',
          alpha: 0.75,
          doubleSided: true,
        }),
      },
    ];
    const shapes = {
      brakes,
      wheel: wheelGeometry(),
      bazooka: bazookaGeometry(),
      rocket: this.geos.rocket,
      flash: sparkG,
    };
    // a material's shader is built when it is first drawn, which stops the picture of a weak device:
    // not in the middle of the race
    this.warm = new Container3D();
    this.warm.scale.set(0.001);
    for (const material of this.pads ? [this.pads.chevrons, this.pads.curtain] : [])
      this.warm.addChild(new Mesh3D({ geometry: bg, material }));
    this.warm.addChild(
      new Mesh3D({ geometry: flameG, material: this.flat }),
      new Mesh3D({ geometry: flameG, material: flameMat }),
      new Mesh3D({ geometry: sparkG, material: new FlatMaterial(SPARK) }),
      new Mesh3D({ geometry: shieldG, material: new FlatMaterial(SHIELD) }),
      ...brakes.map((b) => new Mesh3D(b)),
      new Mesh3D({ geometry: waveG, material: waveMaterial() }),
    );
    this.orbital = new OrbitalView();
    root.addChild(this.orbital.node);
    const warmStrike = new OrbitalView();
    warmStrike.set(orbitalAt(5.5));
    this.warm.addChild(warmStrike.node);
    this.jetShapes = jetShapes(mat);
    this.spareJet = new JetModel(this.jetShapes);
    this.spareJet.set(jetAt(JET_FIRE + 0.2), 0);
    this.warm.addChild(this.spareJet.node);
    root.addChild(this.warm);
    for (const d of this.o.drivers) {
      const node = new Container3D();
      const model = new KartModel(d, mat, shapes);
      const flames = PIPES.map((p) => {
        const m = new Mesh3D({ geometry: flameG, material: flameMat });
        m.position.set(p.x, p.y, p.z);
        m.visible = false;
        model.body.addChild(m);
        return m;
      });
      const sparkMat = new FlatMaterial(SPARK);
      const sparks = [-0.6, 0.6].map((x) => {
        const s = new Mesh3D({ geometry: sparkG, material: sparkMat });
        s.position.set(x, 0.1, -0.85);
        s.visible = false;
        return s;
      });
      const shieldMat = new FlatMaterial(SHIELD);
      const shield = new Mesh3D({ geometry: shieldG, material: shieldMat });
      shield.position.set(0, 0.5, 0);
      shield.visible = false;
      const waveMat = waveMaterial();
      const wave = new Mesh3D({ geometry: waveG, material: waveMat });
      wave.visible = false;
      const bones = new Mesh3D({ geometry: bonesG, material: mat });
      bones.position.set(0, 0.42, -0.16);
      bones.scale.set(1.15);
      bones.visible = false;
      node.addChild(model.node, ...sparks, shield, wave, bones);
      root.addChild(node);
      const driver = new Billboard(d.look, 0.95);
      root.addChild(driver.node);
      this.karts.set(d.pid, {
        i: this.karts.size,
        node,
        model,
        flames,
        sparks,
        sparkMat,
        shield,
        shieldMat,
        wave,
        waveMat,
        waveT: WAVE_S,
        driver,
        bones,
        zapped: false,
        trickT: 0,
        yaw: 0,
        rev: 0,
        dust: 0,
        wasAir: false,
        bazT: BAZOOKA_S,
        jet: null,
        jetWay: -1,
        muzzle: { x: 0, y: 0, z: 0 },
        head: { x: 0, y: 0, z: 0 },
        dist: 0,
        emote: null,
        emoteT: 0,
        mood: null,
        moodT: 0,
        moodLayer: null,
        moodNext: 0,
        shown: false,
        jetOn: false,
        seat: {
          x: 0,
          y: 0,
          z: 0,
          fwd: { x: 0, y: 0, z: 1 },
          up: { x: 0, y: 1, z: 0 },
          lean: 0,
          look: 0,
          act: null,
        },
        headAt: null,
      });
      if (d.pid !== this.o.me)
        this.stage.tags.add(d.pid, d.name, { color: d.color, ...(this.multi ? { size: 14 } : {}) });
    }
    for (const [pid, m] of this.early) this.mood(m.layer, pid, m.mood);
    this.early.clear();
  }

  private buildPads(root: Container3D, g: ReturnType<typeof padShapes>) {
    if (!this.track.pads.length) return;
    const chevrons = new FlatMaterial({ doubleSided: true, fog: false, extraBits: [runningLight] });
    root.addChild(new Mesh3D({ geometry: g.chevrons.build(), material: chevrons }));
    const curtain = new FlatMaterial({
      baseColor: 0xffc040,
      alphaMode: 'blend',
      alpha: 0.3,
      doubleSided: true,
      fog: false,
    });
    root.addChild(new Mesh3D({ geometry: g.curtain.build(), material: curtain }));
    this.pads = { chevrons, curtain };
  }

  /** A slow device: leave out what nobody misses. */
  private get lean(): boolean {
    return !!(this.multi?.quality ?? this.stage.quality)?.lean;
  }

  /** What goes round in circles over the track (an airship, gulls, a dragon), nose first. */
  private fly(dt: number) {
    for (const o of this.orbits) {
      const { r, speed } = o.m.orbit!;
      o.a += speed * dt;
      const [c, s] = [Math.cos(o.a), Math.sin(o.a)];
      o.node.position.set(o.m.x + c * r, o.m.y ?? 0, o.m.z + s * r);
      const way = Math.sign(speed) || 1;
      rotate(o.node, 0, Math.atan2(-s * way, c * way), 0);
    }
  }

  /** Is this place in the picture of a camera (not behind all of them)? */
  private ahead(x: number, y: number, z: number): boolean {
    return this.cams.some((c) => !c.init || !behind(c, x, y, z));
  }

  /** Metres from here to the nearest camera. */
  private near(x: number, y: number, z: number): number {
    let q = Infinity;
    for (const c of this.cams) q = Math.min(q, (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2);
    return Math.sqrt(q);
  }

  /** The light runs along the arrows, the curtain breathes. */
  private glowPads() {
    if (!this.pads) return;
    this.pads.chevrons.data.light = (this.t * 9) / CHEVRONS;
    this.pads.curtain.alpha = 0.26 + 0.14 * Math.sin(this.t * 7);
  }

  /** Puts a kart where the physics says (null: hidden). `eye` for the driver sprite. */
  setKart(pid: string, k: Kart | null, dt: number) {
    const n = this.karts.get(pid);
    if (!n) return;
    const hidden =
      !k || (k.fallT > 0 && !k.zap) || (k.ghostT > 0 && Math.floor(this.t * 12) % 2 === 0);
    // from one moment to the next there are only bones left (and a cloud)
    const zapped = !!k && k.zap;
    n.bones.visible = zapped;
    if (!k || hidden) {
      n.zapped = false;
      n.node.visible = n.shown = false;
      this.tracks(n, k ?? null, 0);
      n.driver.set(null);
      this.stage.tags.place(pid, null);
      return;
    }
    const p = poseOf(this.track, k, this.pose);
    // visual extras: hop, spin
    const hop = k.hop;
    let fx = p.fx,
      fy = p.fy,
      fz = p.fz;
    const ux = p.ux,
      uy = p.uy,
      uz = p.uz;
    n.model.sport(k.fast);
    n.trickT = k.trick ? n.trickT + dt : 0;
    const trick = Math.min(1, n.trickT / TRICK_S);
    n.yaw += (k.drift * 0.16 - n.yaw) * Math.min(1, dt * 9);
    // on the grid: the brakes hold the front, the rear wheels spin already
    n.rev += (k.rev - n.rev) * Math.min(1, dt * 8);
    if (n.rev < 0.01) n.rev = 0;
    const burn = burnoutAt(n.rev, this.t, n.i * BUMP_PHASE);
    const around =
      k.spinT > 0 ? k.spinA : n.yaw + burn.yaw + trick * trick * (3 - 2 * trick) * Math.PI * 2;
    if (around) {
      // turn the forward vector around up
      const c = Math.cos(around),
        s = Math.sin(around);
      const lx = uy * fz - uz * fy,
        ly = uz * fx - ux * fz,
        lz = ux * fy - uy * fx;
      fx = fx * c + lx * s;
      fy = fy * c + ly * s;
      fz = fz * c + lz * s;
    }
    const lx = uy * fz - uz * fy,
      ly = uz * fx - ux * fz,
      lz = ux * fy - uy * fx;
    // (the tail sways, the front axle stays where it is)
    const held = FRONT_AXLE * n.rev;
    const x = p.x + ux * hop + (p.fx - fx) * held,
      y = p.y + uy * hop + (p.fy - fy) * held,
      z = p.z + uz * hop + (p.fz - fz) * held;
    // (one with the afterburner has a tail of fire and smoke in front of it, seen from there)
    n.jetOn = k.jetT > 0;
    if (!n.jetOn && !this.ahead(x, y, z)) {
      n.node.visible = n.shown = false;
      n.driver.set(null);
      this.stage.tags.place(pid, null);
      n.wasAir = k.air;
      n.bazT += dt;
      if (n.emote && (n.emoteT += dt) > LOOK_S) n.emote = null;
      this.tracks(n, k, around);
      return;
    }
    n.node.visible = n.shown = true;
    n.node.position.set(x, y, z);
    const q = quatOf(lx, ly, lz, ux, uy, uz, fx, fy, fz);
    n.node.quaternion.set(q[0], q[1], q[2], q[3]);
    const beta = k.air ? 0 : Math.atan2(k.vy, Math.max(3, k.vx));
    const boost = (k.boostT > 0 || k.rainbowT > 0) && k.jetT <= 0;
    const jet = k.jetT > 0 ? jetAt(JET_S - k.jetT) : null;
    /** the big engine pushes the nose up */
    const pitch = jet ? 0.07 * jet.burn - 0.05 * Math.min(1, jet.drum) * (1 - jet.burn) : 0;
    n.model.update(dt, {
      v: k.air ? Math.hypot(k.v[0], k.v[2]) : k.vx,
      steer: Math.max(-0.5, Math.min(0.5, k.drift ? beta * 1.2 : k.r * 0.45)),
      // out of the curve; in a drift the body hangs into it
      lean: jet
        ? Math.max(-0.3, Math.min(0.3, k.r * 0.1))
        : k.air
          ? 0
          : k.drift
            ? -k.drift * 0.1
            : Math.max(-0.09, Math.min(0.09, k.r * 0.09)) + burn.lean,
      pitch: jet ? pitch : k.trick ? 0.25 : boost ? 0.09 : 0,
      bump: jet?.burn
        ? Math.random() * 0.05
        : k.air
          ? 0
          : Math.sin(this.t * 47 + n.i * BUMP_PHASE) * (k.offroad ? 0.025 : 0.005),
      spin: burn.spin,
    });
    n.model.brake(k.brake || k.rev > 0);
    if (zapped && !n.zapped && this.near(x, y, z) < DUST_DIST)
      this.smoke.spawn(30, { position: { x, y: y + 0.7, z } });
    n.zapped = zapped;
    for (const m of n.flames) {
      m.visible = boost;
      if (boost) m.scale.set(1.1, 1.1, 0.8 + Math.random() * 0.7);
    }
    n.model.gear(jet?.gear ?? 0);
    this.jet(n, k, jet, pitch, dt);
    const sp = k.drift !== 0 && k.driftLvl > 0;
    for (const s of n.sparks) {
      s.visible = sp;
      if (sp) s.scale.set(0.6 + Math.random() * 0.7 + k.driftLvl * 0.3);
    }
    if (sp) paint(n.sparkMat, MT_COLORS[k.driftLvl]);
    n.shield.visible = k.shieldT > 0 || k.rainbowT > 0;
    if (n.shield.visible) {
      paint(n.shieldMat, k.rainbowT > 0 ? hue(this.t * 1.6) : 0x3ee0d0);
      const alpha = k.rainbowT > 0 ? 0.42 : 0.3;
      if (n.shieldMat.alpha !== alpha) n.shieldMat.alpha = alpha;
    }
    this.spread(n, dt);
    if (this.near(x, y, z) < DUST_DIST)
      this.dust(n, k, dt, { x, y, z }, [lx, ly, lz], [fx, fy, fz], [ux, uy, uz]);
    n.wasAir = k.air;
    this.tracks(n, k, around);
    // the bazooka: fires with a cloud
    const loading = n.bazT < ROCKET_LOAD_MS / 1000;
    n.bazT += dt;
    n.model.bazooka(n.bazT);
    // (the kart's left is +x of the model: the tube is on its right)
    n.muzzle.x = x + ux * 0.94 - lx * 0.42 + fx * 0.5;
    n.muzzle.y = y + uy * 0.94 - ly * 0.42 + fy * 0.5;
    n.muzzle.z = z + uz * 0.94 - lz * 0.42 + fz * 0.5;
    if (loading && n.bazT >= ROCKET_LOAD_MS / 1000) {
      this.smoke.spawn(14, { position: n.muzzle });
    }
    // the driver sits in the seat and tilts with it (upside down in a loop); for an emote they turn
    // round and rise a little – and stay turned round once they are home
    if (n.emote && (n.emoteT += dt) > LOOK_S) n.emote = null;
    if (n.mood) n.moodT += dt;
    const emoting = n.emote ? turnAt(n.emoteT, LOOK_S) : 0;
    const look = Math.max(emoting, n.mood ? Math.min(1, n.moodT / MOOD_TURN_S) : 0);
    const high = 0.32 + look * 0.16;
    const seat = n.seat;
    seat.x = x + ux * high - fx * 0.2;
    seat.y = y + uy * high - fy * 0.2;
    seat.z = z + uz * high - fz * 0.2;
    seat.fwd.x = fx;
    seat.fwd.y = fy;
    seat.fwd.z = fz;
    seat.up.x = ux;
    seat.up.y = uy;
    seat.up.z = uz;
    seat.lean = Math.max(-1, Math.min(1, k.drift ? beta * 2 : k.r * 1.1));
    seat.look = look;
    seat.act = look > 0.45 ? (emoting > 0.45 ? n.emote!.emotion : n.mood) : null;
    // (on a split screen every picture shows them from its own side: see `look`)
    if (!this.multi) n.dist = this.face(pid, n, pid === this.o.me);
  }

  /**
   * The driver and the name of a kart as the camera of this picture sees them (`own`: its own
   * kart, without a name); returns the metres between them.
   */
  private face(pid: string, n: KartNode, own: boolean): number {
    const s = n.seat;
    const cam = this.stage.view.camera.position;
    if (n.zapped) n.driver.set(null);
    else {
      // the driver is a flat picture: seen from the front they sit deeper, legs behind the nose
      const ex = cam.x - s.x,
        ey = cam.y - s.y,
        ez = cam.z - s.z;
      const front = (ex * s.fwd.x + ey * s.fwd.y + ez * s.fwd.z) / (Math.hypot(ex, ey, ez) || 1);
      const deep = FRONT_DEEP * Math.min(1, Math.max(0, front) * 1.5);
      n.driver.set({
        x: s.x - s.up.x * deep,
        y: s.y - s.up.y * deep,
        z: s.z - s.up.z * deep,
        yaw: { fwd: s.fwd, up: s.up },
        eye: cam,
        clip: 'sit',
        clipT: s.lean,
        look: s.look,
        emote: s.act,
      });
    }
    const { x, y, z } = n.node.position;
    const { x: ux, y: uy, z: uz } = s.up;
    const dist = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
    if (own || !this.multi) {
      const above = own ? 1.5 : 2;
      n.head.x = x + ux * above;
      n.head.y = y + uy * above;
      n.head.z = z + uz * above;
    }
    this.stage.tags.place(
      pid,
      !own && dist < NAME_DIST ? { x: x + ux * 1.6, y: y + uy * 1.6, z: z + uz * 1.6 } : null,
      dist,
    );
    return dist;
  }

  /** The afterburner on a kart: its parts, its fire and its trail of smoke. */
  private jet(n: KartNode, k: Kart, j: Jet | null, pitch: number, dt: number) {
    if (!j) {
      if (n.jet) n.jet.node.visible = n.jet.wings.visible = false;
      return;
    }
    if (!n.jet) {
      n.jet = this.spareJet ?? new JetModel(this.jetShapes);
      this.spareJet = null;
      n.model.body.addChild(n.jet.node, n.jet.wings);
    }
    n.jet.set(j, pitch);
    if (j.burn < 0.1) {
      n.jetWay = -1;
      return;
    }
    const f = newFrame();
    // (it sinks at once: the camera flies above it)
    const cloud = (back: number) => {
      const s = this.track.wrap(k.s - back);
      const p = this.track.toWorld(
        s,
        k.d + (Math.random() - 0.5) * 1.6,
        k.hop * 0.3 + 0.9 + Math.random(),
        f,
      );
      this.jetSmoke.spawn(1, { position: p });
    };
    // it fires: a wall of smoke behind it
    if (n.jetWay < 0) {
      n.jetWay = 0;
      for (let i = 0; i < 24; i++) cloud(1 + Math.random() * 6);
    }
    for (n.jetWay += k.vx * dt; n.jetWay > JET_SMOKE; n.jetWay -= JET_SMOKE)
      cloud(JET_TAIL + n.jetWay);
    const back = [f.tx, f.ty, f.tz];
    const at = n.node.position;
    for (let i = 0; i < 2; i++) {
      const spray = (a: number) => back[a] * k.vx * 0.55 + (Math.random() - 0.5) * 9;
      this.sparks.spawn(1, {
        position: { x: at.x - back[0] * 4, y: at.y - back[1] * 4 + 1.3, z: at.z - back[2] * 4 },
        velocity: { x: spray(0), y: spray(1) + 2, z: spray(2) },
        color: 0xffd23f,
        colorEnd: 0xff4057,
      });
    }
  }

  /** Item boxes: id → server ms when back; `now` the same clock. */
  setBoxes(boxes: Record<number, number>, now: number, dt: number) {
    this.boxTurn += dt * 1.6;
    for (const [id, m] of this.boxMeshes) {
      m.visible = this.o.items !== false && (boxes[id] ?? -Infinity) <= now;
      if (!m.visible) continue;
      const { x, y, z } = m.position;
      if (this.near(x, y, z) > BOX_TURN_DIST) continue;
      m.rotation.set(Math.sin(this.t * 1.3 + id) * 0.3, this.boxTurn, 0);
    }
  }

  /** What the rear wheels leave on the ground (null: the kart isn't there). */
  private tracks(n: KartNode, k: Kart | null, yaw: number) {
    let mark: Skid | null = null;
    if (k && !k.air && k.fallT <= 0 && k.hop <= 0) {
      const slides = !!k.drift || k.spinT > 0 || k.tumbleT > 0 || (k.boostT > 0 && k.vx < 14);
      if (k.rainbowT > 0) mark = { color: hue(this.t * 1.6), alpha: 0.75, half: 0.2 };
      else if (k.offroad && k.vx > 3)
        mark = { color: 0x3a2412, alpha: slides ? 0.6 : 0.35, half: 0.13 };
      else if (slides && Math.abs(k.vx) + Math.abs(k.vy) > 3)
        mark = { color: 0x08040c, alpha: 0.6, half: 0.13 };
    }
    const a = (k?.psi ?? 0) + yaw;
    for (let w = 0; w < 2; w++) {
      const id = n.i * 2 + w,
        side = w ? -0.62 : 0.62;
      if (!k || !mark) this.skids.lift(id);
      else
        this.skids.wheel(
          id,
          this.track.wrap(k.s - 0.8 * Math.cos(a) - side * Math.sin(a)),
          k.d - 0.8 * Math.sin(a) + side * Math.cos(a),
          mark,
        );
    }
  }

  /** The bazooka of a kart unfolds; `t`: since the button (s). Twice for one shot is fine. */
  fire(pid: string, t = 0) {
    const n = this.karts.get(pid);
    if (n && n.bazT >= BAZOOKA_S) n.bazT = t;
  }

  /** A shockwave runs out from a kart; returns where that is heard (null: not there). */
  wave(pid: string): Heard | null {
    const n = this.karts.get(pid);
    if (!n?.shown) return null;
    n.waveT = 0;
    return this.hearAt(n.node.position);
  }

  private spread(n: KartNode, dt: number) {
    const k = n.waveT / WAVE_S;
    n.wave.visible = k < 1;
    if (k >= 1) return;
    // fast at first, fading at the end
    const r = 1 + (SHOCK_R - 1) * (1 - (1 - k) ** 2);
    n.wave.scale.set(r, 1.7 - k, r);
    n.waveMat.alpha = WAVE.alpha * (1 - k ** 3);
    n.waveT += dt;
  }

  /**
   * The orbital strike, `age` seconds after the button, on kart `k` (null: none, or it is nowhere).
   * Returns where it is heard.
   */
  strike(k: Kart | null, age: number): Heard | null {
    if (!this.fx) return null;
    const look = k && orbitalAt(age);
    if (!look) {
      this.orbital.set(null);
      return null;
    }
    const p = poseOf(this.track, k, this.pose);
    this.orbital.set(look, p.x, p.y, p.z);
    return this.hearAt(p);
  }

  /** Rockets and oil; `now`: server ms since the start signal. */
  setHazards(list: Iterable<Hazard>, now: number) {
    const seen = new Set<number>();
    for (const h of list) {
      seen.add(h.id);
      let n = this.hazNodes.get(h.id);
      if (!n) {
        n = this.hazardNode(h);
        this.hazNodes.set(h.id, n);
        if (h.kind === 'rocket') this.fire(h.owner, (now - h.t0 + ROCKET_LOAD_MS) / 1000);
      }
      n.h = h;
      const at = hazardAt(this.track, h, now);
      n.node.visible = !!at;
      if (!at) continue;
      if (h.kind === 'rocket') this.flyRocket(n, at, (now - h.t0) / 1000);
      else this.pourOil(n, at, (now - h.t0) / 1000);
    }
    for (const [id, n] of this.hazNodes)
      if (!seen.has(id)) {
        // a rocket that found nobody
        if (n.at && now > n.h.t0 + n.h.life - 100) this.fx.puff(n.at.x, n.at.y, n.at.z, 12);
        n.node.destroy({ children: true });
        this.hazNodes.delete(id);
      }
  }

  private hazardNode(h: Hazard): HazardNode {
    const node = new Container3D();
    const n: HazardNode = { node, h, at: null, way: 0 };
    if (h.kind === 'rocket') {
      const body = new Mesh3D({ geometry: this.geos.rocket, material: this.mat });
      n.flame = new Mesh3D({ geometry: this.geos.flame, material: this.flat });
      n.flame.position.set(0, 0, -0.5);
      node.scale.set(1.35);
      node.addChild(body, n.flame);
    } else {
      n.puddle = new Mesh3D({ geometry: this.geos.oil, material: this.flat });
      n.barrel = new Mesh3D({ geometry: this.geos.barrel, material: this.mat });
      node.addChild(n.puddle, n.barrel);
    }
    this.root.addChild(node);
    return n;
  }

  /** From the muzzle of the bazooka onto its way along the road, nose first, with smoke. */
  private flyRocket(n: HazardNode, at: { s: number; d: number }, age: number) {
    const f = newFrame();
    const p = this.track.toWorld(at.s, at.d, 0.65, f);
    const from = this.karts.get(n.h.owner);
    if (age < MUZZLE_S && from?.node.visible) {
      const k = (age / MUZZLE_S) ** 2;
      for (const i of ['x', 'y', 'z'] as const) p[i] = from.muzzle[i] * (1 - k) + p[i] * k;
    }
    let dir = [f.tx, f.ty, f.tz];
    if (n.at) {
      const go = [p.x - n.at.x, p.y - n.at.y, p.z - n.at.z];
      const len = Math.hypot(go[0], go[1], go[2]);
      if (len > 0.05 && len < 8) dir = go.map((x) => x / len);
      for (n.way += Math.min(len, 8); n.way > SMOKE_STEP; n.way -= SMOKE_STEP) {
        const k = Math.min(1, n.way / Math.max(len, 0.01));
        this.smoke.spawn(1, {
          position: { x: p.x - go[0] * k, y: p.y - go[1] * k, z: p.z - go[2] * k },
        });
      }
    }
    n.at = p;
    n.node.position.set(p.x, p.y, p.z);
    // left = up × nose, then up again square to both; it rolls as it flies
    const u = [f.ux, f.uy, f.uz];
    const x = (a: number[], b: number[]) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    let l = x(u, dir);
    const len = Math.hypot(l[0], l[1], l[2]) || 1;
    l = l.map((v) => v / len);
    const w = x(dir, l);
    const [c, s] = [Math.cos(this.t * 7), Math.sin(this.t * 7)];
    const L = l.map((v, i) => v * c + w[i] * s),
      U = w.map((v, i) => v * c - l[i] * s);
    const q = quatOf(L[0], L[1], L[2], U[0], U[1], U[2], dir[0], dir[1], dir[2]);
    n.node.quaternion.set(q[0], q[1], q[2], q[3]);
    n.flame!.scale.set(1.3, 1.3, 1 + Math.random() * 0.8);
  }

  /** The barrel tips off the back of the kart, rolls aside, and the puddle spreads out of it. */
  private pourOil(n: HazardNode, at: { s: number; d: number }, age: number) {
    const f = newFrame();
    const p = this.track.toWorld(at.s, at.d, 0.04, f);
    n.node.position.set(p.x, p.y, p.z);
    const q = quatOf(f.bx, f.by, f.bz, f.ux, f.uy, f.uz, f.tx, f.ty, f.tz);
    n.node.quaternion.set(q[0], q[1], q[2], q[3]);
    const fall = Math.min(1, age / 0.35),
      roll = Math.min(1, age / 0.8);
    const b = n.barrel!;
    // it falls, hops once and comes to rest at the edge, its opening towards the puddle
    const hop = fall < 1 ? 0.9 * (1 - fall * fall) : 0.25 * Math.max(0, Math.sin((age - 0.35) * 9));
    b.position.set(-1.75 * roll, 0.3 + (age < 0.7 ? hop : 0), 1.6 - 1.2 * roll);
    b.rotation.set((1 - roll) * 7, 0.35 * roll, (1 - fall) * 1.4);
    const wide = Math.min(1, Math.max(0, (age - 0.2) / 0.6));
    const k = 0.05 + 0.95 * (1 - (1 - wide) ** 3);
    n.puddle!.scale.set(
      k * (1 + 0.02 * Math.sin(this.t * 3)),
      1,
      k * (1 + 0.02 * Math.cos(this.t * 3)),
    );
  }

  /**
   * An emote over the driver, who turns round to the camera and acts it out. false: the kart isn't
   * in the picture. `layer`: over the picture – on a split screen over the driver's own one, where
   * alone it shows.
   */
  emote(layer: HTMLElement, pid: string, emote: Emote): boolean {
    const n = this.karts.get(pid);
    if (!n) return false;
    n.emote = emote;
    // (already looking round: just hold it a bit longer)
    n.emoteT = n.emoteT > 0.3 && n.emoteT < LOOK_S - 0.3 ? 0.3 : 0;
    return this.overHead(layer, pid, n, emote);
  }

  private overHead(layer: HTMLElement, pid: string, n: KartNode, emote: Emote): boolean {
    const there = this.multi
      ? n.shown && !!n.headAt
      : n.node.visible && n.dist <= EMOTE_DIST && !!this.stage.view.worldToScreen(n.head);
    if (!there) return false;
    this.heads.show(layer, pid, emote);
    return true;
  }

  /**
   * A driver who is home shows how the race went until it is over: turned round to the camera,
   * cheering, cool or in tears, the emoji over the head (`layer`: as for `emote`). null: no more.
   */
  mood(layer: HTMLElement, pid: string, mood: FinishMood | null) {
    const n = this.karts.get(pid);
    if (!n) this.early.set(pid, { layer, mood });
    if (!n || n.mood === mood) return;
    n.mood = mood;
    n.moodT = 0;
    n.moodNext = 0;
    n.moodLayer = mood ? layer : null;
  }

  /** The emoji of those who are home comes again and again, as long as nothing else is said. */
  private moods() {
    for (const [pid, n] of this.karts) {
      // (turned round first; not in the picture: as soon as it is)
      if (!n.mood || !n.moodLayer || n.emote || n.moodT < MOOD_TURN_S || this.t < n.moodNext)
        continue;
      const emote = {
        id: `kart-${n.mood}`,
        type: 'emoji' as const,
        value: FINISH_EMOJI[n.mood],
        emotion: n.mood,
      };
      if (this.overHead(n.moodLayer, pid, n, emote)) n.moodNext = this.t + MOOD_EVERY_S;
    }
  }

  private placeHeads() {
    const { width, height } = this.stage.app.screen;
    this.heads.update((pid, el) => {
      const n = this.karts.get(pid);
      if (!n) return null;
      let at = n.headAt;
      if (!this.multi) {
        const p =
          n.node.visible && n.dist < EMOTE_DIST ? this.stage.view.worldToScreen(n.head) : null;
        at = p && [(p.x / width) * 100, (p.y / height) * 100];
      }
      if (!at || !n.shown) return 'hidden';
      // smaller with the distance, in steps: every new size is a new layout of the page
      const vh = Math.max(4, Math.min(14, 75 / n.dist)) * this.headZoom;
      const size = `${Math.round(vh * 2) / 2}vh`;
      if (el.style.getPropertyValue('--head-emote') !== size)
        el.style.setProperty('--head-emote', size);
      return at;
    });
  }

  /** Tyre smoke and sparks behind a drifting kart, smoke from wheels that spin on the grid, dirt from the grass, a puff on landing. */
  private dust(
    n: KartNode,
    k: Kart,
    dt: number,
    at: { x: number; y: number; z: number },
    l: number[],
    f: number[],
    u: number[],
  ) {
    if (n.wasAir && !k.air) this.fx.puff(at.x, at.y, at.z, 10);
    if (k.air) return;
    const grass = k.offroad && k.vx > 5;
    if (!k.drift && !grass && !n.rev) return;
    /** the ground at a rear wheel */
    const wheel = (side: number) => ({
      x: at.x + l[0] * side * 0.64 - f[0] * 0.8 + u[0] * 0.1,
      y: at.y + l[1] * side * 0.64 - f[1] * 0.8 + u[1] * 0.1,
      z: at.z + l[2] * side * 0.64 - f[2] * 0.8 + u[2] * 0.1,
    });
    // a slow device gets half of it
    n.dust += dt * (grass ? 26 : k.drift ? 18 : 14 * n.rev) * (this.stage.quality?.lean ? 0.5 : 1);
    for (; n.dust >= 1; n.dust--) {
      const side = Math.random() < 0.5 ? 1 : -1;
      this.fx.dust.spawn(1, {
        position: wheel(side),
        ...(grass ? { color: this.track.def.theme.ground } : { color: 0xf4f0ff, alpha: 0.35 }),
      });
      if (!k.drift || !k.driftLvl) continue;
      const spray = (i: number) =>
        l[i] * side * (0.5 + Math.random() * 2) +
        u[i] * (1.5 + Math.random() * 2.5) +
        f[i] * (k.vx * 0.75);
      for (let j = 0; j < k.driftLvl + 1; j++)
        this.sparks.spawn(1, {
          position: wheel(side),
          velocity: { x: spray(0), y: spray(1), z: spray(2) },
          color: MT_COLORS[k.driftLvl],
          colorEnd: MT_COLORS[k.driftLvl],
        });
    }
  }

  /** A rocket hits this kart (`size`: of the explosion); returns where that is heard. */
  boom(k: Kart, size = 0.7): Heard {
    const p = poseOf(this.track, k, this.pose);
    this.fx?.explode(p.x, p.y + 0.4, p.z, { size, scorch: false });
    return this.hearAt(p);
  }

  /** Jolts the camera (0 … 1): a wall, a hit. */
  jolt(amount: number) {
    this.shake.add(amount);
  }

  /** Keeps the camera trembling (0 … 1), as long as it is called every frame. */
  rumble(amount: number) {
    this.shake.add(amount - this.shake.trauma);
  }

  /** Where a kart is heard from the camera. */
  hear(k: Kart): Heard {
    return this.hearAt(poseOf(this.track, k, this.pose));
  }

  /** … and a place in the world. */
  hearAt(p: { x: number; y: number; z: number }): Heard {
    // (a split screen: from the camera that is closest)
    let c = this.cams[0],
      dist = Infinity;
    for (const cam of this.cams) {
      const q = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
      if (q < dist) [c, dist] = [cam, q];
    }
    const left = (p.x - c.x) * c.lx + (p.y - c.y) * c.ly + (p.z - c.z) * c.lz;
    return { dist, pan: Math.max(-0.85, Math.min(0.85, -left / (dist + 4))) };
  }

  /**
   * Split screen: takes picture `i` from behind this kart (null: not there yet – the grid from
   * behind), with every kart, driver and name as that camera sees them. For MultiView's `view`.
   */
  look(i: number, k: Kart | null, dt: number, o: Parameters<KartScene['chase']>[2] = {}) {
    const c = (this.cam = this.cams[i]);
    if (k) this.chase(k, dt, o);
    else this.grid();
    const viewer = this.o.views?.[i];
    const view = this.stage.view;
    for (const [pid, n] of this.karts) {
      if (!n.shown) continue;
      const at = n.node.position;
      const own = pid === viewer;
      n.node.visible = own || n.jetOn || !c.init || !behind(c, at.x, at.y, at.z);
      if (!n.node.visible) {
        n.driver.set(null);
        this.stage.tags.place(pid, null);
        continue;
      }
      const dist = this.face(pid, n, own);
      if (!own) continue;
      n.dist = dist;
      const p = view.worldToScreen(n.head);
      n.headAt = p && [
        ((p.x - view.position.x) / view.width) * 100,
        ((p.y - view.position.y) / view.height) * 100,
      ];
    }
  }

  /** The camera over the starting grid, before the first news of the karts. */
  private grid() {
    const f = newFrame();
    const g = this.track.grid(0);
    const p = this.track.toWorld(g.s - 14, 0, 6, f);
    const cam = this.stage.view.camera;
    cam.position.set(p.x, p.y, p.z);
    cam.lookAt(this.track.toWorld(g.s + 6, 0, 0, f));
    this.seen();
  }

  /**
   * Third-person camera behind a kart: follows its up vector (loops!) softly, looks ahead.
   * `back`/`high` in metres; `fov` grows with speed; `around` (rad) looks at the kart from the
   * side or the front. With the afterburner on it drops far back and rides the same rail (behind
   * the kart along the road, so it goes through a loop, too). `rear`: from the front over the kart
   * at whoever is behind it; it jumps there and back, no swing through the kart.
   */
  chase(
    k: Kart,
    dt: number,
    o: { back?: number; high?: number; fov?: number; around?: number; rear?: boolean } = {},
  ) {
    const p = poseOf(this.track, k, this.pose);
    const back = o.back ?? 5.2,
      high = o.high ?? 1.9;
    const c = this.cam;
    const rear = o.rear === true;
    if (c.rear !== rear) c.init = false;
    c.rear = rear;
    // the camera's own up follows the kart's, a bit late (smooth in and out of a loop)
    const ku = Math.min(1, dt * 5);
    if (!c.init) {
      c.ux = p.ux;
      c.uy = p.uy;
      c.uz = p.uz;
    } else {
      c.ux += (p.ux - c.ux) * ku;
      c.uy += (p.uy - c.uy) * ku;
      c.uz += (p.uz - c.uz) * ku;
      const l = Math.hypot(c.ux, c.uy, c.uz) || 1;
      c.ux /= l;
      c.uy /= l;
      c.uz /= l;
    }
    // in a slide the camera looks more along the way than along the nose: the kart shows its side
    const slip = k.air ? 0 : Math.atan2(k.vy, Math.max(4, k.vx)) * 0.85;
    c.slip += (slip - c.slip) * (c.init ? Math.min(1, dt * 7) : 1);
    const turn = c.slip + (o.around ?? 0);
    // in the air: the forward direction is the flight direction (no spinning camera)
    let fx = p.fx,
      fy = p.fy,
      fz = p.fz;
    if (!k.air) {
      const cs = Math.cos(turn),
        sn = Math.sin(turn);
      const lx = p.uy * fz - p.uz * fy,
        ly = p.uz * fx - p.ux * fz,
        lz = p.ux * fy - p.uy * fx;
      fx = fx * cs + lx * sn;
      fy = fy * cs + ly * sn;
      fz = fz * cs + lz * sn;
    } else {
      const v = Math.hypot(k.v[0], k.v[2]);
      if (v > 2) {
        fx = k.v[0] / v;
        fy = 0;
        fz = k.v[2] / v;
      }
    }
    if (rear) [fx, fy, fz] = [-fx, -fy, -fz];
    const tx = p.x - fx * back + c.ux * high,
      ty = p.y - fy * back + c.uy * high,
      tz = p.z - fz * back + c.uz * high;
    // (in front of the kart there is no lagging behind: it would drive through the camera)
    const kp = c.init && !rear ? Math.min(1, dt * 9) : 1;
    c.x += (tx - c.x) * kp;
    c.y += (ty - c.y) * kp;
    c.z += (tz - c.z) * kp;
    c.init = true;
    // the camera's left (for where the sounds come from)
    c.lx = c.uy * fz - c.uz * fy;
    c.ly = c.uz * fx - c.ux * fz;
    c.lz = c.ux * fy - c.uy * fx;
    const cam = this.stage.view.camera;
    const look = o.around ? 0 : 4;
    const eye = { x: c.x, y: c.y, z: c.z };
    const at = {
      x: p.x + fx * look + c.ux * 0.8,
      y: p.y + fy * look + c.uy * 0.8,
      z: p.z + fz * look + c.uz * 0.8,
    };
    const up = { x: c.ux, y: c.uy, z: c.uz };
    const far = k.jetT > 0 && !o.around && !rear ? jetAt(JET_S - k.jetT).zoom : 0;
    if (far > 0) {
      const mix = (a: P3, b: P3, w: number) => {
        for (const i of ['x', 'y', 'z'] as const) a[i] += (b[i] - a[i]) * w;
      };
      const f = newFrame();
      const s = this.track.wrap(k.s - JET_BACK);
      // the middle of the dip: the gate between the camera and the kart
      const gate = Math.abs(this.track.delta(0, s) + JET_BACK / 2) / JET_DUCK_FROM;
      const duck = gate < 1 ? 1 - gate ** 4 : 0;
      mix(eye, this.track.toWorld(s, 0, JET_HIGH - JET_DUCK * duck, f), far);
      mix(up, { x: f.ux, y: f.uy, z: f.uz }, far);
      mix(at, this.track.toWorld(this.track.wrap(k.s + 3), 0, 1 + k.hop * 0.7, f), far);
    }
    cam.position.set(eye.x, eye.y, eye.z);
    cam.lookAt(at, up);
    const l = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z) || 1;
    c.ex = eye.x;
    c.ey = eye.y;
    c.ez = eye.z;
    c.fx = (at.x - eye.x) / l;
    c.fy = (at.y - eye.y) / l;
    c.fz = (at.z - eye.z) / l;
    this.warm?.position.set(c.ex + c.fx * 3, c.ey + c.fy * 3, c.ez + c.fz * 3);
    shakeCamera(cam, this.shake.update(dt), 0.5);
    if (o.fov) {
      c.fov ||= cam.fov;
      c.fov += (o.fov - c.fov) * Math.min(1, dt * 3);
      cam.fov = c.fov;
    }
    this.seen();
  }

  /** The camera of a picture stands: the sky goes along with it, and the land may look different. */
  private seen() {
    this.sky?.update(0);
    const { x, y, z } = this.stage.view.camera.position;
    this.live?.view?.(x, y, z);
  }

  /**
   * Over the whole track before the race: `p` 0 (start line) … 1 (round once, and down to where the
   * camera is without the flight). Call it after `chase` or `look`: these placed the names and the
   * emotes over the heads for a camera behind the kart, so from up here they are off.
   */
  flyover(p: number) {
    const { track: t, cam: c } = this;
    // (starts and ends gently)
    const E = 0.12;
    const x = p < E ? p * p : p > 1 - E ? 2 * E * (1 - E) - (1 - p) ** 2 : 2 * E * p - E * E;
    const s = (x / (2 * E * (1 - E))) * t.L;
    /** the middle of a long piece of the road: bends and loops don't shake the camera */
    const mid = (at: number, high: number): P3 => {
      const q = { x: 0, y: 0, z: 0 };
      const N = 12;
      for (let i = 0; i <= N; i++) {
        const j = Math.floor(t.wrap(at + (i / N - 0.5) * FLY_SMOOTH) / DS) % t.n;
        q.x += t.px[j] / (N + 1);
        q.y += t.py[j] / (N + 1);
        q.z += t.pz[j] / (N + 1);
      }
      q.y += high;
      return q;
    };
    const eye = mid(s - FLY_BACK, FLY_HIGH);
    const at = mid(s + FLY_AHEAD, 0);
    // down to the grid at the end
    const down = smooth((p - FLY_DOWN) / (1 - FLY_DOWN));
    const own = [c.ex, c.ey, c.ez, c.ex + c.fx * 12, c.ey + c.fy * 12, c.ez + c.fz * 12];
    const mix = (a: number, b: number) => a + (b - a) * down;
    c.ex = mix(eye.x, own[0]);
    c.ey = mix(eye.y, own[1]);
    c.ez = mix(eye.z, own[2]);
    const dx = mix(at.x, own[3]) - c.ex,
      dy = mix(at.y, own[4]) - c.ey,
      dz = mix(at.z, own[5]) - c.ez;
    const l = Math.hypot(dx, dy, dz) || 1;
    c.fx = dx / l;
    c.fy = dy / l;
    c.fz = dz / l;
    const { camera } = this.stage.view;
    camera.position.set(c.ex, c.ey, c.ez);
    camera.lookAt({ x: c.ex + dx, y: c.ey + dy, z: c.ez + dz }, { x: 0, y: 1, z: 0 });
    for (const [pid, n] of this.karts) {
      this.stage.tags.place(pid, null);
      n.headAt = null;
    }
    this.seen();
  }

  /** Called every frame (the caller's onFrame). */
  tick(dt: number) {
    this.t += dt;
    if (!this.fx) return;
    if (this.warm && this.t > WARM_S) {
      if (this.spareJet) {
        this.spareJet.node.visible = false;
        this.root.addChild(this.spareJet.node);
      }
      this.warm.destroy({ children: true });
      this.warm = null;
    }
    this.fx.update(dt);
    this.glowPads();
    this.skids.update(dt);
    this.sky?.update(dt);
    if (!this.lean) this.decor?.update(dt);
    this.fly(dt);
    this.live?.tick?.(dt);
    this.moods();
    this.placeHeads();
  }

  destroy() {
    // the particles step on pixi's shared ticker
    this.fx?.destroy();
    this.sparks?.destroy();
    this.smoke?.destroy();
    this.jetSmoke?.destroy();
    this.live?.destroy?.();
    this.heads.clear();
    if (this.multi) this.multi.destroy();
    else this.stage.destroy();
  }
}
