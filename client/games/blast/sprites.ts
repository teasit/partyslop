/**
 * The pixel art of Bombenstimmung, drawn into small canvases (16 px tiles): floor and pillars in
 * two themes (arena A warm sandstone, arena B cool slate), crates, the item icons, bombs, flames
 * and the bombers (a body in the player's colour with their face on top). Used by the TV stage
 * (as PixiJS textures) and by the phone (HUD icons, the ghost's mini map).
 */
import { FLOOR, PILLAR, CRATE, type ItemKind } from '/shared/games/blast.js';

export const T = 16;

export interface Theme {
  floor: [string, string];
  grout: string;
  pillar: [string, string, string];
  frame: string;
}

export const THEMES: Theme[] = [
  { floor: ['#d9b77a', '#cfab6c'], grout: '#b89358', pillar: ['#6b6460', '#8f8780', '#3a3430'], frame: '#ffd23f' },
  { floor: ['#8fa3b8', '#8497ad'], grout: '#6f8297', pillar: ['#3e4c5e', '#5a6c82', '#26303c'], frame: '#c7d3e0' },
];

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

/** A floor tile (two shades in a checker pattern, `v` 0/1). */
export function floorCanvas(theme: Theme, v: number): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    px(c, theme.floor[v], 0, 0, T, T);
    px(c, theme.grout, 0, T - 1, T, 1);
    px(c, theme.grout, T - 1, 0, 1, T);
    // a few specks
    px(c, theme.grout, 4 + v * 5, 5, 1, 1);
    px(c, theme.grout, 10 - v * 3, 11, 1, 1);
  });
}

/** A pillar: a stone block with light on top and a shadow at the bottom. */
export function pillarCanvas(theme: Theme): HTMLCanvasElement {
  const [mid, lite, dark] = theme.pillar;
  return canvasOf(T, T, (c) => {
    px(c, dark, 0, 0, T, T);
    px(c, mid, 1, 1, T - 2, T - 4);
    px(c, lite, 1, 1, T - 2, 2);
    px(c, lite, 1, 1, 2, T - 5);
    px(c, dark, 4, 7, 8, 1);
    px(c, dark, 8, 3, 1, 4);
    px(c, dark, 5, 8, 1, 4);
  });
}

/** A wooden crate. */
export function crateCanvas(): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    px(c, '#4a2a12', 0, 0, T, T);
    px(c, '#b0702e', 1, 1, T - 2, T - 3);
    px(c, '#d08c42', 1, 1, T - 2, 1);
    for (const y of [5, 10]) px(c, '#8a5220', 1, y, T - 2, 1);
    px(c, '#6a3a16', 2, 2, 2, T - 5);
    px(c, '#6a3a16', T - 4, 2, 2, T - 5);
    // the diagonal brace
    for (let i = 0; i < 8; i++) px(c, '#7a4418', 4 + i, 3 + i, 1, 1);
    px(c, '#2a1608', 0, T - 2, T, 2);
  });
}

