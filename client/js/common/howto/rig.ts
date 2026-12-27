/**
 * The 3D picture of a how-to animation (script.ts): a low-poly phone with the game pad on its
 * screen, two hands that hold it with their thumbs on the screen, and for Kanu-Cup a paddle and
 * water. `set(pose)` puts everything where the pose says.
 */
import {
  Container3D,
  Geo,
  Mesh3D,
  PhongMaterial,
  rgbOf,
  shade,
  Stage3D,
  type RGB,
  type StageOptions,
} from '../3d/index.js';
import type { PadLayout, Pose, Script, Thumb } from './script.js';

/** sideways: 2 wide, 0.95 high, 0.12 thick; the screen faces +z */
const W = 2;
const H = 0.95;
const D = 0.12;
/** the screen inside the frame */
const SW = 1.82;
const SH = 0.82;
const FRONT = D / 2;

const SKIN = rgbOf(0xf2b98a);
const BODY = rgbOf(0x2a2a36);
const SCREEN = rgbOf(0x16243f);
const RING = rgbOf(0x4a5a80);
const KNOB = rgbOf(0xd8dcf0);
const WOOD = rgbOf(0xb07a3e);
const WATER = rgbOf(0x1d5a94);

/** the panel the view stands on, in the colour of the theme (shared/themes.ts) */
const panelColour = () =>
  parseInt(
    getComputedStyle(document.documentElement).getPropertyValue('--panel').trim().slice(1),
    16,
  ) || 0;

/** The stage a how-to plays on: a small view, lit from the top left. */
export function howtoStage(parent: HTMLElement): StageOptions {
  return {
    parent,
    scale: 1,
    background: panelColour(),
    sky: 0xffffff,
    groundLight: 0x7060a0,
    sun: { intensity: 1.1, from: { x: -3, y: 6, z: 5 }, to: { x: 0, y: 0, z: 0 } },
    fov: 34,
    near: 0.2,
    far: 40,
  };
}

const material = () =>
  new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    flatShading: true,
    doubleSided: true,
    shininess: 6,
    specularStrength: 0.1,
  });

/** A box from two corners in any order (mirrored hands stay right). */
function box(g: Geo, a: number[], b: number[], c: RGB, top?: RGB) {
  g.box(
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.max(a[2], b[2]),
    c,
    top,
  );
  // Geo.box has no bottom
  const x0 = Math.min(a[0], b[0]),
    x1 = Math.max(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const z0 = Math.min(a[2], b[2]),
    z1 = Math.max(a[2], b[2]);
  g.poly(
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    shade(c, 0.7),
  );
}

/** A flat disc facing +z. */
function disc(g: Geo, x: number, y: number, z: number, r: number, c: RGB, sides = 14) {
  g.poly(
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    }),
    c,
  );
}

/** A short cylinder facing +z (a button, a stick's knob). */
function puck(g: Geo, r: number, h: number, c: RGB, sides = 14) {
  disc(g, 0, 0, h, r, c, sides);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2,
      a1 = ((i + 1) / sides) * Math.PI * 2;
    g.poly(
      [
        [Math.cos(a0) * r, Math.sin(a0) * r, 0],
        [Math.cos(a1) * r, Math.sin(a1) * r, 0],
        [Math.cos(a1) * r, Math.sin(a1) * r, h],
        [Math.cos(a0) * r, Math.sin(a0) * r, h],
      ],
      shade(c, 0.75),
    );
  }
}

const sx = (x: number) => (x * SW) / 2;
const sy = (y: number) => (y * SH) / 2;

function phoneGeo(screen: PadLayout) {
  const g = new Geo();
  box(g, [-W / 2, -H / 2, -FRONT], [W / 2, H / 2, FRONT], BODY);
  g.poly(
    [
      [-SW / 2, -SH / 2, FRONT + 0.002],
      [SW / 2, -SH / 2, FRONT + 0.002],
      [SW / 2, SH / 2, FRONT + 0.002],
      [-SW / 2, SH / 2, FRONT + 0.002],
    ],
    SCREEN,
  );
  // the camera on the top edge (sideways: the left end), so up and down can be told apart
  disc(g, -W / 2 + 0.05, 0, FRONT + 0.003, 0.018, rgbOf(0x000000), 8);
  for (const s of screen.sticks ?? []) {
    disc(g, sx(s.x), sy(s.y), FRONT + 0.004, 0.3, RING, 20);
    disc(g, sx(s.x), sy(s.y), FRONT + 0.005, 0.26, SCREEN, 20);
  }
  return g.build();
}

