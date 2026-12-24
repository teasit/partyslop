/**
 * Parts of a backdrop: what grows. Every plant stands with its foot at (x, y), is `h` pixels high
 * and gets three tones, light → dark; the light comes from the left above.
 */
import { mix, type Brush, type Color } from './paint.ts';

export type Leaf = readonly [light: Color, mid: Color, dark: Color];
export type Plant = (b: Brush, x: number, y: number, h: number, leaf: Leaf, wood?: Color) => void;

const TRUNK = 0x6b3f22;

/** A fir: tiers that get wider, each with a ragged hem. `snow`: white lies on every tier. */
export function fir(
  b: Brush,
  x: number,
  y: number,
  h: number,
  leaf: Leaf,
  wood: Color = TRUNK,
  snow?: Leaf,
) {
  const [light, mid, dark] = leaf;
  const stem = Math.max(1, Math.round(h * 0.1));
  const thick = Math.max(1, Math.round(h * 0.045));
  b.rect(x - thick / 2, y - stem - 2, thick, stem + 2, wood);
  const H = h - stem;
  const tiers = Math.max(3, Math.min(6, Math.round(h / 13)));
  const wide = h * 0.27;
  // upper tiers are lower than the ones below them
  let top = y - h;
  for (let k = 0; k < tiers; k++) {
    const th = Math.max(2, Math.round((H * (1.5 + k)) / (tiers * (1.5 + (tiers - 1) / 2))));
    const end = wide * (0.3 + (0.7 * (k + 1)) / tiers);
    const start = k ? end * 0.36 : 0;
    const phase = b.r.int(0, 3);
    for (let i = 0; i < th; i++) {
      const f = (i + 1) / th;
      const hw = start + (end - start) * f ** 1.15;
      const [x0, x1] = [Math.round(-hw), Math.round(hw)];
      for (let q = x0; q <= x1; q++) {
        const u = hw ? q / hw : 0;
        const tooth = (q + phase + 400) % 4;
        // the hem hangs down in points
        if (i === th - 1 && h > 18 && tooth === 0) continue;
        let c = u < -0.3 ? light : u < 0.32 ? mid : dark;
        if (k && i < Math.max(1, th * 0.16)) c = dark;
        else if (f > 0.8 && u >= -0.3) c = u < 0.1 ? mid : dark;
        if (snow) {
          const deep = (0.62 - Math.max(0, u) * 0.3) * th + (tooth > 1 ? 1.4 : -0.6);
          if (i >= (k ? th * 0.14 : 0) && i < deep)
            c = u < 0.12 ? snow[0] : u < 0.6 ? snow[1] : snow[2];
        }
        b.px(x + q, top + i, c);
      }
    }
    top += th;
  }
}

/** A leafy tree: a crown of balls. */
export function leafy(b: Brush, x: number, y: number, h: number, leaf: Leaf, wood: Color = TRUNK) {
  const [light, mid, dark] = leaf;
  const tw = Math.max(1, Math.round(h * 0.09));
  b.rect(x - tw / 2, y - h * 0.5, tw, h * 0.5 + 1, wood);
  const r = h * 0.3;
  const cy = y - h * 0.62;
  const balls = [
    [-0.75, 0.25, 0.62],
    [0.75, 0.3, 0.6],
    [0, 0.1, 0.9],
    [-0.35, -0.5, 0.66],
    [0.4, -0.38, 0.64],
  ].map(([dx, dy, k]) => [
    x + (dx + (b.r() - 0.5) * 0.2) * r,
    cy + (dy + (b.r() - 0.5) * 0.2) * r,
    k * r,
  ]);
  for (const [bx, by, br] of balls) b.disk(bx, by, br, dark);
  for (const [bx, by, br] of balls) b.disk(bx - br * 0.14, by - br * 0.18, br * 0.8, mid);
  if (h > 14)
    for (const [bx, by, br] of balls) b.disk(bx - br * 0.32, by - br * 0.4, br * 0.42, light);
}

