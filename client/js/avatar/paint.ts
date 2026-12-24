/**
 * Paints one frame of an avatar: the rig's body (shared/avatar/rig.ts) for a view, the head, the
 * equipped items on their anchors. Layout is measured in "logical" pixels (AVATAR_W × AVATAR_H);
 * the art is drawn on a twice as fine grid ("16 bit"): one art pixel is half a logical pixel.
 *
 * Draw order per view (back to front):
 *   front  cape · body (legs, shoes, torso, outfit, waistband) · arms · boots · head · hands in
 *          front of the face · hair · glasses · arm items · hat
 *   back   arms in front of the belly · body · arms · boots · cape · head · hair · glasses ·
 *          arm items · hat
 *   side   cape · far arm · body (far leg, torso, outfit, near leg – a skirt hangs over it) ·
 *          boots · far arm items · prop · head · hair · glasses · hat · near arm · near arm items   (facing right; `mirror`
 *          flips the whole picture: facing left)
 *   top    legs · body (shoulders, outfit) · cape · arms · arm items · head · hair · glasses · hat
 * Each group of limbs and the body are painted on their own layer and lit as a whole (bevel), then
 * everything gets a 1-art-pixel outline.
 */
import { PLAYER_MARKS, type FaceFit, type Gender, type Pose, type View } from '/shared/items.js';
import {
  ARM_W,
  GRID_W,
  LEG_W,
  MID,
  TORSO_DEPTH,
  TORSO_H,
  TORSO_W,
  TOP_Y,
  bodyAt,
  cloneBody,
  holdArm,
  project,
  reach,
  SIDES,
  type Arm,
  type Body,
  type ClipState,
  type Side,
  type V2,
  type V3,
} from '/shared/avatar/rig.js';
import { bevel, canvas2d, outline, patternOf, shade, type Img, type Rect } from './core.js';
import { fitItem } from './fit.js';
import { drawHead, headSize, type HeadKind } from './head.js';
import { frameIndex, frameOf, type Gear, type GearPiece } from './gear.js';

// ------------------------------------------------------------------ layout
const W = 28;
const H = 44;
const PAD = 1;
/** Room above the head for hats */
const TOP = 7;
/** Internal resolution: every logical avatar pixel is K×K canvas pixels (= 2×2 art pixels). */
export const K = 2;
/** Extra room left/right for wide builds and arms */
const SIDE_PAD = 2;
/** x of the body's logical column 0 in the canvas */
export const OX = PAD + SIDE_PAD;
export const AVATAR_W = W + OX * 2;
export const AVATAR_H = H + PAD * 2 + TOP;
/** y of the head's top edge (logical pixels) in the avatar canvas, for things placed on the head */
export const HEAD_Y = PAD + TOP;
/** the body grid's origin in the canvas (art pixels) */
export const FOX = OX * 2;
export const FOY = (PAD + TOP) * 2;

/** the canvas pixel of a body grid point (art pixels), at k canvas pixels per logical pixel */
export const toCanvas = ([x, y]: V2, k = K): V2 => [((x + FOX) * k) / 2, ((y + FOY) * k) / 2];

export interface PaintOptions {
  color?: string;
  /** the face: the emotion of the pose (clips other than emotions show the idle face) */
  pose?: Pose;
  k?: number;
  head?: HeadKind;
  view?: View;
  /** side view facing left */
  mirror?: boolean;
  /** the character: its default face and (`hair`, default: on) hairdo */
  gender?: Gender;
  hair?: boolean;
  /** the player's glasses offset (Look.glassesY) */
  glassesY?: number;
  /** where the eyes and the mouth are on `faceImg`: glasses, hair and hat line up with them */
  fit?: FaceFit;
  /** what the body does (default: the pose's emotion, standing still) */
  motion?: ClipState;
  /** … or the body itself (AvatarSprite: an emote over a walk) */
  body?: Body;
  /** hand targets (IK): screen points of the view in body grid art pixels */
  hands?: Partial<Record<Side, V2>>;
  /** something a game draws in the hand (club, ball …), between the far and the near parts */
  prop?: (ctx: CanvasRenderingContext2D, info: PaintInfo) => void;
  /** time for animated items */
  now?: number;
  /** put a held gadget away (both hands are busy: a golf club) */
  stow?: boolean;
  /**
   * Keeps the parts of the picture (the lit body, the arms, the head) for the next one: most
   * pictures differ from others only in a leg or in the frame of an item that blinks. `key` tells
   * the parts of one look apart; the canvas may be drawn, but not changed.
   */
  keep?: (key: string, make: () => HTMLCanvasElement) => HTMLCanvasElement;
}