/**
 * One hand, `s` = -1 left, 1 right: wraps the end of the phone like a mitten – palm and fingers
 * behind it, the ball of the thumb at the lower corner in front.
 */
function handGeo(s: number) {
  const g = new Geo();
  const e = (s * W) / 2;
  const X = (d: number) => e + s * d; // d > 0: outwards from the phone's end
  const palm = shade(SKIN, 0.9);
  // palm behind the end of the phone
  box(g, [X(-0.45), -0.44, -FRONT - 0.22], [X(0.18), 0.32, -FRONT], palm);
  // the edge of the hand round the phone's end
  box(g, [X(-0.03), -0.5, -FRONT - 0.22], [X(0.21), 0.3, FRONT + 0.04], SKIN);
  // fingers on the back, the index finger's tip curling over the top edge
  for (let i = 0; i < 4; i++) {
    const y0 = 0.32 - i * 0.18;
    box(g, [X(-0.66 + i * 0.06), y0 - 0.15, -FRONT - 0.1], [X(-0.3), y0, -FRONT], palm);
  }
  box(g, [X(-0.52), H / 2 - 0.02, -FRONT - 0.07], [X(-0.2), H / 2 + 0.08, FRONT - 0.02], SKIN);
  // the ball of the thumb on the front, at the lower corner
  box(g, [X(-0.14), -0.56, -FRONT], [X(0.21), -0.08, FRONT + 0.13], SKIN);
  return g.build();
}

/** Wrist and forearm (with a sleeve), along -y from 0; turned towards the viewer by the rig. */
function armGeo(sleeve: RGB) {
  const g = new Geo();
  box(g, [-0.17, -0.5, -0.15], [0.17, 0.05, 0.15], SKIN);
  box(g, [-0.22, -1.8, -0.2], [0.22, -0.45, 0.2], sleeve, shade(sleeve, 1.15));
  return g.build();
}

function thumbGeo() {
  const g = new Geo();
  // along +z from 0 to 1 (scaled to the length), a little wider at the base
  g.tube(0.095, 7, SKIN, shade(SKIN, 1.12));
  return g.build();
}

function paddleGeo(blade: RGB) {
  const g = new Geo();
  box(g, [-2.1, -0.035, -0.035], [2.1, 0.035, 0.035], WOOD);
  for (const s of [-1, 1]) box(g, [s * 1.95, -0.2, -0.02], [s * 2.55, 0.2, 0.02], blade);
  return g.build();
}

function waterGeo() {
  const g = new Geo();
  g.poly(
    [
      [-12, 0, 4],
      [12, 0, 4],
      [12, 0, -12],
      [-12, 0, -12],
    ],
    WATER,
  );
  return g.build();
}

interface ThumbNode {
  yaw: Container3D;
  pitch: Container3D;
  tip: Container3D;
}

const R = Math.PI / 180;

export class HowToRig {
  /** the phone's place (position) → yaw → pitch → roll (turn and tilt) */
  private place = new Container3D();
  private yawN = new Container3D();
  private pitchN = new Container3D();
  private roll = new Container3D();
  private hands = new Container3D();
  private thumbs: [ThumbNode, ThumbNode];
  private arms: { node: Container3D; s: number }[] = [];
  private knobs: Mesh3D[] = [];
  private buttons: Mesh3D[] = [];
  private screen: PadLayout;

