/**
 * Parts of a backdrop: what people (and others) build. Feet at (x, y); the light comes from the
 * left, so the right side of everything is a tone darker.
 */
import { hash2, mix, type Brush, type Color } from './paint.ts';

const INK = 0x140c1c;
const dark = (c: Color, f = 0.25) => mix(c, INK, f);
const pale = (c: Color, f = 0.25) => mix(c, 0xffffff, f);

export interface WindowLook {
  /** a window that is dark, and one with light */
  off: Color;
  on: readonly Color[];
  /** share of windows with light */
  lit: number;
  /** size and spacing: w, h, gap x, gap y */
  size?: [number, number, number, number];
  /** share of the lit ones that are lights which go on and off */
  blink?: number;
}

/** Windows in rows on a wall. */
export function windows(b: Brush, x: number, y: number, w: number, h: number, o: WindowLook) {
  const [ww, wh, gx, gy] = o.size ?? [2, 3, 2, 3];
  const nx = Math.floor((w - gx) / (ww + gx));
  const ny = Math.floor((h - gy) / (wh + gy));
  const x0 = Math.round(x + (w - nx * (ww + gx) + gx) / 2);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [px, py] = [x0 + i * (ww + gx), Math.round(y + gy + j * (wh + gy))];
      const on = b.r() < o.lit;
      const c = on ? b.r.pick(o.on) : o.off;
      if (on && b.r() < (o.blink ?? 0)) {
        b.rect(px, py, ww, wh, o.off);
        b.light(px, py, ww, wh, c, { kind: 'blink', period: 8 + b.r() * 14 });
      } else b.rect(px, py, ww, wh, c);
    }
}

export interface SkylineOptions {
  y: number;
  height: [number, number];
  width: [number, number];
  walls: readonly Color[];
  windows?: WindowLook;
  /** space between houses, px */
  gap?: number;
  /** things on the roofs: aerials, tanks, stepped tops */
  roofs?: boolean;
  /** broken tops, holes */
  ruined?: boolean;
  /** red lamps on the aerials */
  beacon?: Color;
  /** how strong the side in the shade is */
  side?: number;
}

/** A row of high-rise buildings. */
export function skyline(b: Brush, o: SkylineOptions) {
  let x = 0;
  const end = b.w;
  while (x < end) {
    let w = Math.round((o.width[0] + b.r() * (o.width[1] - o.width[0])) * b.k);
    if (end - x - w < o.width[0] * b.k * 0.7) w = end - x;
    const h = Math.round((o.height[0] + b.r() ** 1.4 * (o.height[1] - o.height[0])) * b.k);
    tower(b, x, o.y, w, h, b.r.pick(o.walls), o);
    x += w + Math.round(b.r() * (o.gap ?? 3));
  }
}

function tower(
  b: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: Color,
  o: SkylineOptions,
) {
  const shade = dark(wall, o.side ?? 0.22);
  const side = Math.max(2, Math.round(w * 0.24));
  const top = y - h;
  const body = (bx: number, by: number, bw: number, bh: number) => {
    b.rect(bx, by, bw, bh, wall);
    b.rect(bx + bw - side, by, side, bh, shade);
    b.rect(bx, by, bw, 1, pale(wall, 0.22));
  };
  const kind = o.roofs === false ? 0 : b.r.int(0, 7);
  if (kind === 1 && w > 16) {
    // a stepped top
    const s = Math.round(w * 0.2);
    body(x + s, top - 10 * b.k, w - s * 2, 10 * b.k + 1);
    if (w > 26) body(x + s * 2, top - 17 * b.k, w - s * 4, 8 * b.k);
  }
  body(x, top, w, b.h - top);
  if (o.windows) windows(b, x + 1, top + 2, w - side - 1, y - top, o.windows);
  if (o.windows && side > 5)
    windows(b, x + w - side, top + 2, side, y - top, {
      ...o.windows,
      off: dark(o.windows.off, 0.2),
      lit: o.windows.lit * 0.6,
    });
  const mast = (mx: number, my: number, n: number) => {
    b.rect(mx, my - n, 1, n, shade);
    if (o.beacon !== undefined)
      b.light(mx, my - n - 1, 1, 1, o.beacon, { kind: 'blink', period: 2.4 });
  };
  if (kind === 2) mast(x + Math.round(w * 0.4), top, 8 + b.r() * 14 * b.k);
  if (kind === 1) mast(x + (w >> 1), top - (w > 26 ? 17 : 10) * b.k, 6 + b.r() * 10 * b.k);
  if (kind === 3 && w > 12) {
    // a water tank on legs
    const tx = x + w * 0.3;
    b.rect(tx, top - 9, 7, 6, shade);
    b.rect(tx, top - 9, 3, 6, wall);
    b.rect(tx + 1, top - 11, 5, 2, shade);
    for (const q of [0, 3, 6]) b.rect(tx + q, top - 3, 1, 3, shade);
  }
  if (kind === 4 && w > 10) {
    b.rect(x + 2, top - 4, w * 0.35, 4, shade);
    b.rect(x + w * 0.6, top - 3, w * 0.2, 3, shade);
  }
  if (kind === 5 && w > 14) {
    // a slanted top
    for (let i = 0; i < w; i++) {
      const n = Math.round((1 - i / w) * w * 0.45);
      b.rect(x + i, top - n, 1, n + 1, i > w - side ? shade : wall);
      b.px(x + i, top - n, pale(wall, 0.22));
    }
  }
}

