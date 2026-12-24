/**
 * The Bowling stage on the TV (PixiJS, rendered at 480×270 and scaled up pixelated). One lane,
 * one camera:
 *
 * - aim:   the camera stands behind the bowler (avatar seen from behind) and looks down the lane.
 *          While the phone is held, a red line shows the current throwing direction (live from
 *          the swing); ◀ ▶ on the phone moves the bowler, the camera stays right behind.
 * - runup: the bowler steps to the foul line and lets go
 * - roll:  the camera follows the ball into the pins (replaying the server's simulation frames);
 *          the ball is shaded as a sphere: it rolls forward, spin turns it sideways
 * - after: the pins as they ended, one of the 10 pixel effects, the bowler turns around and reacts
 *
 * The alley itself is ./alley.ts; the pins, balls and the bowler are sprites. While somebody takes
 * aim and nobody bowls on the neighbour lanes nothing moves: then nothing is drawn again either.
 */
import { BufferImageSource, Container, Sprite, Texture } from '/vendor/pixi.mjs';
import { Stage2D } from '/js/common/stage2d.js';
import { avatarTexture } from '/js/common/avatar-texture.js';
import type { AvatarSprite } from '/js/common/pixel.js';
import { audio } from '/js/common/audio.js';
import {
  BALL_R,
  GUTTER,
  HEAD_PIN,
  LANE_HALF,
  PINS,
  PIT,
  SIM_BALL,
  SIM_PIN,
  aimAtPins,
  spinOf,
  type RollResult,
} from '/shared/games/bowling.js';
import { Alley, F, HORIZON, LANE_PITCH, NEAR } from './alley.js';
import { playEffect, W, H, type Step } from './effects.js';

/** the ball leaves the hand this long after the run-up starts (s) */
const RELEASE_AT = 0.85;
/** the camera: behind the bowler while aiming, behind the ball while it rolls */
const AIM_CAM = { y: -4.6, h: 1.8 };
const ROLL_CAM = { back: 2.7, h: 1.15 };
/** where the bowler stands while aiming, and how tall the avatar is in the scene (m) */
const STAND_Y = -1.3;
const FOUL_Y = -0.3;
const BOWLER_H = 1.15;
/** the ball is held at the right side of the body (m) */
const HAND_X = 0.32;
const SHOULDER_Z = 0.8;
const ARM_L = 0.45;

// ------------------------------------------------------------------ textures

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  return Texture.from(c);
}

/** the pin texture's size in pixels (anchor bottom centre) */
const PIN_W = 13;
const PIN_TEX_H = 34;

/**
 * A pin as a little shaded solid of revolution: for each row its radius (the real pin's profile:
 * head, neck, belly, base), for each pixel the normal of that round surface, lit from the top
 * left like the ball – so it reads as a 3D pin, with the two red neck stripes curving around it.
 */
