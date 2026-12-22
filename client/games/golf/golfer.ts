/**
 * The golfer on the TV: the player's own pixel avatar (selfie, items and all) as an AvatarSprite
 * whose hands the rig puts on the grip for the club angle θ (0 = address, + = backswing,
 * − = follow-through) – arm items (gloves, sleeves, watches, muscles) stay on, only a held gadget
 * is put away for the swing. The club is painted over it into a bigger canvas that the 3D stage
 * uses as a camera-facing sprite – the same chunky pixels as everywhere else in the app.
 *
 * Face-on (front view) the club head swings on an ellipse: wide along the target line,
 * foreshortened up and down (the swing plane leans away from the viewer). Seen down the line the
 * scene shows the side view (`view`), where the club swings up behind the head.
 */
import { AvatarSprite, shade, type Look } from '/js/common/pixel.js';
import { swingGrip } from '/shared/avatar/rig.js';
import type { View } from '/shared/items.js';

/** the avatar canvas (AVATAR_W × AVATAR_H logical px at 2 canvas px each) */
const AV_W = 68;
const AV_H = 106;
/** room around the avatar for the club */
const PAD_X = 64;
const PAD_TOP = 40;
export const GOLFER_W = AV_W + PAD_X * 2;
export const GOLFER_H = AV_H + PAD_TOP + 2;
/** where the avatar's feet stand in the golfer canvas (bottom edge) */
const FEET_Y = PAD_TOP + 104;
/** the avatar's body grid in the golfer canvas (art pixels = canvas pixels) */
const GX = PAD_X + 6;
const GY = PAD_TOP + 16;

const OUTLINE = '#140c1c';
const D2R = Math.PI / 180;

export interface GolferLook {
  color: string;
}

export class Golfer {
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  sprite: AvatarSprite;
  look: Look | null;
  lefty = false;
  /** front (face-on) or side (down the line) */
  view: View = 'front';
  theta = 0;
  private painted = '';

  constructor(look: Look | null, fallback: GolferLook = { color: '#ff4f9a' }) {
    this.look = look ?? { color: fallback.color };
    this.sprite = new AvatarSprite(this.look);
    this.canvas.width = GOLFER_W;
    this.canvas.height = GOLFER_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  /** Paints the golfer for a club angle (degrees); returns true when the picture changed. */
  paint(theta: number, force = false): boolean {
    const th = Math.round(theta);
    const view = this.view === 'side' ? 'side' : 'front';
    const sp = this.sprite;
    sp.set({ view, clip: 'swing', t: th, pose: 'idle', stow: true });
    const key = `${th}|${this.lefty}|${view}|${sp.version}`;
    if (!force && key === this.painted) return false;
    this.painted = key;
    this.theta = th;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, GOLFER_W, GOLFER_H);
    // a left-hander is the mirror image
    if (this.lefty) {
      c.translate(GOLFER_W, 0);
      c.scale(-1, 1);
    }
    c.drawImage(sp.canvas, PAD_X, PAD_TOP);
    const info = sp.info;
    if (!info) return true;
    // the club from the hands: grip, shaft, head
    const [gx, gy] = swingGrip(view, th);
    const hx = GX + gx;
    const hy = GY + gy;
    const club = th * D2R;
    // the shaft: foreshortened while it points down at the ball, full length across
    let ex: number;
    let ey: number;
    if (view === 'side') {
      // down the line: the club points at the ball in front, swings up behind the head
      const len = 44;
      const a = club * 0.9;
      ex = hx + Math.cos(a) * len * 0.55;
      ey = Math.min(FEET_Y + 1, hy + Math.cos(a) * len * 0.9 - Math.abs(Math.sin(a)) * 8);
      if (th > 90) ex = hx - Math.sin(a - Math.PI / 2) * len * 0.6;
    } else {
      const len =
        18 + 36 * Math.min(1, Math.abs(Math.sin(club)) + Math.max(0, -Math.cos(club)) * 0.8);
      ex = hx - Math.sin(club) * len;
      ey = Math.min(FEET_Y + 1, hy + Math.cos(club) * len * 0.95);
    }
    thick(c, hx, hy, ex, ey, 3, OUTLINE);
    thick(c, hx, hy, ex, ey, 1, '#d8dce8');
    const gx2 = hx + ((ex - hx) / Math.hypot(ex - hx, ey - hy || 1)) * 5;
    const gy2 = hy + ((ey - hy) / Math.hypot(ex - hx, ey - hy || 1)) * 5;
    thick(c, hx, hy, gx2, gy2, 2, '#2a2230');
    const dir = ex >= hx ? 1 : -1;
    c.fillStyle = OUTLINE;
    c.fillRect(Math.round(ex) - 3, Math.round(ey) - 2, 7, 5);
    c.fillStyle = '#8a90a0';
    c.fillRect(Math.round(ex) - 2, Math.round(ey) - 1, 5, 3);
    c.fillStyle = '#e4e8f4';
    c.fillRect(Math.round(ex) + (dir > 0 ? 1 : -2), Math.round(ey) - 1, 2, 1);
    // the hands on the grip, over the club
    const color = this.look?.color || '#ff4f9a';
    const hand = shade(color, 0.3);
    c.fillStyle = OUTLINE;
    c.fillRect(Math.round(hx) - 3, Math.round(hy) - 3, 7, 7);
    c.fillStyle = hand;
    c.fillRect(Math.round(hx) - 2, Math.round(hy) - 2, 5, 5);
    c.fillStyle = shade(hand, 0.25);
    c.fillRect(Math.round(hx) - 2, Math.round(hy) - 2, 2, 1);
    return true;
  }
}

/** A pixel line `w` pixels thick (square brush). */
function thick(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  color: string,
) {
  c.fillStyle = color;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const o = Math.floor(w / 2);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n);
    const y = Math.round(y0 + ((y1 - y0) * i) / n);
    c.fillRect(x - o, y - o, w, w);
  }
}

/** how fast the club on the TV follows the live club of the phone (share per second) */
export const LIVE_K = 24;

/** The usual club angle over time when no trace was recorded (automatic shots, the meter). */
export function standardTrace(putt: boolean): { th: number[]; impact: number } {
  const top = putt ? 18 : 220;
  const back = putt ? 22 : 36;
  const down = putt ? 18 : 11;
  const follow = putt ? 16 : 22;
  const th: number[] = [];
  for (let i = 0; i <= back; i++)
    th.push(Math.round(top * (0.5 - 0.5 * Math.cos((Math.PI * i) / back))));
  for (let i = 1; i <= down; i++) th.push(Math.round(top * (1 - (i / down) ** 2)));
  const impact = th.length - 1;
  const end = putt ? -18 : -200;
  for (let i = 1; i <= follow; i++)
    th.push(Math.round(end * Math.sin((Math.PI / 2) * (i / follow))));
  for (let i = 0; i < 12; i++) th.push(end);
  return { th, impact };
}