/** A house that was hit: ragged walls, sky in the windows, floors sticking out. */
export function ruin(b: Brush, x: number, y: number, w: number, h: number, wall: Color) {
  const [shade, light, hole] = [dark(wall, 0.3), pale(wall, 0.15), dark(wall, 0.62)];
  const tops: number[] = [];
  let v = b.r() * h * 0.5;
  for (let i = 0; i < w; i++) {
    // one corner still stands, the rest is broken down in steps
    if (b.r() < 0.22) v += (b.r() - 0.42) * h * 0.22;
    v = Math.max(0, Math.min(h * 0.72, v));
    tops.push(Math.round(v));
  }
  const [ww, wh, sx, sy] = [4, 6, 9, 12];
  for (let i = 0; i < w; i++) {
    const top = y - h + tops[i];
    for (let yy = top; yy < b.h; yy++) {
      const j = yy - (y - h);
      const u = i % sx;
      const q = j % sy;
      const win = u >= 3 && u < 3 + ww && q >= 4 && q < 4 + wh && i < w - 3 && yy < y - 2;
      if (win && hash2(Math.floor(i / sx), Math.floor(j / sy), x) < 0.3) continue;
      let c = i > w * 0.76 ? shade : wall;
      if (win) c = hole;
      else if (q === 0) c = shade;
      else if (yy === top) c = light;
      b.px(x + i, yy, c);
    }
  }
  // iron rods out of the broken edge
  for (let i = 2; i < w; i += 5 + Math.floor(b.r() * 7)) {
    const n = 2 + b.r() * 6;
    for (let j = 0; j < n; j++) b.px(x + i + j * 0.3, y - h + tops[i] - j, shade);
  }
}

/** A house with a pointed roof; `timber`: beams on the wall. */
export function house(
  b: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { wall: Color; roof: Color; window?: Color; timber?: Color; door?: Color; chimney?: boolean },
) {
  const rh = Math.round(h * 0.45);
  const wy = y - h + rh;
  const side = Math.round(w * 0.3);
  b.rect(x, wy, w, h - rh + 2, o.wall);
  b.rect(x + w - side, wy, side, h - rh + 2, dark(o.wall, 0.2));
  if (o.chimney) {
    b.rect(x + w * 0.68, y - h - 1, Math.max(2, w * 0.1), rh * 0.8, dark(o.roof, 0.3));
  }
  for (let i = 0; i < rh; i++) {
    // the roof: seen a little from the side, eaves over the wall
    const inset = ((rh - i) / rh) * w * 0.3 - 2;
    b.rect(x + inset, wy - rh + i, w - inset * 2, 1, i % 3 === 2 ? dark(o.roof, 0.15) : o.roof);
    b.rect(x + w - side - inset * 0.2, wy - rh + i, side - inset * 0.8, 1, dark(o.roof, 0.25));
  }
  b.rect(x + w * 0.3, wy - rh, w * 0.4, 1, pale(o.roof, 0.3));
  if (o.timber !== undefined) {
    for (const q of [0, 0.34, 0.68]) b.rect(x + w * q, wy, 1, h - rh, o.timber);
    b.rect(x, wy + (h - rh) * 0.5, w, 1, o.timber);
  }
  const s = Math.max(2, Math.round(w * 0.12));
  if (o.window !== undefined)
    for (const q of [0.14, 0.5]) b.rect(x + w * q, wy + (h - rh) * 0.2, s, s, o.window);
  if (o.door !== undefined)
    b.rect(x + w * 0.32, y - (h - rh) * 0.48, s, (h - rh) * 0.48 + 1, o.door);
}

