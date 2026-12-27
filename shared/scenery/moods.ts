/**
 * The moods of a 3D world as data: the sky, the light, the haze, what stands on the horizon, the
 * water, the ground and the weather that belong together. The client's `moodStage(name)` and
 * `Environment` (client/js/common/3d/) turn one into a picture.
 *
 * The main thing in the sky (sun, moon, planet) stands around azimuth −90: in front of a camera
 * that looks along −z. `turn` of `moodStage` and `Environment` turns the whole sky.
 */
import { C } from '../models/palette.ts';
import type { HorizonLayer } from './horizon.ts';
import type { IslandLookName } from './paint.ts';
import type { CloudLook, SkyBody, SkyColors } from './sky.ts';
import type { TileKind } from './tiles.ts';

/** the liquids of water.ts */
export type LiquidName =
  'sea' | 'lagoon' | 'dusk' | 'night' | 'storm' | 'lake' | 'lava' | 'slime' | 'ice' | 'syrup';

export type WeatherKind =
  | 'rain'
  | 'snow'
  | 'leaves'
  | 'petals'
  | 'dust'
  | 'embers'
  | 'fireflies'
  | 'confetti'
  | 'bubbles'
  | 'stars'
  | 'spores';

export type GroundSpec =
  | { kind: 'island'; look: IslandLookName; size?: number; height?: number }
  | {
      kind: 'land';
      tile: TileKind;
      shape: 'level' | 'hills' | 'dunes' | 'craters';
      height?: number;
      scale?: number;
      /** colours the tile */
      tint?: number;
    }
  | { kind: 'neon'; line?: number; fill?: number; hills?: number; speed?: number };

export interface Mood {
  title: string;
  sky: SkyColors;
  stars?: number;
  bodies?: SkyBody[];
  clouds?: CloudLook;
  aurora?: [number, number];
  rays?: number;
  /** a shooting star about every … seconds */
  meteors?: number;
  /** lightning about every … seconds */
  lightning?: number;
  horizon: HorizonLayer[];
  /** there is no ground: stars below, too */
  round?: boolean;
  fog: { color: number; near: number; far: number };
  light: {
    /** from above and from below */
    sky: number;
    ground: number;
    sun: { color: number; intensity: number; az: number; el: number };
  };
  ground: GroundSpec;
  water?: LiquidName;
  weather?: { kind: WeatherKind; amount?: number }[];
  /** dark enough for lamps */
  night?: boolean;
}

const ISLES = (color: number, accent: number, haze = 0.25): HorizonLayer => ({
  kind: 'islands',
  color,
  accent,
  height: 6,
  haze,
  seed: 4,
});

