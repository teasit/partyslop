/**
 * What the players drive, drawn from the side around the foot point (0, 0) in field pixels: the
 * tank by hand, the others from the kit's models (vehiclePicture in tanks-things.ts, loaded on
 * demand; a tank until then) – in the player's colour, the player sitting in it. The gun is not
 * part of it: it turns (paintGun).
 */
import { BARREL, type Vehicle } from '/shared/games/tanks.js';
import type { BustSprite } from '/js/common/bust.js';

type Things = typeof import('/shared/games/tanks-things.js');

/** canvas pixels per field pixel: one art pixel of the avatars is one canvas pixel */
export const S = 3;
/** the top of the tank's hull above the foot point */
const HULL_TOP = 12;
/**
 * where the player sits: how far behind the middle (the gun is on the front), and the cut of the
 * bust above the foot point; what is lower of the vehicle is in front of the player
 */
export const SEAT: Record<Vehicle, { back: number; y: number }> = {
  tank: { back: 3, y: 12 },
  jeep: { back: 2, y: 9 },
  halftrack: { back: 5, y: 11 },
  heavy: { back: 4, y: 12 },
};

const INK = '#140c1c';
const WRECK = '#4a4858';

let things: Things | null = null;
let loading: Promise<Things | null> | null = null;
/** The pictures of the things and vehicles (a chunk of its own): null when they can't be loaded. */
export function loadThings(): Promise<Things | null> {
  return (loading ??= import('/shared/games/tanks-things.js').then(
    (m) => (things = m),
    (e) => {
      console.warn('tanks: no pictures of the things', e);
      loading = null;
      return null;
    },
  ));
}
/** … if they are there already */
export const loadedThings = () => things;

/** a hex colour darker (f < 0) or lighter (−1 … 1) */
export const shade = (hex: string, f: number) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16) || 0xffffff;
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
};

const hulls = new Map<string, HTMLCanvasElement>();
/** a model as a canvas, looking right; `color` null: all white (a hit) */
function hull(v: Exclude<Vehicle, 'tank'>, color: string | null): HTMLCanvasElement | null {
  if (!things) return null;
  const key = `${v}${color}`;
  let cv = hulls.get(key);
  if (!cv) {
    const p = things.vehiclePicture(v, color ? parseInt(color.slice(1, 7), 16) : 0xffffff);
    cv = document.createElement('canvas');
    cv.width = p.w;
    cv.height = p.h;
    const c = cv.getContext('2d')!;
    const img = c.createImageData(p.w, p.h);
    img.data.set(p.data);
    c.putImageData(img, 0, 0);
    if (!color) {
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, p.w, p.h);
    }
    hulls.set(key, cv);
  }
  return cv;
}

export interface VehicleLook {
  v: Vehicle;
  /** the player's colour (#rrggbb) */
  color: string;
  /** the driver (null: empty) */
  bust: BustSprite | null;
  /** 1: looks right, −1: left */
  side: number;
  /** s, for whatever moves */
  time: number;
  driving?: boolean;
  /** burnt out: grey, nobody in it */
  dead?: boolean;
  /** all white for a moment: hit */
  flash?: boolean;
}

/** Draws a vehicle and its driver upright around the foot point (0, 0); `c` is scaled by S. */
export function paintVehicle(c: CanvasRenderingContext2D, look: VehicleLook) {
  const { v, side, dead } = look;
  const color = dead ? WRECK : look.color;
  const pic = v === 'tank' ? null : hull(v, look.flash ? null : color);
  const seat = SEAT[pic ? v : 'tank'];
  const driver = () => {
    if (dead || !look.bust) return;
    // cut off at the belly by the hull; bumping while driving
    c.save();
    c.scale(1 / S, 1 / S);
    const bump = look.driving ? (Math.floor(look.time * 10) % 2) * 2 : 0;
    look.bust.draw(c, -side * seat.back * S, -seat.y * S + bump, look.time);
    c.restore();
  };
  if (!pic) return paintTank(c, look, color, driver);
  const { width: w, height: h } = pic;
  /** its lower rows (all of them: h), on the ground */
  const rows = (n: number) => {
    c.save();
    c.scale(side < 0 ? -1 : 1, 1);
    c.drawImage(pic, 0, h - n, w, n, -Math.round(w / 2), 1 - n, w, n);
    c.restore();
  };
  rows(h);
  driver();
  rows(Math.min(h, seat.y + 1));
}