/** A windmill. The wings turn with the frames. */
export function windmill(b: Brush, x: number, y: number, h: number, wall: Color, roof: Color) {
  const H = h * 0.68;
  for (let i = 0; i < H; i++) {
    const hw = h * (0.1 + 0.07 * (i / H));
    b.rect(x - hw, y - H + i, hw * 2, 1, wall);
    b.rect(x + hw * 0.3, y - H + i, hw * 0.7, 1, dark(wall, 0.2));
  }
  for (let i = 0; i < h * 0.14; i++) b.rect(x - i * 0.95, y - H - h * 0.14 + i, i * 1.9, 1, roof);
  b.rect(x - 1, y - H * 0.55, 3, 4, dark(wall, 0.6));
  b.rect(x - 2, y - h * 0.13, 4, h * 0.13 + 1, dark(wall, 0.6));
  const turn = (b.frame / b.frames) * (Math.PI / 2);
  const [cx, cy, L] = [x, y - H - 1, h * 0.4];
  for (let q = 0; q < 4; q++) {
    const a = turn + 0.4 + (q * Math.PI) / 2;
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    for (let i = 0; i < L; i++) {
      b.px(cx + ux * i, cy + uy * i, dark(wall, 0.7));
      if (i > L * 0.25)
        for (let j = 1; j <= h * 0.075; j++)
          b.px(cx + ux * i - uy * j, cy + uy * i + ux * j, i % 3 ? 0xf4f0ff : dark(wall, 0.35));
    }
  }
}

export interface CastleLook {
  wall: Color;
  roof: Color;
  window: Color;
  flag?: Color;
}

/** A round tower with a pointed roof or battlements. */
export function keep(
  b: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  o: CastleLook,
  spire = true,
) {
  const { wall, roof } = o;
  const col = (u: number, c: Color) => (u < 0.18 ? pale(c, 0.18) : u < 0.62 ? c : dark(c, 0.26));
  for (let i = 0; i < w; i++) b.rect(x + i, y - h, 1, h + 1, col(i / w, wall));
  // a wider gallery on top, with battlements
  const [gx, gw, gh] = [x - 2, w + 4, Math.max(4, Math.round(w * 0.36))];
  for (let i = 0; i < gw; i++) {
    const tooth = i % 5 < 3 ? 3 : 0;
    b.rect(gx + i, y - h - tooth, 1, gh + tooth, col(i / gw, wall));
    b.px(gx + i, y - h + gh, dark(wall, 0.45));
  }
  if (spire) {
    const rh = Math.round(w * 1.45);
    for (let i = 0; i < rh; i++) {
      const hw = ((i + 1) / rh) * (w / 2 + 1.5);
      const y0 = y - h - rh + i;
      for (let q = Math.round(-hw); q < hw; q++)
        b.px(x + w / 2 + q, y0, col((q + hw) / (hw * 2), i % 4 === 3 ? dark(roof, 0.12) : roof));
    }
    if (o.flag !== undefined) {
      const fx = Math.round(x + w / 2);
      b.rect(fx, y - h - rh - 8, 1, 9, dark(wall, 0.5));
      const up = b.frame % 2;
      b.rect(fx + 1, y - h - rh - 8, 4, 3, o.flag);
      b.rect(fx + 5, y - h - rh - 8 + (up ? 1 : 0), 3, 2, o.flag);
    }
  }
  for (let wy = y - h + gh + 5; wy < y - 8; wy += Math.max(12, w * 0.9)) {
    b.rect(x + w * 0.38, wy, Math.max(1, w * 0.14), Math.max(3, w * 0.26), o.window);
    if (w > 16) b.rect(x + w * 0.38, wy, Math.max(1, w * 0.14), 1, dark(o.window, 0.4));
  }
}

