/**
 * The Darts stage on the TV (PixiJS, rendered at 480×270 and scaled up pixelated): a dark arena
 * with spotlights, the board at the back wall, the thrower at the oche (seen from behind) and the
 * crowd in the foreground – silhouettes and the other players' avatars – that cheers, claps and
 * groans with every dart.
 *
 * - aim:   a ring around the field the player goes for; it turns green when the phone is held
 *          still and ready (the hall goes quiet)
 * - throw: the dart flies from the thrower's hand into the board (or bounces off the wall), sticks
 *          and wobbles; the score pops up
 * - big moments: the camera zooms in on the dart like a TV broadcast, then back out to the crowd
 */
import { Application, Container, Graphics, Sprite, Texture, TextureSource } from '/vendor/pixi.mjs';
import { audio } from '/js/common/audio.js';
import {
  R_BOARD,
  R_BULL25,
  R_BULL50,
  R_DOUBLE_IN,
  R_DOUBLE_OUT,
  R_TRIPLE_IN,
  R_TRIPLE_OUT,
  SECTORS,
  BIG,
  type DartThrow,
} from '/shared/games/darts.js';
import {
  ease,
  NEON,
  particles,
  pixelText,
  playEffect,
  scorePop,
  W,
  H,
  type Step,
} from './effects.js';

/** the board's centre on the stage and pixels per millimetre */
export const BX = 168;
export const BY = 110;
export const S = 0.46;
/** where the dart leaves the thrower's hand */
const HAND: [number, number] = [86, 188];
const THROWER_X = 62;
const THROWER_FEET = 262;
const THROWER_H = 96;
/** seconds the dart is in the air */
const FLIGHT = 0.42;

export const toStage = (x: number, y: number): [number, number] => [BX + x * S, BY - y * S];

const hexNum = (hex: string) => parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);

// ------------------------------------------------------------------ the board

/** The dartboard in stage pixels around (0, 0), drawn as vector shapes (stays sharp when zoomed). */
function drawBoard(g: Graphics) {
  const arc = (r0: number, r1: number, a0: number, a1: number, color: number) => {
    const pts: number[] = [];
    const steps = Math.max(3, Math.ceil(((a1 - a0) * 180) / Math.PI / 1.5));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push(Math.sin(a) * r1 * S, -Math.cos(a) * r1 * S);
    }
    for (let i = steps; i >= 0; i--) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push(Math.sin(a) * r0 * S, -Math.cos(a) * r0 * S);
    }
    g.poly(pts).fill(color);
  };
  // surround with a ring light
  g.circle(0, 0, R_BOARD * S + 8).fill({ color: 0xffffff, alpha: 0.06 });
  g.circle(0, 0, R_BOARD * S + 4).fill({ color: 0xffffff, alpha: 0.12 });
  g.circle(0, 0, R_BOARD * S + 1).fill(0xd9d2ee);
  g.circle(0, 0, R_BOARD * S).fill(0x141018);
  const BLACK = 0x1d1822;
  const CREAM = 0xeadcbc;
  const RED = 0xd8343a;
  const GREEN = 0x1f9e4a;
  for (let i = 0; i < 20; i++) {
    const a0 = ((i * 18 - 9) * Math.PI) / 180;
    const a1 = a0 + (18 * Math.PI) / 180;
    const dark = i % 2 === 0;
    arc(R_BULL25, R_TRIPLE_IN, a0, a1, dark ? BLACK : CREAM);
    arc(R_TRIPLE_IN, R_TRIPLE_OUT, a0, a1, dark ? RED : GREEN);
    arc(R_TRIPLE_OUT, R_DOUBLE_IN, a0, a1, dark ? BLACK : CREAM);
    arc(R_DOUBLE_IN, R_DOUBLE_OUT, a0, a1, dark ? RED : GREEN);
  }
  // the wire (thin, silver) and the bull
  for (const r of [R_TRIPLE_IN, R_TRIPLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT])
    g.circle(0, 0, r * S).stroke({ width: 0.4, color: 0xb9b3c9, alpha: 0.7 });
  for (let i = 0; i < 20; i++) {
    const a = ((i * 18 - 9) * Math.PI) / 180;
    g.moveTo(Math.sin(a) * R_BULL25 * S, -Math.cos(a) * R_BULL25 * S)
      .lineTo(Math.sin(a) * R_DOUBLE_OUT * S, -Math.cos(a) * R_DOUBLE_OUT * S)
      .stroke({ width: 0.4, color: 0xb9b3c9, alpha: 0.6 });
  }
  g.circle(0, 0, R_BULL25 * S).fill(GREEN);
  g.circle(0, 0, R_BULL50 * S).fill(RED);
  g.circle(0, 0, R_BULL25 * S).stroke({ width: 0.4, color: 0xb9b3c9, alpha: 0.7 });
}

