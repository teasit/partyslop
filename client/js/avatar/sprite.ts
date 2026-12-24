/**
 * AvatarSprite: one player's avatar on a canvas that repaints itself – for games (a texture for
 * PixiJS or the 3D stage) and for the avatar elements of pixel.ts. Set the view, the clip and its
 * time, hand targets or a prop; the sprite loads the selfie and items of each view once, paints,
 * and keeps the last frames, so a walk cycle or idle breathing costs a drawImage per frame.
 *
 *   const av = new AvatarSprite(look);
 *   av.set({ view: 'side', mirror: true, clip: 'walk', t: clock, speed: 1.4 });
 *   texture.source = av.canvas; if (av.version !== seen) texture.update();
 *   av.info?.hands.R   where the right hand is (body grid art pixels of the view)
 */
import type { Pose, View } from '/shared/items.js';
import {
  bodyAt,
  isClip,
  swingArm,
  SIDES,
  type Body,
  type Clip,
  type Side,
  type V2,
} from '/shared/avatar/rig.js';
import { loadImg, type Img, type Look } from './core.js';
import { animatedGear, frameOf, gearOf, hasGear, type Gear } from './gear.js';
import { fitFor, headOf, selfieFor, type HeadKind } from './head.js';
import { K, paintAvatar, type PaintInfo, type PaintOptions } from './paint.js';

export interface SpriteState {
  view: View;
  /** side view facing left */
  mirror: boolean;
  /** the face (and, without a clip, the body): an emotion or idle */
  pose: Pose;
  /** what the body does (default: the pose) */
  clip: Clip | null;
  /** clip time (s); swing: club angle (degrees); throw: 0 … 1 */
  t: number;
  speed: number;
  /** idle breathing */
  breathe: boolean;
  /** hand targets (body grid art pixels of the view) */
  hands: Partial<Record<Side, V2>> | null;
  prop: PaintOptions['prop'] | null;
  /** an emote acted out over the clip (upper body) */
  emote: Pose | null;
  /** a held gadget put away (both hands busy) */
  stow: boolean;
  /** arms swung forward (+) or back (−) from the shoulder, degrees (bowling) */
  swing: Partial<Record<Side, number>> | null;
}

/** avatars still loading their selfie or items */
let loading = 0;
/** How many avatars wait for pictures (the preview's settle() waits for 0). */
export const avatarsLoading = () => loading;

const LOCOMOTION = new Set<string>(['walk', 'run']);
/** the legs go on with these clips while the upper body acts an emote */
const OWN_LEGS = new Set<string>([...LOCOMOTION, 'sit']);

/** The body of a clip with an emote acted out by the upper body (the legs keep walking / sitting). */
export function bodyWithEmote(
  state: Pick<SpriteState, 'clip' | 't' | 'speed' | 'breathe' | 'emote' | 'pose'> &
    Partial<Pick<SpriteState, 'swing'>>,
  phase = 0,
): Body {
  const clip: Clip = state.clip ?? (isClip(state.pose) ? state.pose : 'idle');
  const base = bodyAt({ clip, t: state.t, speed: state.speed, breathe: state.breathe, phase });
  if (state.swing)
    for (const side of SIDES) {
      const deg = state.swing[side];
      if (deg !== undefined) base.arms[side] = swingArm(base.arms[side], deg, deg > 20 ? 15 : 0);
    }
  if (!state.emote || state.emote === 'idle') return base;
  const emo = bodyAt({ clip: state.emote, breathe: false });
  if (!OWN_LEGS.has(clip)) return emo;
  return { ...emo, legs: base.legs };
}

export class AvatarSprite {
  readonly canvas: HTMLCanvasElement;
  /** where the hands etc. ended up in the last paint */
  info: PaintInfo | null = null;
  /** counts the paints (re-upload a texture when it changed) */
  version = 0;
  state: SpriteState = {
    view: 'front',
    mirror: false,
    pose: 'idle',
    clip: null,
    t: 0,
    speed: 1,
    breathe: false,
    hands: null,
    prop: null,
    emote: null,
    stow: false,
    swing: null,
  };
  look: Look | null | undefined;
  readonly k: number;
  readonly head: HeadKind;
  readonly withGear: boolean;
  /** a seed so that sprites side by side don't move in step */
  readonly phase: number;
  /** pictures per view / selfie url, once loaded */
  private gear = new Map<View, Gear>();
  private faces = new Map<string, Img | null>();
  private pending = new Set<string>();
  private frames = new Map<string, { c: HTMLCanvasElement; info: PaintInfo }>();
  private lastKey = '';

  constructor(
    look: Look | null | undefined,
    {
      k = K,
      head = 'face',
      gear = true,
      canvas,
    }: { k?: number; head?: HeadKind; gear?: boolean; canvas?: HTMLCanvasElement } = {},
  ) {
    this.look = look;
    this.k = k;
    this.head = head;
    this.withGear = gear;
    this.canvas = canvas ?? document.createElement('canvas');
    let seed = 0;
    for (const ch of look?.id || '') seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    this.phase = (seed % 1000) / 1000;
  }

  /** A changed look (gear, selfies …): forget the pictures and paint again. */
  setLook(look: Look | null | undefined) {
    this.look = look;
    this.gear.clear();
    this.faces.clear();
    this.frames.clear();
    this.lastKey = '';
    this.paint();
  }

  /** Changes what the avatar shows and paints (when something changed). */
  set(s: Partial<SpriteState>): this {
    Object.assign(this.state, s);
    this.paint();
    return this;
  }

