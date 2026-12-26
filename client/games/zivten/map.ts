/**
 * The quarter of Zivtenalarm as pixel art, painted once into a canvas of T pixels per tile – used by
 * the phones (scene.ts) and the TV (host.tsx).
 */
import {
  ARTS,
  DOORS,
  FREE,
  GRID,
  GULLIES,
  H,
  KIOSK,
  PROPS,
  ROOM_IDS,
  ROOMS,
  STATIONS,
  STREET_NAMES,
  TAG_COLORS,
  W,
  WALL,
  WALLS,
  tileAt,
  type PropKind,
  type Rect,
  type PlaceId,
  type RoomId,
  type Wall,
} from '/shared/games/zivten.js';
import { EMOJI_FONT } from '/js/common/emoji-font.js';

/** pixels per tile */
export const T = 16;

/** floor (two shades) and neon colour of each room */
export const THEME: Record<RoomId, [string, string, string]> = {
  wache: ['#3a4a66', '#34435d', '#5aa0ff'],
  main: ['#4c6a48', '#456142', '#6fd0ff'],
  hbf: ['#4a4f63', '#434859', '#9fd0ff'],
  club: ['#3b1748', '#33123f', '#ffe14d'],
  hotel: ['#5a1f33', '#511b2d', '#ff4f9a'],
  gym: ['#39424a', '#323a41', '#ff9a3c'],
  schrauber: ['#4b4238', '#433b32', '#ffb04a'],
  wasch: ['#3a6672', '#345c67', '#7df0ff'],
  casino: ['#1f5a3a', '#1b5034', '#6fdc4a'],
  apotheke: ['#b9c4c9', '#aab6bc', '#7dff9a'],
  doener: ['#7a4a2c', '#6e4227', '#ff5a3a'],
  kiosk: ['#6d6478', '#645b6f', '#ffd23f'],
  pfand: ['#4f3f63', '#473858', '#c79bff'],
  tattoo: ['#2e2e38', '#282831', '#ff4057'],
  hof: ['#4a5240', '#424a39', '#a0e060'],
  parkhaus: ['#55565c', '#4d4e54', '#ffe9a0'],
};

/** the neon colour of a place (streets: grey) */
const neonOf = (p: PlaceId) => (p in THEME ? THEME[p as RoomId][2] : '#a99cd6');