/** A dart as seen in the board: the tip at (0, 0), the flights towards the thrower (lower left). */
function dartGfx(color: number): Graphics {
  const g = new Graphics();
  // barrel and shaft
  g.moveTo(0, 0).lineTo(-3, 4).stroke({ width: 2, color: 0xc8c8d8 });
  g.moveTo(-1, 1).lineTo(-2, 3).stroke({ width: 1, color: 0xffffff });
  g.moveTo(-3, 4).lineTo(-6, 8).stroke({ width: 1, color: 0x3a3048 });
  // flights (an X seen from behind)
  g.poly([-6, 8, -13, 6, -10, 10]).fill(color);
  g.poly([-6, 8, -8, 15, -10, 10]).fill(color);
  g.poly([-6, 8, -10, 10, -9, 12]).fill({ color: 0x000000, alpha: 0.35 });
  g.rect(0, 0, 1, 1).fill(0xffffff);
  return g;
}

// ------------------------------------------------------------------ crowd sounds

let crowdBus: GainNode | null = null;
let murmurGain: GainNode | null = null;

/** A long, filtered noise with an envelope – a crowd roaring (level 0…1). */
function cheer(level: number, dur = 2.6) {
  const c = audio.ctx;
  if (!c || !audio.noiseBuf) return;
  const t0 = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = audio.noiseBuf;
  src.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900 + level * 500;
  bp.Q.value = 0.6;
  const g = c.createGain();
  const vol = 0.05 + level * 0.13;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.25);
  g.gain.setValueAtTime(vol, t0 + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp).connect(g).connect(audio.sfxBus);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.05);
  // whistles
  if (level > 0.55)
    for (let i = 0; i < Math.round(level * 4); i++) {
      const t = t0 + 0.2 + Math.random() * dur * 0.5;
      const f = 1700 + Math.random() * 700;
      audio.tone({
        freq: f,
        slide: f * 1.35,
        t,
        dur: 0.35,
        wave: 'sine',
        vol: 0.035,
        vibrato: true,
      });
    }
  clap(level, dur * 0.8);
}

/** Applause: many short noise clicks. */
function clap(level: number, dur = 1.6) {
  const c = audio.ctx;
  if (!c) return;
  const t0 = c.currentTime;
  const n = Math.round(10 + level * 40);
  for (let i = 0; i < n; i++)
    audio.noise({ t: t0 + Math.random() * dur, dur: 0.03, vol: 0.03 + level * 0.03, hp: 1400 });
}

/** "Ooooh": a few low voices sliding down. */
function groan() {
  const c = audio.ctx;
  if (!c) return;
  const t0 = c.currentTime;
  for (let i = 0; i < 5; i++) {
    const f = 200 + Math.random() * 90;
    audio.tone({
      freq: f,
      slide: f * 0.62,
      t: t0 + Math.random() * 0.15,
      dur: 1.0,
      wave: 'triangle',
      vol: 0.03,
      vibrato: true,
    });
  }
}

/** The dart hits the board: a thud. */
function thud() {
  audio.noise({ dur: 0.07, vol: 0.25, lp: 900 });
  audio.tone({ freq: 120, slide: 55, dur: 0.09, wave: 'triangle', vol: 0.25 });
}

/** The dart bounces off the wire / the wall. */
function clank() {
  const c = audio.ctx;
  if (!c) return;
  const t = c.currentTime;
  audio.tone({ freq: 1500, slide: 900, t, dur: 0.05, wave: 'square', vol: 0.07 });
  audio.tone({ freq: 1100, slide: 700, t: t + 0.07, dur: 0.05, wave: 'square', vol: 0.05 });
}

/** The murmur of the hall (quiet while somebody aims). */
function murmur(level: number) {
  const c = audio.ctx;
  if (!c || !audio.noiseBuf) return;
  if (!murmurGain) {
    crowdBus = c.createGain();
    crowdBus.connect(audio.sfxBus);
    const src = c.createBufferSource();
    src.buffer = audio.noiseBuf;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 0.8;
    murmurGain = c.createGain();
    murmurGain.gain.value = 0;
    // a slow swell, like voices
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 0.35;
    lg.gain.value = 0.25;
    const swell = c.createGain();
    swell.gain.value = 1;
    lfo.connect(lg).connect(swell.gain);
    src.connect(bp).connect(swell).connect(murmurGain).connect(crowdBus);
    src.start();
    lfo.start();
  }
  murmurGain.gain.setTargetAtTime(level, c.currentTime, 0.6);
}

function stopMurmur() {
  crowdBus?.disconnect();
  crowdBus = null;
  murmurGain = null;
}

