/**
 * The pixel art of Zombie Überleben, drawn into small canvases (16 px tiles): the terrain, the
 * item icons (TV loot and the phone's inventory), the survivors (a body in the player's colour
 * with their face on top), the three kinds of zombies and the weapons in hand.
 */
import {
  BARRICADE, BUSH, CAR, FENCE, FIELD, FLOOR, GRASS, ROAD, SAND, STUMP, TREE, WALL, WATER, TILE_COUNT,
  type ItemKind, type ZombieKind,
} from '/shared/games/zombie.js';

export const T = 16;

export function canvasOf(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  return c;
}

const px = (c: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};

/** A small hash for per-tile variation that is the same on every screen. */
export const vary = (x: number, y: number) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) % 4;

// ------------------------------------------------------------------ terrain

function grass(c: CanvasRenderingContext2D, v: number) {
  px(c, ['#4f8a3a', '#4a8437', '#53903d', '#4c8738'][v], 0, 0, T, T);
  const blade = '#3d7030', lite = '#6aa84c';
  const spots = [[2, 3], [9, 2], [13, 9], [5, 11], [11, 13], [3, 7]];
  spots.forEach(([x, y], i) => {
    if ((i + v) % 3 === 0) return;
    px(c, blade, x, y, 1, 2);
    px(c, lite, x + 1, y - 1, 1, 1);
  });
}