/** A slim tree like a flame (poplar, cypress). */
export function poplar(b: Brush, x: number, y: number, h: number, leaf: Leaf, wood: Color = TRUNK) {
  const H = h * 0.92;
  b.rect(x, y - h * 0.1, Math.max(1, h * 0.05), h * 0.1 + 1, wood);
  for (let i = 0; i < H; i++) {
    const f = i / H;
    const hw = h * 0.13 * Math.sin(Math.min(1, f * 1.15 + 0.06) * Math.PI * 0.86) ** 0.8;
    for (let q = Math.round(-hw); q <= hw; q++) {
      const u = hw ? (q + Math.sin(i * 0.9) * 0.8) / hw : 0;
      b.px(x + q, y - h + i, u < -0.25 ? leaf[0] : u < 0.35 ? leaf[1] : leaf[2]);
    }
  }
}

/** A palm: a bent trunk, a crown of hanging fronds. */
export function palm(
  b: Brush,
  x: number,
  y: number,
  h: number,
  leaf: Leaf,
  wood: Color = 0x8a5530,
) {
  const bend = (b.r() < 0.5 ? -1 : 1) * (0.12 + b.r() * 0.2) * h;
  const tw = Math.max(1, Math.round(h * 0.05));
  const H = h * 0.8;
  for (let i = 0; i <= H; i++) {
    const f = i / H;
    const px = x + bend * f * f;
    const w = tw + (f < 0.12 ? 1 : 0);
    b.rect(px, y - i, w, 1, i % 4 === 0 && h > 24 ? mix(wood, 0x140c1c, 0.3) : wood);
  }
  const [cx, cy] = [x + bend + tw / 2, y - H];
  const L = h * 0.36;
  // fronds from the back to the front: angle, length, tone
  const fronds: [number, number, number][] = [
    [-0.15, 0.85, 2],
    [Math.PI + 0.15, 0.85, 2],
    [0.75, 0.95, 2],
    [Math.PI - 0.75, 1, 1],
    [0.32, 1.08, 1],
    [Math.PI - 0.3, 1.1, 0],
    [1.35, 0.72, 1],
    [Math.PI - 1.25, 0.8, 0],
  ];
  for (const [a, k, t] of fronds) {
    const n = Math.ceil(L * k * 1.3);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const fx = cx + Math.cos(a) * L * k * f;
      const fy = cy - Math.sin(a) * L * k * f * 0.9 + f * f * L * 0.75 * k;
      // leaflets hang from the rib
      const hang = Math.round(Math.sin(Math.min(1, f + 0.15) * Math.PI) * h * 0.075);
      b.px(fx, fy, leaf[t]);
      for (let j = 1; j <= hang; j++)
        if (h < 30 || (i + j) % 3) b.px(fx, fy + j, leaf[Math.min(2, t + (j > hang / 2 ? 1 : 0))]);
    }
  }
  if (h > 26) {
    b.disk(cx - 1, cy + 2, h * 0.03 + 0.5, mix(wood, 0x140c1c, 0.35));
    b.disk(cx + 2, cy + 2, h * 0.03 + 0.5, wood);
  }
}

/** A tree without leaves; `leaf` are the tones of the wood. */
export function bare(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const limb = (px: number, py: number, a: number, len: number, w: number) => {
    let [cx, cy, ang] = [px, py, a];
    for (let i = 0; i < len; i++) {
      b.rect(cx - w / 2, cy, Math.max(1, Math.round(w)), 1, w > 1.6 ? leaf[1] : leaf[2]);
      if (w > 2.4) b.px(cx - w / 2, cy, leaf[0]);
      cx += Math.cos(ang);
      cy -= Math.sin(ang);
      ang += (b.r() - 0.5) * 0.22;
      w *= 1 - 0.55 / len;
      if (len > 7 && i > len * 0.35 && b.r() < 2.6 / len) {
        const side = b.r() < 0.5 ? -1 : 1;
        limb(cx, cy, ang + side * (0.6 + b.r() * 0.4), len * (0.3 + b.r() * 0.25), w * 0.6);
      }
    }
    if (len > 9) {
      limb(cx, cy, ang + 0.5, len * 0.42, w * 0.8);
      limb(cx, cy, ang - 0.45, len * 0.45, w * 0.8);
    }
  };
  limb(x, y, Math.PI / 2, h * 0.55, Math.max(1.4, h * 0.09));
}