/** Where things ended up (for games: the hands, in body grid art pixels of the view). */
export interface PaintInfo {
  view: View;
  body: Body;
  hands: Record<Side, V2>;
  /** body grid point → canvas pixel */
  at: (p: V2) => V2;
  k: number;
}

const EMOTIONS = new Set<string>([
  'happy',
  'laughing',
  'proud',
  'thinking',
  'surprised',
  'angry',
  'disappointed',
  'sad',
]);

// ------------------------------------------------------------------ helpers

/** Stamps a square brush along a polyline (a tube w art pixels thick, crisp at any angle). */
function tube(r: Rect, pts: V2[], w: number, c: string) {
  const half = w / 2;
  const stamp = (x: number, y: number) =>
    r(Math.round(x - half), Math.round(y - half), Math.round(w), Math.round(w), c);
  if (pts.length === 1) return stamp(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let j = 0; j <= n; j++) stamp(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n);
  }
}
/** The point at fraction t (0…1) of the length of a polyline. */
function alongPath(pts: V2[], t: number): V2 {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let rest = t * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (rest <= lens[i] || i === lens.length - 1) {
      const f = lens[i] ? Math.min(1, rest / lens[i]) : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
      ];
    }
    rest -= lens[i];
  }
  return pts[pts.length - 1];
}
/** Muscle arm thickness (radius in art pixels) along the arm: shoulder, biceps, elbow, forearm, wrist. */
const MUSCLE: V2[] = [
  [0, 6.2],
  [0.14, 5.2],
  [0.3, 6],
  [0.48, 3.4],
  [0.56, 3.4],
  [0.74, 4.8],
  [0.9, 3.4],
  [1, 3],
];
const muscleAt = (t: number) => {
  for (let i = 1; i < MUSCLE.length; i++) {
    const [t1, r1] = MUSCLE[i];
    const [t0, r0] = MUSCLE[i - 1];
    if (t <= t1) return r0 + ((r1 - r0) * (t - t0)) / (t1 - t0);
  }
  return MUSCLE[MUSCLE.length - 1][1];
};
/** A filled disk of art pixels. */
const diskOn = (r: Rect, cx: number, cy: number, rad: number, c: string) => {
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    const dy = y + 0.5 - cy;
    if (Math.abs(dy) > rad) continue;
    const half = Math.sqrt(rad * rad - dy * dy);
    const x0 = Math.round(cx - half);
    const x1 = Math.round(cx + half);
    if (x1 > x0) r(x0, y, x1 - x0, 1, c);
  }
};

/** The default pivot of a picture for an anchor in a view (see shared/items.ts). */
function pivotOf(g: GearPiece, img: Img, view: View): V2 {
  const it = g.item;
  const w = img.width;
  const hh = img.height;
  const p = it.pivot;
  // the pivot is given for the front picture; the other views' pictures centre on the anchor
  const own = view === 'front' || view === 'back';
  const def = (): V2 => {
    switch (it.attach) {
      case 'head':
        return view === 'top' ? [Math.ceil(w / 2), Math.ceil(hh / 2)] : [Math.ceil(w / 2), hh];
      case 'face':
        if (view === 'side') return [w - 2, 0];
        return view === 'top' ? [Math.ceil(w / 2), 0] : [Math.ceil(w / 2), 0];
      case 'chest':
      case 'hip':
        return view === 'top' ? [Math.ceil(w / 2), Math.ceil(hh / 2)] : [Math.ceil(w / 2), 0];
      case 'back':
        if (view === 'side') return [w - 2, 0];
        return view === 'top' ? [Math.ceil(w / 2), hh] : [Math.ceil(w / 2), 0];
      case 'foot':
        return view === 'top'
          ? [Math.ceil(w / 2), Math.ceil(hh / 2)]
          : // from the side the toe points right: the front picture's pivot, mirrored
            [view === 'side' && p?.[0] != null ? w - 8 - p[0] : Math.floor((w - 8) / 2), hh];
      default:
        return [Math.floor(w / 2), Math.floor(hh / 2)];
    }
  };
  const d = def();
  if (!p || !own) return d;
  return [p[0] ?? d[0], p[1] ?? d[1]];
}
const offsetOf = (g: GearPiece, view: View): V2 => {
  const o = view === 'top' ? [0, 0] : (g.item.offset ?? [0, 0]);
  const vo = g.item.viewOffset?.[view] ?? [0, 0];
  return [o[0] + vo[0], o[1] + vo[1]];
};