function pinTexture(): Texture {
  // the profile from the top (0) to the bottom (1): radius as a share of the belly
  const profile: [number, number][] = [
    [0, 0.25],
    [0.03, 0.42],
    [0.1, 0.5],
    [0.17, 0.44],
    [0.27, 0.3],
    [0.35, 0.32],
    [0.48, 0.62],
    [0.62, 0.95],
    [0.68, 1],
    [0.78, 0.94],
    [0.92, 0.7],
    [1, 0.56],
  ];
  const radius = (f: number) => {
    for (let i = 1; i < profile.length; i++) {
      const [f1, r1] = profile[i];
      const [f0, r0] = profile[i - 1];
      if (f <= f1) return r0 + ((r1 - r0) * (f - f0)) / (f1 - f0);
    }
    return profile[profile.length - 1][1];
  };
  return canvasTex(PIN_W, PIN_TEX_H, (c) => {
    const img = c.createImageData(PIN_W, PIN_TEX_H);
    const d = img.data;
    const half = PIN_W / 2;
    for (let y = 0; y < PIN_TEX_H; y++) {
      const f = (y + 0.5) / PIN_TEX_H;
      const r = radius(f) * half;
      // the slope of the profile tilts the normal up (head) or down (belly → base)
      const slope = (radius(f + 0.02) - radius(f - 0.02)) / 0.04;
      for (let x = 0; x < PIN_W; x++) {
        const u = (x + 0.5 - half) / r;
        const i = (y * PIN_W + x) * 4;
        if (Math.abs(u) > 1) continue;
        const nx = u;
        const nz = Math.sqrt(1 - u * u);
        const ny = slope * 0.35 * nz;
        const l = Math.hypot(nx, ny, nz);
        // light from the top left, towards the camera
        const lit = Math.max(0, (-0.5 * nx + 0.45 * ny + 0.74 * nz) / l);
        let v = 0.42 + 0.58 * lit;
        // the stripes go round the neck (they bend with the surface)
        const stripe = [0.255, 0.33].some((s) => Math.abs(f - s - (1 - nz) * 0.012) < 0.022);
        let rgb: [number, number, number] = stripe ? [255, 59, 79] : [246, 243, 255];
        // a shiny spot
        if (lit > 0.97) {
          v = 1.12;
          rgb = [255, 255, 255];
        }
        // the shadowed side turns cool lavender, the outline darker for a crisp silhouette
        const edge = Math.abs(u) > 0.82 ? 0.72 : 1;
        d[i] = Math.min(255, rgb[0] * v * edge * (stripe ? 1 : 0.92 + 0.08 * lit));
        d[i + 1] = Math.min(255, rgb[1] * v * edge * (stripe ? 1 : 0.88 + 0.12 * lit));
        d[i + 2] = Math.min(255, rgb[2] * v * edge);
        d[i + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  });
}

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

type V3 = [number, number, number];

/** What each pixel of a ball looks at: the same for every ball, however it turned. */
const BALL_PIXELS = (() => {
  const S = 20;
  const list: { i: number; n: V3; lit: number; shiny: boolean; dark: boolean }[] = [];
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const u = (px + 0.5 - S / 2) / (S / 2);
      const v = (py + 0.5 - S / 2) / (S / 2);
      const q = u * u + v * v;
      if (q > 1) continue;
      // the visible side faces the camera (world: x right, y down the lane, z up)
      const n: V3 = [u, -Math.sqrt(1 - q), -v];
      list.push({
        i: (py * S + px) * 4,
        n,
        // light from the top left, a bit towards the camera
        lit: 0.45 + 0.55 * Math.max(0, -0.45 * n[0] - 0.55 * n[1] + 0.7 * n[2]),
        shiny: (u + 0.35) ** 2 + (v + 0.4) ** 2 < 0.03,
        dark: q > 0.8,
      });
    }
  }
  return list;
})();

/** three finger holes, fixed on the ball */
const HOLES = (
  [
    [0.18, -0.25, 0.95],
    [-0.18, -0.25, 0.95],
    [0, 0.22, 0.97],
  ] as V3[]
).map(([x, y, z]): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
});

/**
 * The ball as a little shaded sphere, redrawn while it rolls for its orientation: `roll` turns it
 * about the axis across the lane (it rolls away from the camera), `spin` about the direction of
 * travel (a hook ball turns sideways). Finger holes and a neon band show the motion.
 */
export class BallSkin {
  static SIZE = 20;
  /** straight to the graphics card: no canvas in between */
  data = new Uint8Array(BallSkin.SIZE * BallSkin.SIZE * 4);
  texture = new Texture({
    source: new BufferImageSource({
      resource: this.data,
      width: BallSkin.SIZE,
      height: BallSkin.SIZE,
      alphaMode: 'premultiplied-alpha',
    }),
  });
  rgb: [number, number, number] = [255, 63, 164];

  setColor(hex: string) {
    this.rgb = hexRgb(hex);
  }

  /** Paints the ball for the given angles (radians). */
  draw(roll: number, spin: number) {
    const d = this.data;
    // rolling away from the camera: the side we see turns upwards
    const cr = Math.cos(roll),
      sr = -Math.sin(roll),
      cs = Math.cos(spin),
      ss = Math.sin(spin);
    const [r0, g0, b0] = this.rgb;
    for (const { i, n, lit, shiny, dark } of BALL_PIXELS) {
      // into ball coordinates: undo the spin (about y), then the roll (about x)
      const x = cs * n[0] + ss * n[2];
      const z1 = -ss * n[0] + cs * n[2];
      const y = cr * n[1] + sr * z1;
      const z = -sr * n[1] + cr * z1;
      let r = r0 * lit,
        g = g0 * lit,
        b = b0 * lit;
      // the neon band (a great circle)
      if (Math.abs(0.8 * x + 0.6 * z) < 0.16) r = g = b = 255 * lit;
      for (const h of HOLES) {
        if (x * h[0] + y * h[1] + z * h[2] > 0.985) {
          r = 18;
          g = 7;
          b = 38;
        }
      }
      // highlight and outline
      if (shiny) r = g = b = 255;
      const k = dark ? 0.5 : 1;
      d[i] = Math.round(r * k);
      d[i + 1] = Math.round(g * k);
      d[i + 2] = Math.round(b * k);
      d[i + 3] = 255;
    }
    this.texture.source.update();
  }
}

// ------------------------------------------------------------------ stage

export interface Bowler {
  /** the avatar, seen from behind while throwing … */
  sprite: AvatarSprite;
  /** … and from the front in the reaction */
  front: AvatarSprite;
  color: string;
}