/** A bush: a few low balls. */
export function bush(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const n = 3 + Math.floor(b.r() * 2);
  const balls = Array.from({ length: n }, (_, i) => [
    x + (i - (n - 1) / 2) * h * 0.62,
    y - h * (0.25 + b.r() * 0.2) * (i === 0 || i === n - 1 ? 0.6 : 1.2),
    h * (0.4 + b.r() * 0.15),
  ]);
  const cut = (t: Color, dx: number, dy: number, k: number) => {
    for (const [bx, by, r] of balls)
      for (let yy = Math.floor(by - r); yy <= Math.min(y, by + r); yy++) {
        const q = (r * k) ** 2 - (yy + 0.5 - by - dy * r) ** 2;
        if (q > 0) {
          const hw = Math.sqrt(q);
          b.rect(Math.round(bx + dx * r - hw), yy, Math.round(hw * 2), 1, t);
        }
      }
  };
  cut(leaf[2], 0, 0, 1);
  cut(leaf[1], -0.12, -0.16, 0.8);
  if (h > 7) cut(leaf[0], -0.3, -0.4, 0.4);
}

/** A saguaro. `leaf` light → dark. */
export function cactus(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const w = Math.max(2, Math.round(h * 0.17));
  const post = (px: number, y0: number, y1: number, pw: number) => {
    for (let yy = y0; yy < y1; yy++)
      for (let q = 0; q < pw; q++) {
        if (yy === y0 && pw > 2 && (q === 0 || q === pw - 1)) continue;
        const u = q / pw;
        b.px(px + q, yy, u < 0.34 ? leaf[0] : u < 0.67 ? leaf[1] : leaf[2]);
      }
  };
  post(x - w / 2, y - h, y + 1, w);
  const aw = Math.max(1, Math.round(w * 0.7));
  for (const side of [-1, 1]) {
    const ay = y - h * (0.35 + b.r() * 0.2);
    const up = h * (0.22 + b.r() * 0.15);
    const ax = side < 0 ? x - w / 2 - aw * 2 : x + w / 2 + aw;
    b.rect(side < 0 ? ax : x + w / 2, ay, aw * 2, aw, side < 0 ? leaf[1] : leaf[2]);
    post(Math.round(ax), Math.round(ay - up), Math.round(ay + aw), aw);
  }
}

/** A mushroom as big as a tree, with spots. `leaf`: the cap. */
export function mushroom(
  b: Brush,
  x: number,
  y: number,
  h: number,
  leaf: Leaf,
  stem: Color = 0xe8e0d0,
) {
  const sw = Math.max(2, Math.round(h * 0.13));
  for (let i = 0; i < h * 0.75; i++) {
    const w = sw * (1 + 0.5 * (1 - i / h) ** 3);
    b.rect(x - w / 2, y - i, w * 0.55, 1, stem);
    b.rect(x - w / 2 + w * 0.55, y - i, w * 0.45, 1, mix(stem, leaf[2], 0.45));
  }
  const [r, cy] = [h * 0.4, y - h * 0.62];
  for (let i = 0; i < h * 0.38; i++) {
    const f = 1 - i / (h * 0.38);
    const hw = r * Math.sqrt(1 - f * f);
    for (let q = Math.round(-hw); q <= hw; q++) {
      const u = q / r + (i / (h * 0.38)) * 0.35;
      b.px(x + q, cy - h * 0.38 + i, u < -0.2 ? leaf[0] : u < 0.5 ? leaf[1] : leaf[2]);
    }
  }
  b.rect(x - r * 0.9, cy, r * 1.8, Math.max(1, h * 0.05), leaf[2]);
  if (h > 16) {
    const dot = mix(leaf[0], 0xffffff, 0.6);
    b.disk(x - r * 0.45, cy - h * 0.13, h * 0.05, dot);
    b.disk(x + r * 0.1, cy - h * 0.24, h * 0.06, dot);
    b.disk(x + r * 0.55, cy - h * 0.1, h * 0.04, dot);
  }
}