/** layers to paint on, used again: a new canvas costs more than what is painted on it */
const spare: CanvasRenderingContext2D[] = [];
function takeLayer(w: number, h: number): CanvasRenderingContext2D {
  const i = spare.findIndex((l) => l.canvas.width === w && l.canvas.height === h);
  if (i < 0) return canvas2d(w, h);
  const [l] = spare.splice(i, 1);
  l.clearRect(0, 0, w, h);
  return l;
}
function freeLayer(l: CanvasRenderingContext2D) {
  // the ones of the last size: a big one (a photo in high resolution) doesn't stay for good
  if (spare.length >= 4) spare.shift();
  spare.push(l);
}

// -------------------------------------------------------------------- paint

/**
 * Paints the avatar into `canvas` (resized to AVATAR_W × AVATAR_H logical pixels at k canvas
 * pixels each) and returns where its hands are.
 */
export function paintAvatar(
  canvas: HTMLCanvasElement,
  {
    color = '#ff4f9a',
    pose = 'idle',
    k = K,
    head = 'face',
    view = 'front',
    mirror = false,
    glassesY = 0,
    fit,
    gender,
    hair = true,
    motion,
    body: given,
    hands: targets,
    prop,
    now = Date.now(),
    stow = false,
    keep,
  }: PaintOptions,
  faceImg: Img | null,
  gear: Gear = {},
): PaintInfo {
  canvas.width = AVATAR_W * k;
  canvas.height = AVATAR_H * k;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const s = k / 2;
  const P = (p: V3) => project(view, p).p;
  const D = (p: V3) => project(view, p).d;
  const rectOn =
    (c2: CanvasRenderingContext2D): Rect =>
    (x, y, w, hh, c) => {
      c2.fillStyle = c;
      c2.fillRect((x + FOX) * s, (y + FOY) * s, w * s, hh * s);
    };
  /** `flip`: left ↔ right, `over`: turned upside down */
  const put = (
    c2: CanvasRenderingContext2D,
    img: Img,
    x: number,
    y: number,
    flip = false,
    over = false,
  ) => {
    const w = img.width;
    const hh = img.height;
    if (over) {
      c2.save();
      c2.translate((x + FOX) * s, (y + FOY + hh) * s);
      c2.scale(1, -1);
      c2.drawImage(img, 0, 0, w * s, hh * s);
      c2.restore();
      return;
    }
    if (!flip) {
      c2.drawImage(img, (x + FOX) * s, (y + FOY) * s, w * s, hh * s);
      return;
    }
    c2.save();
    c2.translate((x + FOX + w) * s, (y + FOY) * s);
    c2.scale(-1, 1);
    c2.drawImage(img, 0, 0, w * s, hh * s);
    c2.restore();
  };
  const newLayer = () => takeLayer(canvas.width, canvas.height);
  const tilePattern = (lctx: CanvasRenderingContext2D, src: Img) => {
    const pat = patternOf(lctx, src, s);
    if (!pat) return;
    lctx.save();
    lctx.globalCompositeOperation = 'source-atop';
    lctx.fillStyle = pat;
    lctx.fillRect(0, 0, canvas.width, canvas.height);
    lctx.restore();
  };
  /** darkens what is on a layer (the far side of the body, from the side) */
  const shadow = (lctx: CanvasRenderingContext2D, a = 0.2) => {
    lctx.save();
    lctx.globalCompositeOperation = 'source-atop';
    lctx.fillStyle = `rgba(0,0,0,${a})`;
    lctx.fillRect(0, 0, canvas.width, canvas.height);
    lctx.restore();
  };
  /**
   * Paints a part on a layer of its own, lights it as a whole and puts it on the picture. `key`:
   * all that makes it look different within a look and a view (see `keep`).
   */
  const layer = (
    key: string,
    paint: (lctx: CanvasRenderingContext2D) => void,
    darkSide = false,
  ) => {
    const make = () => {
      const lctx = newLayer();
      paint(lctx);
      bevel(lctx, canvas.width, canvas.height, Math.max(1, Math.round(s)));
      if (darkSide) shadow(lctx);
      return lctx;
    };
    if (keep) {
      ctx.drawImage(
        keep(`${view}|${worn}|${key}`, () => make().canvas),
        0,
        0,
      );
      return;
    }
    const lctx = make();
    ctx.drawImage(lctx.canvas, 0, 0);
    freeLayer(lctx);
  };

  // ---- the body for this frame
  const face: Pose = EMOTIONS.has(pose) ? pose : 'idle';
  const body = given ? cloneBody(given) : bodyAt(motion ?? { clip: face, breathe: false });
  const outfit = gear.outfit?.item;
  // a stowed gadget is not drawn at all (sleeves, gloves & co. stay)
  if (stow && gear.arms?.item.attach === 'grip') {
    gear = { ...gear };
    delete gear.arms;
  }
  const armsItem = gear.arms?.item;
  /** the items there are (pictures arrive one view after the other) */
  const worn = keep ? Object.keys(gear).join() : '';
  /** a limb colour of an item: the marker colours stand for the player's colour and its shades */
  const own = (c?: string) =>
    c === PLAYER_MARKS.C
      ? color
      : c === PLAYER_MARKS.D
        ? shade(color, -0.35)
        : c === PLAYER_MARKS.E
          ? shade(color, 0.3)
          : c;
  const limb = { ...outfit?.limb, ...gear.pants?.item.limb, ...armsItem?.limb };
  const gadget = armsItem?.attach === 'grip';
  // a held gadget: the left arm holds it in every pose (unless a game moves that hand); from the
  // side the near (right) arm, so the head doesn't hide it
  const gripSide: Side = view === 'side' ? 'R' : 'L';
  if (gadget && !targets?.[gripSide])
    body.arms[gripSide] = holdArm(armsItem!.rest || 'low', body.torso, gripSide);
  // longer arms: the forearm grows towards the hand (not the hand on the chin, not the holding arm)
  const stretch = armsItem?.limb?.stretch || 0;
  if (stretch)
    for (const side of SIDES) {
      const a = body.arms[side];
      if ((gadget && side === gripSide) || a.hand[2] >= 16) continue;
      const d = [0, 1, 2].map((i) => a.hand[i] - a.elbow[i]);
      const len = Math.hypot(...d) || 1;
      a.hand = a.hand.map((v, i) => v + (d[i] / len) * stretch) as V3;
    }
  for (const side of SIDES) {
    const t = targets?.[side];
    if (t) body.arms[side] = reach(view, body.arms[side], t, side, stretch);
  }
  const hidesArms = !!outfit?.hidesArms;

  // ---- colours
  const dark = shade(color, -0.35);
  const handColor =
    own(limb.hand) || (outfit?.limb?.sleeve ? shade(color, 0.45) : shade(color, 0.3));
  const sleeve = own(limb.sleeve) || shade(color, -0.12);
  const legColor = own(gear.pants?.item.limb?.legs || outfit?.limb?.legs) || dark;
  /** a skirt hangs over the legs (from the side: over the near one too) */
  const skirt = !!(outfit?.skirt || gear.pants?.item.skirt);
  const armW = ARM_W + 2 * Math.max(armsItem?.limb?.radius || 0, (2 - ARM_W) / 2);

  // ---- where things are in this view
  const torsoP = P(body.torso);
  const tw = view === 'side' ? TORSO_DEPTH : TORSO_W;
  const tx = torsoP[0] - tw / 2;
  const ty = torsoP[1];
  const headC = P(body.head);
  const [hw, hhh] = headSize(view);
  const headTL: V2 =
    view === 'side'
      ? [headC[0] - 18, headC[1] - 20]
      : view === 'top'
        ? [headC[0] - hw / 2, headC[1] - hhh / 2 - 4]
        : [headC[0] - 20, headC[1] - 20];
  /** arms sorted by depth (far first) */
  const armOrder = [...SIDES].sort((a, b) => D(body.arms[a].hand) - D(body.arms[b].hand));
  const handBox = (side: Side): [number, number, number, number] => {
    const a = body.arms[side];
    const [hx, hy] = P(a.hand);
    const [w, hh] = a.size;
    return [Math.round(hx - w / 2), Math.round(hy - hh / 2), w, hh];
  };
  const hands = { R: P(body.arms.R.hand), L: P(body.arms.L.hand) };
  const info: PaintInfo = { view, body, hands, at: (p) => toCanvas(p, k), k };

  // ---- the parts
  /** the arm of one side as a tube (plus muscles), its hand, on a layer */
  const paintArm = (lctx: CanvasRenderingContext2D, side: Side, withHand: boolean) => {
    if (hidesArms) return;
    const a: Arm = body.arms[side];
    const ra = rectOn(lctx);
    const pts = [P(a.shoulder), P(a.elbow), P(a.hand)];
    // the tube ends at the wrist (the hand box covers the rest)
    const [ex, ey] = pts[1];
    const [hx, hy] = pts[2];
    const back = Math.min(4, Math.hypot(ex - hx, ey - hy));
    const len = Math.hypot(ex - hx, ey - hy) || 1;
    const wrist: V2 = [hx + ((ex - hx) / len) * back, hy + ((ey - hy) / len) * back];
    tube(ra, [pts[0], pts[1], wrist], armW, sleeve);
    if (limb.muscle) {
      const sheen = shade(sleeve, 0.32);
      for (let t = 0; t <= 1; t += 0.01) {
        const [px, py] = alongPath(pts, t);
        diskOn(ra, px, py, muscleAt(t) * limb.muscle, sleeve);
      }
      for (const [t, kk] of [
        [0.02, 0.4],
        [0.3, 0.42],
        [0.74, 0.34],
      ]) {
        const [px, py] = alongPath(pts, t);
        const rad = muscleAt(t) * limb.muscle;
        diskOn(ra, px - rad * 0.35, py - rad * 0.4, rad * kk, sheen);
      }
    }
    const glove = armsItem?.attach === 'hand' && !!frameOf(gear.arms, now);
    if (withHand && !glove) {
      const [x, y, w, hh] = handBox(side);
      ra(x, y, w, hh, handColor);
    }
  };
  /** arms of these sides on one layer (pattern, light, far side darker) */
  const armsLayer = (sides: Side[], { dark: darkSide = false, hands: withHands = true } = {}) => {
    if (hidesArms || !sides.length) return;
    const joints = sides.map((side) => {
      const a = body.arms[side];
      return `${side}${a.shoulder}|${a.elbow}|${a.hand}|${a.size}`;
    });
    layer(
      `arms|${darkSide}|${withHands}|${joints}`,
      (lctx) => {
        for (const side of sides) paintArm(lctx, side, withHands);
        if (gear.arms?.pattern) tilePattern(lctx, gear.arms.pattern);
      },
      darkSide,
    );
  };
  /** the legs of these sides (trousers: colour, shorts, stripes, pattern) and the shoes */
  const paintLegs = (lctx: CanvasRenderingContext2D, sides: Side[], darkSide = false) => {
    const rl = rectOn(lctx);
    const leg = newLayer();
    const r2 = rectOn(leg);
    const pspec = gear.pants?.item.limb;
    const cut = pspec?.shorts ? body.torso[1] + TORSO_H + pspec.shorts : 999;
    for (const side of sides) {
      const l = body.legs[side];
      const pts = [P(l.hip), P(l.knee), P(l.foot)];
      if (view === 'top') {
        // from above only the feet peek out (painted as shoes below)
        continue;
      }
      // the top of the leg starts at the hip joint − half a leg (a square brush)
      tube(r2, pts, LEG_W, legColor);
    }
    if (gear.pants?.pattern) tilePattern(leg, gear.pants.pattern);
    if (pspec?.stripe && view !== 'top') {
      for (const side of sides) {
        const l = body.legs[side];
        const pts = [P(l.hip), P(l.knee), P(l.foot)];
        // the outside of the leg: the side away from the body's middle (front / back)
        const outside =
          view === 'side' ? 1 : (pts[0][0] < MID ? -1 : 1) * (view === 'back' ? 1 : 1);
        for (const off of [LEG_W / 2 - 0.5, LEG_W / 2 - 2.5]) {
          const shifted = pts.map(([x, y]): V2 => [x + outside * off, y]);
          leg.save();
          leg.beginPath();
          leg.rect(0, 0, canvas.width, (cut + FOY) * s);
          leg.clip();
          tube(r2, shifted, 1, own(pspec.stripe)!);
          leg.restore();
        }
      }
    }
    if (pspec?.shorts && view !== 'top') {
      // bare legs below shorts
      leg.save();
      leg.globalCompositeOperation = 'source-atop';
      leg.fillStyle = own(pspec.skin) || handColor;
      leg.fillRect(0, (cut + FOY) * s, canvas.width, canvas.height);
      leg.restore();
    }
    if (darkSide) shadow(leg, 0.2);
    lctx.drawImage(leg.canvas, 0, 0);
    freeLayer(leg);
    // plain shoes (boots are drawn over the shaded body)
    if (!gear.boots?.img) {
      const shoe = shade(color, -0.62);
      for (const side of sides) {
        const [fx, fy] = P(body.legs[side].foot);
        const sole = Math.round(fy + 4);
        if (view === 'side') rl(Math.round(fx - 4), sole - 4, 10, 4, shoe);
        else if (view === 'top') rl(Math.round(fx - 4), Math.round(fy) + 1, 8, 6, shoe);
        else {
          const leftOnScreen = fx < MID;
          rl(Math.round(fx - 4) - (leftOnScreen ? 1 : 0), sole - 4, 9, 4, shoe);
        }
      }
    }
  };
  /** the key of a layer with legs and / or the torso */
  const bodyKey = (name: string) => {
    const { L, R } = body.legs;
    const frames = [gear.outfit, gear.pants].map((g) => (g ? frameIndex(g, now) : ''));
    return `${name}|${frames}|${body.torso}|${L.hip}|${L.knee}|${L.foot}|${R.hip}|${R.knee}|${R.foot}`;
  };
  /** the torso with rounded shoulders, the outfit and the waistband */
  const paintTorso = (lctx: CanvasRenderingContext2D) => {
    const r = rectOn(lctx);
    if (view === 'top') {
      // the shoulders from above, a little wider than the head
      const sw = 40;
      const sx = torsoP[0] - sw / 2;
      const sy = TOP_Y + body.torso[2] - TORSO_DEPTH / 2;
      r(sx + 2, sy, sw - 4, 1, color);
      r(sx + 1, sy + 1, sw - 2, 1, color);
      r(sx, sy + 2, sw, TORSO_DEPTH - 4, color);
      r(sx + 1, sy + TORSO_DEPTH - 2, sw - 2, 1, color);
      r(sx + 2, sy + TORSO_DEPTH - 1, sw - 4, 1, color);
    } else {
      r(tx + 2, ty, tw - 4, 1, color);
      r(tx + 1, ty + 1, tw - 2, 1, color);
      r(tx, ty + 2, tw, TORSO_H - 2, color);
    }
    const outfitImg = frameOf(gear.outfit, now);
    if (gear.outfit) {
      if (outfitImg) placeItem(lctx, gear.outfit, outfitImg, 'chest');
    } else if (view === 'back') {
      // the spine
      r(tx + Math.floor(tw / 2), ty + 6, 1, 18, shade(color, -0.12));
    } else if (view === 'front') {
      // shadow under the chin, a belly highlight and a belt line
      r(tx + 5, ty, tw - 10, 2, shade(color, -0.25));
      r(tx + 3, ty + 4, 5, 2, shade(color, 0.28));
      r(tx + 3, ty + 6, 2, 9, shade(color, 0.2));
      r(tx + 1, ty + 22, tw - 2, 2, shade(color, -0.18));
    } else if (view === 'side') {
      r(tx + tw - 5, ty + 4, 3, 2, shade(color, 0.28));
      r(tx + 1, ty + 22, tw - 2, 2, shade(color, -0.18));
    }
    // trousers: waistband & co. over the bottom of the torso (over the shirt, like suspenders)
    if (gear.pants && view !== 'top') {
      const img = frameOf(gear.pants, now);
      if (img) placeItem(lctx, gear.pants, img, 'hip');
    }
  };
  /** where an anchor is in this view */
  const anchorOf = (attach: string): V2 => {
    switch (attach) {
      case 'head':
      case 'face':
        if (view === 'top')
          return [headC[0], headTL[1] + hhh / 2 + (attach === 'face' ? hhh / 2 : 0)];
        if (view === 'side')
          return attach === 'face' ? [headTL[0] + 36, headTL[1]] : [headTL[0] + 18, headTL[1]];
        return [headC[0], headC[1] - 20];
      case 'back':
        if (view === 'side') return [torsoP[0] - TORSO_DEPTH / 2, ty];
        if (view === 'top') return [torsoP[0], TOP_Y + body.torso[2] - TORSO_DEPTH / 2 + 2];
        return [torsoP[0], ty];
      case 'chest':
      case 'hip':
        if (view === 'top') return [torsoP[0], TOP_Y + body.torso[2]];
        return [torsoP[0], ty];
      default:
        return torsoP;
    }
  };
  /** an item picture on its anchor (pivot + offset) */
  function placeItem(
    c2: CanvasRenderingContext2D,
    g: GearPiece,
    img: Img,
    attach: string,
    extraY = 0,
  ) {
    const [ax, ay] = anchorOf(attach);
    const [px, py] = pivotOf(g, img, view);
    const [ox, oy] = offsetOf(g, view);
    put(c2, img, Math.round(ax - px + ox), Math.round(ay - py + oy + extraY));
  }
  const paintCape = () => {
    const img = frameOf(gear.cape, now);
    if (img && gear.cape) placeItem(ctx, gear.cape, img, 'back');
  };
  const paintBoots = (sides: Side[]) => {
    const img = frameOf(gear.boots, now);
    if (!img || !gear.boots) return;
    const g = gear.boots;
    const [px, py] = pivotOf(g, img, view);
    const [ox] = offsetOf(g, view);
    for (const side of sides) {
      const [fx, fy] = P(body.legs[side].foot);
      const sole = Math.round(fy + 4);
      if (view === 'side') put(ctx, img, Math.round(fx - 4 - px + ox), sole - py);
      else if (view === 'top') put(ctx, img, Math.round(fx - px), Math.round(fy + 4 - py));
      else {
        const leftOnScreen = fx < MID;
        const lx = Math.round(fx - 4);
        // drawn for the leg on the left of the picture, mirrored for the other one
        if (leftOnScreen) put(ctx, img, lx - px + ox, sole - py);
        else put(ctx, img, lx + 8 - img.width + px - ox, sole - py, true);
      }
    }
  };
  const paintHead = () => {
    const make = () => drawHead(color, faceImg, k, head, face, view, { gender, hair });
    ctx.drawImage(
      keep ? keep(`${view}|head|${pose}|${!!faceImg}`, make) : make(),
      (headTL[0] + FOX) * s,
      (headTL[1] + FOY) * s,
    );
  };
  /** an item on the head: lined up with the selfie, or where it sits on the pixel face */
  const placeOnHead = (slot: 'hat' | 'hair' | 'glasses', img: Img, extraY = 0) => {
    const g = gear[slot];
    if (!g) return;
    const attach = slot === 'glasses' ? 'face' : 'head';
    if (fit && faceImg && head !== 'mystery' && (view === 'front' || view === 'side')) {
      const [ax, ay] = anchorOf(attach);
      const [px, py] = pivotOf(g, img, view);
      const [ox, oy] = offsetOf(g, view);
      const x = Math.round(ax - headTL[0] - px + ox);
      const y = Math.round(ay - headTL[1] - py + oy);
      const r = fitItem(slot, g, img, x, y, fit, faceImg, view);
      if (r) {
        put(ctx, r.img, Math.round(headTL[0] + r.x), Math.round(headTL[1] + r.y));
        return;
      }
    }
    placeItem(ctx, g, img, attach, extraY);
  };
  const paintHair = () => {
    const img = frameOf(gear.hair, now);
    if (img && head !== 'mystery') placeOnHead('hair', img);
  };
  const paintGlasses = () => {
    const img = frameOf(gear.glasses, now);
    if (img && head !== 'mystery') placeOnHead('glasses', img, view === 'top' ? 0 : glassesY);
  };
  const paintHat = () => {
    const img = frameOf(gear.hat, now);
    if (img) placeOnHead('hat', img);
  };
  /** hands in front of the face (thinking: the hand on the chin), front view only */
  const overHands = SIDES.filter(
    (side) => view === 'front' && body.arms[side].hand[2] >= 16 && !(gadget && side === gripSide),
  );
  const paintOverHands = () => {
    const rc = rectOn(ctx);
    const glove = armsItem?.attach === 'hand' && !!frameOf(gear.arms, now);
    for (const side of overHands) {
      if (hidesArms || glove) continue;
      const [x, y, w, hh] = handBox(side);
      rc(x, y, w, hh, handColor);
    }
  };
  /** watches, gloves, water wings, the thing in the hand – on the arms of these sides */
  const paintArmItems = (sides: Side[]) => {
    const img = frameOf(gear.arms, now);
    if (!img || !armsItem || hidesArms) return;
    const rc = rectOn(ctx);
    const at = (x: number, y: number, flip = false, over = false) =>
      put(ctx, img, Math.round(x), Math.round(y), flip, over);
    const back = view === 'back';
    const one = armsItem.sides === 'one';
    for (const side of sides) {
      const a = body.arms[side];
      const [x, y, w, hh] = handBox(side);
      const cx = x + w / 2;
      if (armsItem.attach === 'grip') {
        if (side !== gripSide) continue;
        const [gx, gy] =
          // an own side picture may be of another size: held in the middle
          view === 'front' || view === 'back' || (view === 'side' && gear.arms?.fallback)
            ? ((armsItem.pivot as V2 | undefined) ?? [
                Math.floor(img.width / 2),
                Math.floor(img.height / 2),
              ])
            : [Math.floor(img.width / 2), Math.floor(img.height / 2)];
        // seen from behind the gadget is mirrored, like the arm
        const ax = back ? img.width - 1 - gx : gx;
        at(x + w / 2 - ax - 0.5, y + hh / 2 - gy - 0.5, back);
        if (armsItem.depth !== 'front') rc(x, y, w, hh, handColor);
        continue;
      }
      if (one && side !== 'R') continue;
      if (armsItem.attach === 'upperArm') {
        const pts = [P(a.shoulder), P(a.elbow), P(a.hand)];
        if (limb.muscle) {
          const [bx, by] = alongPath(pts, 0.3);
          at(bx - img.width / 2, by - img.height / 2, pts[0][0] > MID);
        } else {
          const [sx, sy] = pts[0];
          at(sx - img.width / 2, sy - 3 + 1);
        }
        continue;
      }
      const raised = y < ty;
      // a glove is drawn for a hanging arm, its cuff on top
      if (armsItem.attach === 'hand')
        at(cx - img.width / 2, y + hh / 2 - img.height / 2, false, raised);
      else {
        // wrist: above the hand – or below it when the arm is raised
        at(cx - img.width / 2, raised ? y + hh - 1 : y - img.height + 2);
      }
    }
  };

  // ---- paint the view
  if (view === 'front') {
    paintCape();
    layer(bodyKey('body'), (bctx) => {
      paintLegs(bctx, SIDES);
      paintTorso(bctx);
    });
    armsLayer([...SIDES]);
    paintBoots(SIDES);
    prop?.(ctx, info);
    paintHead();
    paintOverHands();
    paintHair();
    paintGlasses();
    paintArmItems(SIDES);
    paintHat();
  } else if (view === 'back') {
    // hands in front of the belly (laughing, a held gadget) are behind the body from here
    const hidden = SIDES.filter(
      (side) => body.arms[side].hand[2] > 4 && body.arms[side].hand[1] > body.torso[1],
    );
    armsLayer(hidden);
    layer(bodyKey('body'), (bctx) => {
      paintLegs(bctx, SIDES);
      paintTorso(bctx);
    });
    armsLayer(SIDES.filter((side) => !hidden.includes(side)));
    paintBoots(SIDES);
    paintCape();
    prop?.(ctx, info);
    paintHead();
    paintHair();
    paintGlasses();
    paintArmItems(SIDES.filter((side) => !hidden.includes(side)));
    paintHat();
  } else if (view === 'side') {
    const [far, near] = armOrder[0] === 'L' ? (['L', 'R'] as Side[]) : (['R', 'L'] as Side[]);
    const legFar: Side = D(body.legs.L.foot) < D(body.legs.R.foot) ? 'L' : 'R';
    const legNear: Side = legFar === 'L' ? 'R' : 'L';
    paintCape();
    armsLayer([far], { dark: true });
    layer(bodyKey('body'), (bctx) => {
      paintLegs(bctx, [legFar], true);
      if (skirt) paintLegs(bctx, [legNear]);
      paintTorso(bctx);
      if (!skirt) paintLegs(bctx, [legNear]);
    });
    paintBoots([legFar, legNear]);
    paintArmItems([far]);
    prop?.(ctx, info);
    paintHead();
    paintHair();
    paintGlasses();
    paintHat();
    armsLayer([near]);
    paintArmItems([near]);
  } else {
    layer(bodyKey('legs'), (lctx) => paintLegs(lctx, SIDES));
    layer(bodyKey('torso'), paintTorso);
    paintCape();
    armsLayer([...SIDES]);
    paintArmItems(SIDES);
    prop?.(ctx, info);
    paintHead();
    paintHair();
    paintGlasses();
    paintHat();
  }
  // a 1-art-pixel outline
  for (let i = 0; i < Math.max(1, k / 2); i++) outline(ctx, canvas.width, canvas.height);
  if (mirror) {
    const copy = newLayer();
    copy.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(copy.canvas, 0, 0);
    ctx.restore();
    freeLayer(copy);
    const flip = ([x, y]: V2): V2 => [GRID_W - x, y];
    info.hands = { R: flip(info.hands.R), L: flip(info.hands.L) };
  }
  return info;
}