type Mode = 'idle' | 'aim' | 'runup' | 'roll' | 'after';

/** Something on the lanes: what is further away is painted first. */
class Thing extends Sprite {
  /** the further away, the smaller */
  depth = 0;
}

/** `from` on its way to `to` – and there in the end, so that the picture comes to rest. */
const ease = (from: number, to: number, k: number, near = 1e-4) =>
  Math.abs(to - from) < near ? to : from + (to - from) * Math.min(1, k);

export class BowlingStage extends Stage2D {
  mode: Mode = 'idle';
  t = 0;

  // layers
  lane = new Container();
  fx = new Container();
  /** the lanes, the pins' shadows (mine, then the neighbours') and the aiming line */
  alley = new Alley(5 * 10);
  objects = new Container<Thing>();
  pinTex!: Texture;
  pins: Thing[] = [];
  /** the neighbour lanes (ambient bowling, see SideLane) */
  side: SideLane[] = [];
  ballSkin = new BallSkin();
  ball = new Thing();
  bowlerSprite = new Thing();
  reaction: Sprite | null = null;
  reactionFront: AvatarSprite | null = null;
  reactionT = 0;
  effectStep: Step | null = null;
  effectT = 0;

  // state
  bowler: Bowler | null = null;
  /** start position on the approach (m) and the shown one (smoothed) */
  pos = 0;
  shownPos = 0;
  holding = false;
  armTarget = 0;
  arm = 0;
  /** live direction from the phone (as SwingThrow.angle / .offset), smoothed */
  /** null: no direction yet (before the top of the backswing) – no line while swinging */
  aim: { dir: number; off: number } | null = null;
  aimShown = { dir: 0, off: 0 };
  /** the phone is held still (X0): the throw can start */
  steady = false;
  runT = 0;
  bowlerY = STAND_Y;
  released = false;
  roll: RollResult | null = null;
  rollT = 0;
  rollAngle = 0;
  spinAngle = 0;
  standing: boolean[] = Array(10).fill(true);
  cam = { x: 0, y: AIM_CAM.y, h: AIM_CAM.h };
  onRollDone: (() => void) | null = null;
  rumbleAt = 0;
  crashed = false;
  /** something was set since the last picture */
  changed = true;
  /** the camera of the last picture, and the bowler's avatar (AvatarSprite.version) */
  private seen = { x: NaN, y: NaN, h: NaN, avatar: -1 };
  /** ball and pins as they stand (`standing`) and of the simulation, to be filled again and again */
  private still: number[] = [];
  private moving: number[] = [];

  constructor(parent: HTMLElement) {
    super(parent, { width: W, height: H, cls: 'bw-canvas' });
  }

  override start() {
    this.pinTex = pinTexture();
    this.owned.push(this.pinTex, this.ballSkin.texture);
    const { lanes, shadows, dots, line } = this.alley;
    this.lane.addChild(lanes, shadows, this.objects, dots, line);
    for (let i = 0; i < 10; i++) {
      const s = new Thing(this.pinTex);
      s.anchor.set(0.5, 1);
      this.pins.push(s);
      this.objects.addChild(s);
    }
    this.ball.texture = this.ballSkin.texture;
    this.ball.anchor.set(0.5);
    this.bowlerSprite.anchor.set(0.5, 1);
    this.objects.addChild(this.ball, this.bowlerSprite);
    this.ballSkin.draw(0, 0);
    // the neighbour lanes: somebody always bowls there
    for (const k of [-2, -1, 1, 2]) {
      const l = new SideLane(k * LANE_PITCH, this.t + 1 + Math.random() * 6);
      for (const s of l.pins) {
        s.texture = this.pinTex;
        this.objects.addChild(s);
      }
      this.objects.addChild(l.ball);
      this.side.push(l);
      this.owned.push(l.skin.texture);
    }
    // (nothing is in its place before the first turn)
    this.lane.visible = false;
    this.app.stage.addChild(this.lane, this.fx);
  }

  // ------------------------------------------------------------------ control

  /** A player's turn: behind the bowler at the start position, pins as they stand. */
  aimAt(bowler: Bowler, standing: boolean[], pos: number) {
    this.setBowler(bowler);
    this.stand(standing);
    this.roll = null;
    this.mode = 'aim';
    this.clearFx();
    this.pos = pos;
    this.shownPos = pos;
    this.holding = false;
    this.runT = 0;
    this.released = false;
    this.bowlerY = STAND_Y;
    this.arm = this.armTarget = 0;
    this.aim = null;
    this.aimShown = { dir: 0, off: 0 };
    this.steady = false;
    this.cam = { x: pos, y: AIM_CAM.y, h: AIM_CAM.h };
    this.rollAngle = 0;
    this.spinAngle = 0;
    this.ballSkin.draw(0, 0);
  }

