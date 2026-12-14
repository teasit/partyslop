/**
 * The pixel art of Bombenstimmung, drawn into small canvases (16 px tiles): floor, pillars and
 * crates in the themes of the maps (classic: arena A warm sandstone, arena B cool slate; factory,
 * space station, volcano), the map features (belts, teleporters, lava), the item icons, bombs,
 * flames and the mushroom cloud of a nuke (the players are their real avatars, see scene.ts).
 * Used by the TV stage (as PixiJS textures) and by the phone (HUD icons).
 */
import { FLOOR, PILLAR, CRATE, type ItemKind, type MapKind } from '/shared/games/blast.js';

export const T = 16;

export interface Theme {
  floor: [string, string];
  grout: string;
  pillar: [string, string, string];
  frame: string;
  /** the crate: edge, body, light, plank, brace */
  crate?: [string, string, string, string, string];
  /** a detail on the pillars: hazard stripes, a glowing line, embers */
  deco?: 'hazard' | 'glow' | 'embers';
  /** the colour of the detail */
  accent?: string;
}

export const THEMES: Theme[] = [
  {
    floor: ['#d9b77a', '#cfab6c'],
    grout: '#b89358',
    pillar: ['#6b6460', '#8f8780', '#3a3430'],
    frame: '#ffd23f',
  },
  {
    floor: ['#8fa3b8', '#8497ad'],
    grout: '#6f8297',
    pillar: ['#3e4c5e', '#5a6c82', '#26303c'],
    frame: '#c7d3e0',
  },
];

/** the themes of the other maps (both arenas look the same, the frame tells them apart) */
export const MAP_THEMES: Record<Exclude<MapKind, 'classic'>, Theme> = {
  industry: {
    floor: ['#7d8187', '#767a80'],
    grout: '#5e6268',
    pillar: ['#4a4f57', '#6b717a', '#25282d'],
    frame: '#ffb02c',
    crate: ['#0f2a24', '#2f7a66', '#4aa088', '#235a4c', '#1c4a3e'],
    deco: 'hazard',
    accent: '#ffc21c',
  },
  future: {
    floor: ['#1f2740', '#1c2339'],
    grout: '#2f6f9a',
    pillar: ['#39405a', '#5a6488', '#171b2a'],
    frame: '#5ff3ff',
    crate: ['#0e1020', '#6a5ab0', '#9a8ae0', '#4a3e8a', '#c0f8ff'],
    deco: 'glow',
    accent: '#5ff3ff',
  },
  volcano: {
    floor: ['#4a3a36', '#433430'],
    grout: '#2c211e',
    pillar: ['#2e2624', '#4d413d', '#140f0e'],
    frame: '#ff6a1c',
    crate: ['#1c120c', '#7a5236', '#966a48', '#5a3a24', '#4a2e1a'],
    deco: 'embers',
    accent: '#ff7a2c',
  },
};

/** The theme of an arena: classic by arena (A / B), the other maps by map. */
export function themeOf(map: MapKind, arena: number): Theme {
  return map === 'classic' ? (THEMES[arena] ?? THEMES[0]) : MAP_THEMES[map];
}