type G = CanvasRenderingContext2D;
/** a rectangle in tiles, with an offset and a size in pixels */
const box = (g: G, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
/** a small seeded noise (0 … 1) per tile */
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const PAINT: Record<PropKind, (g: G, x: number, y: number, w: number, h: number) => void> = {
  train(g, x, y, w, h) {
    box(g, '#1c1c24', x, y, w, h);
    box(g, '#e8e8ee', x + 2, y + 2, w - 4, h - 4);
    box(g, '#e0182f', x + w - 9, y + 2, 4, h - 4);
    for (let i = 8; i < h - 10; i += 14) box(g, '#26304a', x + 5, y + i, w - 17, 8);
  },
  bench(g, x, y, w) {
    box(g, '#2a1a10', x, y + 5, w, 8);
    box(g, '#a0663a', x + 1, y + 5, w - 2, 3);
    box(g, '#8a5630', x + 1, y + 9, w - 2, 2);
  },
  bar(g, x, y, w, h) {
    box(g, '#140c1c', x, y, w, h);
    box(g, '#8a3a6a', x + 1, y + 1, w - 5, h - 2);
    for (let i = 4; i < h - 4; i += 7)
      box(g, ['#6fdc4a', '#ffd23f', '#3ee0d0'][((i / 7) % 3) | 0], x + 4, y + i, 3, 4);
  },
  dance(g, x, y, w, h) {
    const c = ['#ff4f9a', '#3ee0d0', '#ffd23f', '#b36bff'];
    for (let j = 0; j < h; j += 8)
      for (let i = 0; i < w; i += 8) {
        g.globalAlpha = 0.55;
        box(g, c[(((i + j * 3) / 8) % 4) | 0], x + i, y + j, 7, 7);
        g.globalAlpha = 1;
      }
  },
  bed(g, x, y, w, h) {
    box(g, '#2a1020', x, y, w, h);
    box(g, '#e8d8e0', x + 2, y + 2, w - 4, h - 4);
    box(g, '#ff4f9a', x + 2, y + 11, w - 4, h - 14);
    box(g, '#ffffff', x + 4, y + 4, 9, 5);
    box(g, '#ffffff', x + w - 13, y + 4, 9, 5);
    // a heart on the blanket
    box(g, '#a0104a', x + w / 2 - 5, y + 16, 4, 4);
    box(g, '#a0104a', x + w / 2 + 1, y + 16, 4, 4);
    box(g, '#a0104a', x + w / 2 - 4, y + 19, 8, 3);
    box(g, '#a0104a', x + w / 2 - 2, y + 22, 4, 2);
  },
  desk(g, x, y, w, h) {
    box(g, '#1c0f08', x, y + 2, w, h - 2);
    box(g, '#a0663a', x + 1, y + 3, w - 2, 6);
    box(g, '#6b3f22', x + 1, y + 9, w - 2, 5);
    box(g, '#ffd23f', x + w / 2 - 2, y + 4, 4, 3);
  },
  weights(g, x, y, w) {
    box(g, '#c9c9d2', x + 3, y + 7, w - 6, 2);
    for (const i of [2, 6, w - 9, w - 5]) box(g, '#15151c', x + i, y + 2, 3, 12);
  },
  car(g, x, y, w, h) {
    const c = ['#4a8cff', '#ff9a3c', '#6fdc4a', '#b36bff'][((x / T) % 4) | 0];
    box(g, '#0f0f16', x + 1, y + 1, w - 2, h - 2);
    box(g, c, x + 4, y + 2, w - 8, h - 4);
    box(g, '#16202e', x + 6, y + 11, w - 12, 7);
    box(g, '#16202e', x + 6, y + h - 14, w - 12, 5);
    box(g, '#fff6c0', x + 5, y + 2, 4, 3);
    box(g, '#fff6c0', x + w - 9, y + 2, 4, 3);
  },
  washer(g, x, y, w, h) {
    for (let i = 0; i < w; i += T) {
      box(g, '#1a2a30', x + i, y, T, h);
      box(g, '#eef4f6', x + i + 1, y + 1, T - 2, h - 2);
      box(g, '#2a4a80', x + i + 4, y + 5, 8, 8);
      box(g, '#6fdc4a', x + i + 6, y + 8, 4, 3);
      box(g, '#ff4057', x + i + 11, y + 2, 2, 2);
    }
  },
  table(g, x, y, w, h) {
    box(g, '#120a06', x, y + 1, w, h - 2);
    box(g, '#2f8a55', x + 2, y + 3, w - 4, h - 7);
    box(g, '#f4f0ff', x + 6, y + 5, 4, 5);
    box(g, '#ff4057', x + w - 12, y + 6, 4, 4);
  },
  shelf(g, x, y, w, h) {
    box(g, '#1a1420', x, y, w, h);
    box(g, '#6a5a80', x + 1, y + 1, w - 2, h - 2);
    for (let i = 3; i < w - 5; i += 6)
      box(g, ['#ff4f9a', '#ffd23f', '#3ee0d0', '#f4f0ff'][((i / 6) % 4) | 0], x + i, y + 4, 4, 7);
  },
  spit(g, x, y, w, h) {
    box(g, '#1c1c24', x + 1, y + 1, w - 2, h - 2);
    box(g, '#d9d9e2', x + 7, y + 3, 2, h - 6);
    box(g, '#a0562a', x + 4, y + 6, 8, h - 13);
    box(g, '#c9763a', x + 5, y + 8, 3, h - 18);
  },
  crate(g, x, y, w, h) {
    box(g, '#1c0f08', x, y, w, h);
    box(g, '#b07a40', x + 1, y + 1, w - 2, h - 2);
    for (let i = 5; i < h - 2; i += 5) box(g, '#7a4f26', x + 1, y + i, w - 2, 1);
    box(g, '#1c0f08', x + w / 2 - 4, y + h / 2 - 3, 8, 6);
    box(g, '#ffd23f', x + w / 2 - 3, y + h / 2 - 1, 6, 2);
  },
  bin(g, x, y, w, h) {
    box(g, '#0f1a12', x, y + 1, w, h - 2);
    box(g, '#3f7a4a', x + 1, y + 2, w - 2, 4);
    box(g, '#2c5a35', x + 1, y + 7, w - 2, 6);
  },
  chair(g, x, y) {
    box(g, '#12080a', x + 1, y + 1, 14, 14);
    box(g, '#b8263a', x + 3, y + 2, 10, 5);
    box(g, '#7a1626', x + 3, y + 8, 10, 6);
  },
  copcar(g, x, y, w, h) {
    box(g, '#0f0f16', x + 1, y + 1, w - 2, h - 2);
    box(g, '#e8e8ee', x + 4, y + 2, w - 8, h - 4);
    box(g, '#2a5bc0', x + 4, y + 20, w - 8, 9);
    box(g, '#16202e', x + 6, y + 11, w - 12, 7);
    box(g, '#16202e', x + 6, y + h - 14, w - 12, 5);
    box(g, '#4a8cff', x + 9, y + 21, 5, 4);
    box(g, '#ff4057', x + w - 14, y + 21, 5, 4);
  },
  water(g, x, y, w, h) {
    box(g, '#1d4f78', x, y, w, h);
    for (let i = 3; i < h; i += 9) {
      box(g, '#3f86b5', x + ((i * 5) % 17), y + i, 9, 1);
      box(g, '#2c6a97', x + ((i * 11) % 19), y + i + 4, 7, 1);
    }
    box(g, '#8a8798', x + w - 3, y, 3, h);
    // a rubber duck, and a rolled-up carpet with feet
    box(g, '#ffd23f', x + 8, y + 40, 7, 4);
    box(g, '#ffd23f', x + 12, y + 36, 4, 4);
    box(g, '#ff9a3c', x + 16, y + 38, 2, 2);
    box(g, '#a0304a', x + 6, y + 100, 16, 5);
    box(g, '#e8b48c', x + 22, y + 101, 3, 2);
  },
  lamp(g, x, y) {
    box(g, '#0f0f16', x + 5, y + 9, 6, 5);
    box(g, '#57546a', x + 7, y + 1, 2, 11);
    box(g, '#ffe9a0', x + 5, y, 6, 4);
  },
  tree(g, x, y) {
    box(g, '#1c140e', x + 6, y + 8, 4, 7);
    box(g, '#1f4a2a', x, y - 5, 16, 14);
    box(g, '#2f6e3c', x + 2, y - 7, 11, 11);
    box(g, '#4a9a50', x + 4, y - 5, 4, 4);
  },
  scooter(g, x, y) {
    box(g, '#6fdc4a', x + 3, y + 10, 10, 2);
    box(g, '#6fdc4a', x + 11, y + 2, 2, 9);
    box(g, '#0f0f16', x + 9, y + 2, 6, 1);
    box(g, '#0f0f16', x + 2, y + 11, 3, 3);
    box(g, '#0f0f16', x + 11, y + 11, 3, 3);
  },
  container(g, x, y, w, h) {
    box(g, '#12080a', x, y, w, h);
    box(g, '#d9a21b', x + 1, y + 1, w - 2, h - 2);
    box(g, '#7a5a0a', x + 6, y + 4, w - 12, 3);
    box(g, '#ff4f9a', x + w - 12, y + 6, 6, 5);
  },
  booth(g, x, y) {
    box(g, '#2a0a18', x + 1, y - 6, 14, 21);
    box(g, '#ff4f9a', x + 2, y - 5, 12, 4);
    box(g, '#8fc7dd', x + 3, y, 10, 13);
    box(g, '#0f0f16', x + 6, y + 3, 4, 5);
  },
  grill(g, x, y, w, h) {
    box(g, '#12080a', x, y, w, h);
    box(g, '#ff4057', x + 1, y + 1, w - 2, 4);
    box(g, '#3a3a44', x + 2, y + 6, w - 4, 7);
    for (let i = 5; i < w - 6; i += 5) box(g, '#c9763a', x + i, y + 7, 3, 5);
  },
};

const px = (r: Rect): [number, number, number, number] => [r.x * T, r.y * T, r.w * T, r.h * T];

function streets(g: G) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (GRID[y * W + x] === WALL) continue;
      const n = noise(x, y);
      box(g, n > 0.5 ? '#2c2b38' : '#292834', x * T, y * T, T, T);
      if (n > 0.8) box(g, '#23222d', x * T + n * 9, y * T + 5, 4, 2);
      // cigarette ends, bottle tops, a banana skin now and then
      if (n > 0.93) box(g, '#e8d8b0', x * T + 4, y * T + 11, 3, 1);
      if (n < 0.03) {
        box(g, '#ffd23f', x * T + 5, y * T + 6, 5, 2);
        box(g, '#d9a21b', x * T + 4, y * T + 8, 2, 2);
      }
      // the kerb along the houses
      if (tileAt(x, y - 1) === WALL) box(g, '#57546a', x * T, y * T, T, 3);
      if (tileAt(x, y + 1) === WALL) box(g, '#57546a', x * T, y * T + T - 3, T, 3);
    }
  for (const [, x, y, vertical] of STREET_NAMES)
    for (let i = -26; i <= 26; i += 2) {
      const cx = vertical ? x : x + i,
        cy = vertical ? y + i / 2 : y;
      if (tileAt(cx, cy) === FREE && !ROOM_IDS.some((r) => inside(ROOMS[r], cx, cy)))
        box(
          g,
          '#6b6880',
          cx * T - (vertical ? 1 : 5),
          cy * T - (vertical ? 5 : 1),
          vertical ? 2 : 10,
          vertical ? 10 : 2,
        );
    }
}
const inside = (r: Rect, x: number, y: number) =>
  x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