  /** The pins that stand (also for a TV that comes in the middle of the game). */
  stand(standing: boolean[]) {
    this.standing = [...standing];
    this.still = [0, -10, ...PINS.flatMap(([x, y], i) => [x, y, standing[i] ? 0 : 1, 0])];
    this.changed = true;
  }

  /** The bowler stepped to another start position (◀ ▶). */
  setPos(pos: number) {
    this.pos = pos;
  }

  /** Touch down / up on the phone. */
  setHolding(on: boolean) {
    this.holding = on;
    this.changed = true;
    if (!on) {
      this.armTarget = 0;
      this.aim = null;
      this.steady = false;
    }
  }

  /** The phone is held still – or not any more. */
  setSteady(on: boolean) {
    this.steady = on;
  }

  /** Live from the phone: arm angle (0 = down, + = in front) and the current direction. */
  setArm(deg: number, dir: number | null = null, off = 0) {
    if (this.mode !== 'aim') return;
    this.armTarget = Math.max(-110, Math.min(60, deg));
    this.changed = true;
    if (dir === null) this.aim = null;
    else {
      // the line appears at the top of the backswing: start from its first value, then follow
      if (!this.aim) this.aimShown = { dir, off };
      this.aim = { dir, off };
    }
  }

  /** The finger lifted on the phone: the run-up starts right away. */
  release() {
    if (this.mode === 'aim') {
      this.mode = 'runup';
      this.runT = 0;
    }
  }

  /** Plays a roll (run-up unless it already runs, then the ball down the lane). */
  play(r: RollResult, bowler: Bowler, onDone: () => void) {
    this.setBowler(bowler);
    this.roll = r;
    this.onRollDone = onDone;
    this.stand(r.before);
    if (this.mode !== 'runup') {
      // no live swing seen (bot, time up, a TV that joined late): the canned run-up
      this.mode = 'runup';
      this.runT = 0;
      this.released = false;
      this.bowlerY = STAND_Y;
      this.clearFx();
    }
  }

  setBowler(b: Bowler) {
    this.ballSkin.setColor(b.color);
    if (this.bowler?.sprite === b.sprite) return;
    this.bowler = b;
    this.changed = true;
    b.sprite.set({ view: 'back', clip: 'idle', swing: { R: 0 } });
  }

  /** After the roll: the bowler turns around (back → front) and shows the reaction pose. */
  showReaction(front: AvatarSprite) {
    this.reaction?.destroy();
    const s = new Sprite(this.bowler ? avatarTexture(this.bowler.sprite) : Texture.EMPTY);
    s.anchor.set(0.5, 1);
    s.position.set(70, H - 4);
    s.scale.set(1.1);
    this.fx.addChild(s);
    this.reaction = s;
    this.reactionFront = front;
    this.reactionT = 0;
  }

  clearFx() {
    for (const c of [...this.fx.children]) c.destroy({ children: true });
    this.reaction = null;
    this.reactionFront = null;
    this.effectStep = null;
  }

  /** The effect and the turn-around after the roll. */
  celebrate(effect: RollResult['effect'], label: string, front: AvatarSprite | null) {
    if (effect) {
      this.effectStep = playEffect(this.fx, effect, label);
      this.effectT = 0;
    }
    if (front) this.showReaction(front);
  }

  // ------------------------------------------------------------------ frame

