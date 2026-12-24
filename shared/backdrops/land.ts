/** Parts of a backdrop, the ground: hills, mountains, table mountains, dunes, sea, rock. */
import { mix, type Brush, type Color } from './paint.ts';

/** light → dark: the rim along the top, then band by band down */
export type Tones = readonly Color[];

export interface HillOptions {
  /** where the ridge runs on average */
  y: number;
  /** its waves: [how many over 640 px, how high] */
  waves: [number, number][];
  tones: Tones;
  /** height of the rim and of a band of colour */
  rim?: number;
  band?: number;
  /** how much a slope turned away from the light darkens (0 … ) */
  slope?: number;
  /** ragged by so many px */
  rough?: number;
}

/** A row of hills, filled down to the bottom. Returns its ridge, to plant something on. */
export function hills(b: Brush, o: HillOptions): (x: number) => number {
  const { tones, rim = 2, band = 13 * b.k, slope = 26 } = o;
  const line = b.wave(o.waves);
  const jag = b.jag(3);
  const ridge = (x: number) => Math.round(o.y + line(x) + jag(x) * (o.rough ?? 0));
  const edge = b.wave([
    [9, 2.2],
    [17, 1.4],
    [31, 0.8],
  ]);
  for (let x = 0; x < b.w; x++) {
    const y0 = ridge(x);
    const lean = (line(x + 3) - line(x - 3)) * slope * 0.33;
    for (let y = Math.max(0, y0); y < b.h; y++) {
      const d = y - y0;
      let i = 0;
      if (d >= rim) i = 1 + Math.max(0, Math.floor((d + lean + edge(x) * 1.5 + 2) / band));
      // bands get wider further down
      if (i > 2) i = 2 + Math.floor(Math.sqrt((i - 2) * 1.2));
      b.px(x, y, tones[Math.min(tones.length - 1, i)]);
    }
  }
  return ridge;
}

/** Little marks on a hill (grass, stones, waves of sand), in rows that get denser to the front. */
export function tufts(
  b: Brush,
  ridge: (x: number) => number,
  n: number,
  c: Color,
  { from = 6, to = 90, w = 3, up = true } = {},
) {
  for (let i = 0; i < Math.round((n * b.w) / 640); i++) {
    const x = b.r.int(0, b.w - 1);
    const y = ridge(x) + Math.round(from + b.r() ** 0.8 * (to - from) * b.k);
    for (let j = 0; j < w; j++) b.px(x + j, y - (up && j === 1 ? 1 : 0), c);
  }
}

export interface PeakLook {
  lit: Color;
  shade: Color;
  /** snow down to this part of the height */
  snow?: number;
  snowLit?: Color;
  snowShade?: Color;
  /** how wide a peak grows per row on each side */
  steep?: [number, number];
  /** a second tone in the light, for ridges */
  mid?: Color;
}
export interface MountainOptions extends PeakLook {
  /** the foot of the range */
  y: number;
  /** height of the peaks, px */
  height: [number, number];
  /** px between two peaks */
  step: number;
}