/** The icon of an item: a little coloured plate with a pixel symbol. */
export function itemCanvas(kind: ItemKind, scale = 1): HTMLCanvasElement {
  const bg: Record<ItemKind, string> = { bomb: '#3a3a5a', range: '#c0381c', speed: '#1c7ac0', boots: '#7a4a1c', fuse: '#4a4a4a', pierce: '#8a1cc0', bubble: '#1ca0a0', mystery: '#c01c8a' };
  return canvasOf(T * scale, T * scale, (c) => {
    c.scale(scale, scale);
    px(c, '#1a1020', 1, 1, 14, 14);
    px(c, bg[kind], 2, 2, 12, 12);
    px(c, 'rgba(255,255,255,.35)', 2, 2, 12, 1);
    const w = '#ffffff', y = '#ffd23f', k = '#111111';
    switch (kind) {
      case 'bomb':
        px(c, k, 5, 6, 6, 6); px(c, k, 6, 5, 4, 8); px(c, w, 6, 7, 1, 1); px(c, y, 10, 4, 1, 2); px(c, '#ff8a3d', 11, 3, 1, 1);
        break;
      case 'range':
        px(c, y, 7, 3, 2, 10); px(c, y, 3, 7, 10, 2); px(c, w, 7, 7, 2, 2);
        break;
      case 'speed':
        px(c, y, 8, 3, 2, 3); px(c, y, 6, 6, 4, 2); px(c, y, 7, 8, 2, 2); px(c, y, 6, 10, 2, 3);
        break;
      case 'boots':
        px(c, '#e8d0a0', 5, 4, 3, 7); px(c, '#e8d0a0', 5, 10, 7, 3); px(c, k, 5, 12, 7, 1);
        break;
      case 'fuse':
        px(c, '#c0c0c0', 5, 4, 6, 9); px(c, '#ff4040', 7, 6, 2, 2); px(c, k, 6, 10, 4, 1); px(c, '#c0c0c0', 7, 2, 2, 2);
        break;
      case 'pierce':
        px(c, w, 3, 7, 8, 2); px(c, w, 10, 6, 1, 4); px(c, w, 11, 7, 1, 2); px(c, y, 3, 6, 1, 4);
        break;
      case 'bubble':
        px(c, '#bff', 5, 4, 6, 8); px(c, '#bff', 4, 5, 8, 6); px(c, bg.bubble, 6, 5, 4, 6); px(c, bg.bubble, 5, 6, 6, 4); px(c, w, 6, 6, 1, 1);
        break;
      case 'mystery':
        px(c, w, 6, 4, 4, 1); px(c, w, 10, 5, 1, 2); px(c, w, 8, 7, 2, 1); px(c, w, 8, 8, 1, 2); px(c, w, 8, 11, 1, 1);
        break;
    }
  });
}

/** A bomb; `lit` toggles the spark, `hot` turns it red when it is about to go off. */
export function bombCanvas(lit: boolean, hot: boolean): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    const body = hot ? '#6a1010' : '#141420';
    px(c, 'rgba(0,0,0,.3)', 3, 13, 10, 2);
    px(c, body, 4, 5, 8, 8);
    px(c, body, 3, 6, 10, 6);
    px(c, body, 5, 4, 6, 10);
    px(c, hot ? '#ff6a6a' : '#5a5a7a', 5, 6, 2, 2);
    px(c, '#8a6a3a', 10, 2, 1, 3);
    px(c, '#8a6a3a', 11, 1, 1, 1);
    if (lit) {
      px(c, '#ffd23f', 11, 0, 2, 1);
      px(c, '#ff8a3d', 12, 1, 1, 1);
    }
  });
}

/** Flames: the centre of the cross, or an arm (horizontal / vertical). */
export function flameCanvas(kind: 'c' | 'h' | 'v', f: number): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    const outer = f ? '#ff5a1c' : '#ff7a2c', mid = '#ffb02c', core = '#fff2a0';
    if (kind === 'c') {
      px(c, outer, 1, 1, 14, 14);
      px(c, mid, 3, 3, 10, 10);
      px(c, core, 5, 5, 6, 6);
    } else if (kind === 'h') {
      px(c, outer, 0, 2 + f, 16, 12 - 2 * f);
      px(c, mid, 0, 4, 16, 8);
      px(c, core, 0, 6, 16, 4);
    } else {
      px(c, outer, 2 + f, 0, 12 - 2 * f, 16);
      px(c, mid, 4, 0, 8, 16);
      px(c, core, 6, 0, 4, 16);
    }
  });
}

export const BOMBER_W = 16;
export const BOMBER_H = 20;

/**
 * A bomber: the face of the player on a little body in their colour, facing down (front) or up
 * (back of the head = the colour). Drawn again when the face canvas has loaded.
 */
export function paintBomber(c: HTMLCanvasElement, color: string, face: HTMLCanvasElement | null, back: boolean) {
  c.width = BOMBER_W;
  c.height = BOMBER_H;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, BOMBER_W, BOMBER_H);
  // body and feet
  px(g, '#111', 3, 11, 10, 7);
  px(g, color, 4, 12, 8, 5);
  px(g, 'rgba(255,255,255,.3)', 4, 12, 8, 1);
  px(g, '#111', 4, 17, 3, 3);
  px(g, '#111', 9, 17, 3, 3);
  // the head
  if (face && !back) g.drawImage(face, 0, 0, face.width, face.height, 1, 0, 14, 14);
  else {
    px(g, '#111', 2, 0, 12, 13);
    px(g, color, 3, 1, 10, 11);
    px(g, 'rgba(0,0,0,.25)', 3, 8, 10, 4);
  }
}

export { FLOOR, PILLAR, CRATE };