/** A castle: a gate house, walls and towers, `w` wide. */
export function castle(b: Brush, x: number, y: number, w: number, o: CastleLook) {
  const u = w / 100;
  const { wall } = o;
  const curtain = (cx: number, cw: number, ch: number) => {
    b.rect(cx, y - ch, cw, ch + 1, wall);
    for (let i = 0; i < cw; i += 5) b.rect(cx + i, y - ch - 3, 3, 3, wall);
    b.rect(cx, y - ch + 1, cw, 1, dark(wall, 0.25));
    // a few stones
    for (let i = 0; i < (cw * ch) / 60; i++)
      b.rect(cx + b.r() * (cw - 4), y - b.r() * (ch - 5), 3, 1, dark(wall, 0.13));
  };
  keep(b, x + 38 * u, y, 15 * u, 62 * u, o);
  keep(b, x + 58 * u, y, 11 * u, 50 * u, o);
  curtain(x + 24 * u, 52 * u, 34 * u);
  keep(b, x + 20 * u, y, 13 * u, 42 * u, o);
  keep(b, x + 70 * u, y, 13 * u, 38 * u, o);
  curtain(x + 6 * u, 88 * u, 18 * u);
  keep(b, x, y, 12 * u, 26 * u, o, false);
  keep(b, x + 88 * u, y, 12 * u, 26 * u, o, false);
  // the gate
  const [gw, gh] = [11 * u, 13 * u];
  const gx = x + 50 * u - gw / 2;
  b.rect(gx - 2, y - gh - 3, gw + 4, gh + 3, dark(wall, 0.18));
  b.rect(gx, y - gh + gw * 0.3, gw, gh - gw * 0.3 + 1, dark(wall, 0.75));
  b.ellipse(gx + gw / 2, y - gh + gw * 0.35, gw / 2, gw * 0.42, dark(wall, 0.75));
}

/** A tall ship with square sails, `h` from the water to the top of the mast. */
export function ship(
  b: Brush,
  x: number,
  y: number,
  h: number,
  o: { hull: Color; sail: Color; trim?: Color; flag?: Color; sails?: boolean },
) {
  const L = h * 0.95;
  const { hull, sail } = o;
  const H = h * 0.2;
  // the hull: higher at the stern (left) and the bow (right)
  for (let q = 0; q < L; q++) {
    const f = q / L;
    const sheer = (f < 0.22 ? 0.75 : f < 0.24 ? 0.4 : 0) + Math.max(0, f - 0.7) * 1.1;
    const keel = f < 0.06 ? (0.06 - f) * 9 : f > 0.8 ? ((f - 0.8) / 0.2) ** 2 * 0.9 : 0;
    const y0 = y - H * (0.8 + sheer);
    b.rect(x - L / 2 + q, y0, 1, H * (0.8 + sheer) * (1 - keel) + 1, hull);
    b.rect(x - L / 2 + q, y0 + 1, 1, 1, pale(hull, 0.3));
    b.rect(x - L / 2 + q, y0 + H * 0.45, 1, Math.max(1, H * 0.12), o.trim ?? dark(hull, 0.3));
  }
  if (h > 40)
    for (let i = 0; i < 5; i++)
      b.rect(x - L * 0.24 + i * L * 0.11, y - H * 0.42, 2, 2, dark(hull, 0.65));
  // the bowsprit
  for (let i = 0; i < L * 0.2; i++)
    b.px(x + L * 0.48 + i, y - H * 1.15 - i * 0.45, dark(hull, 0.2));
  const masts: [number, number][] = [
    [-0.27, 0.72],
    [0.02, 1],
    [0.29, 0.8],
  ];
  for (const [mx, k] of masts) {
    const px = Math.round(x + mx * L);
    const top = y - h * k;
    b.rect(px, top, Math.max(1, h * 0.02), h * k - H * 0.7, dark(hull, 0.25));
    if (o.sails !== false)
      for (const [f0, f1, sw] of [
        [0.05, 0.27, 0.1],
        [0.3, 0.53, 0.13],
        [0.56, 0.78, 0.15],
      ]) {
        const [y0, y1] = [top + (h * k - H) * f0, top + (h * k - H) * f1];
        for (let yy = Math.round(y0); yy < y1; yy++) {
          const v = (yy - y0) / (y1 - y0);
          const bulge = Math.sin(v * Math.PI) * h * 0.022;
          const hw = h * sw * k * (0.86 + v * 0.18);
          b.rect(px - hw + bulge, yy, hw * 2, 1, v > 0.72 ? dark(sail, 0.16) : sail);
          b.rect(px + hw * 0.5 + bulge, yy, hw * 0.5, 1, dark(sail, v > 0.72 ? 0.28 : 0.14));
        }
        b.rect(px - h * sw * k * 0.95, y0 - 1, h * sw * k * 1.9, 1, dark(hull, 0.3));
      }
    if (o.flag !== undefined) b.rect(px + 1, top - 1, h * 0.07 + 1, h * 0.035 + 1, o.flag);
  }
  // stays
  b.line(x + L * 0.02, y - h * 0.98, x + L * 0.62, y - H * 1.5, dark(hull, 0.35));
  b.line(x - L * 0.27, y - h * 0.7, x - L * 0.48, y - H * 1.5, dark(hull, 0.35));
}