function walls(g: G) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (GRID[y * W + x] !== WALL || inside(KIOSK, x, y)) continue;
      const X = x * T,
        Y = y * T;
      box(g, noise(x, y) > 0.5 ? '#17121f' : '#15101c', X, Y, T, T);
      if (tileAt(x, y + 1) !== WALL) {
        // the front of a house: bricks
        box(g, '#4a2f3c', X, Y + 5, T, 11);
        for (let j = 0; j < 3; j++) {
          box(g, '#38222d', X, Y + 8 + j * 4, T, 1);
          box(g, '#38222d', X + (j % 2 ? 4 : 11), Y + 5 + j * 4, 1, 3);
        }
        box(g, '#6a4a5a', X, Y + 4, T, 1);
      }
      for (const [dx, dy] of [
        [0, -1],
        [-1, 0],
        [1, 0],
      ])
        if (x + dx >= 0 && x + dx < W && y + dy >= 0 && tileAt(x + dx, y + dy) !== WALL)
          box(g, '#6a4a5a', X + (dx > 0 ? T - 1 : 0), Y, dx ? 1 : T, dy ? 1 : T);
    }
}

/** Where one stands to spray wall number `i` – the graffiti is above. */
export const wallAt = (i: number) => STATIONS[WALLS[i]];

