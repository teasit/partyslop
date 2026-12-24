/**
 * Building pieces for side-view levels, on a grid of 16 px (`scale: 2`: 32 px): ledges, blocks,
 * bridges, ladders, one-way boards, lifts, spikes, springs, doors … in six styles. `piece` paints one
 * as wide and as tall as needed and says what it does and where it can be touched:
 *
 *   const p = piece('wood', 'ledge', { n: 5 });        // 80 × 16 px
 *   p.frames[0]                                          // a Raster
 *   p.box                                                // { x, y, w, h } to stand on
 *   PIECES.ledge.act                                     // 'solid'
 *
 * Everything repeats each 16 px, so a long piece is its left, middle and right tile (`pieceTiles`).
 */
import { C } from '../models/palette.ts';
import { Raster, hash2, mix, wrap, type Color } from './paint.ts';

export const TILE = 16;

export type StyleId = 'wood' | 'stone' | 'metal' | 'neon' | 'ice' | 'candy';

export interface PlatformStyle {
  id: StyleId;
  title: string;
  light: Color;
  mid: Color;
  dark: Color;
  /** outline */
  line: Color;
  /** the top edge: light, middle, dark */
  cap: readonly [Color, Color, Color];
  /** lamps, handles, springs */
  accent: Color;
  /** what hurts: light, dark */
  thorn: readonly [Color, Color];
  /** what is behind a door */
  room: Color;
}

export const STYLES: Record<StyleId, PlatformStyle> = {
  wood: {
    id: 'wood',
    title: 'Wood',
    light: 0xe0a868,
    mid: 0xb87c48,
    dark: 0x8a5534,
    line: 0x43263a,
    cap: [0xffd898, 0xe0a868, 0xa86c40],
    accent: C.yellow,
    thorn: [0xf0d0a0, 0xa06c48],
    room: 0x2a1a30,
  },
  stone: {
    id: 'stone',
    title: 'Stone',
    light: 0xc0b8d4,
    mid: 0x9a92b0,
    dark: 0x6b6386,
    line: 0x2f2848,
    cap: [0xb4e868, 0x66b448, 0x3c8640],
    accent: 0x5ad8f0,
    thorn: [0xe4e0f4, 0x8a84a8],
    room: 0x1c1632,
  },
  metal: {
    id: 'metal',
    title: 'Metal',
    light: 0xb4aad0,
    mid: 0x82789e,
    dark: 0x544c70,
    line: 0x201a34,
    cap: [0xf0ecff, 0xb8b0d4, 0x5c5478],
    accent: C.orange,
    thorn: [0xf4f0ff, 0x8a84a8],
    room: 0x141024,
  },
  neon: {
    id: 'neon',
    title: 'Neon',
    light: 0x5a3aa8,
    mid: 0x34206e,
    dark: 0x22134e,
    line: 0x120830,
    cap: [0xd8ffff, 0x3ef2ff, 0x2a78d8],
    accent: C.pink,
    thorn: [0xffc0e0, 0xff4f9a],
    room: 0x0c0624,
  },
  ice: {
    id: 'ice',
    title: 'Ice',
    light: 0xd0f4ff,
    mid: 0x8accf4,
    dark: 0x5498d8,
    line: 0x28508c,
    cap: [0xffffff, 0xe4f2ff, 0xb0d0f4],
    accent: 0xff7ab0,
    thorn: [0xffffff, 0x7ac4f0],
    room: 0x1c3468,
  },
  candy: {
    id: 'candy',
    title: 'Candy',
    light: 0xffd08c,
    mid: 0xe8a868,
    dark: 0xc07c50,
    line: 0x6a2c50,
    cap: [0xfff0f8, 0xff9ac8, 0xe0609c],
    accent: 0x5ad8f0,
    thorn: [0xffffff, 0xff4f78],
    room: 0x4a1c48,
  },
};

export type PieceId =
  | 'ledge'
  | 'block'
  | 'bridge'
  | 'ladder'
  | 'oneway'
  | 'mover'
  | 'spikes'
  | 'spring'
  | 'door'
  | 'pillar'
  | 'chain'
  | 'button';

export interface PieceInfo {
  title: string;
  /**
   * solid: from all sides · oneway: only from above · climb · hurt · bounce · door: solid until
   * open · press · none: only to look at
   */
  act: 'solid' | 'oneway' | 'climb' | 'hurt' | 'bounce' | 'door' | 'press' | 'none';
  /** tiles it can grow: sideways, down */
  grows: '' | 'x' | 'y' | 'xy';
  /** usual size, tiles */
  size: readonly [number, number];
  /** pictures; a loop, or the states named at the piece */
  frames: number;
  loop?: boolean;
}