/** A harbour crane or a gallows of beams. */
export function crane(b: Brush, x: number, y: number, h: number, c: Color, flip = false) {
  const d = flip ? -1 : 1;
  const beam = (x0: number, y0: number, x1: number, y1: number, t = 1) =>
    b.line(x0, y0, x1, y1, c, t);
  beam(x, y, x, y - h, 2);
  beam(x + d * h * 0.18, y, x + d * h * 0.18, y - h * 0.9, 2);
  for (let i = 0; i < 5; i++) {
    const [y0, y1] = [y - (i / 5) * h * 0.9, y - ((i + 1) / 5) * h * 0.9];
    beam(x + (i % 2 ? d * h * 0.18 : 0), y0, x + (i % 2 ? 0 : d * h * 0.18), y1);
  }
  beam(x - d * h * 0.18, y - h * 0.84, x + d * h * 0.72, y - h * 0.98, 2);
  beam(x + d * h * 0.18, y - h * 0.68, x + d * h * 0.6, y - h * 0.95);
  const hx = x + d * h * 0.68;
  beam(hx, y - h * 0.97, hx, y - h * 0.55);
  b.rect(hx - h * 0.05, y - h * 0.55, h * 0.1 + 1, h * 0.09 + 1, dark(c, 0.2));
}

/** A factory hall with a saw roof; `glow`: its windows. */
export function hall(
  b: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: Color,
  glow: Color,
) {
  const n = Math.max(2, Math.round(w / (h * 0.9)));
  const tw = w / n;
  const rh = h * 0.36;
  b.rect(x, y - h + rh, w, b.h - y + h - rh, wall);
  for (let i = 0; i < n; i++)
    for (let q = 0; q < tw; q++) {
      // glass on the steep side, a slope on the other
      const top = q < tw * 0.22 ? rh * (q / (tw * 0.22)) : rh * (1 - (q - tw * 0.22) / (tw * 0.78));
      const c = q < tw * 0.22 ? glow : dark(wall, 0.12);
      b.rect(x + i * tw + q, y - h + rh - top, 1, top + 1, c);
      b.px(x + i * tw + q, y - h + rh - top, pale(wall, 0.25));
    }
  b.rect(x, y - h + rh, w, 2, dark(wall, 0.3));
  const [ww, wh] = [Math.max(3, h * 0.13), Math.max(3, h * 0.2)];
  for (let i = 0; (i + 1) * ww * 2 < w; i++) {
    const lit = b.r() < 0.65;
    b.rect(x + ww * 0.6 + i * ww * 2, y - h * 0.42, ww, wh, lit ? glow : dark(wall, 0.45));
    b.rect(x + ww * 0.6 + i * ww * 2 + ww / 2, y - h * 0.42, 1, wh, dark(wall, 0.2));
  }
}

