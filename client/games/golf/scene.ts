/**
 * The Golf stage on the TV (PixiJS 3D, rendered at about 640 px wide and scaled up pixelated).
 *
 * - the hole: a terrain mesh over heightAt with a hand-painted pixel texture (mowing stripes on the
 *   fairway, dithered rough, the green, sand, water), low-poly trees, distant hills and clouds
 * - the golfer: the player's avatar as a camera-facing sprite that swings the club (golfer.ts)
 * - the ball: replayed from the server's frames, with a shadow and a trail
 * - the camera: a flyover at the start of the hole, the face-on view of the golfer while aiming
 *   and swinging, a chase camera in the air, a tracking camera after the landing, a low camera
 *   behind putts, an orbit over the green for the scorecard
 *
 * Course coordinates (x right, y forward, z up) map to 3D as (x, z, −y).
 */
import { Texture } from '/vendor/pixi.mjs';
import {
  Container3D,
  FlatMaterial,
  Geo,
  Mesh3D,
  PhongMaterial,
  Props,
  SphereGeometry,
  Sprite3D,
  Stage3D,
  heightGrid,
  nearest,
  rgbOf,
  shade,
  type Geometry3D,
  type RGB,
  trees,
} from '/js/common/3d/index.js';
import {
  CLUBS,
  SHOT_FPS,
  fairwayHalf,
  heightAt,
  makeHole,
  pointAt,
  rng,
  surfaceAt,
  toPath,
  type BallState,
  type Hole,
  type Lie,
  type ShotEvent,
  type ShotResult,
} from '/shared/games/golf.js';
import { TRACE_MS, swingOut, takeOver } from '/shared/golf-swing.js';
import { Golfer, GOLFER_H, LIVE_K, standardTrace } from './golfer.js';
import { viewFor } from '/shared/avatar/rig.js';
import type { View } from '/shared/items.js';
import type { Look } from '/js/common/pixel.js';

const SKY = 0x9fd4f5;
const D2R = Math.PI / 180;
/** avatar pixels per metre: the body (88 px) is 1.8 m */
const PX_M = 88 / 1.8;
/** pixels of the ground texture per metre */
const PPM = 2.5;

type P3 = { x: number; y: number; z: number };
const w3 = (x: number, y: number, z: number): P3 => ({ x, y: z, z: -y });

// ------------------------------------------------------------------ the ground texture

const COL: Record<Lie | 'stripe' | 'greenStripe', RGB> = {
  tee: rgbOf(0x5fbf3e),
  fairway: rgbOf(0x5cb83a),
  stripe: rgbOf(0x6cc948),
  rough: rgbOf(0x3f9a2e),
  deep: rgbOf(0x2f7a28),
  green: rgbOf(0x74d652),
  greenStripe: rgbOf(0x80e05c),
  fringe: rgbOf(0x62c442),
  bunker: rgbOf(0xecd9a0),
  water: rgbOf(0x3a8fd8),
  oob: rgbOf(0x2a6a24),
};