// ------------------------------------------------------------------ the crowd

interface Fan {
  c: Container;
  arms: Graphics;
  sign: Container | null;
  x: number;
  y: number;
  ph: number;
  speed: number;
  /** 0…1 how wild, decays */
  hype: number;
  armsUp: boolean;
  sad: number;
}

export type CrowdMood = 'wild' | 'cheer' | 'clap' | 'groan';

const FAN_COLORS = [0x2c1a4c, 0x34205a, 0x3b2766, 0x281646, 0x30224f];
const RIM = [NEON.cyan, NEON.pink, NEON.purple, NEON.yellow];

class Crowd {
  layer = new Container();
  fans: Fan[] = [];
  flashes = new Graphics();
  wildUntil = 0;
  t = 0;

  constructor() {
    this.layer.sortableChildren = true;
    this.layer.addChild(this.flashes);
    this.flashes.zIndex = 1000;
  }

  /** Two rows of silhouettes, the players' avatars (from behind) among the front row. */
  build(avatars: { canvas: HTMLCanvasElement; color: string }[]) {
    for (const f of this.fans) f.c.destroy({ children: true });
    this.fans = [];
    const rand = mulberry(7);
    // back row: smaller, a bit lit by the stage
    for (let i = 0; i < 17; i++) this.addSilhouette(8 + i * 28 + rand() * 8, 244, 0.75, rand, true);
    // front row with the players in it
    const slots = 13;
    const step = W / slots;
    const avatarSlots = new Set<number>();
    avatars.slice(0, 8).forEach((_, i) => avatarSlots.add(1 + ((i * 5) % (slots - 1))));
    let a = 0;
    for (let i = 0; i < slots; i++) {
      const x = step / 2 + i * step + (rand() - 0.5) * 8;
      if (avatarSlots.has(i) && a < avatars.length) this.addAvatar(x, 270, avatars[a++]);
      else this.addSilhouette(x, 266, 1 + rand() * 0.15, rand, false);
    }
  }

  addSilhouette(x: number, y: number, scale: number, rand: () => number, backRow: boolean) {
    const c = new Container();
    const body = new Graphics();
    const col = FAN_COLORS[Math.floor(rand() * FAN_COLORS.length)];
    const rim = RIM[Math.floor(rand() * RIM.length)];
    const headR = 5 + rand() * 2;
    const w = 20 + rand() * 6;
    body.roundRect(-w / 2, -16, w, 22, 5).fill(col);
    body.circle(0, -21, headR).fill(col);
    // the stage light catches the top of the head and the shoulders
    body
      .moveTo(Math.cos(Math.PI * 1.15) * headR, -21 + Math.sin(Math.PI * 1.15) * headR)
      .arc(0, -21, headR, Math.PI * 1.15, Math.PI * 1.85)
      .stroke({ width: 1, color: rim, alpha: backRow ? 0.7 : 0.55 });
    body
      .moveTo(Math.cos(Math.PI * 1.2) * (w / 2 - 1), -10 + Math.sin(Math.PI * 1.2) * (w / 2 - 1))
      .arc(0, -10, w / 2 - 1, Math.PI * 1.2, Math.PI * 1.8)
      .stroke({ width: 1, color: rim, alpha: 0.25 });
    if (rand() < 0.3) body.rect(-headR, -21 - headR, headR * 2, 3).fill(col); // a cap
    const arms = new Graphics();
    arms
      .rect(-w / 2 - 1, -34, 3, 18)
      .fill(col)
      .rect(w / 2 - 2, -34, 3, 18)
      .fill(col);
    arms
      .rect(-w / 2 - 1, -36, 3, 3)
      .fill(0x3a2a58)
      .rect(w / 2 - 2, -36, 3, 3)
      .fill(0x3a2a58);
    arms.visible = false;
    c.addChild(arms, body);
    c.scale.set(scale);
    c.position.set(x, y);
    c.zIndex = y;
    if (backRow) c.alpha = 0.92;
    this.layer.addChild(c);
    this.fans.push(this.fan(c, arms, x, y, rand));
  }

  addAvatar(x: number, y: number, av: { canvas: HTMLCanvasElement; color: string }) {
    const c = new Container();
    const tex = Texture.from(av.canvas);
    const s = new Sprite(tex);
    s.anchor.set(0.5, 1);
    s.scale.set(44 / Math.max(1, tex.height));
    // arms of the player's colour for cheering
    const col = hexNum(av.color);
    const arms = new Graphics();
    arms.rect(-13, -40, 3, 16).fill(col).rect(10, -40, 3, 16).fill(col);
    arms.visible = false;
    c.addChild(arms, s);
    c.position.set(x, y);
    c.zIndex = y + 1;
    this.layer.addChild(c);
    this.fans.push(this.fan(c, arms, x, y, Math.random));
  }