/** the plain tank: the tracks and the hull with the player in the cockpit */
function paintTank(
  c: CanvasRenderingContext2D,
  { side: f, flash, driving, time }: VehicleLook,
  color: string,
  driver: () => void,
) {
  const tone = (k: number) => (flash ? '#ffffff' : k ? shade(color, k) : color);
  /** a rect dx … dx + w (from the middle, facing right), mirrored when the tank faces left */
  const rect = (dx: number, dy: number, w: number, h: number, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(f > 0 ? dx : -dx - w, dy, w, h);
  };
  const seat = -SEAT.tank.back;
  // the cockpit's back rim (the player sits in front of it)
  rect(seat - 8, -HULL_TOP - 3, 15, 3, INK);
  rect(seat - 7, -HULL_TOP - 2, 13, 2, tone(-0.45));
  driver();
  // tracks: outline, belt, wheels (rolling while driving)
  rect(-14, -6, 28, 7, INK);
  rect(-13, -5, 26, 5, '#2a2838');
  c.fillStyle = '#5a5870';
  const roll = driving ? Math.floor(time * 12) % 3 : 0;
  for (let i = -11 + roll; i < 12; i += 3) c.fillRect(i, -3, 1, 1);
  // the hull: a sloped front (the gun side), outlined
  for (let r = 0; r < 7; r++) {
    const front = 9 + Math.min(r, 3);
    rect(-13, -HULL_TOP - 1 + r, front + 14, 1, INK);
  }
  for (let r = 0; r < 6; r++) {
    const front = 8 + Math.min(r, 3);
    const fill = r === 0 ? tone(0.35) : r === 5 ? tone(-0.3) : r === 3 ? tone(-0.12) : tone(0);
    rect(-12, -HULL_TOP + r, front + 12, 1, fill);
  }
  // the cockpit's front rim, over the player's belly
  rect(seat - 7, -HULL_TOP - 1, 13, 1, tone(-0.45));
  rect(seat - 6, -HULL_TOP, 11, 1, tone(0.15));
  // rivets on the side
  c.fillStyle = flash ? '#ffffff' : shade(color, -0.4);
  for (let i = -10; i <= 6; i += 4) c.fillRect(f > 0 ? i : -i - 1, -HULL_TOP + 4, 1, 1);
}

/** The gun: the barrel turns on a mount at (px, py), `a` (rad) up from the right; pulled back after a shot. */
export function paintGun(
  c: CanvasRenderingContext2D,
  px: number,
  py: number,
  a: number,
  color: string,
  recoil = 0,
) {
  const len = BARREL - recoil;
  const at = (i: number) =>
    [Math.round(px + Math.cos(a) * i), Math.round(py - Math.sin(a) * i)] as const;
  const dots = (from: number, size: number) => {
    for (let i = from; i <= len; i++) {
      const [x, y] = at(i);
      c.fillRect(x - (size >> 1), y - (size >> 1), size, size);
    }
  };
  c.fillStyle = INK;
  dots(0, 3);
  c.fillStyle = '#c9bfe8';
  dots(2, 1);
  c.fillStyle = INK;
  c.fillRect(px - 3, py - 3, 7, 6);
  c.fillStyle = shade(color, -0.12);
  c.fillRect(px - 2, py - 2, 5, 4);
  c.fillStyle = shade(color, 0.35);
  c.fillRect(px - 2, py - 2, 5, 1);
}
