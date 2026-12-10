/**
 * The island of Besiedeln as an animated pixel-art canvas (plain 2D canvas at a low resolution,
 * scaled up pixelated – used by the TV and, smaller, by the phones):
 *
 * - the sea: depth shades, moving wave highlights, surf breaking on the coast, sparkles
 * - the land: hexes with sand at the coast, forests (pines), orchards (fruit trees), rocks
 *   (mountains); the trees sway in gusts of wind that roll across the island
 * - huts with smoking chimneys and villagers walking around, towns with a waving flag, jetties
 *   with bobbing boats; new buildings drop in with a puff of dust
 * - seagulls (with shadows), dolphins jumping out of the deep water, fish in the fishing grounds
 * - the storm cloud with rain and lightning, weather particles, harvest icons popping up
 * - a token in the middle of every tile: its resource and its number; tokens with the rolled
 *   number flash after the dice
 * - on the phone (`zoom: true`): pinch / wheel to zoom, drag to pan, + − ⟲ buttons
 *
 * Tiles are found per pixel (pixel → hex with a little noise for a natural coast), so taps on the
 * phone map straight to tiles.
 */
import { WEATHER_BOOST, YIELD, isLand, type BoardState, type Res, type Tile, type Weather } from '/shared/games/besiedeln.js';

const SQ3 = Math.sqrt(3);
/** water animation frames per second (the rest runs at the display rate) */
const WATER_FPS = 12;

// ------------------------------------------------------------------ helpers

const hash = (x: number, y: number, z = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** smooth value noise 0…1 */
function noise(x: number, y: number, z = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, z) + (hash(xi + 1, yi, z) - hash(xi, yi, z)) * sx;
  const b = hash(xi, yi + 1, z) + (hash(xi + 1, yi + 1, z) - hash(xi, yi + 1, z)) * sx;
  return a + (b - a) * sy;
}
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** packed little-endian RGBA for a Uint32Array view of ImageData */
const pack = (hex: string, a = 255) => {
  const [r, g, b] = rgb(hex);
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
};
const shade = (hex: string, f: number) => {
  const [r, g, b] = rgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
};

type Pal = Record<string, string>;
/** ASCII pixel art → canvas ('.' = transparent). */
function sprite(rows: string[], pal: Pal): HTMLCanvasElement {
  const w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = rows.length;
  const g = c.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  });
  return c;
}
function flipX(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.scale(-1, 1);
  g.drawImage(src, -src.width, 0);
  return c;
}
/** Shifts the rows of a sprite sideways (trees leaning in the wind): `shift(y)` px per row. */
function lean(rows: string[], shift: (y: number) => number): string[] {
  return rows.map((r, y) => {
    const s = Math.max(-2, Math.min(2, shift(y)));
    return '.'.repeat(2 + s) + r + '.'.repeat(2 - s);
  });
}

// ------------------------------------------------------------------ art

const PAL: Pal = {
  t: '#6b3f22', T: '#4a2a16',
  g: '#2f8f3a', G: '#1d6a2c', h: '#5cc04a',
  f: '#7acc48', F: '#4f9e32', a: '#ff4057', y: '#ffd23f',
  r: '#9a98a8', R: '#6c6a7c', l: '#c6c4d2', s: '#f4f0ff',
  w: '#f0dcb0', W: '#c9a978', d: '#5a3420', n: '#ffd23f', c: '#7a4a3a',
  o: '#a0663a', O: '#6b3f22', D: '#5d76ae', e: '#93acdc', b: '#eef2fc',
  k: '#140c1c', z: '#e8e2f4', Z: '#9a92b0',
};
const PINE = ['...g...', '..ghg..', '..ggG..', '.ghggG.', '.gggGG.', 'ghgggGG', 'gggGGGG', '.GGGGG.'];
const FRUIT = ['..fff..', '.fafff.', 'fffffaF', 'ffaffFF', '.fFFaF.', '..FFF..'];
const MOUNTAIN = [
  '......l......',
  '.....lss.....',
  '....lssrR....',
  '...llrrrRR...',
  '..lrrrrrRRR..',
  '..rrrrrrRRR..',
  '.lrrRrrrRRRR.',
  '.rrrrrrRRRRR.',
  'rrrRrrrrRRRRR',
  'RRRRRRRRRRRRR',
];
const BOULDER = ['.lr.', 'lrrR', 'RRRR'];
const HUT = [
  '......c..',
  '....p.c..',
  '...pppP..',
  '..pppppP.',
  '.pppppppP',
  'pppppppPP',
  '.wwwwwwW.',
  '.wnwwdwW.',
  '.wwwwdwW.',
  '.WWWWdWW.',
];
const TOWER = ['r.r.r', 'rrrrr', 'rlllr', 'rlnlr', 'rlllr', 'rlllr', 'rlnlr', 'rlllr', 'rlllr', 'RRRRR'];
const BOAT = ['...P...', '..pP...', '.ppP...', 'ppppP..', '...O...', 'ooooooo', '.oOOOo.'];
const GULL = [['z.....z', '.z...z.', '..zZz..'], ['.......', 'zz.Z.zz', '..zZz..'], ['.......', '..zZz..', 'z.....z']];
const DOLPHIN_FLAT = ['......D....', '..DDDDDDD..', 'DDeeeeeeeDD', 'D..bbbbb...', 'D..........'];
const DOLPHIN_UP = ['.......DD', '......DeD', '.....Deb.', '....Deb..', '...Deb...', '..DeD....', '.DD......', 'DD.......', 'D........'];
const RES_ICON: Record<Res, string[]> = {
  holz: ['..OOOO.', '.OooooO', 'OotTtoO', 'OotTtoO', 'OooooOO', '.OOOOO.'],
  stein: ['..lll..', '.llrrR.', 'lrrrrRR', 'rrrRrRR', '.RRRRR.'],
  obst: ['...O...', '..OF...', '.aaaaa.', 'aasaaaR', 'aaaaaaR', '.aaaRR.', '..RRR..'],
  fisch: ['.......', '..eee.e', '.ebkeee', 'eeeeeee', '.eeeb.e', '..eee..'],
};