export const PIECES: Record<PieceId, PieceInfo> = {
  ledge: { title: 'Ledge', act: 'solid', grows: 'x', size: [3, 1], frames: 1 },
  block: { title: 'Block', act: 'solid', grows: 'xy', size: [1, 1], frames: 1 },
  bridge: { title: 'Bridge', act: 'oneway', grows: 'x', size: [4, 1], frames: 1 },
  ladder: { title: 'Ladder', act: 'climb', grows: 'y', size: [1, 3], frames: 1 },
  oneway: { title: 'One-way board', act: 'oneway', grows: 'x', size: [2, 1], frames: 1 },
  mover: { title: 'Lift', act: 'solid', grows: 'x', size: [3, 1], frames: 4, loop: true },
  spikes: { title: 'Spikes', act: 'hurt', grows: 'x', size: [2, 1], frames: 1 },
  // at rest, pressed down, shot up
  spring: { title: 'Spring', act: 'bounce', grows: '', size: [1, 2], frames: 3 },
  // closed … open
  door: { title: 'Door', act: 'door', grows: '', size: [2, 3], frames: 5 },
  pillar: { title: 'Pillar', act: 'none', grows: 'y', size: [1, 3], frames: 1 },
  chain: { title: 'Chain', act: 'none', grows: 'y', size: [1, 2], frames: 1 },
  // up, pressed
  button: { title: 'Button', act: 'press', grows: '', size: [1, 1], frames: 2 },
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Piece {
  id: PieceId;
  w: number;
  h: number;
  frames: Raster[];
  /** where it can be touched (px in the picture) */
  box: Box;
}

export interface PieceOptions {
  /** tiles wide and tall (default: `PIECES[id].size`; only where it `grows`) */
  n?: number;
  m?: number;
  /** 1: tiles of 16 px, 2: of 32 px */
  scale?: 1 | 2;
}

const { floor, abs } = Math;

/** The inside of a slab at (x, y): repeats each 16 px sideways. */
function texture(s: PlatformStyle, x: number, y: number): Color {
  const [u, v] = [wrap(x, 16), wrap(y, 16)];
  switch (s.id) {
    case 'wood': {
      if (v % 8 === 7) return s.dark;
      if (u === (v < 8 ? 15 : 7)) return s.dark;
      if (v % 8 === 0) return s.light;
      if (v % 8 === 3 && u === (v < 8 ? 1 : 9)) return s.line;
      return v % 8 === 5 && u % 8 > 2 && u % 8 < 6 ? mix(s.mid, s.dark, 0.5) : s.mid;
    }
    case 'stone': {
      const b = wrap(u + (v < 8 ? 0 : 8), 16);
      if (v % 8 === 7 || b === 15) return s.dark;
      if (v % 8 === 0 || b === 0) return s.light;
      return b > 10 && v % 8 > 3 ? mix(s.mid, s.dark, 0.35) : s.mid;
    }
    case 'metal': {
      if (u === 15 || v === 15) return s.dark;
      if (u === 0 || v === 0) return s.light;
      if ((u === 2 || u === 12) && (v === 2 || v === 12)) return s.light;
      if ((u === 2 || u === 12) && (v === 3 || v === 13)) return s.dark;
      return u > 4 && u < 11 && v > 4 && v < 12 && v % 2 ? s.dark : s.mid;
    }
    case 'neon': {
      if (u === 0 || v === 0) return s.light;
      return (u === 8 || v === 8) && (u + v) % 2
        ? mix(s.mid, s.light, 0.4)
        : v > 8
          ? s.dark
          : s.mid;
    }
    case 'ice': {
      const q = wrap(u + v, 16);
      if (q < 2 || q === 4) return s.light;
      return q > 11 ? s.dark : s.mid;
    }
    case 'candy': {
      if (hash2(u, v, 3) < 0.05) return s.dark;
      if (hash2(u, v, 4) < 0.05) return s.light;
      return v > 12 ? mix(s.mid, s.dark, 0.5) : s.mid;
    }
  }
}

/** The top edge: `d` px below the top at x, or −1 where the slab shows. */
function cap(s: PlatformStyle, x: number, d: number): number {
  const u = wrap(x, 16);
  const [a, b, c] = s.cap;
  const drop = (lens: readonly number[], w: number) => {
    const i = floor(u / w);
    const k = abs(wrap(u, w) - (w - 1) / 2) / (w / 2);
    return lens[i] - (k > 0.6 ? 2 : k > 0.3 ? 1 : 0);
  };
  switch (s.id) {
    case 'wood':
      return d < 1 ? a : d < 3 ? (u === 15 ? c : b) : d < 4 ? c : -1;
    case 'stone': {
      const end = 3 + drop([1, 3, 0, 2], 4);
      return d < 1 ? a : d < end - 1 ? b : d < end ? c : -1;
    }
    case 'metal':
      if (d < 1) return a;
      if (d < 2) return b;
      if (d < 3) return c;
      return d < 6 ? (wrap(u + d, 8) < 4 ? C.yellow : 0x2a2438) : d < 7 ? s.line : -1;
    case 'neon':
      return d < 1 ? a : d < 2 ? b : d < 3 ? c : -1;
    case 'ice': {
      const end = 4 + drop([1, 4, 0, 2], 4);
      return d < end - 2 ? a : d < end - 1 ? b : d < end ? c : -1;
    }
    case 'candy': {
      const end = 4 + drop([5, 2], 8);
      if (d < 1) return a;
      if (d === 2 && u % 5 === 1) return [0xffd23f, 0x5ad8f0, 0xffffff, 0x9a70f0][floor(u / 5)];
      return d < end - 1 ? b : d < end ? c : -1;
    }
  }
}

/** A slab with its outline; `top`: with the style's top edge. */
function slab(r: Raster, s: PlatformStyle, x: number, y: number, w: number, h: number, top = true) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [ex, ey] = [Math.min(i, w - 1 - i), Math.min(j, h - 1 - j)];
      if (ex + ey === 0) continue; // corners are cut off
      const t = top ? cap(s, x + i, j) : -1;
      let c: Color = texture(s, x + i, j);
      if (t >= 0) c = t;
      else if (ex === 0 || j === h - 1 || (!top && j === 0)) c = s.line;
      else if (i === w - 2 || j === h - 2) c = mix(c, s.dark, 0.6);
      else if (i === 1) c = mix(c, s.light, 0.6);
      // tubes shine all the way round
      if (s.id === 'neon' && (ex === 0 || j === h - 1 || j === 0))
        c = j === 0 && top ? s.cap[0] : s.cap[1];
      r.px(x + i, y + j, c);
    }
}