export function canvasOf(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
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

/** A pillar: a stone block with light on top and a shadow at the bottom (and the theme's detail). */
export function pillarCanvas(theme: Theme): HTMLCanvasElement {
  const [mid, lite, dark] = theme.pillar;
  return canvasOf(T, T, (c) => {
    px(c, dark, 0, 0, T, T);
    px(c, mid, 1, 1, T - 2, T - 4);
    px(c, lite, 1, 1, T - 2, 2);
    px(c, lite, 1, 1, 2, T - 5);
    const a = theme.accent || dark;
    if (theme.deco === 'hazard') {
      // a band of yellow and black stripes
      for (let x = 1; x < T - 1; x++) px(c, (x >> 1) % 2 ? a : dark, x, 9, 1, 3);
      for (const [x, y] of [
        [3, 4],
        [12, 4],
      ])
        px(c, lite, x, y, 1, 1);
    } else if (theme.deco === 'glow') {
      px(c, a, 3, 7, 10, 1);
      px(c, a, 7, 4, 2, 7);
      px(c, dark, 7, 7, 2, 1);
    } else if (theme.deco === 'embers') {
      px(c, dark, 4, 7, 8, 1);
      px(c, a, 5, 8, 1, 2);
      px(c, a, 9, 4, 1, 3);
      px(c, '#ffd23f', 9, 5, 1, 1);
      px(c, dark, 8, 3, 1, 4);
    } else {
      px(c, dark, 4, 7, 8, 1);
      px(c, dark, 8, 3, 1, 4);
      px(c, dark, 5, 8, 1, 4);
    }
  });
}

const WOOD: [string, string, string, string, string] = [
  '#4a2a12',
  '#b0702e',
  '#d08c42',
  '#8a5220',
  '#7a4418',
];

/** A crate (wooden, or in the colours of the theme). */
export function crateCanvas(theme?: Theme): HTMLCanvasElement {
  const [edge, body, light, plank, brace] = theme?.crate ?? WOOD;
  return canvasOf(T, T, (c) => {
    px(c, edge, 0, 0, T, T);
    px(c, body, 1, 1, T - 2, T - 3);
    px(c, light, 1, 1, T - 2, 1);
    for (const y of [5, 10]) px(c, plank, 1, y, T - 2, 1);
    px(c, plank, 2, 2, 2, T - 5);
    px(c, plank, T - 4, 2, 2, T - 5);
    // the diagonal brace
    for (let i = 0; i < 8; i++) px(c, brace, 4 + i, 3 + i, 1, 1);
    px(c, 'rgba(0,0,0,.45)', 0, T - 2, T, 2);
  });
}

// ------------------------------------------------------------------ map features

/**
 * A conveyor belt running to the right (the stage turns it): dark rubber with yellow chevrons,
 * shifted by `f` (0…3) for the animation.
 */
export function beltCanvas(f: number): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    px(c, '#2a2d31', 0, 0, T, T);
    px(c, '#3a3e44', 0, 2, T, T - 4);
    px(c, '#8a9099', 0, 0, T, 1);
    px(c, '#8a9099', 0, T - 1, T, 1);
    px(c, '#15171a', 0, 1, T, 1);
    px(c, '#15171a', 0, T - 2, T, 1);
    for (let k = 0; k < 2; k++) {
      const x0 = (k * 8 + f * 2) % T;
      for (let j = 0; j < 4; j++) {
        // a chevron: >  (two short diagonals)
        px(c, '#ffc21c', (x0 + j) % T, 4 + j, 1, 1);
        px(c, '#ffc21c', (x0 + j) % T, 11 - j, 1, 1);
      }
    }
  });
}

/** the colours of the teleporter pairs */
export const PORTAL_COLORS = ['#5ff3ff', '#ff5ff3', '#9dff5f', '#ffb45f'];

/** A teleporter pad: a ring in the colour of its pair, `f` 0/1 for the glow. */
export function portalCanvas(pair: number, f: number): HTMLCanvasElement {
  const col = PORTAL_COLORS[pair % PORTAL_COLORS.length];
  return canvasOf(T, T, (c) => {
    px(c, '#10131f', 2, 2, 12, 12);
    px(c, '#10131f', 1, 4, 14, 8);
    px(c, '#10131f', 4, 1, 8, 14);
    px(c, col, 4, 2, 8, 1);
    px(c, col, 4, 13, 8, 1);
    px(c, col, 2, 4, 1, 8);
    px(c, col, 13, 4, 1, 8);
    px(c, col, 3, 3, 1, 1);
    px(c, col, 12, 3, 1, 1);
    px(c, col, 3, 12, 1, 1);
    px(c, col, 12, 12, 1, 1);
    const inner = f ? '#ffffff' : col;
    px(c, inner, 6, 5, 4, 1);
    px(c, inner, 6, 10, 4, 1);
    px(c, inner, 5, 6, 1, 4);
    px(c, inner, 10, 6, 1, 4);
    px(c, f ? col : '#ffffff', 7, 7, 2, 2);
  });
}