/** A curled plant from another world with a glowing bud. */
export function tendril(
  b: Brush,
  x: number,
  y: number,
  h: number,
  leaf: Leaf,
  bud: Color = 0x3ee0d0,
) {
  const dir = b.r() < 0.5 ? -1 : 1;
  const w = Math.max(1, h * 0.09);
  let [px, py, a] = [x, y, Math.PI / 2];
  const n = h * 1.5;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const ww = Math.max(1, Math.round(w * (1 - f * 0.75)));
    b.rect(px - ww / 2, py, ww, 1, f < 0.5 ? leaf[1] : leaf[0]);
    if (ww > 2) b.px(px + ww / 2, py, leaf[2]);
    // straight up, then it curls in
    a -= dir * (f < 0.45 ? 0.004 : 0.05 + (f - 0.45) * 26 * (1 / h) * 1.6);
    px += Math.cos(a);
    py -= Math.sin(a);
    if (f < 0.45 && i % Math.max(5, Math.round(h / 7)) === 0 && i > 3) {
      const s = i % 2 ? 1 : -1;
      for (let j = 0; j < h * 0.13; j++)
        b.px(px + s * (ww / 2 + j), py - j * 0.6, leaf[s < 0 ? 0 : 2]);
    }
  }
  const r = Math.max(1, h * 0.05);
  b.disk(px, py, r, bud);
  b.light(Math.round(px), Math.round(py), 1, 1, 0xffffff, { period: 3 });
}

/** Kelp: a swaying ribbon with leaves to both sides that point up. */
export function kelp(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const p = b.r() * 6;
  const sway = Math.sin((b.frame / b.frames) * Math.PI * 2 + p);
  const at = (i: number) => x + Math.sin(i / 11 + p) * h * 0.025 + (sway * i * i * 0.05) / h;
  const w = Math.max(1, Math.round(h * 0.025));
  const step = Math.max(4, Math.round(h * 0.075));
  for (let i = 0; i < h; i++) b.rect(at(i), y - i, w, 1, leaf[1]);
  for (let i = step, k = 0; i < h; i += step, k++) {
    const side = k % 2 ? 1 : -1;
    const len = h * (0.13 - (i / h) * 0.07) + 1;
    for (let j = 0; j < len; j++) {
      // a leaf: thick in the middle, pointed at its end
      const t = Math.max(1, Math.round(Math.sin(((j + 1) / (len + 1)) * Math.PI) * h * 0.035));
      const lx = at(i) + (side > 0 ? w + j : -1 - j);
      b.rect(lx, y - i - j * 0.7, 1, t, leaf[side < 0 ? 0 : 2]);
      if (t > 1) b.px(lx, y - i - j * 0.7, side < 0 ? leaf[0] : leaf[1]);
    }
  }
}

/** Branch coral. */
export function coral(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const arm = (px: number, py: number, a: number, len: number, w: number) => {
    let [cx, cy] = [px, py];
    for (let i = 0; i < len; i++) {
      b.rect(cx - w / 2, cy, w, 1.5, leaf[1]);
      b.px(cx - w / 2, cy, leaf[0]);
      b.px(cx + w / 2 - 0.5, cy, leaf[2]);
      cx += Math.cos(a);
      cy -= Math.sin(a);
      a += (Math.PI / 2 - a) * 0.04;
    }
    b.disk(cx, cy, w * 0.62, leaf[0]);
    if (len > h * 0.2) {
      arm(cx, cy, a + 0.55, len * 0.62, Math.max(1, w * 0.8));
      arm(cx, cy, a - 0.55, len * 0.62, Math.max(1, w * 0.8));
    }
  };
  arm(x, y, Math.PI / 2 + 0.35, h * 0.42, Math.max(2, h * 0.11));
  arm(x, y, Math.PI / 2 - 0.4, h * 0.38, Math.max(2, h * 0.11));
}