/** A round rod, upright or lying: three tones and an outline. */
function rod(
  r: Raster,
  x: number,
  y: number,
  w: number,
  h: number,
  c: readonly Color[],
  line: Color,
) {
  const up = h >= w;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [k, n] = up ? [i, w] : [j, h];
      r.px(x + i, y + j, k === n - 1 ? line : k === 0 ? c[0] : k < n / 2 ? c[1] : c[2]);
    }
}

/** the colours of rods: canes are striped */
function pole(r: Raster, s: PlatformStyle, x: number, y: number, w: number, h: number) {
  if (s.id !== 'candy') {
    const tones = s.id === 'neon' ? s.cap : [s.light, s.mid, s.dark];
    rod(r, x, y, w, h, tones, s.line);
    return;
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const red = wrap(i + j, 8) < 4;
      const edge = (h >= w ? i === w - 1 : j === h - 1) ? 0.45 : 0;
      r.px(x + i, y + j, mix(red ? 0xff4f78 : 0xffffff, s.line, edge));
    }
}

/** A round thing with a light spot: lamps, wheels, knobs. */
function knob(r: Raster, x: number, y: number, rad: number, c: Color, line: Color) {
  r.disk(x, y, rad, line);
  r.disk(x, y, rad - 1, c);
  r.px(x - rad / 2, y - rad / 2, mix(c, 0xffffff, 0.7));
}

/** one spike: from its foot (y) up */
function thorn(r: Raster, s: PlatformStyle, x: number, y: number, h: number) {
  const [a, b] = s.thorn;
  for (let j = 0; j < h; j++) {
    const half = ((h - j) / h) * 3.4;
    for (let i = -4; i < 4; i++) {
      const k = i + 0.5;
      if (abs(k) > half + 0.4) continue;
      const edge = abs(k) > half - 0.6;
      let c: Color = k < 0 ? a : b;
      if (s.id === 'candy') c = wrap(i + j, 6) < 3 ? a : b;
      if (s.id === 'wood' && j > h - 4) c = 0xfff0d0;
      if (edge && k > 0) c = mix(c, s.line, 0.55);
      r.px(x + 4 + i, y - 1 - j, c);
    }
  }
}