/** How far a graffiti reaches from there: to the left, up, to the right, down (art pixels). */
export const WALL_BOX = [15, 26, 16, -8] as const;

/** A graffiti; `u`: pixels per art pixel, (x, y): where one stands to spray it. */
export function drawWall(g: G, w: NonNullable<Wall>, u: number, x: number, y: number) {
  ARTS[w[0]].forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== '#') continue;
      const cx = x + (c * 2 - 14) * u,
        cy = y + (r * 2 + 0.5 - 1.6 * T) * u;
      g.fillStyle = '#17121f';
      g.fillRect(cx + u * 0.7, cy + u * 0.7, u * 2.1, u * 2.1);
      g.fillStyle = TAG_COLORS[w[1]];
      g.fillRect(cx, cy, u * 2.1, u * 2.1);
    }
  });
}

/** The whole quarter; `labels`: names on the floor (the phones – the TV has bigger ones on top). */
export function paintMap(name: ((r: RoomId) => string) | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W * T;
  c.height = H * T;
  const g = c.getContext('2d')!;
  streets(g);
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    const [a, b, neon] = THEME[id];
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) box(g, (x + y) % 2 ? a : b, x * T, y * T, T, T);
    g.strokeStyle = neon;
    g.globalAlpha = 0.5;
    g.lineWidth = 1;
    g.strokeRect(r.x * T + 1.5, r.y * T + 1.5, r.w * T - 3, r.h * T - 3);
    g.globalAlpha = 1;
  }
  walls(g);
  for (const d of DOORS) {
    box(g, '#7a6a50', ...px(d));
    box(g, '#c9b480', d.x * T + 2, d.y * T + 2, d.w * T - 4, d.h * T - 4);
  }
  for (const p of PROPS) PAINT[p.k](g, ...px(p));
  // the kiosk with its striped awning and the red button
  const [kx, ky, kw, kh] = px(KIOSK);
  box(g, '#140c1c', kx, ky, kw, kh);
  box(g, '#e8d8b0', kx + 2, ky + 2, kw - 4, kh - 4);
  for (let i = 0; i < kw; i += 8) box(g, i % 16 ? '#f4f0ff' : '#ff4057', kx + i, ky - 4, 8, 11);
  box(g, '#26304a', kx + 8, ky + 11, kw - 16, 9);
  for (let i = 12; i < kw - 14; i += 6)
    box(g, ['#6fdc4a', '#ffd23f', '#ff9a3c'][((i / 6) % 3) | 0], kx + i, ky + 13, 3, 6);
  box(g, '#140c1c', kx + kw / 2 - 6, ky + kh - 9, 12, 9);
  box(g, '#ff4057', kx + kw / 2 - 4, ky + kh - 7, 8, 5);
  for (const m of GULLIES) {
    const x = m.x * T,
      y = m.y * T;
    g.fillStyle = '#0c0b12';
    g.beginPath();
    g.ellipse(x, y, 8, 6, 0, 0, 7);
    g.fill();
    for (let i = -5; i <= 5; i += 3) box(g, '#8a8798', x + i, y - 3, 1, 6);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `10px ${EMOJI_FONT}`;
  for (const [id, s] of Object.entries(STATIONS)) {
    if (id.startsWith('wall')) {
      // a clean wall that asks for it
      box(g, '#7d7890', s.x * T - 15, (s.y - 1.6) * T, 30, 17);
      box(g, '#8f8aa3', s.x * T - 14, (s.y - 1.6) * T + 1, 28, 15);
      continue;
    }
    box(g, '#140c1c', s.x * T - 8, s.y * T - 8, 16, 16);
    box(g, neonOf(s.room), s.x * T - 7, s.y * T - 7, 14, 14);
    box(g, '#2a2338', s.x * T - 6, s.y * T - 6, 12, 12);
    g.fillStyle = '#fff';
    g.fillText(s.icon, s.x * T, s.y * T + 1);
  }
  if (!name) return c;
  for (const [text, x, y, vertical] of STREET_NAMES) {
    g.save();
    g.translate(x * T, y * T);
    if (vertical) g.rotate(Math.PI / 2);
    g.font = '8px PressStart, monospace';
    g.fillStyle = '#2a2936';
    g.fillRect(-g.measureText(text).width / 2 - 4, -6, g.measureText(text).width + 8, 12);
    g.fillStyle = '#8f8ba8';
    g.fillText(text, 0, 1);
    g.restore();
  }
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    // the longest names shrink to their room
    let size = 8;
    const text = name(id).toUpperCase();
    do g.font = `${size}px PressStart, monospace`;
    while (g.measureText(text).width > r.w * T - 8 && --size > 4);
    const y = id === 'kiosk' ? r.y * T + 9 : (r.y + r.h / 2 + (r.h > 6 ? 0.5 : 0)) * T;
    g.fillStyle = 'rgba(0,0,0,.65)';
    g.fillText(text, (r.x + r.w / 2) * T + 1, y + 1);
    g.fillStyle = THEME[id][2];
    g.fillText(text, (r.x + r.w / 2) * T, y);
  }
  return c;
}