  override frame(dt: number) {
    this.t += dt;
    if (this.mode === 'idle') return false;
    this.lane.visible = true;
    const still = this.mode === 'aim' || this.mode === 'after';
    let changed = this.changed || !still || !!this.effectStep || !!this.reaction;
    this.changed = false;
    const was = this.shownPos + this.aimShown.dir + this.aimShown.off + this.arm;
    this.shownPos = ease(this.shownPos, this.pos, dt * 10);
    if (this.aim) {
      this.aimShown.dir = ease(this.aimShown.dir, this.aim.dir, dt * 12);
      this.aimShown.off = ease(this.aimShown.off, this.aim.off, dt * 12);
    }

    let ballAt: [number, number, number] | null = null;
    if (this.mode === 'aim') {
      this.arm = ease(this.arm, this.armTarget, dt * 18, 0.01);
      // the camera stays right behind the bowler
      this.cam.x = ease(this.cam.x, this.shownPos, dt * 8);
      ballAt = this.handPos(this.arm);
    } else if (this.mode === 'runup') {
      this.runT += dt;
      const t = this.runT;
      const k = Math.min(1, t / RELEASE_AT);
      this.bowlerY = STAND_Y + (FOUL_Y - STAND_Y) * (1 - (1 - k) * (1 - k));
      // the arm: back, then forward through the bottom
      this.arm =
        t < RELEASE_AT * 0.55
          ? -90 * (t / (RELEASE_AT * 0.55))
          : -90 + 110 * Math.min(1, (t - RELEASE_AT * 0.55) / (RELEASE_AT * 0.45));
      if (t >= RELEASE_AT && !this.released) {
        this.released = true;
        audio.knock();
      }
      // the ball rolls when the server's roll is there (it comes ~300 ms after the release)
      if (this.released && this.roll) this.startRoll();
      else ballAt = this.handPos(this.arm);
    }

    const r = this.roll;
    let f = this.still;
    if (r && (this.mode === 'roll' || this.mode === 'after')) {
      if (this.mode === 'roll') this.rollT += dt;
      const sim = r.sim;
      const dur = sim.frames.length / sim.fps;
      f = this.frameAt(Math.min(this.rollT, dur));
      this.followBall(f, dt);
      this.rollSounds(f, r);
      if (this.mode === 'roll' && this.rollT > dur + 0.3) {
        this.mode = 'after';
        this.onRollDone?.();
      }
    }
    if (this.shownPos + this.aimShown.dir + this.aimShown.off + this.arm !== was) changed = true;
    if (this.drawBowlerAvatar()) changed = true;
    const { seen, cam } = this;
    const ride = cam.x !== seen.x || cam.y !== seen.y || cam.h !== seen.h;
    if (ride) {
      changed = true;
      Object.assign(seen, cam);
      this.alley.look(cam);
    }
    this.side.forEach((l, i) => {
      const moved = l.tick(dt, this.t);
      if (moved || ride) this.drawSide(l, (i + 1) * 10);
      if (moved) changed = true;
    });
    if (!changed) return false;

    this.drawPins(f);
    this.drawBowler();
    this.drawBall(f, ballAt, dt);
    this.drawAim();
    this.keepOrder();

    if (this.effectStep) {
      this.effectT += dt;
      if (!this.effectStep(this.effectT)) this.effectStep = null;
    }
    this.tickReaction(dt);
    return true;
  }

  /** Where the hand (with the ball) is for an arm angle: x, y, z in the world. */
  handPos(armDeg: number): [number, number, number] {
    const a = (armDeg * Math.PI) / 180;
    return [this.shownPos, this.bowlerY + Math.sin(a) * ARM_L, SHOULDER_Z - Math.cos(a) * ARM_L];
  }

  startRoll() {
    this.mode = 'roll';
    this.rollT = 0;
    this.crashed = false;
    this.rumbleAt = 0;
    this.rollAngle = 0;
    this.spinAngle = 0;
    this.lastBall = null;
  }

  /** The simulation frame at the current time (interpolated; valid until the next call). */
  frameAt(t: number): number[] {
    const sim = this.roll!.sim;
    const fi = t * sim.fps;
    const i = Math.min(sim.frames.length - 1, Math.floor(fi));
    const j = Math.min(sim.frames.length - 1, i + 1);
    const k = fi - i;
    const a = sim.frames[i];
    const b = sim.frames[j];
    const out = this.moving;
    out.length = a.length;
    for (let n = 0; n < a.length; n++) {
      // fall directions don't interpolate across ±π
      const dir = n >= SIM_BALL && (n - SIM_BALL) % SIM_PIN === 3;
      out[n] = dir ? b[n] : a[n] + (b[n] - a[n]) * k;
    }
    return out;
  }

  followBall(f: number[], dt: number) {
    const k = dt * 3.2;
    const ty = Math.min(HEAD_PIN - 3.4, Math.max(AIM_CAM.y, f[1] - ROLL_CAM.back));
    this.cam.y = ease(this.cam.y, ty, k);
    this.cam.h = ease(this.cam.h, ROLL_CAM.h, k);
    this.cam.x = ease(this.cam.x, f[0] * 0.5, k);
  }

  rollSounds(f: number[], r: RollResult) {
    const sim = r.sim;
    const fi = this.rollT * sim.fps;
    if (f[1] < PIT && this.mode === 'roll' && this.rollT >= this.rumbleAt) {
      this.rumbleAt = this.rollT + 0.09;
      audio.noise({ dur: 0.12, vol: Math.abs(f[0]) > LANE_HALF ? 0.05 : 0.08, lp: 260 });
    }
    if (!this.crashed && sim.hitAt >= 0 && fi >= sim.hitAt) {
      this.crashed = true;
      crash(r.knocked);
    }
  }