const ALL = {
  day: {
    title: 'Sunny day',
    sky: {
      stops: [
        [0, 0xc8f4ff],
        [7, 0x9ae2ff],
        [24, 0x52b4ff],
        [60, 0x2a7ce8],
        [90, 0x2468d0],
      ],
      glow: { az: -64, el: 15, color: 0xffffff, size: 26, strength: 0.75 },
    },
    bodies: [{ kind: 'sun', az: -64, el: 15, size: 7, color: 0xfffbe0, rim: 0xffee9a }],
    clouds: {
      count: 13,
      light: 0xffffff,
      dark: 0x9cc4f0,
      el: [8, 30],
      size: [10, 24],
      speed: 0.35,
    },
    horizon: [ISLES(0x4a7aa0, 0x3f9e5c)],
    fog: { color: 0xbdefff, near: 70, far: 420 },
    light: {
      sky: 0xe8f6ff,
      ground: 0x9a90a0,
      sun: { color: 0xfff4d8, intensity: 2.5, az: 20, el: 52 },
    },
    ground: { kind: 'island', look: 'tropic' },
    water: 'lagoon',
  },
  sunset: {
    title: 'Sunset',
    sky: {
      stops: [
        [0, 0xffd27a],
        [6, 0xffa860],
        [15, 0xff7a70],
        [30, 0xc8508c],
        [52, 0x6a3a94],
        [90, 0x33246c],
      ],
      bands: 14,
      glow: { az: -90, el: 7, color: 0xfff0a0, size: 38, strength: 0.85 },
    },
    stars: 70,
    bodies: [{ kind: 'sun', az: -90, el: 6.5, size: 13, color: 0xfff6c0, rim: 0xffd84a }],
    clouds: {
      count: 14,
      light: 0xffc890,
      dark: 0xa8488c,
      el: [9, 30],
      size: [11, 26],
      puff: 0.55,
      speed: 0.25,
    },
    horizon: [ISLES(0x7a3a6a, 0x6a3a6e, 0.12)],
    fog: { color: 0xffbe78, near: 80, far: 460 },
    light: {
      sky: 0xffc0b0,
      ground: 0x8a5a90,
      sun: { color: 0xffb870, intensity: 2.6, az: -30, el: 30 },
    },
    ground: { kind: 'island', look: 'tropic' },
    water: 'dusk',
  },
  night: {
    title: 'Moonlit night',
    night: true,
    sky: {
      stops: [
        [0, 0x4a5cb0],
        [8, 0x36448e],
        [24, 0x232c6c],
        [55, 0x171a4a],
        [90, 0x100f34],
      ],
      glow: { az: -74, el: 13, color: 0xb8c8ff, size: 24, strength: 0.6 },
    },
    stars: 420,
    meteors: 7,
    bodies: [{ kind: 'moon', az: -74, el: 13, size: 11, color: 0xfdf6dc }],
    clouds: {
      count: 7,
      light: 0x7a88d0,
      dark: 0x343c82,
      el: [7, 20],
      size: [12, 24],
      puff: 0.5,
      speed: 0.2,
    },
    horizon: [
      { kind: 'mountains', color: 0x46559e, accent: 0xb8c4f4, height: 11, haze: 0.2 },
      { kind: 'forest', color: 0x1c2f5e, accent: 0x4a6ab0, height: 4.5 },
    ],
    fog: { color: 0x36458e, near: 30, far: 190 },
    light: {
      sky: 0x7c88d8,
      ground: 0x3c3a78,
      sun: { color: 0xb4c4ff, intensity: 1.5, az: -20, el: 48 },
    },
    ground: { kind: 'land', tile: 'meadow', shape: 'hills', height: 5 },
    weather: [{ kind: 'fireflies' }],
  },
  autumn: {
    title: 'Golden autumn',
    sky: {
      stops: [
        [0, 0xffe9b8],
        [9, 0xf8d8a8],
        [26, 0xa8d0d8],
        [60, 0x6aa4d0],
        [90, 0x4a80b8],
      ],
      glow: { az: -112, el: 12, color: 0xfff4c0, size: 36, strength: 0.75 },
    },
    bodies: [{ kind: 'sun', az: -112, el: 12, size: 8, color: 0xfffbe0, rim: 0xffe08a }],
    clouds: { count: 9, light: 0xfff4dc, dark: 0xd0a898, el: [10, 28], size: [10, 20], puff: 0.6 },
    horizon: [
      { kind: 'mountains', color: 0x8a86a8, accent: 0xfff0dc, height: 9, haze: 0.45 },
      { kind: 'hills', color: 0xc06a2c, accent: C.yellow, height: 6 },
    ],
    fog: { color: 0xfbdfae, near: 45, far: 240 },
    light: {
      sky: 0xfff0d8,
      ground: 0x9a7068,
      sun: { color: 0xffdca0, intensity: 2.4, az: -30, el: 40 },
    },
    ground: { kind: 'land', tile: 'autumn', shape: 'hills', height: 4 },
    weather: [{ kind: 'leaves' }],
  },
  winter: {
    title: 'Northern lights',
    night: true,
    sky: {
      stops: [
        [0, 0x7ad0d8],
        [7, 0x4a9cc0],
        [20, 0x2c6098],
        [45, 0x1e3a74],
        [90, 0x141f50],
      ],
    },
    stars: 300,
    aurora: [0x4affa0, 0x9a6aff],
    horizon: [
      { kind: 'mountains', color: 0x6a8ac0, accent: 0xf4faff, height: 13, haze: 0.12, seed: 3 },
      { kind: 'forest', color: 0x2a5278, accent: 0xe0f0ff, height: 4.5 },
    ],
    fog: { color: 0x7cc6d4, near: 35, far: 230 },
    light: {
      sky: 0xb0dcf8,
      ground: 0x6a78b8,
      sun: { color: 0xd8f4ff, intensity: 1.5, az: 0, el: 45 },
    },
    ground: { kind: 'island', look: 'winter', size: 46 },
    water: 'ice',
    weather: [{ kind: 'snow' }],
  },
  storm: {
    title: 'Storm at sea',
    sky: {
      stops: [
        [0, 0xa0b4bc],
        [6, 0x78909e],
        [20, 0x4c6078],
        [50, 0x343f5a],
        [90, 0x262c44],
      ],
    },
    clouds: {
      count: 30,
      light: 0x7a8a9e,
      dark: 0x30384e,
      el: [7, 42],
      size: [16, 34],
      puff: 0.75,
      speed: 1.6,
    },
    lightning: 5,
    horizon: [
      { kind: 'islands', color: 0x3c4a5c, accent: 0x44605e, height: 6, haze: 0.3, seed: 9 },
    ],
    fog: { color: 0x94a8b2, near: 22, far: 190 },
    light: {
      sky: 0xb0c4d8,
      ground: 0x5a6078,
      sun: { color: 0xd0e0f0, intensity: 1.2, az: -40, el: 55 },
    },
    ground: { kind: 'island', look: 'meadow' },
    water: 'storm',
    weather: [{ kind: 'rain' }],
  },
  desert: {
    title: 'Desert',
    sky: {
      stops: [
        [0, 0xffe8b0],
        [8, 0xffd898],
        [22, 0x9cd4d8],
        [55, 0x3f9cd8],
        [90, 0x2a78c0],
      ],
      glow: { az: -66, el: 14, color: 0xffffff, size: 34, strength: 0.8 },
    },
    bodies: [{ kind: 'sun', az: -66, el: 14, size: 8, color: 0xffffee, rim: 0xffe88a }],
    clouds: { count: 5, light: 0xfffaf0, dark: 0xe8c8a0, el: [14, 26], size: [12, 20], puff: 0.35 },
    horizon: [
      { kind: 'pyramids', color: 0xe0a860, height: 11, haze: 0.12 },
      { kind: 'dunes', color: 0xe8b468, height: 4.5 },
    ],
    fog: { color: 0xffdfa2, near: 50, far: 300 },
    light: {
      sky: 0xf0e4d0,
      ground: 0xa08078,
      sun: { color: 0xfff0c8, intensity: 2, az: -10, el: 46 },
    },
    ground: { kind: 'land', tile: 'sand', shape: 'dunes', height: 3.4 },
    weather: [{ kind: 'dust', amount: 0.4 }],
  },
  city: {
    title: 'City at dusk',
    night: true,
    sky: {
      stops: [
        [0, 0xff8a6a],
        [7, 0xd8607e],
        [18, 0x8a4490],
        [38, 0x46307c],
        [90, 0x1c1648],
      ],
      bands: 14,
      glow: { az: -90, el: -2, color: 0xffc070, size: 46, strength: 0.6 },
    },
    stars: 160,
    bodies: [{ kind: 'moon', az: -64, el: 16, size: 7, color: 0xfff0e0, phase: 0.62 }],
    clouds: {
      count: 8,
      light: 0xe07a90,
      dark: 0x5a3480,
      el: [12, 26],
      size: [12, 26],
      puff: 0.4,
      speed: 0.3,
    },
    horizon: [{ kind: 'skyline', color: 0x3a2a68, accent: C.yellow, height: 17, haze: 0.05 }],
    fog: { color: 0xb0587e, near: 40, far: 260 },
    light: {
      sky: 0xb89ae0,
      ground: 0x6a4a80,
      sun: { color: 0xffb0a0, intensity: 1.7, az: -10, el: 40 },
    },
    ground: { kind: 'land', tile: 'asphalt', shape: 'level' },
  },
  ruins: {
    title: 'After the end',
    sky: {
      stops: [
        [0, 0xd8c890],
        [8, 0xb0a87c],
        [24, 0x7c8470],
        [55, 0x54605e],
        [90, 0x3e484c],
      ],
      glow: { az: -80, el: 16, color: 0xfff0b0, size: 32, strength: 0.6 },
    },
    bodies: [{ kind: 'sun', az: -80, el: 16, size: 8, color: 0xf8ecc0 }],
    clouds: {
      count: 16,
      light: 0xa8a48c,
      dark: 0x5c6058,
      el: [10, 36],
      size: [14, 28],
      puff: 0.5,
      speed: 0.6,
    },
    horizon: [{ kind: 'ruins', color: 0x5c5a58, accent: C.orange, height: 13, haze: 0.18 }],
    fog: { color: 0xc0b484, near: 22, far: 150 },
    light: {
      sky: 0xd8d4b8,
      ground: 0x6e6468,
      sun: { color: 0xffeec0, intensity: 1.7, az: -30, el: 42 },
    },
    ground: { kind: 'land', tile: 'dirt', shape: 'hills', height: 2.6, tint: 0x6a6048 },
    weather: [{ kind: 'dust', amount: 0.7 }],
  },
  space: {
    title: 'On the moon',
    night: true,
    sky: {
      stops: [
        [0, 0x1c1244],
        [30, 0x120c30],
        [90, 0x0a0722],
      ],
      bands: 6,
      nebula: { colors: [0x3a1f78, 0x7a2f9c, 0xc84a9a], fill: 0.78, seed: 12 },
    },
    stars: 700,
    meteors: 4,
    bodies: [
      {
        kind: 'planet',
        az: -107,
        el: 12.5,
        size: 15,
        colors: [0xff9a5a, 0xffc078, 0xe87058, 0xffd8a0, 0xf08a60],
        ring: 0xffe0b0,
        tilt: -18,
      },
      {
        kind: 'planet',
        az: -65,
        el: 8.5,
        size: 6.5,
        colors: [0x3a8ae8, 0x3a8ae8, 0x58c890, 0x4aa0f0, 0xf4f8ff],
      },
    ],
    horizon: [
      { kind: 'mountains', color: 0x6a5f96, accent: 0x9a8ec8, height: 6, haze: 0.05, seed: 6 },
    ],
    fog: { color: 0x2c2258, near: 60, far: 380 },
    light: {
      sky: 0xb0a8f0,
      ground: 0x4a3c80,
      sun: { color: 0xfff4e8, intensity: 2.3, az: 10, el: 38 },
    },
    ground: { kind: 'land', tile: 'moon', shape: 'craters', height: 1.5 },
  },
  cosmos: {
    title: 'Outer space',
    night: true,
    round: true,
    sky: {
      stops: [
        [0, 0x150d3c],
        [40, 0x100a30],
        [90, 0x0a0722],
      ],
      bands: 5,
      nebula: { colors: [0x2a1e78, 0x4a2a98, 0x8a34a8, 0xd84aa0], fill: 0.66, seed: 21 },
    },
    stars: 1100,
    meteors: 3,
    bodies: [
      {
        kind: 'planet',
        az: -58,
        el: 17,
        size: 24,
        colors: [0xff9a5a, 0xffc078, 0xe87058, 0xffd8a0, 0xf08a60],
        ring: 0xffe0b0,
        tilt: -20,
      },
      {
        kind: 'planet',
        az: 128,
        el: 14,
        size: 17,
        colors: [0x2a6ad8, 0x3a8ae8, 0x58c890, 0x4aa0f0, 0x3a8ae8, 0xf4f8ff],
      },
      { kind: 'moon', az: 146, el: 25, size: 5, color: 0xe8e4f4, phase: 0.45 },
      {
        kind: 'planet',
        az: 38,
        el: -19,
        size: 15,
        colors: [0x7a3ad0, 0x9a5af0, 0x5a2ab0, 0xc88aff],
        ring: 0x8af0e0,
        tilt: 24,
      },
      { kind: 'moon', az: -150, el: -14, size: 9, color: 0xf0a090, phase: 0.3 },
    ],
    horizon: [],
    fog: { color: 0x1a1046, near: 60, far: 380 },
    light: {
      sky: 0xb0a8f0,
      ground: 0x5a4a98,
      sun: { color: 0xfff4e8, intensity: 2.2, az: 10, el: 38 },
    },
    ground: { kind: 'land', tile: 'moon', shape: 'craters', height: 1.5 },
  },
  mars: {
    title: 'Red planet',
    sky: {
      stops: [
        [0, 0xffc890],
        [8, 0xf09a68],
        [24, 0xb8604c],
        [50, 0x6e3448],
        [90, 0x3a1e3c],
      ],
      glow: { az: -70, el: 13, color: 0xe8f0ff, size: 20, strength: 0.75 },
    },
    stars: 120,
    bodies: [
      { kind: 'sun', az: -70, el: 13, size: 4.5, color: 0xf4faff, rim: 0xc8e0ff },
      { kind: 'moon', az: -112, el: 16, size: 6, color: 0xe8c0a8, phase: 0.4 },
      { kind: 'moon', az: -102, el: 11, size: 3, color: 0xd8a898, phase: 0.55 },
    ],
    horizon: [{ kind: 'mesas', color: 0xb4583c, height: 9, haze: 0.12, seed: 2 }],
    fog: { color: 0xf0a878, near: 45, far: 280 },
    light: {
      sky: 0xffd8b8,
      ground: 0x8a4a5c,
      sun: { color: 0xffe8d0, intensity: 2.2, az: -10, el: 40 },
    },
    ground: { kind: 'land', tile: 'mars', shape: 'dunes', height: 2.8, scale: 28 },
    weather: [{ kind: 'dust' }],
  },
  synthwave: {
    title: 'Synthwave',
    night: true,
    sky: {
      stops: [
        [0, 0xff5ab0],
        [5, 0xd83a9c],
        [14, 0x86268c],
        [30, 0x44196e],
        [90, 0x180b3c],
      ],
      bands: 16,
      glow: { az: -90, el: 9.5, color: 0xff7ac0, size: 44, strength: 0.55 },
    },
    stars: 380,
    meteors: 5,
    bodies: [{ kind: 'retro', az: -90, el: 9.5, size: 23, top: 0xfff06a, bottom: 0xff3a9a }],
    horizon: [{ kind: 'wire', color: 0x24104e, accent: C.cyan, height: 14 }],
    fog: { color: 0x9a2a90, near: 45, far: 190 },
    light: {
      sky: 0xd0a0ff,
      ground: 0x7a3a9a,
      sun: { color: 0xffb0e0, intensity: 1.8, az: -20, el: 40 },
    },
    ground: { kind: 'neon', line: C.pink, fill: 0x1a0a3a, speed: 4 },
  },
  toxic: {
    title: 'Toxic swamp',
    sky: {
      stops: [
        [0, 0xd8f07a],
        [7, 0xa4c85a],
        [22, 0x5c8a50],
        [50, 0x35564e],
        [90, 0x223840],
      ],
      glow: { az: -90, el: 10, color: 0xf4ffa0, size: 34, strength: 0.6 },
    },
    clouds: {
      count: 16,
      light: 0x9cc05a,
      dark: 0x3c5c4a,
      el: [10, 34],
      size: [14, 28],
      puff: 0.6,
      speed: 0.5,
    },
    horizon: [{ kind: 'factory', color: 0x37504c, accent: 0xc8ff4a, height: 13, haze: 0.12 }],
    fog: { color: 0xb8d468, near: 24, far: 170 },
    light: {
      sky: 0xd8f0a8,
      ground: 0x5a6e5c,
      sun: { color: 0xf0ffb0, intensity: 1.7, az: -30, el: 45 },
    },
    ground: { kind: 'island', look: 'waste' },
    water: 'slime',
    weather: [{ kind: 'spores' }],
  },
  volcano: {
    title: 'Volcano',
    night: true,
    sky: {
      stops: [
        [0, 0xff7a3a],
        [6, 0xd04a34],
        [18, 0x842c3a],
        [42, 0x45203c],
        [90, 0x221430],
      ],
      bands: 14,
      glow: { az: -104, el: 14, color: 0xffb04a, size: 34, strength: 0.6 },
    },
    stars: 60,
    clouds: {
      count: 13,
      light: 0xa84a44,
      dark: 0x3a1e34,
      el: [16, 40],
      size: [14, 30],
      puff: 0.6,
      speed: 0.4,
    },
    horizon: [{ kind: 'volcano', color: 0x5c2c40, height: 18, haze: 0.04 }],
    fog: { color: 0xc04a34, near: 45, far: 260 },
    light: {
      sky: 0xffa890,
      ground: 0xb04a3c,
      sun: { color: 0xffb070, intensity: 1.9, az: -30, el: 42 },
    },
    ground: { kind: 'island', look: 'volcano' },
    water: 'lava',
    weather: [{ kind: 'embers' }],
  },
  underwater: {
    title: 'Under water',
    sky: {
      stops: [
        [0, 0x1f7ab8],
        [12, 0x2a94cc],
        [32, 0x4ab8e0],
        [60, 0x8ae4f4],
        [90, 0xd8fcff],
      ],
    },
    rays: 0xd8fcff,
    horizon: [{ kind: 'reef', color: 0x103f74, accent: C.coral, height: 14, haze: 0.05 }],
    fog: { color: 0x2280bc, near: 14, far: 110 },
    light: {
      sky: 0xb8f0ff,
      ground: 0x3a6aa0,
      sun: { color: 0xc8f8ff, intensity: 1.6, az: 10, el: 70 },
    },
    ground: { kind: 'land', tile: 'sand', shape: 'dunes', height: 2, scale: 16, tint: 0x4a9ab8 },
    weather: [{ kind: 'bubbles' }],
  },
  candy: {
    title: 'Candy land',
    sky: {
      stops: [
        [0, 0xfff0d8],
        [8, 0xffd0e4],
        [26, 0xe8a8f0],
        [58, 0xa89cf8],
        [90, 0x8a8cf0],
      ],
      glow: { az: -66, el: 14, color: 0xffffff, size: 26, strength: 0.7 },
    },
    bodies: [{ kind: 'sun', az: -66, el: 14, size: 8, color: 0xfffbe0, rim: 0xffd84a }],
    clouds: {
      count: 14,
      light: 0xffffff,
      dark: 0xffa8d8,
      el: [10, 32],
      size: [10, 22],
      puff: 1.05,
      speed: 0.4,
    },
    horizon: [{ kind: 'candy', color: 0xff9cc8, accent: 0xa0f0d8, height: 9 }],
    fog: { color: 0xffe2e4, near: 60, far: 330 },
    light: {
      sky: 0xfff4ff,
      ground: 0xc090b8,
      sun: { color: 0xfff4e0, intensity: 2.2, az: 10, el: 50 },
    },
    ground: { kind: 'island', look: 'candy' },
    water: 'syrup',
    weather: [{ kind: 'petals', amount: 0.5 }],
  },
} satisfies Record<string, Mood>;

export type MoodName = keyof typeof ALL;
export const MOODS: Record<MoodName, Mood> = ALL;
export const MOOD_NAMES = Object.keys(ALL) as MoodName[];