/** One terrain tile in a variant (0…3). */
export function tileCanvas(code: number, v: number): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    switch (code) {
      case ROAD:
        px(c, '#3c3c42', 0, 0, T, T);
        px(c, '#45454c', (v * 5) % 13, (v * 7) % 13, 2, 1);
        px(c, '#333338', (v * 3 + 6) % 14, (v * 11 + 3) % 14, 1, 1);
        if (v === 0) px(c, '#2e2e33', 2, 9, 4, 1);
        break;
      case FLOOR:
        px(c, '#8a6440', 0, 0, T, T);
        for (let y = 0; y < T; y += 4) {
          px(c, '#6e4e30', 0, y + 3, T, 1);
          px(c, '#9c7450', 0, y, T, 1);
          px(c, '#6e4e30', ((y / 4 + v) * 5) % T, y, 1, 3);
        }
        break;
      case WALL:
        px(c, '#5a4a48', 0, 0, T, T);
        for (let y = 0; y < T; y += 4) {
          px(c, '#3a2e2c', 0, y + 3, T, 1);
          const off = (y / 4) % 2 ? 4 : 0;
          for (let x = off; x < T; x += 8) px(c, '#3a2e2c', x, y, 1, 3);
          px(c, '#6e5c58', off + 1, y, 6, 1);
        }
        break;
      case TREE:
        grass(c, v);
        // the shadow, the trunk peeking out, the crown
        px(c, 'rgba(0,0,0,.25)', 3, 11, 12, 4);
        px(c, '#5a3a1e', 7, 11, 3, 4);
        px(c, '#1f4a22', 1, 1, 14, 11);
        px(c, '#1f4a22', 3, 0, 10, 13);
        px(c, ['#2e6b30', '#2a6430', '#336f34', '#2c682f'][v], 2, 1, 12, 10);
        px(c, '#3f8540', 3, 2, 6, 4);
        px(c, '#58a050', 4, 2, 3, 2);
        px(c, '#245428', 9, 7, 4, 3);
        break;
      case WATER:
        px(c, '#2b5d8c', 0, 0, T, T);
        px(c, '#3a73a6', (v * 4) % 10, 4, 5, 1);
        px(c, '#3a73a6', (v * 4 + 7) % 12, 11, 4, 1);
        px(c, '#6aa0cc', (v * 4 + 1) % 10, 4, 2, 1);
        break;
      case FIELD:
        px(c, '#6b4a2a', 0, 0, T, T);
        for (let y = 1; y < T; y += 4) {
          px(c, '#57391f', 0, y + 2, T, 1);
          for (let x = (y + v) % 3; x < T; x += 3) px(c, '#5f9c3a', x, y, 1, 2);
        }
        break;
      case BARRICADE:
        px(c, '#6e4e30', 0, 0, T, T);
        px(c, '#2a1a0a', 0, 0, T, 1);
        for (const y of [2, 7, 12]) {
          px(c, '#2a1a0a', 0, y - 1, T, 4);
          px(c, '#b07a44', 0, y, T, 2);
          px(c, '#d09a5a', 0, y, T, 1);
        }
        for (let i = 0; i < 14; i++) px(c, '#8a5a2c', 1 + i, 1 + i, 2, 1);
        px(c, '#9a9aa0', 3, 3, 1, 1);
        px(c, '#9a9aa0', 12, 8, 1, 1);
        px(c, '#9a9aa0', 6, 13, 1, 1);
        break;
      case CAR:
        px(c, '#3c3c42', 0, 0, T, T);
        px(c, '#1a1010', 1, 1, 14, 14);
        px(c, ['#8a3020', '#3a5a8a', '#6a6a30', '#7a4a6a'][v], 2, 2, 12, 12);
        px(c, '#a85a3a', 3, 3, 3, 2);
        px(c, '#202a36', 4, 6, 8, 4);
        px(c, '#4a6a86', 5, 6, 3, 1);
        px(c, '#5a3a20', 9, 11, 3, 2);
        break;
      case FENCE:
        grass(c, v);
        px(c, '#3a2410', 0, 5, T, 2);
        px(c, '#8a5a2c', 0, 5, T, 1);
        px(c, '#3a2410', 0, 10, T, 2);
        px(c, '#8a5a2c', 0, 10, T, 1);
        for (const x of [2, 10]) {
          px(c, '#3a2410', x, 2, 3, 12);
          px(c, '#a0703a', x + 1, 3, 1, 10);
        }
        break;
      case STUMP:
        grass(c, v);
        px(c, '#3a2410', 5, 6, 7, 6);
        px(c, '#a0703a', 6, 7, 5, 4);
        px(c, '#c89050', 7, 8, 3, 2);
        break;
      case SAND:
        px(c, '#cdb27a', 0, 0, T, T);
        px(c, '#b89a60', (v * 5) % 14, (v * 3 + 2) % 14, 1, 1);
        px(c, '#e0c892', (v * 7 + 4) % 14, (v * 5 + 8) % 14, 2, 1);
        break;
      case BUSH:
        grass(c, v);
        px(c, '#1f4a22', 3, 5, 10, 8);
        px(c, '#3f8540', 4, 5, 8, 6);
        px(c, '#58a050', 5, 6, 2, 2);
        if (v === 1) px(c, '#d04040', 9, 7, 1, 1);
        break;
      default:
        grass(c, v);
    }
  });
}

/** All tiles × 4 variants in one strip (code × 4 + variant). */
export function tileAtlas(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  for (let code = 0; code < TILE_COUNT; code++) for (let v = 0; v < 4; v++) out.push(tileCanvas(code, v));
  return out;
}

/** The colour of a tile on the minimap. */
export const MAP_COLORS: Record<number, string> = {
  [GRASS]: '#4f8a3a', [ROAD]: '#3c3c42', [FLOOR]: '#8a6440', [WALL]: '#2a2020', [TREE]: '#24562a', [WATER]: '#2b5d8c',
  [FIELD]: '#6b4a2a', [BARRICADE]: '#d09a5a', [CAR]: '#8a3020', [FENCE]: '#8a5a2c', [STUMP]: '#4f8a3a', [SAND]: '#cdb27a', [BUSH]: '#3f7a35',
};

// ------------------------------------------------------------------ items