  /** Projects a world point (x across, y down the lane, z up): screen x, y and pixels per metre. */
  proj(x: number, y: number, z = 0): [number, number, number] {
    const d = Math.max(0.35, y - this.cam.y);
    return [W / 2 + ((x - this.cam.x) * F) / d, HORIZON + ((this.cam.h - z) * F) / d, F / d];
  }

  drawPins(f: number[]) {
    for (let i = 0; i < 10; i++) {
      const o = SIM_BALL + i * SIM_PIN;
      this.placePin(this.pins[i], i, f[o], f[o + 1], f[o + 2], f[o + 3]);
    }
  }

  /** A neighbour lane: its pins (shadows from `first` on) and its ball. */
  drawSide(l: SideLane, first: number) {
    for (let i = 0; i < 10; i++) {
      const s = l.pins[i];
      if (l.gone[i]) {
        s.visible = false;
        this.alley.setShadow(first + i, null);
      } else {
        const [x, y] = PINS[i];
        this.placePin(s, first + i, l.ox + x, y, l.tilt[i], l.dir[i], 0xd6cff0);
      }
    }
    const b = l.ball;
    const at = l.ballAt();
    if (!at || at[1] - this.cam.y < NEAR) {
      b.visible = false;
      return;
    }
    const [sx, sy, k] = this.proj(at[0], at[1], BALL_R + at[2]);
    b.visible = sx > -20 && sx < W + 20;
    if (!b.visible) return;
    l.paintBall();
    b.position.set(sx, sy);
    b.scale.set((BALL_R * 2 * k) / BallSkin.SIZE);
    b.depth = -at[1] + 0.01;
  }

  /**
   * Paints the things in the order of their depth. They are only sorted when one passed another
   * (the ball a pin): after that Pixi has to build the whole picture anew.
   */
  private keepOrder() {
    const { children } = this.objects;
    let last = -Infinity;
    let sorted = true;
    for (const c of children) {
      if (!c.visible) continue;
      if (c.depth < last) {
        sorted = false;
        break;
      }
      last = c.depth;
    }
    if (sorted) return;
    for (const c of children) c.zIndex = c.depth;
    this.objects.sortChildren();
  }

  /** A pin sprite at x, y on the lane: standing, or lying (tilt 1) towards dir; its shadow (`i`). */
  placePin(
    s: Thing,
    i: number,
    px: number,
    py: number,
    tilt: number,
    dir: number,
    tint = 0xffffff,
  ) {
    const [sx, sy, k] = this.proj(px, py, 0);
    // in the pit, behind the camera or off screen (neighbour lanes)
    s.visible = py <= PIT + 0.4 && py - this.cam.y >= NEAR && sx >= -20 && sx <= W + 20;
    this.alley.setShadow(i, s.visible && tilt < 0.5 ? { x: px, y: py } : null);
    if (!s.visible) return;
    const scale = (0.38 * k) / PIN_TEX_H;
    s.position.set(sx, sy);
    s.depth = -py;
    // lying pins: turned to the side they fell to, foreshortened when they fell along the lane
    const side = Math.sin(dir);
    s.rotation =
      tilt * (Math.PI / 2) * (side >= 0 ? 1 : -1) * Math.min(1, Math.abs(side) * 1.5 + 0.35);
    s.scale.set(scale, scale * (1 - tilt * 0.55 * Math.abs(Math.cos(dir))));
    s.tint = tilt > 0.99 ? 0xb8b0d8 : tint;
  }

  /** The bowler's avatar; true when it looks different now. */
  private drawBowlerAvatar(): boolean {
    // it walks the run-up, the right arm swings the ball (back: −, forward: +)
    const sp = this.bowler?.sprite;
    if (!sp) return false;
    const walking = this.mode === 'runup' && !this.released;
    sp.set({
      view: 'back',
      clip: walking ? 'walk' : 'idle',
      t: walking ? this.runT : 0,
      speed: 1.3,
      swing: this.mode === 'aim' || this.mode === 'runup' ? { R: this.arm } : null,
    });
    const texture = avatarTexture(sp);
    if (this.bowlerSprite.texture === texture && sp.version === this.seen.avatar) return false;
    this.bowlerSprite.texture = texture;
    this.seen.avatar = sp.version;
    return true;
  }

  /** The bowler (from behind), standing at the start position or stepping to the foul line. */
  drawBowler() {
    const s = this.bowlerSprite;
    const y = this.bowlerY;
    if (!this.bowler || y - this.cam.y < 0.5) {
      s.visible = false;
      return;
    }
    s.visible = true;
    // the ball is held at the right side of the body
    const bob =
      this.mode === 'runup' && !this.released ? Math.abs(Math.sin(this.runT * 16)) * 0.04 : 0;
    const [sx, sy, k] = this.proj(this.shownPos - HAND_X, y, bob);
    s.position.set(sx, sy);
    s.scale.set((BOWLER_H * k) / s.texture.height);
    s.depth = -y;
  }