  constructor(stage: Stage3D, script: Script) {
    this.screen = script.screen;
    const mat = material();
    const root = stage.view.root;
    root.addChild(this.place);
    this.place.addChild(this.yawN);
    this.yawN.addChild(this.pitchN);
    this.pitchN.addChild(this.roll);
    this.roll.addChild(new Mesh3D({ geometry: phoneGeo(script.screen), material: mat }));

    const knob = new Geo();
    puck(knob, 0.15, 0.04, KNOB);
    const knobGeo = knob.build();
    for (const s of script.screen.sticks ?? []) {
      const m = new Mesh3D({ geometry: knobGeo, material: mat });
      m.position.set(sx(s.x), sy(s.y), FRONT);
      this.roll.addChild(m);
      this.knobs.push(m);
    }
    for (const b of script.screen.buttons ?? []) {
      const g = new Geo();
      puck(g, b.r ?? 0.24, 0.06, rgbOf(b.color ?? 0xff4057), 16);
      const m = new Mesh3D({ geometry: g.build(), material: mat });
      m.position.set(sx(b.x), sy(b.y), FRONT);
      this.roll.addChild(m);
      this.buttons.push(m);
    }

    const sleeve = rgbOf(script.sleeve ?? 0x4a8cff);
    this.roll.addChild(this.hands);
    const tg = thumbGeo();
    const ag = armGeo(sleeve);
    const thumb = (s: number): ThumbNode => {
      this.hands.addChild(new Mesh3D({ geometry: handGeo(s), material: mat }));
      // the forearm goes down and towards the viewer (the body)
      // (the outer node keeps it hanging down however the phone is turned, see set)
      const arm = new Container3D();
      const fore = new Mesh3D({ geometry: ag, material: mat });
      fore.rotation.x = -0.6;
      arm.addChild(fore);
      arm.position.set((s * W) / 2 + s * 0.1, -0.5, -0.06);
      this.hands.addChild(arm);
      this.arms.push({ node: arm, s });
      const yaw = new Container3D();
      const pitch = new Container3D();
      const tip = new Container3D();
      tip.addChild(new Mesh3D({ geometry: tg, material: mat }));
      yaw.position.set((s * W) / 2 - s * 0.04, -0.26, FRONT + 0.1);
      yaw.addChild(pitch);
      pitch.addChild(tip);
      this.hands.addChild(yaw);
      return { yaw, pitch, tip };
    };
    this.thumbs = [thumb(-1), thumb(1)];

    if (script.paddle) {
      const p = new Mesh3D({
        geometry: paddleGeo(rgbOf(script.sleeve ?? 0xff4057)),
        material: mat,
      });
      p.position.set(0, 0.02, -FRONT - 0.1);
      this.hands.addChild(p);
      const water = new Mesh3D({ geometry: waterGeo(), material: mat });
      water.position.set(0, -1.45, 0);
      root.addChild(water);
    }

    // the paddle swings wide: further away
    const cam = stage.view.camera;
    // (from the side a little, so that pulling it towards you can be seen)
    if (script.paddle) cam.position.set(1.7, 1.5, 5.8);
    else cam.position.set(0.45, 1.0, 4.6);
    cam.lookAt({ x: 0, y: -0.3, z: 0 });
  }

  /** Puts everything where the pose says. */
  set(p: Pose) {
    this.place.position.set(p.x, p.y, p.z);
    this.yawN.rotation.y = p.yaw * R;
    this.pitchN.rotation.x = -p.pitch * R;
    const roll = (-(1 - p.turn) * 90 + p.tilt) * R;
    this.roll.rotation.z = roll;
    for (const a of this.arms) a.node.rotation.z = a.s * 0.15 - roll;

    this.hands.visible = p.grip > 0.01;
    // the hands come up from below the phone (its own "below": it is sideways by then)
    this.hands.position.set(0, -(1 - p.grip) * 2.6, (1 - p.grip) * 0.8);
    this.aim(this.thumbs[0], p.left);
    this.aim(this.thumbs[1], p.right);

    // a stick's knob follows the thumb that is on it
    (this.screen.sticks ?? []).forEach((s, i) => {
      const th = [p.left, p.right].find(
        (t) => t.press > 0.6 && Math.hypot(t.x - s.x, t.y - s.y) < 0.6,
      );
      let dx = th ? sx(th.x - s.x) : 0;
      let dy = th ? sy(th.y - s.y) : 0;
      const d = Math.hypot(dx, dy);
      if (d > 0.13) {
        dx *= 0.13 / d;
        dy *= 0.13 / d;
      }
      this.knobs[i].position.set(sx(s.x) + dx, sy(s.y) + dy, FRONT);
    });
    // a button sinks under a pressing thumb
    (this.screen.buttons ?? []).forEach((b, i) => {
      const th = [p.left, p.right].find((t) => Math.hypot(t.x - b.x, t.y - b.y) < 0.3);
      const k = th ? th.press : 0;
      this.buttons[i].scale.set(1, 1, 1 - 0.7 * k);
    });
  }

  /** The thumb from its base at the hand to its tip on (or above) the screen. */
  private aim(n: ThumbNode, t: Thumb) {
    const tx = sx(t.x),
      ty = sy(t.y),
      tz = FRONT + 0.075 + (1 - t.press) * 0.12;
    const b = n.yaw.position;
    const dx = tx - b.x,
      dy = ty - b.y,
      dz = tz - b.z;
    const flat = Math.hypot(dx, dz);
    n.yaw.rotation.y = Math.atan2(dx, dz);
    n.pitch.rotation.x = -Math.atan2(dy, flat);
    n.tip.scale.set(1, 1, Math.hypot(dx, dy, dz));
  }
}