  fan(c: Container, arms: Graphics, x: number, y: number, rand: () => number): Fan {
    return {
      c,
      arms,
      sign: null,
      x,
      y,
      ph: rand() * 6.28,
      speed: 9 + rand() * 6,
      hype: 0,
      armsUp: false,
      sad: 0,
    };
  }

  /** `sign`: some fans hold up a sign with this ('180', 'GG') */
  react(mood: CrowdMood, sign = '') {
    for (const f of this.fans) {
      const r = Math.random();
      if (mood === 'groan') {
        f.sad = 1;
        f.hype = 0;
        f.armsUp = r < 0.2;
        continue;
      }
      f.sad = 0;
      const level = mood === 'wild' ? 1 : mood === 'cheer' ? 0.6 : 0.25;
      f.hype = Math.max(f.hype, level * (0.6 + r * 0.4));
      f.armsUp = r < (mood === 'wild' ? 0.85 : mood === 'cheer' ? 0.5 : 0.1);
    }
    if (mood === 'wild') this.wildUntil = this.t + 3;
    if (sign) {
      this.fans.forEach((f, i) => {
        if (i % 4 !== 1) return;
        f.sign?.destroy({ children: true });
        const s = new Container();
        const board = new Graphics()
          .rect(-12, -9, 24, 14)
          .fill(0xf4f0ff)
          .rect(-1, 5, 2, 10)
          .fill(0x8a6a4a);
        const txt = pixelText(sign, 7, NEON.red, 0xf4f0ff);
        txt.y = -2;
        s.addChild(board, txt);
        s.position.set(0, -52);
        f.c.addChild(s);
        f.sign = s;
      });
    }
  }

  tick(dt: number) {
    this.t += dt;
    const t = this.t;
    for (const f of this.fans) {
      f.hype = Math.max(0, f.hype - dt * 0.32);
      f.sad = Math.max(0, f.sad - dt * 0.5);
      if (f.hype < 0.08) f.armsUp = false;
      const idle = Math.sin(t * 1.3 + f.ph) * 0.6;
      const hop = -Math.abs(Math.sin(t * f.speed + f.ph)) * 9 * f.hype;
      f.c.y = f.y + idle + hop + f.sad * 3;
      f.c.rotation = f.sad
        ? Math.sin(t * 2 + f.ph) * 0.05 * f.sad
        : Math.sin(t * 7 + f.ph) * 0.05 * f.hype;
      f.arms.visible = f.armsUp;
      if (f.armsUp) f.arms.y = -Math.abs(Math.sin(t * f.speed * 0.5 + f.ph)) * 3;
      if (f.sign) {
        f.sign.visible = t < this.wildUntil + 0.5;
        f.sign.rotation = Math.sin(t * 6 + f.ph) * 0.2;
        if (!f.sign.visible) {
          f.sign.destroy({ children: true });
          f.sign = null;
        }
      }
    }
    // camera flashes in the crowd while it is wild
    const g = this.flashes;
    g.clear();
    if (t < this.wildUntil)
      for (let i = 0; i < 3; i++) {
        if (Math.random() > 0.35) continue;
        const x = Math.random() * W;
        const y = 225 + Math.random() * 30;
        g.rect(x - 3, y, 7, 1)
          .fill(0xffffff)
          .rect(x, y - 3, 1, 7)
          .fill(0xffffff);
        g.circle(x, y, 2).fill({ color: 0xffffff, alpha: 0.9 });
      }
  }
}

/** A small seeded random – the same crowd every time. */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ the stage

interface Stuck {
  id: number;
  g: Graphics;
  t: number;
}

interface Flight {
  d: DartThrow;
  g: Graphics;
  t: number;
  from: [number, number];
  to: [number, number];
  /** bounced off: falling down */
  bounce: { vx: number; vy: number } | null;
  landed: boolean;
  onLand: () => void;
}

export interface AimState {
  pid: string;
  color: string;
  aim: [number, number];
  startedAt: number;
  /** the phone: button held (hold), held still and ready (steady) */
  grip: 'idle' | 'hold' | 'steady';
}

export class DartsStage {
  app = new Application();
  ready: Promise<void>;
  destroyed = false;
  t = 0;
  now: () => number;

  /** zoomable: arena, board, darts, target ring */
  world = new Container();
  arenaG = new Graphics();
  spotsG = new Graphics();
  boardC = new Container();
  dartsLayer = new Container();
  crossG = new Graphics();
  /** in front: thrower and crowd (slide away while the camera is close) */
  fg = new Container();
  thrower = new Sprite();
  throwerTex: Texture | null = null;
  reactionTex: Texture | null = null;
  reactionT = -1;
  crowd = new Crowd();
  fx = new Container();
  steps: Step[] = [];
  sign: Container | null = null;