  drawBall(f: number[], held: [number, number, number] | null, dt: number) {
    const b = this.ball;
    if (held) {
      // in the hand: in front of the body when swung back (closer to the camera)
      const [hx, hy, hz] = held;
      const [sx, sy, k] = this.proj(hx, hy, hz);
      b.visible = hy - this.cam.y > 0.4;
      b.position.set(sx, sy);
      b.scale.set((BALL_R * 2 * k) / BallSkin.SIZE);
      b.depth = -hy + (hy < this.bowlerY ? 0.05 : -0.05);
      return;
    }
    const bx = f[0];
    const by = f[1];
    if (by > PIT + 0.3 || by - this.cam.y < 0.4 || !this.roll) {
      b.visible = false;
      return;
    }
    b.visible = true;
    const inGutter = Math.abs(bx) > LANE_HALF;
    const z =
      (inGutter ? -0.05 : 0) +
      (this.roll.loft && by < 3 ? Math.abs(Math.sin(by * 1.6)) * 0.25 * (1 - by / 3) : 0);
    const [sx, sy, k] = this.proj(bx, by, z + BALL_R);
    b.position.set(sx, sy);
    b.scale.set((BALL_R * 2 * k) / BallSkin.SIZE);
    b.depth = -by + 0.01;
    // it rolls forward (slowed down for the eye – 60 fps can't show 60 rad/s); spin turns it sideways
    const dist = Math.hypot(bx - (this.lastBall?.[0] ?? bx), by - (this.lastBall?.[1] ?? by));
    this.lastBall = [bx, by];
    if (this.mode === 'roll' && by < PIT) {
      this.rollAngle += dist * 1.6;
      this.spinAngle += spinOf(this.roll.info.spin) * dt;
      this.ballSkin.draw(this.rollAngle, this.spinAngle);
    }
  }

  lastBall: [number, number] | null = null;

  /** The aiming line: from the ball to the pins – dotted while aiming, solid red while swinging. */
  drawAim() {
    const live = this.holding || this.mode === 'runup';
    const on = this.mode === 'aim' || (this.mode === 'runup' && !this.released);
    // while swinging the line only exists from the top of the backswing on (X1)
    const at =
      on && (this.aim || !live)
        ? aimAtPins(this.aimShown.dir, this.aimShown.off, this.shownPos)
        : null;
    this.alley.setAim(at, live);
  }

  /** The turn-around: the back narrows, the front widens (a quick flip), then a little hop. */
  tickReaction(dt: number) {
    const s = this.reaction;
    if (!s) return;
    this.reactionT += dt;
    const t = this.reactionT;
    const base = 1.1;
    if (t < 0.18) s.scale.set(base * (1 - t / 0.18), base);
    else {
      if (this.reactionFront) s.texture = avatarTexture(this.reactionFront);
      s.scale.set(base * Math.min(1, (t - 0.18) / 0.18), base);
      if (t > 0.36) s.y = H - 4 - Math.abs(Math.sin((t - 0.36) * 5)) * 6;
    }
  }

  override destroy() {
    super.destroy();
    this.ready.then(() => this.alley.destroy());
  }
}

/**
 * A neighbour lane with somebody bowling on it (just the ball – it comes from the foul line):
 * a ball every few seconds, mostly into the pins, sometimes into the gutter; the pins it hits
 * fall, the second ball goes at what is left, then the pinsetter puts up a new set.
 */
export class SideLane {
  pins: Thing[] = [];
  tilt: number[] = Array(10).fill(0);
  dir: number[] = Array(10).fill(0);
  /** pins swept off the deck (after the first ball) */
  gone: boolean[] = Array(10).fill(false);
  /** when each knocked pin starts to fall, and to which side */
  fallAt: (number | null)[] = Array(10).fill(null);
  skin = new BallSkin();
  ball = new Thing();
  roll: {
    x0: number;
    hook: number;
    y: number;
    speed: number;
    gutter: number;
    hit: boolean;
  } | null = null;
  ballNo = 0;
  next: number;
  sweepAt: number | null = null;
  angle = 0;
  now = 0;

  ox: number;

  constructor(ox: number, first: number) {
    this.ox = ox;
    this.next = first;
    for (let i = 0; i < 10; i++) {
      const s = new Thing();
      s.anchor.set(0.5, 1);
      this.pins.push(s);
    }
    this.skin.setColor(
      ['#3fd0ff', '#7dff6a', '#ffb13b', '#b66bff', '#ff5a5a'][Math.floor(Math.random() * 5)],
    );
    this.skin.draw(0, 0);
    this.ball.texture = this.skin.texture;
    this.ball.anchor.set(0.5);
    this.ball.visible = false;
  }

