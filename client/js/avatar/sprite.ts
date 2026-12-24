/**
 * AvatarSprite: one player's avatar as a picture that changes – for games (textures for PixiJS or
 * the 3D stage) and for the avatar elements of pixel.ts. Set the view, the clip and its time, hand
 * targets or a prop, as often as you like: nothing happens until the picture really changes, and a
 * picture painted before (a walk cycle, breathing – also by another sprite of the same look) is
 * only looked up.
 *
 *   const av = new AvatarSprite(look);
 *   av.set({ view: 'side', mirror: true, clip: 'walk', t: clock, speed: 1.4 });
 *   ctx.drawImage(av.frame ?? av.canvas, x, y);
 *   av.info?.hands.R   where the right hand is (body grid art pixels of the view)
 *
 * `av.frame` is the painted picture itself: a canvas that is never painted again and that sprites of
 * the same look share, so a game can keep one texture per canvas and only switch textures (see
 * onFrameDrop). `av.canvas` is one canvas that always shows the picture (for the page, or a texture
 * of its own: upload it when `av.version` changed); it costs a copy per change from its first use on.
 */
import type { Pose, View } from '/shared/items.js';
import {
  bodyAt,
  clipStep,
  isClip,
  swingArm,
  SIDES,
  type Body,
  type Clip,
  type Side,
  type V2,
} from '/shared/avatar/rig.js';
import { loadedImg, loadImg, type Img, type Look } from './core.js';
import { animatedGear, frameIndex, gearOf, hasGear, type Gear, type GearPiece } from './gear.js';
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

// ------------------------------------------------------------------ painted pictures

interface Picture {
  c: HTMLCanvasElement;
  /** null: only a part of pictures (PaintOptions.keep) */
  info: PaintInfo | null;
}

/** The painted pictures of all avatars and their parts, not used for the longest time first. */
const pictures = new Map<string, Picture>();
/** canvas pixels in `pictures` – at most this many are kept (24 MB, about 800 pictures) */
let picturePx = 0;
const MAX_PICTURE_PX = 6e6;

const dropped = new Set<(c: HTMLCanvasElement) => void>();
/**
 * Calls `fn` for every picture (AvatarSprite.frame) that is no longer kept, to free its texture;
 * returns the function that stops it. A sprite may still show that picture: look the texture of
 * `frame` up in every frame, and make a new one when it is gone.
 */
export function onFrameDrop(fn: (c: HTMLCanvasElement) => void): () => void {
  dropped.add(fn);
  return () => dropped.delete(fn);
}

/** What was painted under this key, else what `make` paints now. */
function once(key: string, make: () => Picture): Picture {
  let p = pictures.get(key);
  if (p) {
    // used again: to the end of the queue
    pictures.delete(key);
    pictures.set(key, p);
  } else keep(key, (p = make()));
  return p;
}

function keep(key: string, p: Picture) {
  pictures.set(key, p);
  picturePx += p.c.width * p.c.height;
  for (const [k, old] of pictures) {
    if (picturePx <= MAX_PICTURE_PX || old === p) break;
    pictures.delete(k);
    picturePx -= old.c.width * old.c.height;
    if (old.info) for (const fn of dropped) fn(old.c);
  }
}

/** What sprites of the same look share: the item pictures per view and the painted pictures (`id`). */
interface Shared {
  id: number;
  gear: Map<View, Gear>;
}
const looks = new Map<string, Shared>();
let lastId = 0;
function sharedOf(look: Look | null | undefined, k: number, head: HeadKind, gear: boolean): Shared {
  // everything paintAvatar gets from the look
  const key = JSON.stringify([
    k,
    head,
    gear,
    look?.color,
    look?.avatar,
    look?.faces,
    look?.views,
    look?.fits,
    look?.equip,
    look?.glassesY,
    look?.gender,
    look?.skin,
  ]);
  let hit = looks.get(key);
  if (!hit) {
    looks.set(key, (hit = { id: ++lastId, gear: new Map() }));
    // trying things on makes a new look every time: forget the oldest (its sprites keep their part)
    if (looks.size > 64) looks.delete(looks.keys().next().value!);
  }
  return hit;
}