/** A lava pit: a ragged hole in the rock, glowing, with bubbles – `f` 0…2 for the animation. */
export function lavaCanvas(f: number): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    // the rim: dark crust, the pit a rounded shape inside
    px(c, '#2a1a14', 0, 0, T, T);
    px(c, '#140a06', 1, 1, T - 2, T - 2);
    px(c, '#8a1a08', 2, 3, 12, 10);
    px(c, '#8a1a08', 3, 2, 10, 12);
    px(c, '#d83a10', 3, 4, 10, 8);
    px(c, '#d83a10', 4, 3, 8, 10);
    px(c, '#ff7a1c', 4, 5, 8, 6);
    px(c, '#ff7a1c', 5, 4, 6, 8);
    px(c, '#ffb43a', 6, 6, 4, 4);
    // a dark crust floating on it
    px(c, '#5a1406', 4 + f, 9, 3, 1);
    const bubbles = [
      [5, 5],
      [9, 9],
      [9, 5],
    ];
    const [bx, by] = bubbles[f % bubbles.length];
    px(c, '#ffe89a', bx, by, 2, 2);
    // a few rocks on the rim
    px(c, '#4a3a36', 1, 1, 2, 1);
    px(c, '#4a3a36', 12, 13, 2, 1);
    px(c, '#4a3a36', 13, 2, 1, 2);
  });
}

/** The mushroom cloud of a nuke (32 × 40, the stem's foot at the bottom middle). */
export function mushroomCanvas(): HTMLCanvasElement {
  return canvasOf(32, 40, (c) => {
    const dark = '#7a2a10',
      mid = '#e8501c',
      lite = '#ffb02c',
      hot = '#fff2a0',
      smoke = '#c8b8a8';
    // the stem
    px(c, mid, 13, 16, 6, 22);
    px(c, lite, 14, 18, 3, 20);
    px(c, hot, 15, 26, 1, 10);
    // the ring around the stem
    px(c, smoke, 9, 24, 14, 3);
    px(c, '#9a8a7a', 9, 26, 14, 1);
    // the foot
    px(c, smoke, 6, 36, 20, 4);
    px(c, mid, 10, 35, 12, 2);
    // the cap
    px(c, dark, 4, 6, 24, 12);
    px(c, dark, 7, 2, 18, 4);
    px(c, dark, 2, 10, 28, 6);
    px(c, mid, 5, 7, 22, 9);
    px(c, mid, 8, 3, 16, 4);
    px(c, lite, 8, 6, 16, 6);
    px(c, lite, 11, 4, 10, 2);
    px(c, hot, 12, 7, 8, 3);
    px(c, smoke, 3, 15, 26, 2);
    px(c, smoke, 7, 1, 18, 1);
  });
}