  stuck: Stuck[] = [];
  flights: Flight[] = [];
  aim: AimState | null = null;
  shownAim: [number, number] | null = null;
  /** camera: zoom and the point (stage pixels at zoom 1) in the middle */
  cam = { z: 1, x: W / 2, y: H / 2 };
  camShot: { x: number; y: number; z: number; t: number; hold: number } | null = null;
  lean = 0;
  disco = 0;
  murmurLevel = 0.02;

  constructor(parent: HTMLElement, now: () => number) {
    this.now = now;
    TextureSource.defaultOptions.scaleMode = 'nearest';
    this.ready = this.app
      .init({
        width: W,
        height: H,
        background: 0x07030f,
        antialias: false,
        resolution: 1,
        roundPixels: true,
        preference: 'webgl',
      })
      .then(() => {
        if (this.destroyed) return;
        const cv = this.app.canvas;
        cv.classList.add('dt-canvas');
        parent.prepend(cv);
        this.build();
        this.app.ticker.add((tk) => this.tick(tk.deltaMS / 1000));
      });
  }

  build() {
    this.drawArena();
    const boardG = new Graphics();
    drawBoard(boardG);
    this.boardC.addChild(boardG);
    // the numbers around the board
    SECTORS.forEach((n, i) => {
      const a = (i * 18 * Math.PI) / 180;
      const r = 197 * S;
      const tx = pixelText(String(n), 7, 0xf4f0ff, 0x000000);
      tx.position.set(Math.sin(a) * r, -Math.cos(a) * r);
      this.boardC.addChild(tx);
    });
    this.boardC.position.set(BX, BY);
    this.world.addChild(this.arenaG, this.spotsG, this.boardC, this.dartsLayer, this.crossG);
    this.sign = new Container();
    const d = pixelText('DARTS', 12, NEON.pink, 0x3a0a2a);
    const b = pixelText('& BIER', 7, NEON.cyan, 0x0a2a3a);
    b.y = 13;
    this.sign.addChild(d, b);
    this.sign.position.set(50, 30);
    this.world.addChild(this.sign);
    this.thrower.anchor.set(0.5, 1);
    this.thrower.position.set(THROWER_X, THROWER_FEET);
    this.fg.addChild(this.thrower, this.crowd.layer);
    this.app.stage.addChild(this.world, this.fg, this.fx);
  }

  /** The hall: back wall, panels, the stage edge, a sign. */
  drawArena() {
    const g = this.arenaG;
    g.clear();
    for (let i = 0; i < 12; i++) {
      const k = i / 11;
      const col = lerpColor(0x1b0e36, 0x0b0619, k);
      g.rect(0, (i * 210) / 12, W, 210 / 12 + 1).fill(col);
    }
    // wall panels
    for (let x = 0; x < W; x += 40) g.rect(x, 0, 1, 205).fill({ color: 0x2a1a4a, alpha: 0.6 });
    // neon strips at the sides of the board
    for (const x of [BX - 140, BX + 140]) {
      g.rect(x - 1, 20, 3, 170).fill({ color: NEON.purple, alpha: 0.25 });
      g.rect(x, 20, 1, 170).fill(NEON.purple);
    }
    // the stage floor and its edge
    g.rect(0, 205, W, H - 205).fill(0x120a22);
    g.rect(0, 205, W, 1).fill({ color: NEON.cyan, alpha: 0.7 });
    g.rect(0, 206, W, 2).fill({ color: NEON.cyan, alpha: 0.15 });
    // the oche (throw line) on the floor
    g.rect(THROWER_X - 30, 214, 70, 2).fill(NEON.red);
  }

  // ------------------------------------------------------------------ control

  setThrower(back: HTMLCanvasElement) {
    this.throwerTex?.destroy(false);
    this.throwerTex = Texture.from(back);
    this.thrower.texture = this.throwerTex;
    this.thrower.scale.set(THROWER_H / Math.max(1, this.throwerTex.height));
    this.thrower.scale.x = Math.abs(this.thrower.scale.x);
    this.reactionT = -1;
  }

  setCrowd(avatars: { canvas: HTMLCanvasElement; color: string }[]) {
    this.crowd.build(avatars);
  }

  /** Somebody is at the oche: the ring around their target. */
  setAim(a: AimState | null) {
    if (a && (!this.aim || this.aim.startedAt !== a.startedAt)) this.shownAim = [...a.aim];
    this.aim = a;
    this.murmurLevel = a ? 0.008 : 0.02;
  }

  moveAim(x: number, y: number) {
    if (this.aim) this.aim = { ...this.aim, aim: [x, y] };
  }