/** The icon of an item (12 × 12 art pixels, `scale` × bigger). */
export function itemCanvas(kind: ItemKind | 'fists', scale = 1): HTMLCanvasElement {
  const S = 12;
  const c = canvasOf(S * scale, S * scale, () => {});
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.scale(scale, scale);
  const p = (color: string, x: number, y: number, w = 1, h = 1) => px(g, color, x, y, w, h);
  const K = '#140c1c';
  switch (kind) {
    case 'bat':
      for (let i = 0; i < 9; i++) p(K, 1 + i, 9 - i, 3, 3);
      for (let i = 0; i < 8; i++) p(i < 3 ? '#4a3020' : '#c89050', 2 + i, 9 - i, 1, 2);
      p('#e0b070', 8, 2, 2, 1);
      break;
    case 'axe':
      for (let i = 0; i < 9; i++) p(K, 1 + i, 10 - i, 2, 2);
      for (let i = 0; i < 8; i++) p('#8a5a2c', 2 + i, 10 - i, 1, 1);
      p(K, 5, 0, 6, 6);
      p('#b8c0c8', 6, 1, 4, 4);
      p('#e8f0f8', 9, 1, 1, 4);
      break;
    case 'pistol':
      p(K, 1, 3, 10, 4);
      p(K, 2, 6, 4, 5);
      p('#5a5a64', 2, 4, 8, 2);
      p('#8a8a94', 2, 4, 8, 1);
      p('#4a3020', 3, 7, 2, 3);
      break;
    case 'shotgun':
      p(K, 0, 3, 12, 4);
      p(K, 0, 6, 4, 4);
      p('#6a6a74', 4, 4, 8, 1);
      p('#4a4a54', 4, 5, 8, 1);
      p('#8a5a2c', 1, 4, 3, 2);
      p('#8a5a2c', 1, 6, 2, 3);
      break;
    case 'ammo':
      for (const x of [1, 5, 9]) {
        p(K, x, 2, 3, 9);
        p('#d0a030', x + 1, 3, 1, 3);
        p('#b07020', x + 1, 6, 1, 4);
      }
      break;
    case 'can':
      p(K, 2, 1, 8, 10);
      p('#9aa0a8', 3, 2, 6, 8);
      p('#c84030', 3, 4, 6, 4);
      p('#f0e0a0', 5, 5, 2, 2);
      break;
    case 'apple':
      p(K, 2, 2, 8, 9);
      p('#d03030', 3, 3, 6, 7);
      p('#ff7070', 4, 4, 2, 2);
      p('#5a3a1e', 6, 0, 1, 3);
      p('#5f9c3a', 7, 1, 2, 1);
      break;
    case 'water':
      p(K, 3, 0, 6, 12);
      p('#a0d8f0', 4, 3, 4, 8);
      p('#3a8ad0', 4, 6, 4, 5);
      p('#2a5a9a', 5, 1, 2, 2);
      break;
    case 'soda':
      p(K, 2, 1, 8, 10);
      p('#30a060', 3, 2, 6, 8);
      p('#f0f0f0', 3, 5, 6, 2);
      p('#c0c8d0', 4, 1, 4, 1);
      break;
    case 'bandage':
      p(K, 1, 3, 10, 6);
      p('#f0ece0', 2, 4, 8, 4);
      p('#d8d0c0', 5, 4, 2, 4);
      p('#e04050', 5, 5, 2, 2);
      break;
    case 'medkit':
      p(K, 1, 2, 10, 9);
      p('#e8e8e8', 2, 3, 8, 7);
      p('#d03040', 5, 4, 2, 5);
      p('#d03040', 3, 5, 6, 3);
      p(K, 4, 1, 4, 2);
      break;
    case 'planks':
      for (const y of [2, 6]) {
        p(K, 0, y, 12, 4);
        p('#b07a44', 1, y + 1, 10, 2);
        p('#d09a5a', 1, y + 1, 10, 1);
      }
      break;
    case 'cloth':
      p(K, 1, 2, 10, 8);
      p('#6a7ac0', 2, 3, 8, 6);
      p('#8a9ae0', 2, 3, 8, 1);
      p('#4a5aa0', 4, 5, 5, 1);
      break;
    case 'scrap':
      p(K, 1, 3, 6, 6);
      p('#8a8a94', 2, 4, 4, 4);
      p(K, 6, 5, 5, 5);
      p('#a06a3a', 7, 6, 3, 3);
      p('#c0c0c8', 3, 5, 1, 1);
      break;
    case 'barricade':
      p(K, 0, 1, 12, 10);
      p('#b07a44', 1, 2, 10, 2);
      p('#b07a44', 1, 5, 10, 2);
      p('#b07a44', 1, 8, 10, 2);
      for (let i = 0; i < 8; i++) p('#8a5a2c', 2 + i, 2 + i, 1, 1);
      break;
    case 'fists':
      p(K, 2, 3, 8, 7);
      p('#f2c9a0', 3, 4, 6, 5);
      p('#d8a478', 3, 6, 6, 1);
      p('#d8a478', 5, 4, 1, 2);
      break;
  }
  return c;
}