/** One rugged peak, lit from the left, with side ridges and a cap of snow. */
export function peak(b: Brush, cx: number, foot: number, H: number, o: PeakLook) {
  const { lit, shade, snow = 0, snowLit = 0xffffff, snowShade = 0xb8c8e8 } = o;
  const mid = o.mid ?? mix(lit, shade, 0.4);
  const deep = mix(shade, 0x140c1c, 0.12);
  const [s0, s1] = o.steep ?? [0.6, 1.15];
  const top = Math.round(foot - H);
  let [l, r, c] = [0, 0, 0];
  let [sl, sr, sc] = [s0, s0, 0];
  // side ridges: they leave the crest and run down to one side
  const spurs = Array.from({ length: 3 + Math.floor(H / 26) }, (_, i) => ({
    from: H * (0.1 + (i / (3 + H / 26)) * 0.8) + b.r() * 6,
    dir: i % 2 ? 1 : -1,
    go: 0.45 + b.r() * 0.45,
    x: 0,
    on: false,
  }));
  // the edge of the snow: points of different length, up and down
  const zig = Array.from({ length: 40 }, () => b.r() * (3 + H * 0.05));
  const snowEdge = (x: number) => {
    const f = (x + 4000) / 4;
    const i = Math.floor(f);
    const [p, q] = [zig[i % 40] * (i % 2 ? 1 : -0.3), zig[(i + 1) % 40] * (i % 2 ? -0.3 : 1)];
    return p + (q - p) * (f - i);
  };
  for (let i = 0; i < b.h - top; i++) {
    if (i % 6 === 0) {
      sl = s0 + b.r() * (s1 - s0);
      sr = s0 + b.r() * (s1 - s0);
      sc = (b.r() - 0.5) * 0.9;
    }
    l += sl * (i < 3 ? 0.6 : 1);
    r += sr * (i < 3 ? 0.6 : 1);
    c = Math.max(-l * 0.5, Math.min(r * 0.5, c + sc));
    for (const s of spurs) {
      if (!s.on && i >= s.from) {
        s.on = true;
        s.x = c;
      }
      if (s.on) s.x += s.dir * s.go * (0.7 + b.r() * 0.6);
    }
    const y = top + i;
    for (let x = Math.round(-l); x <= Math.round(r); x++) {
      let tone = x < c ? 0 : 2;
      for (const s of spurs) {
        if (!s.on) continue;
        const w = Math.min((i - s.from) * 0.5, 3 + H * 0.09);
        // a ridge to the left throws a shadow towards the crest, one to the right catches light
        if (s.dir < 0 && x < c && x > s.x && x < s.x + w) tone = Math.max(tone, 1);
        if (s.dir > 0 && x >= c && x < s.x && x > s.x - w * 0.7) tone = 1;
        if (s.dir > 0 && x >= s.x && x < s.x + w) tone = 3;
      }
      const z = snowEdge(x) + (tone === 1 ? 4 : tone === 3 ? -3 : 0);
      const white = snow > 0 && i < H * snow + z - 4 - Math.abs(x - c) * 0.12;
      const col = white
        ? tone === 0
          ? snowLit
          : tone === 1
            ? mix(snowLit, snowShade, 0.55)
            : tone === 2
              ? snowShade
              : mix(snowShade, shade, 0.3)
        : [lit, mid, shade, deep][tone];
      b.px(cx + x, y, col);
    }
  }
}

/** A range of mountains; the small ones stand in front. */
export function mountains(b: Brush, o: MountainOptions) {
  const list: [number, number][] = [];
  b.along(o.step, (x) => list.push([x, o.height[0] + b.r() * (o.height[1] - o.height[0])]), 0.7);
  b.rect(0, o.y, b.w, b.h - o.y, o.shade);
  list.sort((p, q) => q[1] - p[1]);
  for (const [x, h] of list) peak(b, x, o.y, h, o);
}

export interface MesaOptions {
  y: number;
  height: [number, number];
  width: [number, number];
  step: number;
  /** strata from the top down */
  tones: Tones;
  shade: Color;
}

/** Table mountains: a flat top, walls in layers, rubble at the foot. */
export function mesas(b: Brush, o: MesaOptions) {
  b.along(
    o.step,
    (x) => {
      const H = (o.height[0] + b.r() * (o.height[1] - o.height[0])) * b.k;
      mesa(b, x, o.y, (o.width[0] + b.r() * (o.width[1] - o.width[0])) * b.k, H, o);
    },
    0.7,
  );
}

export function mesa(
  b: Brush,
  cx: number,
  foot: number,
  w: number,
  H: number,
  o: Pick<MesaOptions, 'tones' | 'shade'>,
) {
  const { tones, shade } = o;
  const top = Math.round(foot - H);
  let [l, r] = [w / 2, w / 2];
  // walls that step out now and then, then the slope of rubble
  const wall = H * 0.62;
  // cracks: from the top or from a ledge, some of the way down
  const cracks = Array.from({ length: Math.max(2, Math.round(w / 9)) }, () => ({
    x: (b.r() - 0.5) * w * 0.9,
    y0: b.r() * wall * 0.5,
    y1: wall * (0.5 + b.r() * 0.6),
  }));
  const bands: number[] = [];
  for (let y = 0; y < H;) {
    const n = Math.round(3 + b.r() * H * 0.12);
    for (let i = 0; i < n; i++) bands.push(bands.length ? y : 0);
    y += n;
  }
  const order = [...new Set(bands)];
  const lightEdge = w * (0.32 + b.r() * 0.2);
  for (let i = 0; i < b.h - top; i++) {
    if (i > wall) {
      l += 0.9 + b.r() * 0.5;
      r += 0.9 + b.r() * 0.5;
    } else if (b.r() < 0.13) {
      l += b.r() * 2.5;
      r += b.r() * 2.5;
    }
    const layer = order.indexOf(bands[Math.min(bands.length - 1, i)]);
    for (let x = Math.round(-l); x <= Math.round(r); x++) {
      const dark = x > r - lightEdge - (i > wall ? (i - wall) * 0.6 : 0);
      let c = i < 2 ? tones[0] : tones[1 + (layer % (tones.length - 1))];
      if (dark) c = mix(c, shade, 0.62);
      if (i <= wall && cracks.some((k) => x === Math.round(k.x) && i > k.y0 && i < k.y1))
        c = mix(c, shade, dark ? 0.95 : 0.6);
      b.px(cx + x, top + i, c);
    }
  }
}