  /** The player gripped the dart (hold), is ready to throw (steady) or let go (idle). */
  setGrip(grip: AimState['grip']) {
    if (!this.aim || this.aim.grip === grip) return;
    this.aim = { ...this.aim, grip };
    // the thrower raises the arm; when the player is ready, the hall goes quiet
    if (grip === 'steady') this.lean = Math.max(this.lean, 0.35);
    this.murmurLevel = grip === 'steady' ? 0.002 : 0.008;
  }

  /** The darts in the board as the view says (no animation: a TV that joined late, a new turn). */
  syncBoard(darts: DartThrow[], colorOf: (pid: string) => string) {
    const want = new Set(darts.map((d) => d.id));
    const flying = new Set(this.flights.map((f) => f.d.id));
    for (const s of this.stuck)
      if (!want.has(s.id)) {
        // pulled out: a little fade
        const g = s.g;
        this.steps.push((t) => {
          g.alpha = 1 - t * 4;
          g.y -= 0.6;
          if (t > 0.25) {
            g.destroy();
            return false;
          }
          return true;
        });
      }
    this.stuck = this.stuck.filter((s) => want.has(s.id));
    for (const d of darts) {
      if (this.stuck.some((s) => s.id === d.id) || flying.has(d.id)) continue;
      if (Math.hypot(d.at[0], d.at[1]) > R_BOARD) continue;
      const g = dartGfx(hexNum(colorOf(d.pid)));
      g.position.set(...toStage(d.at[0], d.at[1]));
      this.dartsLayer.addChild(g);
      this.stuck.push({ id: d.id, g, t: 9 });
    }
  }

  /**
   * Plays a dart: the flight, the thud (or the bounce), the score, then `effect` (label + the
   * reaction of the crowd and the camera).
   */
  throwDart(
    d: DartThrow,
    color: string,
    o: { pop: string; label: string; front: HTMLCanvasElement | null; onLand?: () => void },
  ) {
    if (this.flights.some((f) => f.d.id === d.id) || this.stuck.some((s) => s.id === d.id)) return;
    this.setAim(null);
    const g = dartGfx(hexNum(color));
    g.position.set(...HAND);
    g.scale.set(2.4);
    this.dartsLayer.addChild(g);
    this.lean = 1;
    audio.whoosh();
    const off = Math.hypot(d.at[0], d.at[1]) > R_BOARD;
    const to = toStage(d.at[0], d.at[1]);
    this.flights.push({
      d,
      g,
      t: 0,
      from: [...HAND],
      to,
      bounce: null,
      landed: false,
      onLand: () => {
        if (off) clank();
        else thud();
        this.landed(d, to, color, o);
        o.onLand?.();
      },
    });
  }