// ------------------------------------------------------------------ characters

export const CHAR_W = 16;
export const CHAR_H = 20;
export const POSE_STAND = 0;
export const POSE_STEP_A = 1;
export const POSE_STEP_B = 2;
export const POSE_HIT = 3;
export const CHAR_FRAMES = 4;

const darker = (c: string, k = 0.72) => {
  const n = parseInt(c.replace('#', '').slice(0, 6), 16) || 0;
  const f = (v: number) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
};

interface Look {
  shirt: string;
  pants: string;
  skin: string;
  /** the face of the player – null: drawn (zombies, the back of a head) */
  face: HTMLCanvasElement | null;
  hair: string;
  zombie: boolean;
}

/**
 * A character sheet: columns are the poses (POSE_*), the first row faces down (front), the
 * second one up (back). Walking swings legs and arms; the hit pose stretches both arms forward.
 */
function paintChar(c: HTMLCanvasElement, look: Look) {
  c.width = CHAR_W * CHAR_FRAMES;
  c.height = CHAR_H * 2;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, c.width, c.height);
  const arm = darker(look.shirt);
  for (let row = 0; row < 2; row++) {
    const back = row === 1;
    for (let pose = 0; pose < CHAR_FRAMES; pose++) {
      const ox = pose * CHAR_W, oy = row * CHAR_H;
      const r = (color: string, x: number, y: number, w = 1, h = 1) => px(g, color, ox + x, oy + y, w, h);
      const walk = pose === POSE_STEP_A || pose === POSE_STEP_B;
      const bob = walk ? -1 : 0;
      const lf = pose === POSE_STEP_A ? -1 : 0;
      const rf = pose === POSE_STEP_B ? -1 : 0;
      // legs
      r('#111', 4, 15 + lf, 4, 5 - lf);
      r('#111', 8, 15 + rf, 4, 5 - rf);
      r(look.pants, 5, 15 + lf, 2, 4 - lf);
      r(look.pants, 9, 15 + rf, 2, 4 - rf);
      // body
      r('#111', 3, 9 + bob, 10, 8);
      r(look.shirt, 4, 10 + bob, 8, 6);
      r('rgba(255,255,255,.2)', 4, 10 + bob, 8, 1);
      if (look.zombie) {
        // torn shirt, a stain
        r(look.skin, 5 + (pose % 2), 14 + bob, 2, 2);
        r('#5a1a1a', 9, 11 + bob, 2, 2);
      }
      // head
      if (look.face && !back) g.drawImage(look.face, 0, 0, look.face.width, look.face.height, ox + 2, oy + bob - 1, 12, 12);
      else {
        r('#111', 3, bob, 10, 10);
        r(look.skin, 4, 1 + bob, 8, 8);
        r(look.hair, 4, 1 + bob, 8, back ? 7 : 2);
        if (!back) {
          r(look.zombie ? '#ff3030' : '#111', 5, 4 + bob, 2, 2);
          r(look.zombie ? '#ff3030' : '#111', 9, 4 + bob, 2, 2);
          r(look.zombie ? '#3a1010' : '#a05050', 6, 7 + bob, 4, 1);
        }
      }
      // arms: hanging and swinging, stretched forward for a hit (zombies always reach forward)
      if (pose === POSE_HIT || (look.zombie && !back)) {
        r('#111', 1, 10 + bob, 3, 5);
        r('#111', 12, 10 + bob, 3, 5);
        r(arm, 2, 11 + bob, 1, 2);
        r(arm, 13, 11 + bob, 1, 2);
        r(look.skin, 2, 13 + bob, 1, 1);
        r(look.skin, 13, 13 + bob, 1, 1);
      } else {
        const la = pose === POSE_STEP_B ? -1 : pose === POSE_STEP_A ? 1 : 0;
        r('#111', 1, 11 + bob + la, 3, 5);
        r('#111', 12, 11 - la + bob, 3, 5);
        r(arm, 2, 12 + bob + la, 1, 2);
        r(arm, 13, 12 - la + bob, 1, 2);
        r(look.skin, 2, 14 + bob + la, 1, 1);
        r(look.skin, 13, 14 - la + bob, 1, 1);
      }
    }
  }
}