  /** Is anything about this avatar moving (animated items, breathing, a looping clip)? */
  get moving(): boolean {
    const g = this.gear.get(this.state.view);
    return (
      (!!g && animatedGear(g)) ||
      (this.state.breathe && !this.state.clip) ||
      LOCOMOTION.has(this.state.clip || '') ||
      (this.state.clip === 'idle' && this.state.breathe)
    );
  }

  private face(view: View): string | null {
    if (this.head === 'mystery') return null;
    return selfieFor(this.look, this.state.emote || this.state.pose, view);
  }

  /** Starts loading what a view needs; true when everything is there. */
  private ensure(view: View): boolean {
    const src = this.face(view);
    let ready = true;
    if (src && !this.faces.has(src)) {
      ready = false;
      const key = `f:${src}`;
      if (!this.pending.has(key)) {
        this.pending.add(key);
        loading++;
        loadImg(src)
          .then((img) => this.faces.set(src, img))
          .finally(() => {
            loading--;
            this.pending.delete(key);
            this.paint();
          });
      }
    }
    if (this.withGear && hasGear(this.look) && !this.gear.has(view)) {
      ready = false;
      const key = `g:${view}`;
      if (!this.pending.has(key)) {
        this.pending.add(key);
        loading++;
        const look = this.look;
        gearOf(look, view)
          .then((g) => look === this.look && this.gear.set(view, g))
          .finally(() => {
            loading--;
            this.pending.delete(key);
            this.paint();
          });
      }
    }
    return ready;
  }

  /** Paints the current state (from the frame cache when it was painted before). */
  paint() {
    const st = this.state;
    this.ensure(st.view);
    const src = this.face(st.view);
    const faceImg = (src && this.faces.get(src)) || null;
    const gear = this.gear.get(st.view) ?? {};
    const body = bodyWithEmote(st, this.phase);
    const now = Date.now();
    const look = this.look;
    const color = look?.color || '#ff4f9a';
    const head = headOf(look, this.head);
    const fit = faceImg ? fitFor(look, st.emote || st.pose, st.view) : undefined;
    // which frame of every animated item shows now
    const itemFrames = Object.values(gear)
      .map((g) => (g?.frames ? g.frames.indexOf(frameOf(g, now) as Img) : ''))
      .join();
    const key = JSON.stringify([
      st.view,
      st.mirror,
      st.emote || st.pose,
      body,
      st.hands,
      itemFrames,
      !!faceImg,
      Object.keys(gear).join(),
      color,
      look?.glassesY,
      fit,
      look?.gender,
      look?.equip?.hair,
      head,
      st.stow,
    ]);
    if (key === this.lastKey && !st.prop) return;
    this.lastKey = key;
    const hit = st.prop ? undefined : this.frames.get(key);
    if (hit) {
      if (this.canvas.width !== hit.c.width) this.canvas.width = hit.c.width;
      if (this.canvas.height !== hit.c.height) this.canvas.height = hit.c.height;
      const ctx = this.canvas.getContext('2d')!;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(hit.c, 0, 0);
      this.info = hit.info;
      this.version++;
      return;
    }
    const face = st.emote || st.pose;
    this.info = paintAvatar(
      this.canvas,
      {
        color,
        pose: face,
        k: this.k,
        head,
        view: st.view,
        mirror: st.mirror,
        glassesY: look?.glassesY || 0,
        fit,
        gender: look?.gender,
        // the default hairdo makes room for the one from the shop
        hair: !(this.withGear && look?.equip?.hair),
        body,
        hands: st.hands ?? undefined,
        prop: st.prop ?? undefined,
        now,
        stow: st.stow,
      },
      faceImg,
      gear,
    );
    this.version++;
    if (!st.prop) {
      const c = document.createElement('canvas');
      c.width = this.canvas.width;
      c.height = this.canvas.height;
      c.getContext('2d')!.drawImage(this.canvas, 0, 0);
      this.frames.set(key, { c, info: this.info });
      // a few frames are enough (a walk cycle, breathing, item frames)
      if (this.frames.size > 24) this.frames.delete(this.frames.keys().next().value!);
    }
  }

  /** Advances the clip clock (loops, breathing, animated items) – called by the ticker or a game loop. */
  tick(t = Date.now() / 1000) {
    this.state.t = t;
    this.paint();
  }

  /** Where a hand is in canvas pixels (for a game that puts a ball or a gun there). */
  handAt(side: Side): V2 | null {
    if (!this.info) return null;
    return this.info.at(this.info.hands[side]);
  }
}

// ------------------------------------------------------------------ ticker

/** Sprites that move by themselves while they are on screen (avatarEl: breathing, animated items). */
const live = new Map<AvatarSprite, { misses: number }>();
let ticker = 0;
function tick() {
  if (document.hidden) return;
  const t = Date.now() / 1000;
  for (const [sp, a] of live) {
    // avatars that left the page are forgotten after a while (they might just be moving)
    if (!sp.canvas.isConnected) {
      if (++a.misses > 100) live.delete(sp);
      continue;
    }
    a.misses = 0;
    sp.tick(t);
  }
  if (!live.size) {
    clearInterval(ticker);
    ticker = 0;
  }
}
/** Lets a sprite animate on its own (or stop: on = false). */
export function animateSprite(sp: AvatarSprite, on = true) {
  if (!on) {
    live.delete(sp);
    return;
  }
  if (!live.has(sp)) live.set(sp, { misses: 0 });
  if (!ticker) ticker = window.setInterval(tick, 40);
}