/** Dunes: a sharp crest, light on one side, shade on the other. */
export function dunes(
  b: Brush,
  o: { y: number; height: number; step: number; tones: readonly [Color, Color, Color, Color] },
) {
  const [rim, lit, mid, shade] = o.tones;
  const n = Math.max(1, Math.round(b.w / o.step));
  const tops = Array.from({ length: n }, (_, i) => ({
    x: ((i + 0.5 + (b.r() - 0.5) * 0.5) / n) * b.w,
    h: o.height * (0.55 + b.r() * 0.45),
  }));
  const span = (b.w / n) * 0.62;
  const low = b.wave([
    [2, 3],
    [5, 1.5],
  ]);
  // height of the crest line: long on the windward side, short in the lee
  const at = (x: number) => {
    let [best, side] = [0, 0];
    for (const t of tops) {
      let d = x - t.x;
      if (d > b.w / 2) d -= b.w;
      if (d < -b.w / 2) d += b.w;
      const f = d < 0 ? 1 + d / span : 1 - d / (span * 0.62);
      if (f <= 0) continue;
      const v = t.h * f * f * (3 - 2 * f);
      if (v > best) [best, side] = [v, d];
    }
    return [best, side];
  };
  const curl = b.wave([[7, 4]]);
  for (let x = 0; x < b.w; x++) {
    const [v, d] = at(x);
    const y0 = Math.round(o.y - v + low(x));
    for (let y = y0; y < b.h; y++) {
      const i = y - y0;
      // the shadow side: right of a line that swings down from the crest
      const line = i * 0.8 + Math.sin(i / 11) * 5 + curl(x) * 0.5;
      const lee = d > 0 && d > line * 0.55 && i < Math.min(v * 1.25, (span * 0.62 - d) * 0.8);
      const c = i < 1 ? rim : lee ? shade : i > 14 + curl(x) + v * 0.5 ? mid : lit;
      b.px(x, y, c);
    }
  }
  return (x: number) => Math.round(o.y - at(x)[0] + low(x));
}

export interface SeaOptions {
  y: number;
  /** horizon → front */
  tones: Tones;
  foam?: Color;
  /** glints of the sun around this x (0 … 1 of the width) */
  glint?: number;
  glintColor?: Color;
}

/** Open water to the bottom: bands that widen towards the front, short waves that move by frames. */
export function sea(b: Brush, o: SeaOptions) {
  const { y, tones, foam = 0xffffff } = o;
  const depth = b.h - y;
  for (let yy = Math.floor(y); yy < b.h; yy++) {
    const f = ((yy - y) / depth) ** 0.6;
    b.rect(0, yy, b.w, 1, tones[Math.min(tones.length - 1, Math.floor(f * tones.length))]);
  }
  b.rect(0, y, b.w, 1, mix(tones[0], foam, 0.45));
  // rows of wave crests, each row further apart and longer than the one behind it
  let row = 0;
  for (let yy = y + 3; yy < b.h; yy += 3 + row * 1.4, row++) {
    const f = ((yy - y) / depth) ** 0.6;
    const base = tones[Math.min(tones.length - 1, Math.floor(f * tones.length))];
    const step = 16 + row * 5;
    const shift = Math.round(Math.sin(((b.frame / b.frames) * 2 + row * 0.37) * Math.PI) * 2.4);
    b.along(
      step,
      (x) => {
        const len = 3 + row * 0.9 + b.r() * 4;
        const c = mix(base, foam, 0.16 + b.r() * 0.16);
        const keep = b.r();
        if (keep < 0.25) return;
        b.rect(x + shift, yy, len, 1, c);
        if (row > 3)
          b.rect(x + shift + 1, yy + 1, len * 0.6, 1, mix(base, tones[tones.length - 1], 0.5));
      },
      0.9,
    );
  }
  if (o.glint !== undefined) {
    const gx = o.glint * b.w;
    for (let i = 0; i < 46; i++) {
      const f = b.r();
      const yy = y + 1 + f * f * depth * 0.7;
      const spread = 8 + (yy - y) * 0.45;
      const x = gx + (b.r() - 0.5) * spread * 2;
      const on = (i + b.frame) % 4 !== 0;
      if (on) b.rect(x, yy, 2 + b.r() * 3 + f * 5, 1, o.glintColor ?? foam);
    }
  }
}