/** A survivor: the player's face on a body in their colour. Painted again when the face has loaded. */
export function paintSurvivor(c: HTMLCanvasElement, color: string, face: HTMLCanvasElement | null) {
  paintChar(c, { shirt: color, pants: '#2a3a5a', skin: '#f2c9a0', face, hair: '#4a3020', zombie: false });
}

const ZOMBIE_LOOKS: Record<ZombieKind, Omit<Look, 'face' | 'zombie'>> = {
  walker: { shirt: '#6a6a5a', pants: '#3a3a4a', skin: '#8ab070', hair: '#4a5a3a' },
  runner: { shirt: '#7a9ab0', pants: '#4a3a2a', skin: '#a0c090', hair: '#2a2a2a' },
  brute: { shirt: '#5a3a5a', pants: '#2a2a2a', skin: '#6a9058', hair: '#2a3a20' },
};

export function paintZombie(c: HTMLCanvasElement, kind: ZombieKind) {
  paintChar(c, { ...ZOMBIE_LOOKS[kind], face: null, zombie: true });
}

/** A weapon in hand, pointing right (rotated by the TV to the facing). */
export function heldCanvas(kind: ItemKind): HTMLCanvasElement | null {
  const shapes: Partial<Record<ItemKind, [number, number, (g: CanvasRenderingContext2D) => void]>> = {
    bat: [12, 4, (g) => { px(g, '#140c1c', 0, 0, 12, 4); px(g, '#4a3020', 1, 1, 3, 2); px(g, '#c89050', 4, 1, 7, 2); }],
    axe: [12, 7, (g) => { px(g, '#140c1c', 0, 2, 12, 3); px(g, '#8a5a2c', 1, 3, 10, 1); px(g, '#140c1c', 7, 0, 5, 7); px(g, '#b8c0c8', 8, 1, 3, 5); }],
    pistol: [9, 5, (g) => { px(g, '#140c1c', 0, 0, 9, 3); px(g, '#140c1c', 0, 2, 3, 3); px(g, '#5a5a64', 1, 1, 7, 1); }],
    shotgun: [14, 4, (g) => { px(g, '#140c1c', 0, 0, 14, 4); px(g, '#8a5a2c', 1, 1, 4, 2); px(g, '#6a6a74', 5, 1, 8, 1); }],
  };
  const s = shapes[kind];
  return s ? canvasOf(s[0], s[1], s[2]) : null;
}

/** The darkness of the night: opaque at the edges, a soft round hole in the middle (the view's light). */
export function darkCanvas(size = 256): HTMLCanvasElement {
  return canvasOf(size, size, (g) => {
    const grad = g.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(4,6,20,.42)');
    grad.addColorStop(0.45, 'rgba(4,6,20,.78)');
    grad.addColorStop(1, 'rgba(4,6,20,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  });
}

export { GRASS, ROAD, FLOOR, WALL, TREE, WATER, FIELD, BARRICADE, CAR, FENCE, STUMP, SAND, BUSH };