/** a small hash noise 0 … 1 per texel */
const noise = (x: number, y: number) => {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** Paints the ground of a hole: one texel per 1/PPM m, shaded by the slope (light from the top left). */
export function paintGround(h: Hole, ppm = PPM): HTMLCanvasElement {
  const { x0, x1, y0, y1 } = h.bounds;
  const k = Math.min(ppm, 2048 / Math.max(x1 - x0, y1 - y0));
  const W = Math.ceil((x1 - x0) * k);
  const H = Math.ceil((y1 - y0) * k);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  // heights every metre for the shading
  const gw = Math.ceil(x1 - x0) + 2;
  const gh = Math.ceil(y1 - y0) + 2;
  const hg = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) hg[j * gw + i] = heightAt(h, x0 + i, y0 + j);
  const sun = [-0.45, 0.35, 0.82];
  for (let r = 0; r < H; r++) {
    // row 0 is the far end (+y) – the texture's v runs with 3D z = −y
    const y = y1 - (r + 0.5) / k;
    for (let c = 0; c < W; c++) {
      const x = x0 + (c + 0.5) / k;
      const lie = surfaceAt(h, x, y);
      let col: RGB = COL[lie];
      const n = noise(c, r);
      if (lie === 'fairway' || lie === 'tee') {
        const { s } = toPath(h.path, x, y);
        if (Math.floor(s / 7) % 2) col = COL.stripe;
        // a darker edge where the fairway meets the rough
        const { d: dd, s: ss } = toPath(h.path, x, y);
        if (fairwayHalf(h, ss) - dd < 0.9) col = shade(col, 0.88);
      } else if (lie === 'green') {
        if ((Math.floor((x + y) / 2.2) + Math.floor((x - y) / 2.2)) % 2) col = COL.greenStripe;
      } else if (lie === 'rough' || lie === 'deep' || lie === 'oob') {
        col = shade(col, 0.9 + n * 0.22);
        if (n > 0.93) col = shade(col, 1.25);
      } else if (lie === 'bunker') {
        col = shade(col, 0.95 + n * 0.08);
        if (n > 0.9) col = shade(col, 0.85);
      } else if (lie === 'water') {
        const wave = Math.sin(x * 0.9 + Math.floor(y * 1.5) * 1.7) > 0.93;
        col = wave ? rgbOf(0xa8dcff) : shade(col, 0.95 + n * 0.08);
      }
      // slope shading
      if (lie !== 'water') {
        const gi = Math.min(gw - 2, Math.max(0, Math.floor(x - x0)));
        const gj = Math.min(gh - 2, Math.max(0, Math.floor(y - y0)));
        const z00 = hg[gj * gw + gi];
        const sx = hg[gj * gw + gi + 1] - z00;
        const sy = hg[(gj + 1) * gw + gi] - z00;
        const l = Math.hypot(sx, sy, 1);
        const lit = (-sx * sun[0] - sy * sun[1] + sun[2]) / l;
        col = shade(col, Math.max(0.65, Math.min(1.2, 0.35 + lit * 0.75)));
      }
      const i = (r * W + c) * 4;
      d[i] = col[0] * 255;
      d[i + 1] = col[1] * 255;
      d[i + 2] = col[2] * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ------------------------------------------------------------------ props

const LEAF = [0x2f8a3a, 0x3d9c3c, 0x27703a].map(rgbOf);
const TRUNK = rgbOf(0x6a4428);
/** The widest tree crown (Tree.r in shared/games/golf.ts goes up to 4.5 m). */
const CROWN_R = 4.5;

/**
 * The trees of the 3D kit, 10 m tall (scaled per tree): by the hole's kind (round, fir, poplar),
 * each in two variants so a forest band doesn't repeat itself (the second poplar is a birch).
 */
function treeShapes(): Geometry3D[] {
  return trees.treeShapes([
    { kind: 'leafy', height: 10, radius: 3.4, seed: 11, leaf: LEAF[1], trunk: TRUNK },
    { kind: 'fir', height: 10, radius: 3, seed: 12, leaf: LEAF[2], trunk: TRUNK },
    { kind: 'poplar', height: 10, radius: 1.8, seed: 13, leaf: LEAF[0], trunk: TRUNK },
    { kind: 'leafy', height: 10, radius: 3.2, seed: 21, leaf: shade(LEAF[1], 0.9), trunk: TRUNK },
    { kind: 'fir', height: 10, radius: 2.8, seed: 22, leaf: shade(LEAF[2], 1.08), trunk: TRUNK },
    { kind: 'birch', height: 10, radius: 2.6, seed: 23 },
  ]);
}

function disc(g: Geo, cx: number, cy: number, cz: number, r: number, sides: number, c: RGB) {
  g.poly(
    Array.from({ length: sides }, (_, i) => {
      const a = (-i / sides) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r];
    }),
    c,
  );
}

// ------------------------------------------------------------------ the stage

export type CamMode = 'flyover' | 'aim' | 'swing' | 'chase' | 'land' | 'putt' | 'orbit';

export interface ShotPlayback {
  onImpact?(): void;
  onEvent?(e: ShotEvent): void;
  onRest?(): void;
}

interface Playing {
  shot: ShotResult;
  trace: { th: number[]; impact: number };
  /** the club swings on from here (where the live club is, else the top of the backswing) */
  from: number;
  t: number;
  flying: boolean;
  frame: number;
  events: number;
  cb: ShotPlayback;
  rested: boolean;
}

export class GolfStage {
  stage: Stage3D;
  ready: Promise<void>;
  hole: Hole | null = null;
  world = new Container3D();
  clock = 0;
  mode: CamMode = 'flyover';
  /** while aiming: down the target line (line) or face-on at the golfer (face, from the address on) */
  view: 'line' | 'face' = 'line';
  /** the hole was loaded at (clock) – for the flyover */
  flyAt = 0;
  flyMs = 6000;
  cam = { x: 0, y: 40, z: 0, lx: 0, ly: 0, lz: -50 };
  camGoal = { x: 0, y: 40, z: 0, lx: 0, ly: 0, lz: -50 };
  camK = 1;

  ballGeo = new SphereGeometry({ radius: 1, widthSegments: 8, heightSegments: 6 });
  ball!: Mesh3D;
  shadow!: Mesh3D;
  trail: Mesh3D[] = [];
  others = new Map<string, Mesh3D>();
  flag!: Container3D;
  flagCloth!: Mesh3D;
  aimMesh: Mesh3D | null = null;
  aimMat = new FlatMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    fog: false,
    doubleSided: true,
  });
  lowPoly = new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    flatShading: true,
    shininess: 4,
    specularStrength: 0.05,
  });
  holeNodes: Container3D | null = null;
  forest: Props | null = null;
  golfer: Golfer | null = null;
  golferView: { view: View; mirror: boolean } | undefined;
  golferSprite: Sprite3D | null = null;
  golferTex: Texture | null = null;

  /** where the ball of the player at turn is, and where they aim */
  at = { x: 0, y: 0 };
  aimDeg = 0;
  club = 0;
  lefty = false;
  /** the live club angle from the phone, smoothed */
  liveTheta = 0;
  liveGoal = 0;
  /** how far back the live club went */
  liveTop = 0;
  playing: Playing | null = null;
  ballPos = { x: 0, y: 0, z: 0 };
  trailAt = 0;

  constructor(parent: HTMLElement) {
    const width = parent.clientWidth || window.innerWidth;
    const scale = Math.max(0.22, Math.min(1, 640 / width));
    this.stage = new Stage3D({
      parent,
      scale,
      background: SKY,
      sky: 0xfff6e0,
      groundLight: 0x4a6a2a,
      fog: { color: 0xbfe0f2, near: 140, far: 520 },
      sun: {
        color: 0xfff0d0,
        intensity: 1.25,
        from: { x: -120, y: 200, z: 80 },
        to: { x: 0, y: 0, z: 0 },
      },
      fov: 45,
      near: 0.1,
      far: 900,
    });
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      const root = this.stage.view.root;
      root.addChild(this.world);
      // the ball, its shadow and its trail
      this.ball = new Mesh3D({
        geometry: this.ballGeo,
        material: new PhongMaterial({ baseColor: 0xffffff, shininess: 40 }),
      });
      const sg = new Geo();
      disc(sg, 0, 0, 0, 1, 10, [0, 0, 0]);
      this.shadow = new Mesh3D({
        geometry: sg.build(),
        material: new FlatMaterial({
          baseColor: 0x000000,
          alpha: 0.35,
          alphaMode: 'blend',
          fog: false,
        }),
      });
      const trailMat = new FlatMaterial({
        baseColor: 0xffffff,
        alpha: 0.7,
        alphaMode: 'blend',
        fog: false,
      });
      for (let i = 0; i < 40; i++) {
        const m = new Mesh3D({ geometry: this.ballGeo, material: trailMat });
        m.visible = false;
        this.trail.push(m);
        root.addChild(m);
      }
      root.addChild(this.shadow, this.ball);
      this.clouds(root);
      this.stage.onFrame((dt) => this.frame(dt));
    });
  }

  /** Pixel clouds high up, drifting slowly. */
  clouds(root: Container3D) {
    const r = rng(7);
    const g = new Geo();
    for (let i = 0; i < 26; i++) {
      const x = (r() - 0.5) * 1400;
      const z = -r() * 1200 + 300;
      const y = 120 + r() * 60;
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const w = 14 + r() * 22;
        const dx = (k - n / 2) * 14 + r() * 6;
        g.box(
          x + dx,
          y + r() * 4,
          z - 6,
          x + dx + w,
          y + 6 + r() * 5,
          z + 6,
          rgbOf(0xf4f8ff),
          rgbOf(0xffffff),
        );
      }
    }
    root.addChild(
      new Mesh3D({
        geometry: g.build(),
        material: new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, fog: false }),
      }),
    );
  }

  /** Builds hole `n` of course `seed`. */
  loadHole(seed: number, n: number) {
    if (this.holeNodes) {
      this.world.removeChild(this.holeNodes);
      this.holeNodes.destroy({ children: true });
    }
    const h = makeHole(seed, n);
    this.hole = h;
    const node = new Container3D();
    this.holeNodes = node;
    this.world.addChild(node);
    const { x0, x1, y0, y1 } = h.bounds;
    const ground = paintGround(h);
    const terrain = heightGrid({
      x0,
      z0: -y1,
      x1,
      z1: -y0,
      step: 2.5,
      height: (x, z) => heightAt(h, x, -z),
      uv: (x, z) => [(x - x0) / (x1 - x0), (y1 + z) / (y1 - y0)],
    });
    node.addChild(
      new Mesh3D({
        geometry: terrain,
        material: new FlatMaterial({ baseColorTexture: nearest(Texture.from(ground)) }),
      }),
    );
    // the land beyond: a wide flat meadow and a ring of hills in the haze
    const far = new Geo();
    // below the lowest point of the hole, so it never covers the course
    let low = Infinity;
    for (let y = y0; y <= y1; y += 4)
      for (let x = x0; x <= x1; x += 4) low = Math.min(low, heightAt(h, x, y));
    const base = low - 1.5;
    const cxm = (x0 + x1) / 2;
    const cym = (y0 + y1) / 2;
    far.poly(
      [
        [cxm - 1500, base, -(cym - 1500)],
        [cxm + 1500, base, -(cym - 1500)],
        [cxm + 1500, base, -(cym + 1500)],
        [cxm - 1500, base, -(cym + 1500)],
      ],
      rgbOf(0x2c6a28),
    );
    const r = rng(seed + n * 13);
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + r() * 0.1;
      const dist = 420 + r() * 160;
      const hx = cxm + Math.cos(a) * dist;
      const hy = cym + Math.sin(a) * dist;
      far.cone(
        hx,
        base - 2,
        -hy,
        90 + r() * 80,
        0,
        40 + r() * 70,
        6,
        shade(rgbOf(0x3c7a52), 0.8 + r() * 0.3),
        r(),
      );
    }
    node.addChild(new Mesh3D({ geometry: far.build(), material: this.lowPoly }));
    // trees
    const forest = new Props(
      treeShapes(),
      this.lowPoly,
      h.trees.map((t) => ({
        x: t.x,
        y: heightAt(h, t.x, t.y),
        z: -t.y,
        shape: t.kind + 3 * (Math.floor(Math.abs(t.x * 7 + t.y * 3)) % 2),
        scale: t.h / 10,
        turn: t.x * 0.37,
      })),
    );
    node.addChild(forest.mesh);
    this.forest = forest;
    // tee markers, the cup, the flag
    const g = new Geo();
    const tz = heightAt(h, 0, 0);
    // the tee markers: two small red balls a bit ahead of the tee
    for (const sx of [-3.2, 3.2]) {
      g.box(
        sx - 0.07,
        tz,
        -3 - 0.07,
        sx + 0.07,
        tz + 0.13,
        -3 + 0.07,
        rgbOf(0xe8e8f0),
        rgbOf(0xff4057),
      );
    }
    const pz = heightAt(h, h.pin[0], h.pin[1]);
    disc(g, h.pin[0], pz + 0.015, -h.pin[1], 0.1, 10, rgbOf(0x141018));
    disc(g, h.pin[0], pz + 0.012, -h.pin[1], 0.13, 10, rgbOf(0xf4f4f4));
    node.addChild(new Mesh3D({ geometry: g.build(), material: this.lowPoly }));
    const flag = new Container3D();
    const pole = new Geo();
    pole.box(-0.025, 0, -0.025, 0.025, 2.4, 0.025, rgbOf(0xf4f4f4));
    pole.box(-0.03, 2.3, -0.03, 0.03, 2.4, 0.03, rgbOf(0xffd23f));
    flag.addChild(new Mesh3D({ geometry: pole.build(), material: this.lowPoly }));
    const cloth = new Geo();
    cloth.poly(
      [
        [0, 2.35, 0],
        [0, 1.75, 0],
        [0.95, 2.05, 0],
      ],
      rgbOf(0xff4057),
    );
    this.flagCloth = new Mesh3D({
      geometry: cloth.build(),
      material: new PhongMaterial({
        baseColor: 0xffffff,
        vertexColors: true,
        flatShading: true,
        doubleSided: true,
      }),
    });
    flag.addChild(this.flagCloth);
    flag.position.set(h.pin[0], pz, -h.pin[1]);
    flag.scale.set(1.25);
    node.addChild(flag);
    this.flag = flag;
    for (const m of this.others.values()) m.destroy();
    this.others.clear();
    this.hideTrail();
    this.ball.visible = false;
    this.shadow.visible = false;
    this.setAimLine(null);
    this.playing = null;
  }

  ground(x: number, y: number) {
    return this.hole ? heightAt(this.hole, x, y) : 0;
  }

  // ------------------------------------------------------------------ the golfer

  /** The golfer at turn (their avatar paints itself late: call refreshGolfer to update). */
  setGolfer(look: Look, lefty: boolean) {
    if (!this.golfer || this.golfer.look?.id !== look.id) {
      this.golfer = new Golfer(look);
      this.golferTex?.destroy(true);
      this.golferTex = nearest(Texture.from(this.golfer.canvas));
      if (this.golferSprite) this.golferSprite.texture = this.golferTex;
    }
    this.golfer.lefty = lefty;
    this.lefty = lefty;
    this.golfer.paint(this.liveTheta, true);
    this.golferTex!.source.update();
    if (!this.golferSprite) {
      this.golferSprite = new Sprite3D({
        texture: this.golferTex!,
        billboardMode: 'cylindrical',
        anchor: { x: 0.5, y: (40 + 104) / GOLFER_H },
        alphaMode: 'mask',
        alphaCutoff: 0.5,
        height: GOLFER_H / PX_M,
      });
      this.world.addChild(this.golferSprite);
    }
    this.placeGolfer();
  }

  refreshGolfer() {
    if (!this.golfer || !this.golferTex) return;
    this.golfer.paint(this.liveTheta, true);
    this.golferTex.source.update();
  }

  hideGolfer() {
    if (this.golferSprite) this.golferSprite.visible = false;
  }

  /** The camera while aiming: down the target line, or face-on at the golfer. */
  setView(v: 'line' | 'face') {
    if (v === this.view) return;
    this.view = v;
    this.placeGolfer();
    if (this.mode === 'aim' || this.mode === 'putt') this.aimCam(false);
  }

  /** Stands the golfer beside the ball, facing it across the target line. */
  placeGolfer() {
    if (!this.golferSprite) return;
    // down the line the camera looks past the golfer's back: there they would only be in the way
    if (this.view === 'line' && this.mode !== 'swing') {
      this.golferSprite.visible = false;
      return;
    }
    const { right } = this.dirs();
    const s = this.lefty ? -1 : 1;
    const putt = CLUBS[this.club]?.putter;
    // the billboard stands just behind the ball: the painted club head meets it
    const off = 0.06;
    const x = this.at.x - right.x * off * s;
    const y = this.at.y - right.y * off * s;
    this.golferSprite.visible = true;
    this.golferSprite.position.set(x, this.ground(x, y), -y);
  }

  dirs() {
    const a = this.aimDeg * D2R;
    return { fwd: { x: Math.sin(a), y: Math.cos(a) }, right: { x: Math.cos(a), y: -Math.sin(a) } };
  }

  // ------------------------------------------------------------------ aiming

  /** The player at turn: their ball, the direction, the club. */
  aim(at: { x: number; y: number }, aimDeg: number, club: number) {
    this.at = { ...at };
    this.aimDeg = aimDeg;
    this.club = club;
    this.playing = null;
    this.hideTrail();
    this.liveTheta = this.liveGoal = this.liveTop = 0;
    this.ball.visible = true;
    this.shadow.visible = true;
    this.putBall(at.x, at.y, this.ground(at.x, at.y) + 0.0214);
    this.mode = CLUBS[club]?.putter ? 'putt' : 'aim';
    this.view = 'line';
    this.placeGolfer();
    this.setAimLine(true);
    this.aimCam(true);
  }

  setAimDeg(aimDeg: number) {
    this.aimDeg = aimDeg;
    this.placeGolfer();
    this.setAimLine(true);
    this.aimCam(false);
  }

  setClub(club: number, aimDeg: number) {
    this.club = club;
    this.aimDeg = aimDeg;
    if (this.mode === 'aim' || this.mode === 'putt')
      this.mode = CLUBS[club]?.putter ? 'putt' : 'aim';
    this.placeGolfer();
    this.setAimLine(true);
    this.aimCam(false);
  }

  /** The live club from the phone. */
  setTheta(th: number, swinging: boolean) {
    this.liveGoal = th;
    if (!swinging) this.liveTop = 0;
  }

  /** Dots along the aim on the ground, and a ring where a full swing would land. */
  setAimLine(on: boolean | null) {
    if (this.aimMesh) {
      this.world.removeChild(this.aimMesh);
      this.aimMesh.geometry.destroy();
      this.aimMesh.destroy();
      this.aimMesh = null;
    }
    if (!on || !this.hole) return;
    const g = new Geo();
    const { fwd, right } = this.dirs();
    const c = CLUBS[this.club];
    const putt = !!c.putter;
    const pin = this.hole.pin;
    const reach = putt
      ? Math.min(30, Math.hypot(pin[0] - this.at.x, pin[1] - this.at.y) + 2)
      : c.carry;
    const step = putt ? 0.5 : 3;
    const sz = putt ? 0.05 : 0.35;
    for (let s = putt ? 0.6 : 3; s < reach; s += step) {
      const x = this.at.x + fwd.x * s,
        y = this.at.y + fwd.y * s;
      const z = this.ground(x, y) + 0.03 + s * 0.002;
      const k = 1 - (s / reach) * 0.5;
      g.poly(
        [
          [x - right.x * sz, z, -(y - right.y * sz)],
          [x + fwd.x * sz * 1.6, z, -(y + fwd.y * sz * 1.6)],
          [x + right.x * sz, z, -(y + right.y * sz)],
          [x - fwd.x * sz * 0.4, z, -(y - fwd.y * sz * 0.4)],
        ],
        [1, k, k * 0.4],
      );
    }
    if (!putt) {
      // the landing zone of a full swing
      const lx = this.at.x + fwd.x * c.carry,
        ly = this.at.y + fwd.y * c.carry;
      const R = 4.5 + c.carry * 0.02;
      for (let i = 0; i < 20; i++) {
        const a0 = (i / 20) * Math.PI * 2,
          a1 = ((i + 0.6) / 20) * Math.PI * 2;
        const p = (a: number, r: number) => {
          const x = lx + Math.cos(a) * r,
            y = ly + Math.sin(a) * r;
          return [x, this.ground(x, y) + 0.08, -y];
        };
        g.poly([p(a0, R), p(a1, R), p(a1, R - 1.2), p(a0, R - 1.2)], [1, 0.95, 0.3]);
      }
      // the target: a cross on the ground and a tall marker pole with a yellow flag
      const gz = this.ground(lx, ly);
      for (const [dx, dy] of [
        [right.x, right.y],
        [fwd.x, fwd.y],
      ]) {
        const q = (k: number, w: number) => [
          lx + dx * k + (dy * w) / 1,
          gz + 0.09,
          -(ly + dy * k - dx * w),
        ];
        g.poly([q(-2.2, 0.35), q(2.2, 0.35), q(2.2, -0.35), q(-2.2, -0.35)], [1, 0.3, 0.25]);
      }
      g.box(lx - 0.12, gz, -ly - 0.12, lx + 0.12, gz + 5, -ly + 0.12, [1, 1, 1], [1, 0.3, 0.25]);
      g.poly(
        [
          [lx, gz + 5, -ly],
          [lx, gz + 3.8, -ly],
          [lx + right.x * 1.8, gz + 4.4, -(ly + right.y * 1.8)],
        ],
        [1, 0.9, 0.2],
      );
    }
    if (!g.count) return;
    this.aimMesh = new Mesh3D({ geometry: g.build(), material: this.aimMat });
    this.world.addChild(this.aimMesh);
  }

  /** The face-on camera: in front of the golfer, the target line running off to the side. */
  aimCam(jump: boolean) {
    const { fwd, right } = this.dirs();
    const s = this.lefty ? -1 : 1;
    const putt = this.mode === 'putt';
    if (this.view === 'line' && this.mode !== 'swing') {
      // behind the ball, looking down the target line at the landing zone (or the hole)
      const c = CLUBS[this.club];
      const pin = this.hole?.pin ?? [this.at.x, this.at.y + 10];
      const toPin = Math.hypot(pin[0] - this.at.x, pin[1] - this.at.y);
      const ahead = putt ? Math.min(toPin, 12) : Math.min(c.carry * 0.75, 140);
      const back = putt ? 2.6 : 9;
      const ex = this.at.x - fwd.x * back,
        ey = this.at.y - fwd.y * back;
      const lx = this.at.x + fwd.x * ahead,
        ly = this.at.y + fwd.y * ahead;
      const gz = this.ground(this.at.x, this.at.y);
      this.goCam(
        // high enough to see the landing zone; the ball sits in the lower third
        w3(ex, ey, Math.max(gz, this.ground(ex, ey)) + (putt ? 1.3 : 4.5 + ahead * 0.02)),
        w3(lx, ly, this.ground(lx, ly) - (putt ? 0.3 : ahead * 0.06)),
        jump ? 1 : 0.07,
      );
      return;
    }
    const side = putt ? 3.2 : 4.4;
    const back = putt ? 0.5 : 0.7;
    const ex = this.at.x + right.x * side * s - fwd.x * back,
      ey = this.at.y + right.y * side * s - fwd.y * back;
    const tx = this.at.x - right.x * 0.1 * s + fwd.x * (putt ? 0.6 : 0.9),
      ty = this.at.y - right.y * 0.1 * s + fwd.y * (putt ? 0.6 : 0.9);
    const gz = this.ground(this.at.x, this.at.y);
    this.goCam(
      w3(ex, ey, Math.max(gz + (putt ? 1.1 : 1.35), this.ground(ex, ey) + 0.8)),
      w3(tx, ty, gz + (putt ? 0.55 : 0.85)),
      jump ? 1 : 0.08,
    );
  }

  goCam(eye: P3, look: P3, k: number) {
    this.camGoal = { x: eye.x, y: eye.y, z: eye.z, lx: look.x, ly: look.y, lz: look.z };
    this.camK = k;
    if (k >= 1) this.cam = { ...this.camGoal };
  }

  // ------------------------------------------------------------------ the shot

  /** Plays a shot: the live swing runs on into the ball, then the flight and the cameras. */
  playShot(shot: ShotResult, cb: ShotPlayback = {}) {
    const putt = !!CLUBS[shot.club].putter;
    const recorded = shot.trace && shot.trace.th.length > 2;
    const trace = recorded ? swingOut(shot.trace!, putt) : standardTrace(putt);
    const from = takeOver(trace, this.liveTheta, recorded ? this.liveTop : 0);
    this.club = shot.club;
    this.at = { x: shot.from[0], y: shot.from[1] };
    this.view = 'face';
    this.mode = 'swing';
    this.placeGolfer();
    this.setAimLine(null);
    this.hideTrail();
    this.playing = {
      shot,
      trace,
      from,
      t: 0,
      flying: false,
      frame: 0,
      events: 0,
      cb,
      rested: false,
    };
    this.mode = 'swing';
  }

  putBall(x: number, y: number, z: number) {
    this.ballPos = { x, y, z };
    this.ball.position.set(x, z, -y);
    this.shadow.position.set(x, this.ground(x, y) + 0.02, -y);
  }

  hideTrail() {
    for (const m of this.trail) m.visible = false;
    this.trailAt = 0;
  }

  /** The other players' balls on the hole (small, coloured). */
  setOthers(balls: BallState[], colors: Map<string, number>, active: string | null) {
    const seen = new Set<string>();
    for (const b of balls) {
      if (b.pid === active || b.holed || b.picked || b.strokes === 0) continue;
      seen.add(b.pid);
      let m = this.others.get(b.pid);
      if (!m) {
        m = new Mesh3D({
          geometry: this.ballGeo,
          material: new PhongMaterial({ baseColor: colors.get(b.pid) ?? 0xffffff, shininess: 30 }),
        });
        this.others.set(b.pid, m);
        this.world.addChild(m);
      }
      m.visible = true;
      m.position.set(b.x, this.ground(b.x, b.y) + 0.03, -b.y);
    }
    for (const [pid, m] of this.others) if (!seen.has(pid)) m.visible = false;
  }

  /** Screen position of a course point (CSS px of the stage), null behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    if (!this.stage.view) return null;
    const p = this.stage.view.worldToScreen(w3(x, y, z));
    return p ? { x: p.x, y: p.y } : null;
  }

  flyover(ms: number) {
    this.mode = 'flyover';
    this.flyAt = this.clock;
    this.flyMs = ms;
    this.hideGolfer();
    this.setAimLine(null);
    this.ball.visible = false;
    this.shadow.visible = false;
  }

  orbit() {
    this.mode = 'orbit';
    this.flyAt = this.clock;
    this.hideGolfer();
    this.setAimLine(null);
  }

  // ------------------------------------------------------------------ every frame

  frame(dt: number) {
    this.clock += dt;
    const h = this.hole;
    if (!h) return;
    // the flag flutters
    if (this.flagCloth) this.flagCloth.rotation.y = Math.sin(this.clock * 2.3) * 0.45;
    const p = this.playing;
    // the club: live from the phone, or the recorded swing
    let theta = this.liveTheta;
    if (p) {
      p.t += dt;
      const i = p.from + (p.t * 1000) / TRACE_MS;
      const tr = p.trace.th;
      const j = Math.min(tr.length - 1, Math.floor(i));
      const f = Math.min(1, i - Math.floor(i));
      theta = j >= tr.length - 1 ? tr[tr.length - 1] : tr[j] + (tr[j + 1] - tr[j]) * f;
      if (!p.flying && i >= p.trace.impact) {
        p.flying = true;
        p.cb.onImpact?.();
      }
      if (p.flying) this.flyBall(p, dt);
    } else {
      this.liveTheta += (this.liveGoal - this.liveTheta) * Math.min(1, dt * LIVE_K);
      this.liveTop = Math.max(this.liveTop, this.liveTheta);
      theta = this.liveTheta;
    }
    if (this.golfer && this.golferSprite) {
      // face-on the golfer is seen from the front, down the target line from the side
      const c0 = this.stage.view.camera.position;
      const g = this.golferSprite.position;
      const { right } = this.dirs();
      const s = this.lefty ? -1 : 1;
      // the golfer faces the ball: +right (−right for a left-hander) on the course
      const face = { x: right.x * s, y: right.y * s };
      const to = { x: c0.x - g.x, y: -(c0.z - g.z) };
      const rel = Math.atan2(face.x * to.y - face.y * to.x, face.x * to.x + face.y * to.y);
      const v = viewFor(rel, this.golferView);
      this.golferView = v;
      this.golfer.view = v.view === 'side' ? 'side' : 'front';
    }
    if (this.golfer && this.golferTex && this.golfer.paint(theta)) this.golferTex.source.update();
    // the ball is always a few pixels big
    const c = this.stage.view.camera.position;
    const bd = Math.hypot(c.x - this.ballPos.x, c.y - this.ballPos.z, c.z + this.ballPos.y);
    const br = Math.max(0.03, bd * 0.0035);
    this.ball.scale.set(br);
    const gz = this.ground(this.ballPos.x, this.ballPos.y);
    const air = Math.max(0, this.ballPos.z - gz);
    this.shadow.scale.set(
      br * (1.1 + Math.min(1.5, air * 0.05)),
      1,
      br * (1.1 + Math.min(1.5, air * 0.05)),
    );
    for (const m of this.trail) if (m.visible) m.scale.set(Math.max(0.02, br * 0.55));
    // the other balls: a few pixels big, like the ball in play
    for (const m of this.others.values()) {
      if (!m.visible) continue;
      const d = Math.hypot(c.x - m.position.x, c.y - m.position.y, c.z - m.position.z);
      m.scale.set(Math.max(0.03, d * 0.004));
    }
    this.camera(dt);
  }

  flyBall(p: Playing, dt: number) {
    const s = p.shot;
    const n = s.frames.length / 3;
    p.frame = Math.min(n - 1, p.frame + dt * SHOT_FPS);
    const i = Math.floor(p.frame);
    const f = p.frame - i;
    const j = Math.min(n - 1, i + 1);
    const fr = s.frames;
    const x = (fr[i * 3] + (fr[j * 3] - fr[i * 3]) * f) / 100;
    const y = (fr[i * 3 + 1] + (fr[j * 3 + 1] - fr[i * 3 + 1]) * f) / 100;
    const z = (fr[i * 3 + 2] + (fr[j * 3 + 2] - fr[i * 3 + 2]) * f) / 100;
    this.putBall(x, y, z);
    // the trail while in the air
    if (p.frame < s.landAt + 2 && this.clock - this.trailAt > 0.05) {
      this.trailAt = this.clock;
      const m = this.trail.shift()!;
      m.position.set(x, z, -y);
      m.visible = !CLUBS[s.club].putter;
      this.trail.push(m);
    }
    while (p.events < s.events.length && s.events[p.events][0] <= p.frame) {
      p.cb.onEvent?.(s.events[p.events][1]);
      p.events++;
    }
    if (!p.rested && p.frame >= n - 1) {
      p.rested = true;
      p.cb.onRest?.();
    }
  }

  camera(dt: number) {
    const h = this.hole!;
    const cam = this.stage.view.camera;
    const p = this.playing;
    if (this.mode === 'flyover') {
      const u = Math.min(1, (this.clock - this.flyAt) / (this.flyMs / 1000));
      const e = u * u * (3 - 2 * u);
      const s = -30 + e * (h.length + 10);
      const a = pointAt(h.path, Math.max(0, s));
      const b = pointAt(h.path, Math.min(h.length, Math.max(0, s) + 70));
      const ez = this.ground(a.x, a.y) + 34 - e * 12;
      this.goCam(
        w3(a.x - (s < 0 ? 0 : 0), a.y + Math.min(0, s), ez),
        w3(b.x, b.y, this.ground(b.x, b.y)),
        1,
      );
    } else if (this.mode === 'orbit') {
      const t = (this.clock - this.flyAt) * 0.12;
      const g = h.green;
      const gz = this.ground(g.x, g.y);
      this.goCam(w3(g.x + Math.cos(t) * 38, g.y + Math.sin(t) * 38, gz + 16), w3(g.x, g.y, gz), 1);
    } else if (this.mode === 'swing' && p) {
      // stay on the golfer, then follow the ball
      const putt = !!CLUBS[p.shot.club].putter;
      if (p.flying && p.frame > (putt ? 8 : 14)) this.mode = putt ? 'putt' : 'chase';
      else this.aimCam(false);
    }
    if (p && p.flying && (this.mode === 'chase' || this.mode === 'land' || this.mode === 'putt')) {
      const s = p.shot;
      const bp = this.ballPos;
      if (this.mode === 'putt') {
        // low, behind the ball, looking at the hole
        const dx = s.to[0] - s.from[0],
          dy = s.to[1] - s.from[1];
        const l = Math.hypot(dx, dy) || 1;
        const ex = bp.x - (dx / l) * 3.2,
          ey = bp.y - (dy / l) * 3.2;
        const gz = this.ground(bp.x, bp.y);
        this.goCam(
          w3(ex, ey, Math.max(gz + 1.1, this.ground(ex, ey) + 0.7)),
          w3(bp.x + (dx / l) * 2, bp.y + (dy / l) * 2, gz),
          0.06,
        );
      } else if (this.mode === 'chase') {
        const fr = s.frames;
        const i = Math.max(0, Math.floor(p.frame) - 4) * 3;
        const vx = bp.x - fr[i] / 100,
          vy = bp.y - fr[i + 1] / 100;
        const l = Math.hypot(vx, vy) || 1;
        const ux = vx / l,
          uy = vy / l;
        const gz = this.ground(bp.x, bp.y);
        const ex = bp.x - ux * 11,
          ey = bp.y - uy * 11;
        this.goCam(
          w3(ex, ey, Math.max(bp.z + 3.2, this.ground(ex, ey) + 2)),
          w3(bp.x + ux * 8, bp.y + uy * 8, Math.max(gz, bp.z - 1.5)),
          0.14,
        );
        // landed: the camera stops and watches the ball bounce and roll
        if (p.frame > s.landAt) this.mode = 'land';
      } else {
        const c = this.camGoal;
        const d = Math.hypot(c.x - bp.x, c.z + bp.y);
        // too far: move after the ball, else only turn to it
        if (d > 32) {
          const k = (d - 30) / d;
          c.x += (bp.x - c.x) * k * 0.05;
          c.z += (-bp.y - c.z) * k * 0.05;
          c.y = Math.max(c.y, this.ground(c.x, -c.z) + 3);
        }
        c.lx = bp.x;
        c.ly = bp.z;
        c.lz = -bp.y;
        this.camK = 0.1;
      }
    }
    const k = this.camK >= 1 ? 1 : 1 - Math.pow(1 - this.camK, dt * 60);
    const c = this.cam,
      g = this.camGoal;
    c.x += (g.x - c.x) * k;
    c.y += (g.y - c.y) * k;
    c.z += (g.z - c.z) * k;
    c.lx += (g.lx - c.lx) * k;
    c.ly += (g.ly - c.ly) * k;
    c.lz += (g.lz - c.lz) * k;
    cam.position.set(c.x, c.y, c.z);
    cam.lookAt({ x: c.lx, y: c.ly, z: c.lz });
    this.clearView();
  }

  /**
   * Hides the trees in front of the camera. While aiming and swinging: the trees between the
   * camera and the ball (a tree right in front of the ball stays, the player has to see it). In
   * the other cameras only the trees whose crown the camera is in: a tree the ball flies into
   * stays visible.
   */
  clearView() {
    if (!this.forest) return;
    const eye = { x: this.cam.x, z: this.cam.z };
    const aiming = this.mode === 'aim' || this.mode === 'putt' || this.mode === 'swing';
    if (!aiming || !this.ball.visible) {
      this.forest.hideNear(eye, eye, CROWN_R);
      return;
    }
    // the segment ends a crown radius short of the ball (but not behind the camera)
    const bx = this.ballPos.x,
      bz = -this.ballPos.y;
    const d = Math.hypot(bx - eye.x, bz - eye.z);
    const k = d > 0 ? Math.min(CROWN_R, d) / d : 0;
    this.forest.hideNear(eye, { x: bx - (bx - eye.x) * k, z: bz - (bz - eye.z) * k }, CROWN_R);
  }

  destroy() {
    this.golferTex?.destroy(true);
    this.stage.destroy();
  }
}