  /** The dart is in (or off the wall): score pop, crowd, camera, effect. */
  landed(
    d: DartThrow,
    at: [number, number],
    color: string,
    o: { pop: string; label: string; front: HTMLCanvasElement | null },
  ) {
    const e = d.effect;
    const sat = this.screenOf(at);
    if (o.pop) this.steps.push(scorePop(this.fx, o.pop, sat[0], sat[1], hexNum(color)));
    if (!e) {
      this.crowd.react(d.hit.pts >= 40 ? 'cheer' : 'clap');
      clap(d.hit.pts >= 40 ? 0.5 : 0.2, 0.9);
      return;
    }
    const big = BIG.has(e);
    // the camera: close-up of the dart (or the three darts) at the big moments
    if (big) {
      const darts =
        e === 'oneEighty' || e === 'bed' || e === 'ton' ? this.stuck.map((s) => s.g.position) : [];
      const pts: [number, number][] = darts.length ? darts.map((p) => [p.x, p.y]) : [at];
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const spread = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)), 4);
      this.camShot = {
        x: cx - 3,
        y: cy + 3,
        z: Math.max(1.8, Math.min(2.6, 30 / spread)),
        t: 0,
        hold: 1.6,
      };
    }
    const where: [number, number] = big ? [W / 2, H / 2] : sat;
    const start = () => this.steps.push(playEffect(this.fx, e, o.label, where, big));
    // the big title comes when the camera is close
    if (big) this.later(0.25, start);
    else start();
    if (e === 'oneEighty' || e === 'bigFish' || e === 'checkout') {
      this.crowd.react('wild', e === 'oneEighty' ? '180' : e === 'bigFish' ? '170' : 'GG');
      cheer(1, 3.6);
      this.disco = 3.5;
      audio.fanfare();
    } else if (big) {
      this.crowd.react('cheer');
      cheer(0.7, 2.6);
      this.disco = e === 'bullseye' ? 2 : 0;
      audio.achievement();
    } else if (e === 'bust' || e === 'miss') {
      this.crowd.react('groan');
      groan();
      if (e === 'bust') audio.buzzer();
    } else {
      this.crowd.react('cheer');
      cheer(0.4, 1.6);
      audio.ding();
    }
    if (o.front && (big || e === 'bust'))
      this.later(big ? 1.9 : 0.4, () => this.showReaction(o.front!));
  }

  /** The thrower turns around to the crowd with a pose. */
  showReaction(front: HTMLCanvasElement) {
    this.reactionTex?.destroy(false);
    this.reactionTex = Texture.from(front);
    this.reactionT = 0;
  }

  /** The thrower faces the board again (next dart). */
  faceBoard() {
    if (this.reactionT >= 0 && this.throwerTex) {
      this.thrower.texture = this.throwerTex;
      this.thrower.scale.x = Math.abs(this.thrower.scale.y);
    }
    this.reactionT = -1;
  }

  /** Particles in the screen layer, cleaned up when they are gone. */
  burst(
    n: number,
    at: [number, number],
    colors: number[],
    o: Parameters<typeof particles>[5] = {},
  ) {
    const c = new Container();
    this.fx.addChild(c);
    const step = particles(c, n, at[0], at[1], colors, o);
    this.steps.push((t) => {
      step(t);
      if (t < 1.6) return true;
      c.destroy({ children: true });
      return false;
    });
  }

  later(sec: number, fn: () => void) {
    let fired = false;
    this.steps.push((t) => {
      if (t >= sec && !fired) {
        fired = true;
        fn();
      }
      return !fired;
    });
  }

  destroy() {
    this.destroyed = true;
    murmurGain?.gain.setTargetAtTime(0, audio.ctx?.currentTime ?? 0, 0.2);
    setTimeout(stopMurmur, 600);
    this.ready.then(() => this.app.destroy(true, { children: true, texture: true }));
  }

  // ------------------------------------------------------------------ frame

  tick(dt: number) {
    dt = Math.min(0.1, dt);
    this.t += dt;
    if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) {
      murmur(this.murmurLevel);
      // avatars repaint when selfies/gear arrive
      this.throwerTex?.source.update();
    }
    this.tickCamera(dt);
    this.drawSpots();
    this.tickFlights(dt);
    for (const s of this.stuck) {
      s.t += dt;
      s.g.rotation = Math.sin(s.t * 38) * 0.14 * Math.exp(-s.t * 5);
    }
    this.drawCross(dt);
    this.tickThrower(dt);
    this.crowd.tick(dt);
    if (this.sign) this.sign.alpha = Math.random() < 0.015 ? 0.35 : 1;
    // effects and timers (each with its own clock)
    // (steps may start new steps while they run: those are kept for the next frame)
    const running = this.steps;
    this.steps = [];
    const alive = running.filter((fn) => {
      const f = fn as Step & { t0?: number };
      f.t0 ??= this.t;
      return fn(this.t - f.t0);
    });
    this.steps = alive.concat(this.steps);
  }

  tickCamera(dt: number) {
    const shot = this.camShot;
    let tz = 1;
    let tx = W / 2;
    let ty = H / 2;
    if (shot) {
      shot.t += dt;
      if (shot.t < 0.35 + shot.hold) {
        tz = shot.z;
        tx = shot.x;
        ty = shot.y;
      } else if (shot.t > 0.35 + shot.hold + 0.8) this.camShot = null;
    }
    const k = Math.min(1, dt * 7);
    this.cam.z += (tz - this.cam.z) * k;
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.world.pivot.set(this.cam.x, this.cam.y);
    this.world.position.set(W / 2, H / 2);
    this.world.scale.set(this.cam.z);
    // the people in front slide out of the close-up
    const away = Math.min(1, (this.cam.z - 1) / 0.8);
    this.fg.y = Math.round(away * 110);
  }

  /** Spotlights from the ceiling onto the board; at the big moments they go disco. */
  drawSpots() {
    const g = this.spotsG;
    g.clear();
    this.disco = Math.max(0, this.disco - 1 / 60);
    const t = this.t;
    const cols =
      this.disco > 0 ? [NEON.pink, NEON.cyan, NEON.yellow, NEON.green] : [0xfff4d6, 0xfff4d6];
    const n = this.disco > 0 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const sx = BX + (i - (n - 1) / 2) * 150;
      const sw = this.disco > 0 ? Math.sin(t * 3 + i * 1.7) * 90 : Math.sin(t * 0.4 + i * 2) * 8;
      const tx = BX + sw;
      const col = cols[(i + Math.floor(t * 4 * (this.disco > 0 ? 1 : 0))) % cols.length];
      g.poly([sx - 4, -5, sx + 4, -5, tx + 70, BY + 95, tx - 70, BY + 95]).fill({
        color: col,
        alpha: this.disco > 0 ? 0.13 : 0.06,
      });
    }
    // light pool on the board
    g.ellipse(BX, BY, 118, 118).fill({ color: 0xfff4d6, alpha: 0.035 });
  }

  tickFlights(dt: number) {
    for (const f of this.flights) {
      f.t += dt;
      if (!f.landed) {
        const k = Math.min(1, f.t / FLIGHT);
        const e = k;
        // a slight arc (up, then down into the board)
        const x = f.from[0] + (f.to[0] - f.from[0]) * e;
        const y = f.from[1] + (f.to[1] - f.from[1]) * e - Math.sin(Math.PI * e) * 34;
        f.g.position.set(x, y);
        f.g.scale.set(2.4 - 1.4 * ease(k));
        f.g.rotation = Math.sin(f.t * 30) * 0.08 * (1 - k);
        if (k >= 1) {
          f.landed = true;
          f.g.scale.set(1);
          f.g.rotation = 0;
          const off = Math.hypot(f.d.at[0], f.d.at[1]) > R_BOARD;
          if (off) f.bounce = { vx: (Math.random() - 0.5) * 60, vy: -40 };
          else {
            this.stuck.push({ id: f.d.id, g: f.g, t: 0 });
            this.burst(5, this.screenOf(f.to), [0xd9d2ee], { speed: 40, size: 1, gravity: 120 });
          }
          f.onLand();
        }
      } else if (f.bounce) {
        f.bounce.vy += 420 * dt;
        f.g.x += f.bounce.vx * dt;
        f.g.y += f.bounce.vy * dt;
        f.g.rotation += dt * 9;
      }
    }
    this.flights = this.flights.filter((f) => {
      if (!f.landed) return true;
      if (f.bounce && f.g.y < H + 40) return true;
      if (f.bounce) f.g.destroy();
      return false;
    });
  }

  /** A stage point (zoom 1) where it is on the screen now. */
  screenOf(p: [number, number]): [number, number] {
    return [(p[0] - this.cam.x) * this.cam.z + W / 2, (p[1] - this.cam.y) * this.cam.z + H / 2];
  }

  drawCross(dt: number) {
    const g = this.crossG;
    g.clear();
    const a = this.aim;
    if (!a || !this.shownAim) return;
    const k = Math.min(1, dt * 14);
    this.shownAim[0] += (a.aim[0] - this.shownAim[0]) * k;
    this.shownAim[1] += (a.aim[1] - this.shownAim[1]) * k;
    // the target: a ring around the field the player goes for (no crosshair – the arm decides)
    const [x, y] = toStage(this.shownAim[0], this.shownAim[1]);
    const col = a.grip === 'steady' ? 0x5cff7a : hexNum(a.color);
    const pulse =
      a.grip === 'steady' ? 1 + Math.sin(this.t * 14) * 0.12 : 1 + Math.sin(this.t * 4) * 0.08;
    const r = 6 * pulse;
    g.circle(x, y, r + 1).stroke({ width: 1, color: 0x000000, alpha: 0.5 });
    // dashes turning slowly
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = this.t * 1.2 + (i * Math.PI * 2) / n;
      g.arc(x, y, r, a0, a0 + Math.PI / n / 1.3).stroke({ width: 1, color: col });
    }
    if (a.grip !== 'idle') g.circle(x, y, r + 3).stroke({ width: 1, color: col, alpha: 0.45 });
  }

  tickThrower(dt: number) {
    const s = this.thrower;
    if (!this.throwerTex) {
      s.visible = false;
      return;
    }
    s.visible = true;
    this.lean = Math.max(0, this.lean - dt * 4);
    const base = THROWER_H / Math.max(1, this.throwerTex.height);
    const breathe = Math.sin(this.t * 2) * 0.6;
    s.position.set(THROWER_X + this.lean * 4, THROWER_FEET - this.lean * 3 + breathe);
    s.rotation = this.lean * 0.08;
    if (this.reactionT >= 0 && this.reactionTex) {
      // the turn-around: narrow the back, widen the front, then a little hop
      this.reactionT += dt;
      const t = this.reactionT;
      if (t < 0.15) s.scale.set(base * (1 - t / 0.15), base);
      else {
        if (s.texture !== this.reactionTex) s.texture = this.reactionTex;
        s.scale.set(base * Math.min(1, (t - 0.15) / 0.15), base);
        if (t > 0.3) s.y -= Math.abs(Math.sin((t - 0.3) * 6)) * 5;
      }
    } else s.scale.set(base);
  }
}

function lerpColor(a: number, b: number, k: number) {
  const ch = (s: number) =>
    Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k) << s;
  return ch(16) | ch(8) | ch(0);
}