const sameSpot = (a: V2 | undefined, b: V2 | undefined) =>
  a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);

/** A body as a part of a key: every joint is on half pixels but for those a game puts somewhere. */
function bodyKey(b: Body): string {
  let s = `${b.head}|${b.torso}`;
  for (const side of SIDES) {
    const a = b.arms[side];
    const l = b.legs[side];
    s += `|${a.shoulder}|${a.elbow}|${a.hand}|${a.size}|${l.hip}|${l.knee}|${l.foot}`;
  }
  return s;
}

const copySpot = (p: V2 | undefined): V2 | undefined => p && [p[0], p[1]];

/** the wheel of `sit` turns in this many steps to each side: one moves the hands by an art pixel */
const SIT_STEPS = 5;

export class AvatarSprite {
  /** where the hands etc. are in the picture */
  info: PaintInfo | null = null;
  /** counts the changes of the picture */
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
  /** the canvas of `canvas`, once somebody asked for it */
  private own: HTMLCanvasElement | null;
  private picture: Picture | null = null;
  private shared: Shared;
  private pending = new Set<string>();
  private lastKey = '';
  /** the state of the last paint: as long as nothing differs there is nothing to do */
  private seen: SpriteState | null = null;
  private seenStep = 0;
  /** the animated items of the view that shows, and which of their frames did */
  private animated: GearPiece[] = [];
  private seenItems = 0;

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
    this.own = canvas ?? null;
    this.shared = sharedOf(look, k, head, gear);
    let seed = 0;
    for (const ch of look?.id || '') seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    this.phase = (seed % 1000) / 1000;
  }

  /**
   * The picture as it is now: a canvas that never changes and that sprites of the same look share –
   * don't draw into it. Null before the first paint and with a `prop` (painted anew every time,
   * see `canvas`).
   */
  get frame(): HTMLCanvasElement | null {
    return this.picture?.c ?? null;
  }

  /** One canvas that always shows the picture. */
  get canvas(): HTMLCanvasElement {
    if (!this.own) {
      this.own = document.createElement('canvas');
      this.copy();
    }
    return this.own;
  }

  /** A changed look (gear, selfies …): forget the pictures and paint again. */
  setLook(look: Look | null | undefined) {
    this.look = look;
    this.shared = sharedOf(look, this.k, this.head, this.withGear);
    this.lastKey = '';
    this.seen = null;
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
    const g = this.shared.gear.get(this.state.view);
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

  /** Starts loading what a view needs (it paints again when that has arrived). */
  private ensure(view: View) {
    const src = this.face(view);
    if (src && loadedImg(src) === undefined) this.load(`f:${src}`, loadImg(src));
    const { look, shared } = this;
    if (this.withGear && hasGear(look) && !shared.gear.has(view))
      this.load(
        `g:${shared.id}:${view}`,
        gearOf(look, view).then((g) => shared.gear.set(view, g)),
      );
  }

  private load(key: string, what: Promise<unknown>) {
    if (this.pending.has(key)) return;
    this.pending.add(key);
    loading++;
    what.finally(() => {
      loading--;
      this.pending.delete(key);
      this.seen = null;
      this.paint();
    });
  }

  /** which frames of the animated items show now, as one number */
  private itemsAt(now: number): number {
    let n = 0;
    for (const g of this.animated) n = n * 64 + frameIndex(g, now);
    return n;
  }

  /** Does the picture of the last paint still show this state? */
  private unchanged(step: number, items: number): boolean {
    const a = this.seen;
    const b = this.state;
    return (
      !!a &&
      !b.prop &&
      step === this.seenStep &&
      items === this.seenItems &&
      a.view === b.view &&
      a.mirror === b.mirror &&
      a.pose === b.pose &&
      a.clip === b.clip &&
      a.speed === b.speed &&
      a.breathe === b.breathe &&
      a.emote === b.emote &&
      a.stow === b.stow &&
      a.swing?.R === b.swing?.R &&
      a.swing?.L === b.swing?.L &&
      sameSpot(a.hands?.R, b.hands?.R) &&
      sameSpot(a.hands?.L, b.hands?.L)
    );
  }

  /** Paints the current state – when it looks different from what shows. */
  paint() {
    const st = this.state;
    const now = Date.now();
    const clip: Clip = st.clip ?? (isClip(st.pose) ? st.pose : 'idle');
    let step = clipStep({ clip, t: st.t, speed: st.speed, breathe: st.breathe, phase: this.phase });
    if (clip === 'sit') step = Math.round(step * SIT_STEPS) / SIT_STEPS;
    if (this.unchanged(step, this.itemsAt(now))) return;
    this.ensure(st.view);
    const src = this.face(st.view);
    const faceImg = (src && loadedImg(src)) || null;
    const gear = this.shared.gear.get(st.view) ?? {};
    this.animated = Object.values(gear).filter((g) => !!g?.frames);
    this.seenStep = step;
    this.seenItems = this.itemsAt(now);
    this.seen = {
      ...st,
      swing: st.swing && { ...st.swing },
      hands: st.hands && { R: copySpot(st.hands.R), L: copySpot(st.hands.L) },
    };
    const face = st.emote || st.pose;
    const body = bodyWithEmote(clip === 'sit' ? { ...st, t: step } : st, this.phase);
    if (st.prop) {
      this.picture = null;
      this.seen = null;
      this.lastKey = '';
      this.info = this.paintOn(this.canvas, body, faceImg, gear, now);
      this.version++;
      return;
    }
    const { hands } = st;
    // (what depends on the look is behind the id)
    const key =
      `${this.shared.id}|${st.view}|${st.mirror}|${face}|${st.stow}|${!!faceImg}|` +
      `${Object.keys(gear)}|${this.seenItems}|${hands?.R ?? ''}|${hands?.L ?? ''}|${bodyKey(body)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.picture = once(key, () => {
      const c = document.createElement('canvas');
      return { c, info: this.paintOn(c, body, faceImg, gear, now) };
    });
    this.info = this.picture.info;
    this.copy();
    this.version++;
  }

  private paintOn(
    c: HTMLCanvasElement,
    body: Body,
    faceImg: Img | null,
    gear: Gear,
    now: number,
  ): PaintInfo {
    const st = this.state;
    const look = this.look;
    const pose = st.emote || st.pose;
    return paintAvatar(
      c,
      {
        color: look?.color || '#ff4f9a',
        pose,
        k: this.k,
        head: headOf(look, this.head),
        view: st.view,
        mirror: st.mirror,
        glassesY: look?.glassesY || 0,
        fit: faceImg ? fitFor(look, pose, st.view) : undefined,
        gender: look?.gender,
        // the default hairdo makes room for the one from the shop
        hair: !(this.withGear && look?.equip?.hair),
        body,
        hands: st.hands ?? undefined,
        prop: st.prop ?? undefined,
        now,
        stow: st.stow,
        keep: (key, make) =>
          once(`${this.shared.id}|part|${key}`, () => ({ c: make(), info: null })).c,
      },
      faceImg,
      gear,
    );
  }

  /** The picture onto the canvas of its own (if somebody uses it). */
  private copy() {
    const c = this.own;
    const from = this.picture?.c;
    if (!c || !from) return;
    // setting a size clears the canvas, too
    if (c.width !== from.width) c.width = from.width;
    if (c.height !== from.height) c.height = from.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(from, 0, 0);
  }

  /** Advances the clip clock (loops, breathing, animated items) – called by the ticker or a game loop. */
  tick(t = Date.now() / 1000) {
    this.state.t = t;
    this.paint();
  }

  /** Is its canvas on the page? */
  get inPage(): boolean {
    return !!this.own?.isConnected;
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
    if (!sp.inPage) {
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