/** 3×5 pixel digits */
const DIGITS: Record<string, string[]> = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'],
};
const TOKENS = new Map<string, HTMLCanvasElement>();
/**
 * The token in the middle of a tile: a parchment plate with the resource icon and the number
 * (6 and 8 – the most likely – in red). `hot`: a yellow frame (this number was just rolled).
 */
function token(res: Res, n: number, hot: boolean): HTMLCanvasElement {
  const key = `${res}|${n}|${hot}`;
  let c = TOKENS.get(key);
  if (c) return c;
  const icon = sprites().icon[res];
  const digits = String(n).split('');
  const dw = digits.length * 4 - 1;
  const w = 1 + 1 + icon.width + 1 + dw + 1 + 1;
  const h = 9;
  c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = hot ? '#ffd23f' : '#3b2a1a';
  g.fillRect(1, 0, w - 2, h);
  g.fillRect(0, 1, w, h - 2);
  g.fillStyle = hot ? '#fff6c8' : '#f3e6c4';
  g.fillRect(1, 1, w - 2, h - 2);
  g.fillStyle = '#d9c597';
  g.fillRect(1, h - 2, w - 2, 1);
  g.drawImage(icon, 2, Math.floor((h - icon.height) / 2));
  g.fillStyle = n === 6 || n === 8 ? '#d0303a' : '#3b2a1a';
  digits.forEach((d, k) => DIGITS[d].forEach((row, y) => {
    for (let x = 0; x < 3; x++) if (row[x] === '#') g.fillRect(3 + icon.width + k * 4 + x, 2 + y, 1, 1);
  }));
  TOKENS.set(key, c);
  return c;
}
/** buildings stand this far above the tile centre (the token is in the middle) */
const LIFT = 4;

interface Sprites {
  pine: HTMLCanvasElement[];
  fruit: HTMLCanvasElement[];
  mountain: HTMLCanvasElement;
  boulder: HTMLCanvasElement;
  tower: HTMLCanvasElement;
  gull: HTMLCanvasElement[];
  dolphin: { up: HTMLCanvasElement; flat: HTMLCanvasElement; down: HTMLCanvasElement }[];
  icon: Record<Res, HTMLCanvasElement>;
  hut: Map<string, HTMLCanvasElement>;
  boat: Map<string, HTMLCanvasElement>;
}

let SPRITES: Sprites | null = null;
function sprites(): Sprites {
  if (SPRITES) return SPRITES;
  /** lean frames: -1 … 2 (top rows shifted most) */
  const frames = (rows: string[], trunk: number) => {
    const w = rows[0].length + 4;
    const mid = Math.floor(w / 2);
    const stem = '.'.repeat(mid) + 't' + '.'.repeat(w - mid - 1);
    return [-1, 0, 1, 2].map((l) => sprite([...lean(rows, (y) => Math.round(l * (1 - y / rows.length) * 1.2)), ...Array<string>(trunk).fill(stem)], PAL));
  };
  const dUp = sprite(DOLPHIN_UP, PAL);
  const dFlat = sprite(DOLPHIN_FLAT, PAL);
  const dDown = sprite([...DOLPHIN_UP].reverse(), PAL);
  SPRITES = {
    pine: frames(PINE, 2),
    fruit: frames(FRUIT, 2),
    mountain: sprite(MOUNTAIN, PAL),
    boulder: sprite(BOULDER, PAL),
    tower: sprite(TOWER, PAL),
    gull: GULL.map((r) => sprite(r, PAL)),
    dolphin: [
      { up: dUp, flat: dFlat, down: dDown },
      { up: flipX(dUp), flat: flipX(dFlat), down: flipX(dDown) },
    ],
    icon: Object.fromEntries(Object.entries(RES_ICON).map(([k, r]) => [k, sprite(r, PAL)])) as Record<Res, HTMLCanvasElement>,
    hut: new Map(),
    boat: new Map(),
  };
  return SPRITES;
}
const coloured = (cache: Map<string, HTMLCanvasElement>, rows: string[], color: string) => {
  let c = cache.get(color);
  if (!c) cache.set(color, (c = sprite(rows, { ...PAL, p: color, P: shade(color, 0.7) })));
  return c;
};

// ------------------------------------------------------------------ scene

const WATER = ['#16285e', '#1f3c8c', '#2a5cc0', '#3a86db', '#62b8ee', '#a8e2ff'].map((c) => pack(c));
const FISHW = ['#17406e', '#1f5a96', '#2a7fbf', '#3aa6d8', '#66cfe8', '#b0f0ff'].map((c) => pack(c));
const FOAM = pack('#e8fbff');
const SPARKLE = pack('#ffffff');

interface Obj { x: number; y: number; kind: 'pine' | 'fruit' | 'mountain' | 'boulder'; ph: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number }
interface Popup { x: number; y: number; res: Res; at: number }
interface Gull { x: number; y: number; vx: number; ph: number; h: number }
interface Dolphin { x: number; y: number; dir: 1 | -1; at: number; splashed: number }

export interface IslandOptions {
  width?: number;
  height?: number;
  /** water around the island (px) */
  margin?: number;
  onTap?: ((tile: number) => void) | null;
  /** pinch/wheel zoom and panning with buttons (phone) */
  zoom?: boolean;
}

export class Island {
  W: number;
  H: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  map: Tile[];
  colors: string[] = [];
  s = 10;
  ox = 0;
  oy = 0;
  centers: [number, number][] = [];
  hexAt: Int16Array;
  land: Uint8Array;
  wdist: Uint8Array;
  ldist: Uint8Array;
  foamPh: Float32Array;
  depth: Uint8Array = new Uint8Array(0);
  pixels: number[][] = [];
  border: number[][] = [];
  ground: ImageData;
  g32: Uint32Array;
  owners: HTMLCanvasElement;
  marks: HTMLCanvasElement;
  objs: Obj[] = [];
  deep: number[] = [];
  particles: Particle[] = [];
  popups: Popup[] = [];
  gulls: Gull[] = [];
  dolphins: Dolphin[] = [];
  spawnAt = new Map<number, number>();
  storm = -1;
  stormPos: [number, number] = [0, 0];
  weather: Weather | null = null;
  highlight = new Set<number>();
  selected: number | null = null;
  /** the rolled sum and when it was shown (tokens with that number flash) */
  rolled: number | null = null;
  rolledAt = -99;
  /** zoom (phone): the canvas is scaled and moved inside `wrap` */
  wrap: HTMLElement | null = null;
  zs = 1;
  zx = 0;
  zy = 0;
  pointers = new Map<number, { x: number; y: number }>();
  pinch: { d: number; s: number; mx: number; my: number; zx: number; zy: number } | null = null;
  dragged = false;
  flash = 0;
  t = 0;
  lastWater = -1;
  nextGull = 1;
  nextDolphin = 2.5;
  nextBolt = 4;
  raf = 0;
  last = 0;
  destroyed = false;
  onTap: ((tile: number) => void) | null;