/** A chimney with bands and, on top of it, a plume of smoke that blows to the right. */
export function chimney(
  b: Brush,
  x: number,
  y: number,
  h: number,
  o: { wall: Color; band?: Color; smoke?: Color; beacon?: Color },
) {
  const w = Math.max(3, h * 0.09);
  for (let i = 0; i < h; i++) {
    const hw = (w / 2) * (1 + (i / h) * 0.45);
    const band = o.band !== undefined && (i < h * 0.05 || (i > h * 0.12 && i < h * 0.18));
    const c = band ? o.band! : o.wall;
    b.rect(x - hw, y - h + i, hw * 2, 1, c);
    b.rect(x + hw * 0.2, y - h + i, hw * 0.8, 1, dark(c, 0.25));
  }
  if (o.beacon !== undefined) b.light(x, y - h - 1, 1, 1, o.beacon, { kind: 'blink', period: 2 });
  if (o.smoke !== undefined) {
    const go = (b.frame / b.frames) * 1;
    const puffs: [number, number, number][] = [];
    for (let i = 0; i < 9; i++) {
      const f = (i + go) / 9;
      puffs.push([
        x + f ** 1.3 * h * 0.95,
        y - h - 3 - Math.sin((f * Math.PI) / 2) * h * 0.4 + Math.sin(i * 2.1) * 2,
        w * (0.55 + f * 2.1) * (f > 0.75 ? (1 - f) * 4 : 1),
      ]);
    }
    for (const [px, py, r] of puffs) if (r > w * 0.45) b.disk(px, py, r, dark(o.smoke, 0.18));
    for (const [px, py, r] of puffs)
      if (r > w * 0.45) b.disk(px - r * 0.2, py - r * 0.25, r * 0.72, o.smoke);
  }
}

/** Tanks, pipes and ladders of a refinery. */
export function tank(b: Brush, x: number, y: number, w: number, h: number, c: Color) {
  for (let i = 0; i < w; i++) {
    const u = i / w;
    const t = u < 0.12 ? c : u < 0.3 ? pale(c, 0.25) : u < 0.65 ? c : dark(c, 0.28);
    const cap = Math.round(Math.sqrt(1 - (u * 2 - 1) ** 2) * h * 0.12);
    b.rect(x + i, y - h - cap, 1, h + cap + 1, t);
  }
  for (const f of [0.25, 0.5, 0.75]) b.rect(x, y - h * f, w, 1, dark(c, 0.35));
  b.rect(x + w * 0.45, y - h, 1, h, dark(c, 0.45));
  b.rect(x + w * 0.45 + 3, y - h, 1, h, dark(c, 0.45));
  for (let i = 2; i < h; i += 3) b.rect(x + w * 0.45, y - i, 3, 1, dark(c, 0.45));
}

/** Gravestones and crosses. */
export function grave(b: Brush, x: number, y: number, h: number, c: Color) {
  const kind = b.r.int(0, 3);
  const w = Math.round(h * 0.62);
  const lean = (b.r() - 0.5) * 0.24;
  const row = (i: number, x0: number, n: number, col: Color) =>
    b.rect(x + x0 + (i * lean) / 1, y - i, n, 1, col);
  if (kind === 0) {
    const t = Math.max(2, Math.round(h * 0.18));
    for (let i = 0; i < h; i++) {
      const arm = i > h * 0.55 && i < h * 0.55 + t;
      row(i, arm ? -w / 2 : -t / 2, arm ? w : t, c);
      row(i, arm ? w / 2 - 1 : t / 2 - 1, 1, dark(c, 0.35));
    }
    return;
  }
  for (let i = 0; i < h; i++) {
    const f = i / h;
    const round = f > 0.68 ? Math.sqrt(1 - ((f - 0.68) / 0.32) ** 2) : 1;
    const hw = (w / 2) * (kind === 2 ? (f > 0.9 ? 0.75 : 1) : round);
    if (hw < 0.5) continue;
    row(i, -hw, hw * 2, c);
    row(i, hw - Math.max(1, w * 0.22), Math.max(1, w * 0.22), dark(c, 0.32));
    if (i === Math.floor(h * 0.62) || i === Math.floor(h * 0.45))
      row(i, -hw * 0.5, hw * 0.8, dark(c, 0.4));
  }
  row(0, -w / 2 - 1, w + 2, dark(c, 0.3));
}

/** An iron fence with pointed bars, all along the strip. */
export function ironFence(b: Brush, ridge: (x: number) => number, h: number, c: Color, step = 6) {
  const n = Math.round(b.w / step);
  for (let x = 0; x < b.w; x++) {
    b.px(x, ridge(x) - h * 0.75, c);
    b.px(x, ridge(x) - h * 0.2, c);
  }
  for (let i = 0; i < n; i++) {
    const x = Math.floor((i / n) * b.w);
    const y = ridge(x);
    const post = i % 9 === 0;
    b.rect(x, y - h - (post ? 3 : 0), post ? 2 : 1, h + 4, c);
    b.px(x - 1, y - h + 1, c);
    b.px(x + 1, y - h + 1, c);
  }
}