/** The icon of an item: a little coloured plate with a pixel symbol. */
export function itemCanvas(kind: ItemKind, scale = 1): HTMLCanvasElement {
  const bg: Record<ItemKind, string> = {
    bomb: '#3a3a5a',
    range: '#c0381c',
    speed: '#1c7ac0',
    boots: '#7a4a1c',
    fuse: '#4a4a4a',
    pierce: '#8a1cc0',
    bubble: '#1ca0a0',
    mystery: '#c01c8a',
    nuke: '#e8c21c',
  };
  return canvasOf(T * scale, T * scale, (c) => {
    c.scale(scale, scale);
    px(c, '#1a1020', 1, 1, 14, 14);
    px(c, bg[kind], 2, 2, 12, 12);
    px(c, 'rgba(255,255,255,.35)', 2, 2, 12, 1);
    const w = '#ffffff',
      y = '#ffd23f',
      k = '#111111';
    switch (kind) {
      case 'bomb':
        px(c, k, 5, 6, 6, 6);
        px(c, k, 6, 5, 4, 8);
        px(c, w, 6, 7, 1, 1);
        px(c, y, 10, 4, 1, 2);
        px(c, '#ff8a3d', 11, 3, 1, 1);
        break;
      case 'range':
        px(c, y, 7, 3, 2, 10);
        px(c, y, 3, 7, 10, 2);
        px(c, w, 7, 7, 2, 2);
        break;
      case 'speed':
        px(c, y, 8, 3, 2, 3);
        px(c, y, 6, 6, 4, 2);
        px(c, y, 7, 8, 2, 2);
        px(c, y, 6, 10, 2, 3);
        break;
      case 'boots':
        px(c, '#e8d0a0', 5, 4, 3, 7);
        px(c, '#e8d0a0', 5, 10, 7, 3);
        px(c, k, 5, 12, 7, 1);
        break;
      case 'fuse':
        px(c, '#c0c0c0', 5, 4, 6, 9);
        px(c, '#ff4040', 7, 6, 2, 2);
        px(c, k, 6, 10, 4, 1);
        px(c, '#c0c0c0', 7, 2, 2, 2);
        break;
      case 'pierce':
        px(c, w, 3, 7, 8, 2);
        px(c, w, 10, 6, 1, 4);
        px(c, w, 11, 7, 1, 2);
        px(c, y, 3, 6, 1, 4);
        break;
      case 'bubble':
        px(c, '#bff', 5, 4, 6, 8);
        px(c, '#bff', 4, 5, 8, 6);
        px(c, bg.bubble, 6, 5, 4, 6);
        px(c, bg.bubble, 5, 6, 6, 4);
        px(c, w, 6, 6, 1, 1);
        break;
      case 'nuke':
        // the trefoil: three black blades around a dot on yellow
        px(c, k, 4, 3, 3, 2);
        px(c, k, 5, 5, 2, 1);
        px(c, k, 9, 3, 3, 2);
        px(c, k, 9, 5, 2, 1);
        px(c, k, 7, 7, 2, 2);
        px(c, k, 6, 10, 4, 2);
        px(c, k, 7, 12, 2, 1);
        break;
      case 'mystery':
        px(c, w, 6, 4, 4, 1);
        px(c, w, 10, 5, 1, 2);
        px(c, w, 8, 7, 2, 1);
        px(c, w, 8, 8, 1, 2);
        px(c, w, 8, 11, 1, 1);
        break;
    }
  });
}

/**
 * A bomb; `lit` toggles the spark, `hot` turns it red when it is about to go off. A nuke is
 * yellow with a black trefoil.
 */
export function bombCanvas(lit: boolean, hot: boolean, nuke = false): HTMLCanvasElement {
  return canvasOf(T, T, (c) => {
    const body = nuke ? (hot ? '#ff8a2c' : '#e8c21c') : hot ? '#6a1010' : '#141420';
    px(c, 'rgba(0,0,0,.3)', 3, 13, 10, 2);
    px(c, body, 4, 5, 8, 8);
    px(c, body, 3, 6, 10, 6);
    px(c, body, 5, 4, 6, 10);
    if (nuke) {
      px(c, '#111', 7, 8, 2, 2);
      px(c, '#111', 5, 6, 2, 2);
      px(c, '#111', 9, 6, 2, 2);
      px(c, '#111', 7, 11, 2, 1);
    } else px(c, hot ? '#ff6a6a' : '#5a5a7a', 5, 6, 2, 2);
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
    const outer = f ? '#ff5a1c' : '#ff7a2c',
      mid = '#ffb02c',
      core = '#fff2a0';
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

export { FLOOR, PILLAR, CRATE };
