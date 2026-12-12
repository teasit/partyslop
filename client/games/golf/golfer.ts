/**
 * The golfer on the TV: the player's own pixel avatar (selfie, items and all), seen from the
 * front, with the hanging arms taken off and new arms and a club painted for the swing angle θ
 * (0 = address, + = backswing, − = follow-through). Painted into a canvas that the 3D stage uses
 * as a camera-facing sprite – the same chunky pixels as everywhere else in the app.
 *
 * Face-on, the club head swings on an ellipse: wide along the target line, foreshortened up and
 * down (the swing plane leans away from the viewer). The hands follow the club with a wrist hinge
 * that sets on the way back and releases through the ball.
 */
import { shade } from '/js/common/pixel.js';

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

const OUTLINE = '#140c1c';
const D2R = Math.PI / 180;

export interface GolferLook {
  color: string;
}

export class Golfer {
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  /** the avatar as painted by the platform (updates itself when selfies and gear load) */
  avatar: HTMLCanvasElement;
  look: GolferLook;
  lefty = false;
  theta = 0;
  private painted = '';

  constructor(avatar: HTMLCanvasElement, look: GolferLook) {
    this.avatar = avatar;
    this.look = look;
    this.canvas.width = GOLFER_W;
    this.canvas.height = GOLFER_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  /** Paints the golfer for a club angle (degrees); returns true when the picture changed. */
  paint(theta: number, force = false): boolean {
    const th = Math.round(theta);
    const key = `${th}|${this.lefty}`;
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
    const ox = PAD_X;
    const oy = PAD_TOP;
    // one body width for every avatar
    const side = 0;
    // the avatar without its arms: clear the columns beside the torso where the arms hang
    const body = document.createElement('canvas');
    body.width = AV_W;
    body.height = AV_H;
    const b = body.getContext('2d')!;
    b.imageSmoothingEnabled = false;
    if (this.avatar.width) b.drawImage(this.avatar, 0, 0, AV_W, AV_H);
    const t0 = 21 - side;
    const t1 = 47 + side;
    b.clearRect(0, 60, t0, 24);
    b.clearRect(t1, 60, AV_W - t1, 24);
    // the golfer bends a little at the hips: everything above the belt moves forward (down) a pixel
    c.drawImage(body, 0, 0, AV_W, 80, ox, oy + 1, AV_W, 80);
    c.drawImage(body, 0, 80, AV_W, AV_H - 80, ox, oy + 80, AV_W, AV_H - 80);

    // the swing
    const color = this.look.color || '#ff4f9a';
    const sleeve = shade(color, -0.12);
    const hand = shade(color, 0.3);
    const shoulderY = oy + 60;
    const cx = ox + AV_W / 2;
    const shL: [number, number] = [ox + t0 + 2, shoulderY];
    const shR: [number, number] = [ox + t1 - 2, shoulderY];
    // club angle and hand angle (from straight down, + towards the golfer's right = canvas left)
    const club = th * D2R;
    const handA = th >= 0 ? Math.min(140, th * 0.72) * D2R : Math.max(-150, th * 0.82) * D2R;
    const arm = 25;
    const hx = cx - Math.sin(handA) * arm;
    const hy = shoulderY + 2 + Math.cos(handA) * arm * 0.92;
    // the shaft: foreshortened while it points down at the ball, full length across
    const len =
      18 + 36 * Math.min(1, Math.abs(Math.sin(club)) + Math.max(0, -Math.cos(club)) * 0.8);
    const ex = hx - Math.sin(club) * len;
    const ey = Math.min(FEET_Y + 1, hy + Math.cos(club) * len * 0.95);

    // the arm further away first, then the club, then the near arm over it
    const back = th > 60 ? shL : shR;
    const front = th > 60 ? shR : shL;
    thick(c, back[0], back[1], hx, hy, 4, OUTLINE);
    thick(c, back[0], back[1], hx, hy, 2, shade(sleeve, -0.15));
    // the club: grip, shaft, head
    thick(c, hx, hy, ex, ey, 3, OUTLINE);
    thick(c, hx, hy, ex, ey, 1, '#d8dce8');
    const gx = hx - Math.sin(club) * 5;
    const gy = hy + Math.cos(club) * 5 * 0.95;
    thick(c, hx, hy, gx, gy, 2, '#2a2230');
    const dir = Math.sin(club) >= 0 ? -1 : 1;
    c.fillStyle = OUTLINE;
    c.fillRect(Math.round(ex) - 3, Math.round(ey) - 2, 7, 5);
    c.fillStyle = '#8a90a0';
    c.fillRect(Math.round(ex) - 2, Math.round(ey) - 1, 5, 3);
    c.fillStyle = '#e4e8f4';
    c.fillRect(Math.round(ex) + (dir > 0 ? 1 : -2), Math.round(ey) - 1, 2, 1);
    thick(c, front[0], front[1], hx, hy, 4, OUTLINE);
    thick(c, front[0], front[1], hx, hy, 2, sleeve);
    // the hands on the grip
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