  /** The ball's position on the lane (x, y, z), null when none rolls. */
  ballAt(): [number, number, number] | null {
    const r = this.roll;
    if (!r || r.y > PIT + 0.2) return null;
    const k = Math.max(0, r.y) / HEAD_PIN;
    let x = r.x0 + r.hook * k * k;
    if (r.gutter) x += (r.gutter * (LANE_HALF + GUTTER / 2) - x) * Math.min(1, k * 2.2);
    return [this.ox + x, r.y, r.gutter && k > 0.3 ? -0.05 : 0];
  }

  /** Paints the ball the way it turned. */
  paintBall() {
    this.skin.draw(this.angle, (this.roll?.hook ?? 0) * 0.6);
  }

  /** Goes on; true when something moved. */
  tick(dt: number, now: number): boolean {
    this.now = now;
    let moved = false;
    // falling pins
    for (let i = 0; i < 10; i++) {
      const at = this.fallAt[i];
      if (at === null || now < at || this.tilt[i] === 1) continue;
      this.tilt[i] = Math.min(1, this.tilt[i] + dt * 4.5);
      moved = true;
    }
    const r = this.roll;
    if (r) {
      r.y += r.speed * dt;
      this.angle += r.speed * dt * 1.6;
      moved = true;
      if (!r.hit && r.y >= HEAD_PIN - 0.1) {
        r.hit = true;
        this.knock(r);
      }
      if (r.y > PIT + 0.3) {
        this.roll = null;
        this.sweepAt = now + 1.6;
      }
    } else if (this.sweepAt !== null && now >= this.sweepAt) {
      this.sweepAt = null;
      moved = true;
      const left = this.tilt.some((t, i) => !this.gone[i] && t === 0);
      if (this.ballNo === 1 && left) {
        // the fallen pins are swept away, the second ball goes at the rest
        for (let i = 0; i < 10; i++) if (this.tilt[i] > 0) this.gone[i] = true;
        this.next = now + 1.2 + Math.random() * 1.5;
      } else {
        this.reset();
        this.next = now + 3 + Math.random() * 7;
      }
    } else if (this.sweepAt === null && now >= this.next) {
      this.launch();
      moved = true;
    }
    return moved;
  }

  launch() {
    this.ballNo++;
    const gutter = Math.random() < 0.08 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    this.roll = {
      x0: (Math.random() - 0.5) * 0.5,
      hook: (Math.random() - 0.5) * 0.45,
      y: -0.2,
      speed: 6 + Math.random() * 3,
      gutter,
      hit: false,
    };
    this.next = Infinity;
  }

  /** The ball reaches the pins: the ones near its line fall, more the straighter it hits. */
  knock(r: NonNullable<SideLane['roll']>) {
    if (r.gutter) return;
    const bx = r.x0 + r.hook;
    const standing = PINS.map((_, i) => i).filter((i) => !this.gone[i] && this.tilt[i] === 0);
    // a strike now and then, otherwise the pins closest to the ball's line (with some luck)
    const strike = this.ballNo === 1 && Math.abs(bx) < 0.12 && Math.random() < 0.45;
    const score = (i: number) => Math.abs(PINS[i][0] - bx) + Math.random() * 0.35;
    const order = standing.sort((a, b) => score(a) - score(b));
    const n = strike
      ? order.length
      : Math.min(order.length, Math.round(order.length * (0.35 + Math.random() * 0.6)));
    for (const i of order.slice(0, n)) {
      const [px, py] = PINS[i];
      this.fallAt[i] = this.now + (py - HEAD_PIN) * 0.25 + Math.random() * 0.12;
      // away from the ball, mostly backwards
      this.dir[i] = Math.atan2(px - bx + (Math.random() - 0.5) * 0.3, 0.6);
    }
  }

  reset() {
    this.ballNo = 0;
    this.tilt.fill(0);
    this.gone.fill(false);
    this.fallAt.fill(null);
  }
}

/** Pins crashing: a burst of wooden knocks, more pins = more noise. */
function crash(n: number) {
  const c = audio.ctx;
  if (!c) return;
  const t0 = c.currentTime;
  audio.noise({ t: t0, dur: 0.25 + n * 0.04, vol: 0.12 + n * 0.02, hp: 1200 });
  for (let i = 0; i < Math.max(2, n); i++) {
    const t = t0 + i * 0.035 + Math.random() * 0.05;
    audio.tone({
      freq: 380 + Math.random() * 500,
      slide: 140,
      t,
      dur: 0.08,
      vol: 0.12,
      wave: 'triangle',
    });
  }
}