type Painter = (r: Raster, s: PlatformStyle, w: number, h: number, frame: number) => Box;

const PAINT: Record<PieceId, Painter> = {
  ledge(r, s, w, h) {
    slab(r, s, 0, 0, w, h);
    return { x: 0, y: 0, w, h };
  },
  block(r, s, w, h) {
    slab(r, s, 0, 0, w, h, false);
    if (s.id === 'neon') r.rect(1, 1, w - 2, 1, s.cap[2]);
    return { x: 0, y: 0, w, h };
  },
  bridge(r, s, w, h) {
    // the rail behind, the boards in front
    const y = h - 6;
    const rope = s.id === 'wood' ? 0xe8c88a : s.id === 'neon' ? s.accent : s.light;
    for (let x = 0; x < w; x++) {
      const sag = [0, 1, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 1, 0][x % 16];
      r.px(x, 1 + sag, rope);
      r.px(x, 2 + sag, s.id === 'neon' ? mix(rope, s.line, 0.5) : s.dark);
    }
    for (let x = 0; x < w; x += 16) pole(r, s, x, 0, 3, y);
    pole(r, s, w - 3, 0, 3, y);
    for (let x = 0; x < w; x++)
      for (let j = 0; j < 5; j++) {
        const u = x % 8;
        const gap = u === 7;
        if (gap && j !== 2) continue;
        const c = gap ? s.line : j === 0 ? s.cap[0] : j === 4 ? s.line : u === 0 ? s.light : s.mid;
        r.px(
          x,
          y + j,
          s.id === 'neon' && !gap && j === 1 ? s.cap[1] : j === 3 && !gap ? s.dark : c,
        );
      }
    return { x: 0, y, w, h: 5 };
  },
  ladder(r, s, w, h) {
    for (let y = 2; y < h; y += 8) {
      const c = s.id === 'candy' ? 0xffffff : s.id === 'neon' ? s.accent : s.light;
      r.rect(4, y, w - 8, 1, c);
      r.rect(4, y + 1, w - 8, 1, s.id === 'neon' ? mix(c, s.line, 0.4) : s.mid);
      r.rect(4, y + 2, w - 8, 1, s.line);
    }
    pole(r, s, 1, 0, 4, h);
    pole(r, s, w - 5, 0, 4, h);
    return { x: 3, y: 0, w: w - 6, h };
  },
  oneway(r, s, w) {
    // brackets below the board
    for (let x = 0; x < w; x += 16)
      for (let j = 0; j < 5; j++) {
        r.rect(x + 3, 5 + j, 5 - j, 1, j === 4 ? s.line : s.dark);
        r.px(x + 7 - j, 5 + j, s.line);
      }
    for (let x = 0; x < w; x++)
      for (let j = 0; j < 6; j++) {
        const end = x === 0 || x === w - 1;
        if (end && (j === 0 || j === 5)) continue;
        const c = cap(s, x, j);
        r.px(x, j, j === 5 || (end && j > 1) ? s.line : j < 4 && c >= 0 ? c : s.mid);
      }
    if (s.id === 'neon') r.rect(1, 5, w - 2, 1, s.cap[2]);
    return { x: 0, y: 0, w, h: 6 };
  },
  mover(r, s, w, h, frame) {
    // two wheels turn below, lamps run along the side
    for (const x of [7, w - 8]) {
      knob(r, x, h - 5, 4, s.dark, s.line);
      const a = (frame / 4) * (Math.PI / 2);
      for (let k = 0; k < 4; k++) {
        const q = a + (k * Math.PI) / 2;
        r.px(x + Math.round(Math.cos(q) * 2), h - 5 + Math.round(Math.sin(q) * 2), s.light);
      }
      r.px(x, h - 5, s.accent);
    }
    slab(r, s, 0, 0, w, h - 5);
    const n = Math.max(1, Math.round(w / 8) - 1);
    for (let i = 0; i < n; i++) {
      const x = Math.round((w * (i + 1)) / (n + 1)) - 1;
      const on = i % 4 === frame;
      r.rect(x - 1, h - 9, 4, 3, s.line);
      r.rect(x, h - 8, 2, 1, on ? 0xffffff : s.accent);
      if (!on) r.rect(x, h - 8, 2, 1, mix(s.accent, s.line, 0.35));
    }
    return { x: 0, y: 0, w, h: h - 5 };
  },
  spikes(r, s, w, h) {
    for (let x = 0; x < w; x += 8) thorn(r, s, x, h - 3, wrap(x, 16) ? 9 : 12);
    r.rect(0, h - 3, w, 3, s.line);
    r.rect(0, h - 3, w, 1, s.id === 'neon' ? s.accent : s.light);
    r.rect(1, h - 2, w - 2, 1, s.mid);
    return { x: 1, y: 5, w: w - 2, h: h - 5 };
  },
  spring(r, s, w, h, frame) {
    const len = [8, 3, 18][frame];
    const y = h - 4 - len;
    // the coil
    const turns = 3;
    for (let i = 0; i < len; i++) {
      const p = (i / len) * turns;
      const x = 3 + abs((p % 1) * 2 - 1) * 8;
      r.rect(x, y + i, 3, 1, i % 2 ? C.silver : C.steel);
      r.px(x + 2, y + i, s.line);
    }
    slab(r, s, 1, h - 4, w - 2, 4, false);
    // the plate
    r.rect(1, y - 4, w - 2, 4, s.line);
    r.rect(0, y - 3, w, 2, s.line);
    r.rect(1, y - 3, w - 2, 2, s.accent);
    r.rect(2, y - 4, w - 4, 1, mix(s.accent, 0xffffff, 0.6));
    r.rect(2, y - 1, w - 4, 1, mix(s.accent, s.line, 0.4));
    return { x: 0, y: y - 4, w, h: len + 8 };
  },
  door(r, s, w, h, frame) {
    // the frame round the opening
    slab(r, s, 0, 0, w, h, false);
    const [x0, y0, iw, ih] = [4, 5, w - 8, h - 5];
    r.rect(x0 - 1, y0 - 1, iw + 2, ih + 1, s.line);
    r.rect(x0, y0, iw, ih, s.room);
    // a floor in the dark, and light from inside
    r.rect(x0, h - 3, iw, 3, mix(s.room, s.accent, 0.22));
    r.rect(x0 + 5, y0 + 8, iw - 10, ih - 11, mix(s.room, s.accent, 0.1));
    const leaf = (x: number, y: number, lw: number, lh: number, cutTop: number) => {
      for (let j = cutTop; j < lh; j++)
        for (let i = 0; i < lw; i++) {
          const edge = i === 0 || i === lw - 1 || j === 0 || j === lh - 1;
          const u = i % 8;
          let c: Color = edge ? s.line : i === 1 || j === 1 ? s.light : s.mid;
          if (s.id === 'wood' || s.id === 'candy') {
            if (!edge && u === 7) c = s.dark;
            if (s.id === 'candy' && !edge) c = (i + j) % 12 < 6 ? 0xff9ac8 : 0xffd0e4;
            if (!edge && (j === 7 || j === lh - 9)) c = s.line;
            if (!edge && (j === 6 || j === lh - 10)) c = s.id === 'candy' ? 0xffffff : C.steel;
          } else if (!edge) {
            const panel = j > 5 && j < lh - 6 && i > 3 && i < lw - 4;
            if (panel) c = j < 8 || i < 5 ? s.dark : texture(s, i + 1, j);
            if (s.id === 'metal' && j > lh - 6) c = wrap(i + j, 8) < 4 ? C.yellow : 0x2a2438;
          }
          r.px(x + i, y + j, c);
        }
    };
    const open = frame / 4;
    if (s.id === 'wood' || s.id === 'candy') {
      // swings to the left: it gets narrow
      const lw = Math.max(3, Math.round(iw * (1 - open * 0.86)));
      leaf(x0, y0, lw, ih, 0);
      if (lw > 7) knob(r, x0 + lw - 5, y0 + ih / 2, 2, s.accent, s.line);
    } else {
      // slides up into the frame
      const up = Math.round((ih - 4) * open);
      leaf(x0, y0 - up, iw, ih, up);
      const y = y0 + ih / 2 - up;
      if (y > y0 + 4) knob(r, x0 + iw / 2, y, 3, s.accent, s.line);
    }
    // a lamp above: red when shut, green when open
    r.rect(w / 2 - 3, 1, 6, 3, s.line);
    r.rect(w / 2 - 2, 2, 4, 1, frame === 4 ? C.green : C.red);
    return { x: 3, y: 4, w: w - 6, h: h - 4 };
  },
  pillar(r, s, w, h) {
    if (s.id === 'candy' || s.id === 'neon') pole(r, s, 4, 0, 8, h);
    else
      for (let y = 0; y < h; y++)
        for (let x = 3; x < w - 3; x++) {
          const c = texture(s, x, y);
          const edge = x === 3 || x === w - 4;
          r.px(x, y, edge ? s.line : x === 4 ? s.light : x > w - 7 ? mix(c, s.dark, 0.6) : c);
        }
    for (const y of [0, h - 4]) slab(r, s, 1, y, w - 2, 4, false);
    return { x: 3, y: 0, w: w - 6, h };
  },
  chain(r, s, w, h) {
    const c = s.id === 'neon' ? s.cap[1] : s.id === 'candy' ? 0xff9ac8 : s.light;
    const x = w / 2 - 2;
    for (let y = 0; y < h; y += 8) {
      // a link from the front, a link from the side
      r.rect(x, y, 4, 5, s.line);
      r.rect(x, y + 1, 1, 3, c);
      r.rect(x + 3, y + 1, 1, 3, s.mid);
      r.rect(x + 1, y, 2, 1, c);
      r.rect(x + 1, y + 4, 2, 1, s.mid);
      r.rect(x + 1, y + 4, 1, 4, c);
      r.rect(x + 2, y + 4, 1, 4, s.line);
    }
    return { x, y: 0, w: 4, h };
  },
  button(r, s, w, h, frame) {
    const up = frame ? 1 : 4;
    r.rect(3, h - 3 - up, w - 6, up, s.line);
    r.rect(4, h - 3 - up, w - 8, up, frame ? mix(s.accent, s.line, 0.3) : s.accent);
    r.rect(4, h - 3 - up, w - 8, 1, mix(s.accent, 0xffffff, 0.6));
    slab(r, s, 0, h - 4, w, 4, false);
    return { x: 1, y: h - 3 - up, w: w - 2, h: up + 3 };
  },
};