/** A small island: sand, a green back, returns nothing – plant it with flora. */
export function islet(
  b: Brush,
  cx: number,
  y: number,
  w: number,
  h: number,
  o: { sand: Color; sandShade: Color; green?: Tones; foam?: Color },
) {
  for (let x = -w / 2; x < w / 2; x++) {
    const f = Math.cos((x / w) * Math.PI);
    const sand = Math.round(f * h * 0.3);
    // the green back comes down to the sand on both sides
    const g = Math.max(0, 1 - (Math.abs(x) / (w * 0.4)) ** 2);
    const lump = Math.round(sand + g ** 0.6 * h * (0.62 + 0.2 * Math.sin(x / (w * 0.09))));
    b.rect(cx + x, y - sand, 1, sand + 1, x > w * 0.15 ? o.sandShade : o.sand);
    if (o.green && Math.abs(x) < w * 0.4) {
      const [light, body, dark] = o.green;
      for (let i = sand; i < lump; i++)
        b.px(cx + x, y - i, i > lump - 3 ? light : x + (lump - i) * 0.7 > w * 0.12 ? dark : body);
    }
  }
  b.rect(cx - w * 0.54, y + 1, w * 1.08, 1, o.foam ?? 0xffffff);
}

/** Rock hanging from the top edge (caves): teeth between two heights. */
export function ceiling(
  b: Brush,
  o: { y: number; depth: number; step: number; tones: Tones; rough?: number },
) {
  const [edge, lit, body, dark] = o.tones;
  const line = b.wave([
    [2, o.depth * 0.3],
    [5, o.depth * 0.15],
  ]);
  const teeth: [number, number, number][] = [];
  b.along(
    o.step,
    (x) => teeth.push([x, 4 + b.r() * o.step * 0.4, o.depth * (0.3 + b.r() ** 2 * 1.3)]),
    0.9,
  );
  for (let x = 0; x < b.w; x++) {
    let y = o.y + line(x);
    let tooth = 0;
    for (const [tx, tw, th] of teeth) {
      let d = x - tx;
      if (d > b.w / 2) d -= b.w;
      if (d < -b.w / 2) d += b.w;
      const f = 1 - Math.abs(d) / tw;
      if (f > 0 && f ** 1.45 * th > tooth) tooth = f ** 1.45 * th;
    }
    y = Math.round(y + tooth);
    for (let yy = 0; yy < y; yy++) {
      const d = y - yy;
      b.px(x, yy, d < 2 ? edge : d < 9 ? lit : d < 26 ? body : dark);
    }
  }
}

/** Rock standing up from the ground (caves, reefs): the same teeth the other way round. */
export function teeth(
  b: Brush,
  o: { y: number; height: [number, number]; width: [number, number]; step: number; tones: Tones },
) {
  const [edge, lit, body, dark] = o.tones;
  b.along(
    o.step,
    (cx) => {
      const [w, h] = [
        o.width[0] + b.r() * (o.width[1] - o.width[0]),
        o.height[0] + b.r() * (o.height[1] - o.height[0]),
      ];
      const lean = (b.r() - 0.5) * 0.3;
      for (let i = 0; i < b.h - (o.y - h); i++) {
        const f = Math.min(1.6, i / h);
        const hw =
          (w / 2) * (f ** 0.9 * 0.55 + f ** 2 * 0.5) +
          Math.sin(i / 5 + cx) * Math.min(1.2, i * 0.2);
        const y = o.y - h + i;
        for (let x = Math.round(-hw); x <= hw; x++) {
          const u = x / hw;
          b.px(
            cx + x + (h - i) * lean,
            y,
            i < 2 ? edge : u < -0.62 ? edge : u < -0.05 ? lit : u < 0.55 ? body : dark,
          );
        }
      }
    },
    0.9,
  );
}