  constructor(parent: HTMLElement, board: BoardState, { width = 384, height = 288, margin = 18, onTap = null, zoom = false }: IslandOptions = {}) {
    this.W = width;
    this.H = height;
    this.onTap = onTap;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'bs-island';
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.map = board.map.map((t) => ({ ...t }));
    const n = width * height;
    this.hexAt = new Int16Array(n);
    this.land = new Uint8Array(n);
    this.wdist = new Uint8Array(n);
    this.ldist = new Uint8Array(n);
    this.foamPh = new Float32Array(n);
    this.ground = this.ctx.createImageData(width, height);
    this.g32 = new Uint32Array(this.ground.data.buffer);
    this.owners = document.createElement('canvas');
    this.marks = document.createElement('canvas');
    for (const c of [this.owners, this.marks]) {
      c.width = width;
      c.height = height;
    }
    this.layout(margin);
    this.rasterize();
    this.paintLand();
    this.placeObjects();
    this.storm = board.storm;
    this.stormPos = [...this.centers[board.storm] ?? [width / 2, height / 2]] as [number, number];
    this.setBoard(board);
    if (zoom) this.setupZoom(parent);
    else parent.append(this.canvas);
    // with zoom the wrapper captures the pointer, so the click arrives there (not on the canvas)
    if (onTap) (this.wrap ?? this.canvas).addEventListener('click', this.tap);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- setup

  layout(margin: number) {
    const cs = this.map.map((t) => [SQ3 * (t.q + t.r / 2), 1.5 * t.r] as [number, number]);
    const xs = cs.map((c) => c[0]);
    const ys = cs.map((c) => c[1]);
    const minX = Math.min(...xs) - SQ3 / 2;
    const maxX = Math.max(...xs) + SQ3 / 2;
    const minY = Math.min(...ys) - 1;
    const maxY = Math.max(...ys) + 1;
    this.s = Math.min((this.W - 2 * margin) / (maxX - minX), (this.H - 2 * margin) / (maxY - minY));
    this.ox = this.W / 2 - (this.s * (minX + maxX)) / 2;
    this.oy = this.H / 2 - (this.s * (minY + maxY)) / 2;
    this.centers = cs.map(([x, y]) => [Math.round(this.ox + x * this.s), Math.round(this.oy + y * this.s)]);
  }

  /** pixel → tile (with a little noise, so the coast looks natural), distance fields */
  rasterize() {
    const { W, H, s } = this;
    const idx = new Map(this.map.map((t, i) => [`${t.q},${t.r}`, i]));
    this.pixels = this.map.map(() => []);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const jx = (noise(x * 0.12, y * 0.12, 1) - 0.5) * 0.3;
        const jy = (noise(x * 0.12, y * 0.12, 2) - 0.5) * 0.3;
        const px = (x + 0.5 - this.ox) / s + jx;
        const py = (y + 0.5 - this.oy) / s + jy;
        let q = (SQ3 / 3) * px - py / 3;
        let r = (2 / 3) * py;
        // cube rounding
        let cx = Math.round(q);
        let cz = Math.round(r);
        const cy = Math.round(-q - r);
        const dx = Math.abs(cx - q);
        const dy = Math.abs(cy + q + r);
        const dz = Math.abs(cz - r);
        if (dx > dy && dx > dz) cx = -cy - cz;
        else if (dy <= dz) cz = -cx - cy;
        q = cx;
        r = cz;
        const t = idx.get(`${q},${r}`);
        this.hexAt[i] = t ?? -1;
        if (t !== undefined) {
          this.pixels[t].push(i);
          if (isLand(this.map[t].t)) this.land[i] = 1;
        }
      }
    }
    // tile borders (pixels next to another tile)
    this.border = this.map.map(() => []);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const t = this.hexAt[i];
        if (t < 0) continue;
        const diff = (j: number) => this.hexAt[j] !== t;
        if ((x > 0 && diff(i - 1)) || (x < W - 1 && diff(i + 1)) || (y > 0 && diff(i - W)) || (y < H - 1 && diff(i + W))) this.border[t].push(i);
      }
    }
    // distance to the coast, from both sides (BFS)
    const bfs = (out: Uint8Array, from: (i: number) => boolean, inside: (i: number) => boolean) => {
      const q = new Int32Array(W * H);
      let head = 0;
      let tail = 0;
      out.fill(255);
      for (let i = 0; i < W * H; i++) if (from(i)) { out[i] = 0; q[tail++] = i; }
      while (head < tail) {
        const i = q[head++];
        const x = i % W;
        const d = out[i] + 1;
        if (d > 254) continue;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j < 0 || j >= W * H || out[j] <= d || !inside(j)) continue;
          out[j] = d;
          q[tail++] = j;
        }
      }
    };
    bfs(this.wdist, (i) => this.land[i] === 1, (i) => this.land[i] === 0);
    bfs(this.ldist, (i) => this.land[i] === 0, (i) => this.land[i] === 1);
    this.depth = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const x = i % W;
      const y = Math.floor(i / W);
      this.foamPh[i] = noise(x * 0.07, y * 0.07, 3) * 9;
      // depth level 0 (deep) … 4 (shallow): distance to the coast, made wobbly with noise
      const d = this.wdist[i] + (noise(x * 0.09, y * 0.09, 12) - 0.5) * 9 + (hash(x, y, 13) - 0.5) * 1.5;
      this.depth[i] = d < 5 ? 4 : d < 10 ? 3 : d < 17 ? 2 : d < 27 ? 1 : 0;
      if (this.land[i] === 0 && this.wdist[i] >= 9 && this.hexAt[i] < 0) this.deep.push(i);
    }
  }

  /** The land (static): sand at the coast, grass, forest floor, rock, flowers, tile seams. */
  paintLand() {
    const { W, H } = this;
    const C = {
      sand: ['#f6dd94', '#e9c877', '#d4ad5c'].map((c) => pack(c)),
      wald: ['#3c9a3e', '#2f8436', '#246c2d'].map((c) => pack(c)),
      wiese: ['#9ad65a', '#86c84c', '#70b23e'].map((c) => pack(c)),
      fels: ['#a8a090', '#938b7c', '#7c7568'].map((c) => pack(c)),
      flower: ['#ffffff', '#ffd23f', '#ff8ac2'].map((c) => pack(c)),
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!this.land[i]) continue;
        const tile = this.map[this.hexAt[i]];
        const n = noise(x * 0.25, y * 0.25, 4) * 0.7 + hash(x, y, 5) * 0.3;
        const k = n < 0.38 ? 0 : n < 0.66 ? 1 : 2;
        const ld = this.ldist[i];
        let col: number;
        if (ld <= 2 || (ld === 3 && hash(x, y, 6) < 0.5)) col = C.sand[ld === 1 && hash(x, y, 7) < 0.3 ? 2 : k === 2 ? 1 : 0];
        else {
          const set = tile.t === 'wald' ? C.wald : tile.t === 'wiese' ? C.wiese : C.fels;
          col = set[k];
          if (tile.t === 'wiese' && hash(x, y, 8) < 0.025) col = C.flower[Math.floor(hash(x, y, 9) * 3)];
          if (tile.t === 'fels' && hash(x, y, 10) < 0.04) col = pack('#c6c0b0');
        }
        // a slightly darker seam between land tiles
        const right = x < W - 1 ? this.hexAt[i + 1] : -1;
        const down = y < H - 1 ? this.hexAt[i + W] : -1;
        if ((right >= 0 && right !== this.hexAt[i] && this.land[i + 1]) || (down >= 0 && down !== this.hexAt[i] && this.land[i + W])) {
          const r = col & 255;
          const g = (col >> 8) & 255;
          const b = (col >> 16) & 255;
          col = ((255 << 24) | (Math.round(b * 0.85) << 16) | (Math.round(g * 0.85) << 8) | Math.round(r * 0.85)) >>> 0;
        }
        this.g32[i] = col;
      }
    }
  }

  /** Trees, mountains and boulders, a clearing in the middle of every tile for the buildings. */
  placeObjects() {
    const { W, s } = this;
    this.map.forEach((t, ti) => {
      if (!isLand(t.t)) return;
      const rnd = seeded(ti * 7919 + 17);
      const [cx, cy] = this.centers[ti];
      const mine: Obj[] = [];
      const ok = (x: number, y: number, clear: number, gap: number) => {
        const i = y * W + x;
        if (this.hexAt[i] !== ti || this.ldist[i] < 4) return false;
        if (Math.hypot(x - cx, (y - cy) * 1.2) < clear) return false;
        return mine.every((o) => Math.hypot(o.x - x, o.y - y) >= gap);
      };
      const scatter = (kind: Obj['kind'], n: number, clear: number, gap: number) => {
        for (let a = 0; a < 60 && n > 0; a++) {
          const p = this.pixels[ti][Math.floor(rnd() * this.pixels[ti].length)];
          const x = p % W;
          const y = Math.floor(p / W);
          if (!ok(x, y, clear, gap)) continue;
          mine.push({ x, y, kind, ph: rnd() * 6.28 });
          n--;
        }
      };
      if (t.t === 'fels') {
        mine.push({ x: Math.round(cx - s * 0.3), y: Math.round(cy - s * 0.15), kind: 'mountain', ph: 0 });
        scatter('boulder', 2, s * 0.45, 5);
      } else if (t.t === 'wald') scatter('pine', Math.max(3, Math.round((s * s) / 30)), s * 0.42, 5);
      else scatter('fruit', Math.max(2, Math.round((s * s) / 55)), s * 0.42, 6);
      this.objs.push(...mine);
    });
  }

  // --------------------------------------------------------------- state

  setBoard(b: BoardState) {
    const changed = b.map.some((t, i) => t.o !== this.map[i]?.o || t.l !== this.map[i]?.l);
    this.map = b.map.map((t) => ({ ...t }));
    this.colors = b.seats.map((s) => s.color);
    this.weather = b.weather;
    this.storm = b.storm;
    if (changed || !this.ownersDrawn) this.drawOwners();
  }

  ownersDrawn = false;
  drawOwners() {
    this.ownersDrawn = true;
    const g = this.owners.getContext('2d')!;
    g.clearRect(0, 0, this.W, this.H);
    const { W } = this;
    this.map.forEach((t, ti) => {
      if (t.o === null) {
        // free fishing grounds: a faint dotted outline
        if (!isLand(t.t)) {
          g.fillStyle = 'rgba(200,240,255,0.35)';
          for (const i of this.border[ti]) if (((i % W) + Math.floor(i / W)) % 3 === 0) g.fillRect(i % W, Math.floor(i / W), 1, 1);
        }
        return;
      }
      g.fillStyle = this.colors[t.o] || '#fff';
      for (const i of this.border[ti]) g.fillRect(i % W, Math.floor(i / W), 1, 1);
    });
  }

  setHighlight(tiles: Iterable<number>, selected: number | null = null) {
    this.highlight = new Set(tiles);
    this.selected = selected;
    const g = this.marks.getContext('2d')!;
    const { W } = this;
    g.clearRect(0, 0, this.W, this.H);
    for (const ti of this.highlight) {
      g.fillStyle = 'rgba(255,255,255,0.22)';
      for (const i of this.pixels[ti] || []) g.fillRect(i % W, Math.floor(i / W), 1, 1);
      g.fillStyle = '#ffffff';
      for (const i of this.border[ti] || []) g.fillRect(i % W, Math.floor(i / W), 1, 1);
    }
  }

  /** A building appears (before the new board arrives). */
  built(tile: number, seat: number, level: 1 | 2) {
    const t = this.map[tile];
    if (!t) return;
    t.o = seat;
    t.l = level;
    this.spawnAt.set(tile, this.t);
    this.drawOwners();
    const [x, y] = this.centers[tile];
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      this.particles.push({ x, y: y + 2, vx: Math.cos(a) * 14, vy: Math.sin(a) * 6 - 4, life: 0, max: 0.7, color: isLand(t.t) ? '#e9d7a8' : '#e8fbff', size: 2, g: 10 });
    }
    for (let k = 0; k < 8; k++) {
      this.particles.push({ x: x + (Math.random() - 0.5) * 10, y: y - 10, vx: (Math.random() - 0.5) * 10, vy: -20 - Math.random() * 15, life: 0, max: 0.9, color: this.colors[seat] || '#fff', size: 1, g: 30 });
    }
  }

  /** The dice fell: tokens with the sum flash, the yields rise from the tiles once the dice settled (`delay` s). */
  harvest(dice: [number, number], gains: { tile: number; res: Res; n: number }[], delay = 1.3) {
    this.rolled = dice[0] + dice[1];
    this.rolledAt = this.t + delay;
    gains.forEach((g, k) => {
      const [x, y] = this.centers[g.tile] || [0, 0];
      for (let n = 0; n < Math.min(g.n, 3); n++) this.popups.push({ x: x + n * 4 - (Math.min(g.n, 3) - 1) * 2, y: y - LIFT - 4, res: g.res, at: this.t + delay + k * 0.04 + n * 0.18 });
    });
  }

  lightning() {
    this.flash = 0.25;
  }

  tap = (e: MouseEvent) => {
    if (this.dragged) return;
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * this.W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * this.H);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    let t = this.hexAt[y * this.W + x];
    if (t < 0) {
      // forgiving: the nearest tile centre within a tile size
      let best = -1;
      let bd = this.s;
      this.centers.forEach(([cx, cy], i) => {
        const d = Math.hypot(cx - x, cy - y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      t = best;
    }
    if (t >= 0) this.onTap?.(t);
  };

  // ----------------------------------------------------------------- zoom

  /** Wraps the canvas: pinch (two fingers) or wheel zooms, one finger pans while zoomed in. */
  setupZoom(parent: HTMLElement) {
    const wrap = document.createElement('div');
    wrap.className = 'bs-zoomwrap';
    this.wrap = wrap;
    this.canvas.style.transformOrigin = '0 0';
    const btn = (label: string, title: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = 'bs-zbtn';
      b.textContent = label;
      b.title = title;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      return b;
    };
    const ctl = document.createElement('div');
    ctl.className = 'bs-zctl';
    const mid = () => {
      const r = wrap.getBoundingClientRect();
      return [r.width / 2, r.height / 2] as const;
    };
    ctl.append(
      btn('+', 'Zoom in', () => this.zoomAt(this.zs * 1.6, ...mid())),
      btn('−', 'Zoom out', () => this.zoomAt(this.zs / 1.6, ...mid())),
      btn('⟲', 'Reset', () => this.zoomAt(1, 0, 0)),
    );
    wrap.append(this.canvas, ctl);
    parent.append(wrap);

    const local = (e: PointerEvent | WheelEvent) => {
      const r = wrap.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    wrap.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.bs-zctl')) return;
      if (this.pointers.size === 0) this.dragged = false;
      this.pointers.set(e.pointerId, local(e));
      wrap.setPointerCapture?.(e.pointerId);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: this.zs, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zx: this.zx, zy: this.zy };
      }
    });
    wrap.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const s = this.clampScale(this.pinch.s * (d / this.pinch.d));
        // keep the point under the fingers' first midpoint under their current midpoint
        const k = s / this.pinch.s;
        this.zs = s;
        this.zx = mx - (this.pinch.mx - this.pinch.zx) * k;
        this.zy = my - (this.pinch.my - this.pinch.zy) * k;
        this.dragged = true;
        this.applyZoom();
      } else if (this.pointers.size === 1 && this.zs > 1) {
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        if (Math.abs(dx) + Math.abs(dy) > 0) {
          this.zx += dx;
          this.zy += dy;
          this.applyZoom();
        }
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
    // a drag of more than a few pixels is not a tap
    let downAt: { x: number; y: number } | null = null;
    wrap.addEventListener('pointerdown', (e) => { downAt = local(e); }, true);
    wrap.addEventListener('pointermove', (e) => {
      if (!downAt || !this.pointers.has(e.pointerId)) return;
      const p = local(e);
      if (Math.hypot(p.x - downAt.x, p.y - downAt.y) > 8) this.dragged = true;
    });
    wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e);
      this.zoomAt(this.zs * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
    }, { passive: false });
  }

  clampScale = (s: number) => Math.max(1, Math.min(4, s));

  /** Zooms to scale `s` keeping the point (x, y) of the wrapper where it is. */
  zoomAt(s: number, x: number, y: number) {
    s = this.clampScale(s);
    const k = s / this.zs;
    this.zx = x - (x - this.zx) * k;
    this.zy = y - (y - this.zy) * k;
    this.zs = s;
    this.applyZoom();
  }

  applyZoom() {
    if (!this.wrap) return;
    const w = this.wrap.clientWidth;
    const h = this.wrap.clientHeight;
    // never show anything outside the map
    this.zx = Math.min(0, Math.max(w - w * this.zs, this.zx));
    this.zy = Math.min(0, Math.max(h - h * this.zs, this.zy));
    this.canvas.style.transform = this.zs === 1 ? '' : `translate(${this.zx}px, ${this.zy}px) scale(${this.zs})`;
    this.wrap.classList.toggle('zoomed', this.zs > 1);
  }

  // ---------------------------------------------------------------- frame

  frame = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  /** wind strength: gusts roll across the island from the left */
  gust(x: number): number {
    const strong = this.weather === 'wind' ? 1.6 : this.weather === 'regen' ? 1.2 : 1;
    return (Math.sin(this.t * 1.5 - x * 0.04) * 0.6 + Math.sin(this.t * 0.37 + x * 0.01) * 0.4) * strong;
  }

  step(dt: number) {
    const { W, H } = this;
    // storm drifts to its tile
    const target = this.centers[this.storm];
    if (target) {
      this.stormPos[0] += (target[0] - this.stormPos[0]) * Math.min(1, dt * 1.2);
      this.stormPos[1] += (target[1] - this.stormPos[1]) * Math.min(1, dt * 1.2);
    }
    // gulls
    if ((this.nextGull -= dt) <= 0) {
      this.nextGull = 3 + Math.random() * 6;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const n = 1 + Math.floor(Math.random() * 3);
      const y0 = 20 + Math.random() * (H - 60);
      for (let k = 0; k < n; k++) {
        this.gulls.push({ x: dir > 0 ? -10 - k * 9 : W + 10 + k * 9, y: y0 + k * 6 * (k % 2 ? 1 : -1), vx: dir * (22 + Math.random() * 8), ph: Math.random() * 6, h: 10 + Math.random() * 8 });
      }
    }
    for (const g of this.gulls) g.x += g.vx * dt;
    this.gulls = this.gulls.filter((g) => g.x > -30 && g.x < W + 30);
    // dolphins
    if ((this.nextDolphin -= dt) <= 0 && this.deep.length) {
      this.nextDolphin = 4 + Math.random() * 6;
      for (let a = 0; a < 20; a++) {
        const i = this.deep[Math.floor(Math.random() * this.deep.length)];
        const x = i % W;
        const y = Math.floor(i / W);
        const dir = Math.random() < 0.5 ? 1 : -1;
        const x2 = x + dir * 26;
        if (x2 < 6 || x2 > W - 6 || y < 16) continue;
        const j = y * W + x2;
        if (this.land[j] || this.wdist[j] < 6) continue;
        this.dolphins.push({ x, y, dir, at: this.t, splashed: 0 });
        // sometimes a second one right behind
        if (Math.random() < 0.4) this.dolphins.push({ x: x - dir * 9, y: y + 3, dir, at: this.t + 0.35, splashed: 0 });
        break;
      }
    }
    this.dolphins = this.dolphins.filter((d) => this.t - d.at < 1.8);
    for (const d of this.dolphins) {
      const u = (this.t - d.at) / 1.3;
      if (u >= 0 && d.splashed === 0) {
        d.splashed = 1;
        this.splash(d.x, d.y);
      }
      if (u >= 1 && d.splashed === 1) {
        d.splashed = 2;
        this.splash(d.x + d.dir * 26, d.y);
      }
    }
    // chimney smoke
    this.map.forEach((t, ti) => {
      if (t.o === null || !isLand(t.t) || ti === this.storm) return;
      if (hash(ti, Math.floor(this.t * 1.3), 11) > (t.l === 2 ? 0.05 : 0.025)) return;
      const [x, y] = this.centers[ti];
      const ch = t.l === 2 ? [x - 2, y - LIFT - 13] : [x + 2, y - LIFT - 11];
      if (this.particles.length < 400) this.particles.push({ x: ch[0], y: ch[1], vx: 4 + this.gust(x) * 4, vy: -6, life: 0, max: 2.2, color: '#d8d4e4', size: 1, g: -1 });
    });
    // rain / snow
    const w = this.weather;
    if (w === 'regen' || w === 'frost') {
      const n = w === 'regen' ? 3 : 1;
      for (let k = 0; k < n; k++) {
        this.particles.push(w === 'regen'
          ? { x: Math.random() * (W + 40) - 20, y: -4, vx: 18, vy: 120, life: 0, max: H / 120 + 0.2, color: 'rgba(170,200,255,0.55)', size: 1, g: 0 }
          : { x: Math.random() * W, y: -4, vx: 6, vy: 18, life: 0, max: H / 18, color: '#ffffff', size: 1, g: 0 });
      }
    }
    // rain under the storm
    if (target) {
      for (let k = 0; k < 2; k++) {
        this.particles.push({ x: this.stormPos[0] + (Math.random() - 0.5) * 22, y: this.stormPos[1] - 14, vx: 10, vy: 70, life: 0, max: 0.3, color: 'rgba(150,180,240,0.7)', size: 1, g: 0 });
      }
      if ((this.nextBolt -= dt) <= 0) {
        this.nextBolt = 3 + Math.random() * 7;
        this.lightning();
      }
    }
    for (const p of this.particles) {
      p.life += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    this.popups = this.popups.filter((p) => this.t - p.at < 1.6);
    if (this.flash > 0) this.flash -= dt;
  }

  splash(x: number, y: number) {
    for (let k = 0; k < 9; k++) {
      this.particles.push({ x: x + (Math.random() - 0.5) * 4, y, vx: (Math.random() - 0.5) * 22, vy: -18 - Math.random() * 16, life: 0, max: 0.7, color: k % 3 ? '#e8fbff' : '#a8e2ff', size: 1, g: 70 });
    }
  }

  /**
   * The sea: depth bands (wobbly, from the distance to the coast plus noise), short wavy crests
   * drifting along, surf rolling onto the beach, now and then a sparkle.
   */
  water() {
    const { W, H, t } = this;
    // per row: how far the crests are bent sideways (makes them wavy instead of straight)
    const bend = new Float32Array(H);
    for (let y = 0; y < H; y++) bend[y] = 1.8 * Math.sin(y * 0.09 + t * 0.5) + t * 1.3;
    const frame = Math.floor(t * 4);
    const g32 = this.g32;
    const depth = this.depth;
    for (let y = 0; y < H; y++) {
      const by = bend[y];
      const band = y * 0.55 - t * 0.7;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (this.land[i]) continue;
        const d = this.wdist[i];
        if (d <= 3) {
          const f = Math.sin(t * 2.2 - d * 1.5 + this.foamPh[i]);
          if ((d === 1 && f > 0.1) || (d === 2 && f > 0.6) || (d === 3 && f > 0.9)) {
            g32[i] = FOAM;
            continue;
          }
        }
        let lv = depth[i];
        // crests: short bright dashes where two waves meet
        const c = Math.sin(x * 0.21 + by) * Math.sin(band + x * 0.04);
        if (c > 0.86) lv++;
        if (lv <= 2 && hash(x, y, frame) < 0.0007) {
          g32[i] = SPARKLE;
          continue;
        }
        g32[i] = (this.hexAt[i] >= 0 ? FISHW : WATER)[Math.min(5, lv)];
      }
    }
  }

  draw() {
    const { ctx, t, W } = this;
    const sp = sprites();
    const wf = Math.floor(t * WATER_FPS);
    if (wf !== this.lastWater) {
      this.lastWater = wf;
      this.water();
    }
    ctx.putImageData(this.ground, 0, 0);
    ctx.drawImage(this.owners, 0, 0);

    // fish in the fishing grounds
    ctx.fillStyle = 'rgba(10,30,70,0.55)';
    this.map.forEach((tile, ti) => {
      if (isLand(tile.t)) return;
      const [cx, cy] = this.centers[ti];
      for (let k = 0; k < 2; k++) {
        const a = t * (0.6 + k * 0.25) + ti * 1.7 + k * 3;
        const fx = Math.round(cx + Math.cos(a) * this.s * 0.35);
        const fy = Math.round(cy + Math.sin(a) * this.s * 0.25);
        const dir = -Math.sin(a) > 0 ? 1 : -1;
        ctx.fillRect(fx - 1, fy, 3, 1);
        ctx.fillRect(fx - 2 * dir, fy - 1 + (Math.floor(t * 4 + k) % 2), 1, 1);
      }
    });

    // highlight (phone: where you can build), blinking
    if (this.highlight.size) {
      ctx.globalAlpha = 0.55 + Math.sin(t * 5) * 0.35;
      ctx.drawImage(this.marks, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (this.selected !== null && this.border[this.selected]) {
      ctx.fillStyle = Math.floor(t * 6) % 2 ? '#ffd23f' : '#ffffff';
      for (const i of this.border[this.selected]) ctx.fillRect(i % W, Math.floor(i / W), 1, 1);
    }

    // storm shadow
    const [sx, sy] = this.stormPos;
    ctx.fillStyle = 'rgba(10,10,40,0.28)';
    ctx.beginPath();
    ctx.ellipse(Math.round(sx), Math.round(sy + 2), this.s * 0.8, this.s * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // gull shadows
    ctx.fillStyle = 'rgba(10,20,50,0.25)';
    for (const g of this.gulls) ctx.fillRect(Math.round(g.x - 2), Math.round(g.y + g.h), 5, 1);

    // dolphins (below the objects: they are in the open sea)
    for (const d of this.dolphins) {
      const u = (t - d.at) / 1.3;
      if (u < 0 || u > 1) continue;
      const x = d.x + d.dir * u * 26;
      const y = d.y - Math.sin(u * Math.PI) * 13;
      const set = sp.dolphin[d.dir > 0 ? 0 : 1];
      const img = u < 0.35 ? set.up : u < 0.65 ? set.flat : set.down;
      ctx.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
    }

    // objects and buildings, back to front
    type Draw = { y: number; fn: () => void };
    const list: Draw[] = [];
    for (const o of this.objs) {
      if (o.kind === 'mountain') list.push({ y: o.y, fn: () => ctx.drawImage(sp.mountain, o.x - 6, o.y - 9) });
      else if (o.kind === 'boulder') list.push({ y: o.y, fn: () => ctx.drawImage(sp.boulder, o.x - 2, o.y - 2) });
      else {
        const frames = o.kind === 'pine' ? sp.pine : sp.fruit;
        const g = this.gust(o.x) + Math.sin(t * 2.3 + o.ph) * 0.25;
        const f = g > 0.85 ? 3 : g > 0.35 ? 2 : g < -0.75 ? 0 : 1;
        const img = frames[f];
        list.push({ y: o.y, fn: () => ctx.drawImage(img, o.x - Math.floor(img.width / 2), o.y - img.height + 1) });
      }
    }
    this.map.forEach((tile, ti) => {
      if (tile.o === null || tile.l === 0) return;
      const [x, y] = this.centers[ti];
      const color = this.colors[tile.o] || '#fff';
      const since = this.spawnAt.has(ti) ? t - this.spawnAt.get(ti)! : 9;
      const drop = since < 0.5 ? Math.round(-14 * (1 - since / 0.5) ** 2) : since < 0.7 ? -Math.round(Math.sin(((since - 0.5) / 0.2) * Math.PI) * 2) : 0;
      if (!isLand(tile.t)) {
        list.push({ y, fn: () => this.drawJetty(ti, color, drop) });
        return;
      }
      list.push({ y, fn: () => this.drawHouse(x, y - LIFT + drop, color, tile.l === 2, ti) });
      // a villager walking around the house
      const walk = Math.sin(t * 0.5 + ti * 2.1);
      const vx = Math.round(x + walk * this.s * 0.5);
      const vy = Math.round(y - LIFT + 2 + Math.cos(t * 0.5 + ti * 2.1));
      list.push({ y: vy, fn: () => this.drawVillager(vx, vy, color, Math.cos(t * 0.5 + ti * 2.1) > 0 ? 1 : -1) });
    });
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.fn();

    // the tokens: resource and number in the middle of every tile; the rolled number flashes
    const hotNow = this.rolled !== null && t >= this.rolledAt && t - this.rolledAt < 4.5 && Math.floor((t - this.rolledAt) * 4) % 2 === 0;
    this.map.forEach((tile, ti) => {
      if (!tile.n) return;
      const img = token(YIELD[tile.t], tile.n, hotNow && tile.n === this.rolled);
      const [x, y] = this.centers[ti];
      ctx.drawImage(img, x - Math.floor(img.width / 2), y - 1);
    });

    // harvest icons rising from the tiles
    for (const p of this.popups) {
      const u = t - p.at;
      if (u < 0) continue;
      const img = sp.icon[p.res];
      const y = p.y - Math.min(1, u / 0.5) * 10 - (u > 1 ? (u - 1) * 10 : 0);
      ctx.globalAlpha = u > 1.1 ? Math.max(0, 1 - (u - 1.1) / 0.5) : 1;
      ctx.drawImage(img, Math.round(p.x - img.width / 2), Math.round(y - img.height));
      ctx.globalAlpha = 1;
    }

    // particles
    for (const p of this.particles) {
      ctx.globalAlpha = p.g === -1 ? Math.max(0, 0.8 - p.life / p.max) : 1;
      ctx.fillStyle = p.color;
      const sz = p.g === -1 ? (p.life > p.max * 0.4 ? 2 : 1) : p.size;
      if (p.vy > 60) ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 3);
      else ctx.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
    }
    ctx.globalAlpha = 1;

    this.drawStorm(sx, sy);

    // gulls
    for (const g of this.gulls) {
      const f = Math.floor(t * 6 + g.ph) % 4;
      const img = sp.gull[f === 3 ? 1 : f];
      ctx.drawImage(img, Math.round(g.x - 3), Math.round(g.y + Math.sin(t * 2 + g.ph) * 2));
    }

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,240,${Math.min(0.35, this.flash * 1.4)})`;
      ctx.fillRect(0, 0, this.W, this.H);
    }
  }

  drawHouse(x: number, y: number, color: string, town: boolean, ti: number) {
    const { ctx, t } = this;
    const sp = sprites();
    const hut = coloured(sp.hut, HUT, color);
    if (!town) {
      ctx.drawImage(hut, x - 4, y - 9);
      return;
    }
    // town: a tower with a waving flag behind two houses
    const tx = x + 2;
    const ty = y - 16;
    ctx.drawImage(sp.tower, tx, ty);
    ctx.fillStyle = '#6b3f22';
    ctx.fillRect(tx + 2, ty - 6, 1, 6);
    ctx.fillStyle = color;
    for (let c = 0; c < 4; c++) {
      const off = Math.round(Math.sin(t * 7 - c * 1.3 + ti) * 0.8);
      ctx.fillRect(tx + 3 + c, ty - 6 + off, 1, 2);
    }
    ctx.drawImage(hut, x - 8, y - 9);
    ctx.drawImage(hut, x - 1, y - 7);
  }

  drawVillager(x: number, y: number, color: string, dir: number) {
    const { ctx, t } = this;
    const step = Math.floor(t * 6) % 2;
    ctx.fillStyle = '#ffc7a0';
    ctx.fillRect(x, y - 4, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(x, y - 3, 1, 2);
    // legs: together, then a step in the walking direction
    ctx.fillStyle = '#3e2d72';
    ctx.fillRect(x, y - 1, 1, 1);
    if (step) ctx.fillRect(x + dir, y - 1, 1, 1);
  }

  /** planks from the shore of the owner's land, a boat bobbing next to it */
  drawJetty(ti: number, color: string, drop: number) {
    const { ctx, t, s } = this;
    const [x, cy] = this.centers[ti];
    const y = cy - LIFT;
    const tile = this.map[ti];
    // the nearest tile of the owner on land
    let from: [number, number] | null = null;
    let bd = Infinity;
    this.map.forEach((o, j) => {
      if (o.o !== tile.o || !isLand(o.t)) return;
      const [ax, ay] = this.centers[j];
      const d = Math.hypot(ax - x, ay - y);
      if (d < bd && d < s * 2.2) {
        bd = d;
        from = [ax, ay];
      }
    });
    if (from) {
      const [ax, ay] = from as [number, number];
      const sx = (ax + x) / 2;
      const sy = (ay + y) / 2;
      const n = Math.ceil(Math.hypot(x - sx, y - sy));
      for (let k = 0; k <= n; k++) {
        const px = Math.round(sx + ((x - sx) * k) / n);
        const py = Math.round(sy + ((y - sy) * k) / n);
        ctx.fillStyle = k % 3 === 0 ? '#6b3f22' : '#a0663a';
        ctx.fillRect(px - 1, py - 1, 3, 2);
        if (k % 4 === 0) {
          ctx.fillStyle = '#4a2a16';
          ctx.fillRect(px, py + 1, 1, 1);
        }
      }
    }
    const boat = coloured(sprites().boat, BOAT, color);
    const bx = Math.round(x + 3 + Math.cos(t * 0.4 + ti) * 2);
    const by = Math.round(y - 1 + Math.sin(t * 2 + ti) * 0.8) + drop;
    ctx.drawImage(boat, bx - 3, by - 5);
    ctx.fillStyle = 'rgba(232,251,255,0.7)';
    if (Math.floor(t * 3 + ti) % 2) ctx.fillRect(bx - 3, by + 2, 1, 1);
    else ctx.fillRect(bx + 4, by + 2, 1, 1);
  }

  drawStorm(sx: number, sy: number) {
    const { ctx, t } = this;
    const x = Math.round(sx + Math.sin(t * 0.8) * 1.5);
    const y = Math.round(sy - this.s * 0.9);
    const puffs: [number, number, number, string][] = [
      [-8, 2, 6, '#4a4660'], [8, 2, 6, '#4a4660'], [0, 3, 7, '#3e3a52'],
      [-4, -2, 6, '#6a6684'], [4, -3, 7, '#6a6684'], [0, -5, 5, '#86829e'],
    ];
    for (const [dx, dy, r, c] of puffs) {
      ctx.fillStyle = c;
      for (let yy = -r; yy <= r; yy++) {
        const w = Math.round(Math.sqrt(r * r - yy * yy));
        ctx.fillRect(x + dx - w, y + dy + yy, w * 2 + 1, 1);
      }
    }
    // lightning
    if (this.flash > 0.08) {
      ctx.fillStyle = '#ffe866';
      let lx = x;
      for (let k = 0; k < 6; k++) {
        ctx.fillRect(lx, y + 9 + k * 2, 1, 2);
        lx += k % 2 ? 1 : -1;
      }
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    (this.wrap ?? this.canvas).removeEventListener('click', this.tap);
    this.canvas.remove();
    this.wrap?.remove();
  }
}

/** The terrain the weather favours, for labels. */
export const boosted = (w: Weather | null) => (w ? WEATHER_BOOST[w] : null);