/** Brain and tube corals, sponges: a low dome with stripes. */
export function dome(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const r = h * 0.8;
  for (let i = 0; i < h; i++) {
    const hw = r * Math.sqrt(1 - ((h - i) / h) ** 2);
    for (let q = Math.round(-hw); q <= hw; q++) {
      const u = q / r;
      const stripe = Math.sin(q * 0.9 + Math.sin(i * 0.7) * 1.4) > 0.35;
      b.px(x + q, y - h + i, stripe ? leaf[2] : u < -0.1 ? leaf[0] : leaf[1]);
    }
  }
}

/** A lollipop: a disc with a spiral on a stick. */
export function lollipop(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const r = h * 0.27;
  const cy = y - h + r;
  b.rect(x - (h > 30 ? 1 : 0), cy, h > 30 ? 3 : 2, h - r, 0xf4f0ff);
  if (h > 30) b.rect(x + 1, cy, 1, h - r, 0xc9bfe8);
  for (let yy = -Math.floor(r); yy <= r; yy++)
    for (let xx = -Math.floor(r); xx <= r; xx++) {
      const d = Math.hypot(xx, yy);
      if (d > r) continue;
      const a = Math.atan2(yy, xx) / (Math.PI * 2);
      const s = ((d / r) * 1.6 + a + 2) % 1;
      const c = d > r - 1.2 ? leaf[2] : s < 0.5 ? leaf[1] : 0xf4f0ff;
      b.px(x + xx, cy + yy, c);
    }
  b.disk(x - r * 0.4, cy - r * 0.45, Math.max(0.8, r * 0.14), 0xffffff);
}

/** A cane of sugar with stripes. */
export function cane(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  const w = Math.max(2, Math.round(h * 0.1));
  const r = h * 0.17;
  const at = (px: number, py: number, i: number) =>
    b.rect(px, py, w, 1.5, i % (w * 3) < w * 1.5 ? leaf[1] : 0xf4f0ff);
  let i = 0;
  for (; i < h - r; i++) at(x, y - i, i);
  for (let a = 0; a < Math.PI * 1.15; a += 1 / (r + 0.5), i++)
    at(x + r - Math.cos(a) * r, y - (h - r) - Math.sin(a) * r, i);
}

/** Grass blades and reeds in one tuft. */
export function tuft(b: Brush, x: number, y: number, h: number, leaf: Leaf) {
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * 0.2 + (b.r() - 0.5) * 0.1;
    const n = h * (1 - Math.abs(i - 3) * 0.13);
    for (let j = 0; j < n; j++)
      b.px(x + (i - 3) * 0.8 + Math.sin(a) * j * (0.5 + j / n), y - j, leaf[i % 3]);
  }
}

/** Plants along a ridge, `step` px apart; the far ones of a group first. */
export function plant(
  b: Brush,
  what: Plant | readonly Plant[],
  ridge: number | ((x: number) => number),
  o: {
    step: number;
    h: [number, number];
    leaf: Leaf | readonly Leaf[];
    wood?: Color;
    /** down from the ridge, px (random up to it) */
    down?: number;
    sink?: number;
    loose?: number;
    /** leave gaps: this share of the places stays empty, in clumps */
    gaps?: number;
  },
) {
  const kinds = typeof what === 'function' ? [what] : what;
  const leaves = (typeof o.leaf[0] === 'number' ? [o.leaf] : o.leaf) as readonly Leaf[];
  const clump = b.jag(o.step * 5);
  const list: [number, number][] = [];
  b.along(
    o.step,
    (x) => {
      const keep = b.r();
      if (o.gaps && (clump(x) + 1) / 2 + (keep - 0.5) * 0.3 < o.gaps) return;
      const y = typeof ridge === 'number' ? ridge : ridge(x);
      list.push([x, y + (o.sink ?? 1) + Math.round(b.r() * (o.down ?? 0))]);
    },
    o.loose ?? 0.8,
  );
  list.sort((p, q) => p[1] - q[1]);
  for (const [x, y] of list)
    b.r.pick(kinds)(
      b,
      x,
      y,
      Math.round((o.h[0] + b.r() * (o.h[1] - o.h[0])) * b.k),
      b.r.pick(leaves),
      o.wood,
    );
}