const cache = new Map<string, Piece>();

/** Paints a piece (kept: don't paint into it). */
export function piece(style: StyleId, id: PieceId, o: PieceOptions = {}): Piece {
  const info = PIECES[id];
  const n = info.grows.includes('x') ? Math.max(1, Math.round(o.n ?? info.size[0])) : info.size[0];
  const m = info.grows.includes('y') ? Math.max(1, Math.round(o.m ?? info.size[1])) : info.size[1];
  const k = o.scale ?? 1;
  const key = `${style}/${id}/${n}/${m}/${k}`;
  const old = cache.get(key);
  if (old) return old;
  let box: Box = { x: 0, y: 0, w: 0, h: 0 };
  const frames = Array.from({ length: info.frames }, (_, frame) => {
    const r = new Raster(n * TILE, m * TILE);
    const b = PAINT[id](r, STYLES[style], r.w, r.h, frame);
    if (!frame) box = { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k };
    return k === 1 ? r : enlarge(r, k);
  });
  const p: Piece = { id, w: n * TILE * k, h: m * TILE * k, frames, box };
  cache.set(key, p);
  return p;
}

function enlarge(r: Raster, k: number): Raster {
  const out = new Raster(r.w * k, r.h * k);
  const from = new Uint32Array(r.data.buffer);
  const to = new Uint32Array(out.data.buffer);
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) to[y * out.w + x] = from[floor(y / k) * r.w + floor(x / k)];
  return out;
}

/** Cuts a tile out of a picture. */
function cut(r: Raster, x0: number, y0: number, size: number): Raster {
  const t = new Raster(size, size);
  for (let y = 0; y < size; y++) {
    const i = ((y0 + y) * r.w + x0) * 4;
    t.data.set(r.data.subarray(i, i + size * 4), y * size * 4);
  }
  return t;
}

/**
 * The tiles of a piece that grows sideways (left, mid, right) or down (top, mid, bottom), for games
 * with a tile map; `single` is the piece one tile long.
 */
export function pieceTiles(
  style: StyleId,
  id: 'ledge' | 'bridge' | 'ladder' | 'oneway' | 'spikes' | 'pillar',
  scale: 1 | 2 = 1,
) {
  const x = PIECES[id].grows === 'x';
  const at = (len: number, i: number) => {
    const p = piece(style, id, x ? { n: len, scale } : { m: len, scale });
    const size = TILE * scale;
    return cut(p.frames[0], x ? i * size : 0, x ? 0 : i * size, size);
  };
  return { first: at(3, 0), mid: at(3, 1), last: at(3, 2), single: at(1, 0) };
}