/** A wooden fence. */
export function fence(b: Brush, ridge: (x: number) => number, h: number, c: Color, step = 14) {
  const n = Math.round(b.w / step);
  for (let x = 0; x < b.w; x++)
    for (const f of [0.75, 0.35]) {
      b.px(x, ridge(x) - h * f, c);
      b.px(x, ridge(x) - h * f + 1, dark(c, 0.3));
    }
  for (let i = 0; i < n; i++) {
    const x = Math.floor((i / n) * b.w);
    b.rect(x, ridge(x) - h, 3, h + 3, c);
    b.rect(x + 2, ridge(x) - h, 1, h + 3, dark(c, 0.3));
  }
}

/** Letters and pictures in neon: a sign with a frame. `rows`: pixel art, one letter per colour. */
export function neonSign(
  b: Brush,
  x: number,
  y: number,
  rows: readonly string[],
  colors: Record<string, Color>,
  { scale = 1, frame, back = 0x140c1c }: { scale?: number; frame?: Color; back?: Color } = {},
) {
  const [w, h] = [Math.max(...rows.map((r) => r.length)) * scale, rows.length * scale];
  if (frame !== undefined) {
    b.rect(x - 3, y - 3, w + 6, h + 6, frame);
    b.rect(x - 2, y - 2, w + 4, h + 4, back);
  }
  const broken = b.r() < 0.35;
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const c = colors[ch];
      if (c === undefined) return;
      const [px, py] = [x + i * scale, y + j * scale];
      if (broken && ch === Object.keys(colors)[0]) {
        b.rect(px, py, scale, scale, mix(c, back, 0.65));
        b.light(px, py, scale, scale, c, { kind: 'flicker', period: 4.7, phase: 0.3 });
      } else b.rect(px, py, scale, scale, c);
    }),
  );
  return [w, h] as const;
}

/** Cables that sag between posts, joined at the edges. */
export function cables(b: Brush, y: number, sag: number, span: number, c: Color, posts?: number) {
  const n = Math.max(1, Math.round(b.w / span));
  const s = b.w / n;
  for (let x = 0; x < b.w; x++) {
    const f = (x % s) / s;
    b.px(x, y + Math.sin(f * Math.PI) * sag, c);
    b.px(x, y + 5 + Math.sin(f * Math.PI) * sag * 1.25, c);
  }
  if (posts !== undefined)
    for (let i = 0; i < n; i++) {
      b.rect(i * s - 1, y - 6, 3, posts - y + 6, c);
      b.rect(i * s - 8, y - 1, 17, 2, c);
      b.rect(i * s - 6, y + 5, 13, 1, c);
    }
}

/** Domes and a mast of a base on another planet. */
export function moonBase(
  b: Brush,
  x: number,
  y: number,
  w: number,
  o: { shell: Color; glass: Color; lamp: Color },
) {
  const domeAt = (cx: number, r: number, c: Color) => {
    for (let i = 0; i <= r; i++) {
      const hw = Math.sqrt(r * r - (r - i) ** 2);
      for (let q = Math.round(-hw); q <= hw; q++) {
        const u = q / r;
        b.px(cx + q, y - r + i, u < -0.45 ? pale(c, 0.35) : u < 0.35 ? c : dark(c, 0.25));
      }
    }
    b.rect(cx - r - 1, y - 2, r * 2 + 3, 3, dark(o.shell, 0.3));
  };
  b.rect(x, y - w * 0.09, w, w * 0.09 + 1, dark(o.shell, 0.12));
  domeAt(x + w * 0.2, w * 0.17, o.shell);
  domeAt(x + w * 0.58, w * 0.24, o.glass);
  domeAt(x + w * 0.9, w * 0.11, o.shell);
  for (let i = 0; i < 4; i++) b.rect(x + w * (0.12 + i * 0.05), y - w * 0.08, 2, 2, o.lamp);
  const mx = Math.round(x + w * 0.36);
  b.rect(mx, y - w * 0.42, 1, w * 0.42, dark(o.shell, 0.2));
  b.disk(mx + 1, y - w * 0.38, 3, o.shell);
  b.light(mx, y - w * 0.42 - 1, 1, 1, 0xff4057, { kind: 'blink', period: 2.2 });
}
