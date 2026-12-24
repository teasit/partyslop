/**
 * The island of Besiedeln as an animated pixel-art canvas (plain 2D canvas at a low resolution,
 * scaled up pixelated – used by the TV and, smaller and zoomable, by the phones):
 *
 * - the sea: depth shades, swell rolling in and breaking on the beach (foam runs up, drains back as
 *   bubbles), sparkles on the swell
 * - the tiles: forests (pines swaying in gusts that roll across the island), hills (clay mounds,
 *   brick stacks), pastures (grazing sheep), fields (rows of wheat in the wind), mountains,
 *   desert (dunes, cacti); a straight seam between the tiles – roads run along it
 * - settlements (smoking chimney, a villager walking around) and cities (tower with a waving flag)
 *   on the corners, roads on the edges, harbours (piers, a sign with the rate, a bobbing boat);
 *   new pieces drop in with a puff of dust
 * - the robber: a hooded figure under a storm cloud (rain, lightning) on its tile
 * - seagulls (with shadows), dolphins jumping out of the deep water
 * - now and then a two-master sailing by, well off the coast and around the island's corners
 *   (drawn in eight headings)
 * - a number chip in the middle of every tile (resource and number, 6 and 8 in red); chips with
 *   the rolled number flash after the dice, the harvest rises from the buildings
 * - the phone: corners, edges or tiles to tap glow; the chosen one shows the piece as a ghost;
 *   pinch / wheel to zoom, drag to pan, + − ⟲ buttons (`zoom: true`)
 *
 * On Mars (`table.world`) the same board in other pictures: the starry sky with an orange haze at
 * the rim instead of the sea, red ground, rocks and craters, solar panels, ice, methane vents
 * (puffing) and rusty iron slopes; rovers instead of sheep; domes (a habitat, a glass dome city
 * with an antenna) and astronauts; a dust devil under a dust storm; landing pads with landers;
 * Phobos passing by (on the ships' routes) and shooting stars, both well off the planet, and a UFO
 * instead of the kraken.
 *
 * How it is drawn (a Raspberry Pi shows it too): the picture is put together in memory (./pix.ts)
 * TICK_FPS times a second and goes to the canvas in one piece. The land is painted once, of the sea
 * only the pixels that can change are looked at, WATER_FPS times a second.
 */
import { ZoomView } from '/js/common/zoom.js';
import { Pix, pack } from './pix.js';
import { rng } from '/shared/rng.js';
import {
  RES,
  YIELD,
  graphOf,
  harborsAt,
  hexKey,
  vbCity,
  vbSeat,
  type Gain,
  type Graph,
  type Harbor,
  type Hex,
  EGG_SHOW_MS,
  type EggInfo,
  type KrakenInfo,
  type Piece,
  type Res,
  type Table,
  type Terrain,
  type World,
} from '/shared/games/besiedeln.js';

const SQ3 = Math.sqrt(3);
/** pictures per second (the fastest, rain and shooting stars, move 2–4 of the large pixels in one) */
const TICK_FPS = 30;
/** a frame this close to the next picture (ms) shows it: every 2nd at 60 Hz, every 3rd at 90 Hz … */
const TICK_SLACK = 8;
/** the sea's pictures per second */
const WATER_FPS = 12;
/** what drips steadily (rain, dust, smoke): one step of it every 1 / STREAM_FPS s */
const STREAM_FPS = 60;
/** ships keep every pixel of their picture this far (px) off the coast … */
const SHIP_CLEAR = 8;
/** … and rather this far, where the sea allows (closer water costs more on the way) */
const SHIP_ROOM = 18;
/** the grid the ships' routes are found on (px) */
const ROUTE_STEP = 4;

// ------------------------------------------------------------------ helpers

const hash = (x: number, y: number, z = 0) => {
  let h =
    (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1442695041)) | 0;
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
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const shade = (hex: string, f: number) => {
  const [r, g, b] = rgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
};
const darker = (col: number, f: number) => {
  const r = col & 255;
  const g = (col >> 8) & 255;
  const b = (col >> 16) & 255;
  return (
    ((255 << 24) | (Math.round(b * f) << 16) | (Math.round(g * f) << 8) | Math.round(r * f)) >>> 0
  );
};

type Pal = Record<string, string>;
/** ASCII pixel art → pixels ('.' = transparent). */
function sprite(rows: string[], pal: Pal): Pix {
  const p = new Pix(Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (col) p.data[y * p.width + x] = pack(col);
    }
  });
  return p;
}
/** Shifts the rows of a sprite sideways (plants leaning in the wind): `shift(y)` px per row. */
function lean(rows: string[], shift: (y: number) => number): string[] {
  return rows.map((r, y) => {
    const s = Math.max(-2, Math.min(2, shift(y)));
    return '.'.repeat(2 + s) + r + '.'.repeat(2 - s);
  });
}
/** A 1 px dark frame around a sprite (like the roads'): one pixel wider on every side. */
function outlined(rows: string[]): string[] {
  const w = Math.max(...rows.map((r) => r.length)) + 2;
  const at = (x: number, y: number) => (rows[y - 1]?.[x - 1] ?? '.') !== '.';
  return Array.from({ length: rows.length + 2 }, (_, y) =>
    Array.from({ length: w }, (_, x) =>
      at(x, y)
        ? rows[y - 1][x - 1]
        : at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)
          ? 'k'
          : '.',
    ).join(''),
  );
}

// ------------------------------------------------------------------ art

const PAL: Pal = {
  t: '#6b3f22',
  T: '#4a2a16',
  g: '#2f8f3a',
  G: '#1d6a2c',
  h: '#5cc04a',
  r: '#9a98a8',
  R: '#6c6a7c',
  l: '#c6c4d2',
  s: '#f4f0ff',
  w: '#f0dcb0',
  W: '#c9a978',
  d: '#5a3420',
  n: '#ffd23f',
  c: '#7a4a3a',
  o: '#a0663a',
  O: '#6b3f22',
  D: '#5d76ae',
  e: '#93acdc',
  b: '#eef2fc',
  k: '#140c1c',
  z: '#e8e2f4',
  Z: '#9a92b0',
  u: '#f6f2ea',
  U: '#cfc8bc',
  q: '#2a2230',
  y: '#f3d35a',
  Y: '#c99a2a',
  j: '#9a7a2a',
  m: '#c46a3a',
  M: '#8e4524',
  x: '#c4523a',
  X: '#6e2a1c',
  v: '#4fa54a',
  V: '#2f7034',
  a: '#3a2f52',
  A: '#1e1830',
  i: '#ffd23f',
};
/** Mars: the rocks rusty, plus steel, solar blue, methane violet */
const MARS_PAL: Pal = {
  ...PAL,
  r: '#b4745c',
  R: '#7a4434',
  l: '#d8987a',
  s: '#f4d0b0',
  m: '#d88a5a',
  M: '#7a3a24',
  H: '#d6dae2',
  L: '#9aa0ac',
  K: '#5c6270',
  E: '#2c4a8a',
  f: '#c8a0f0',
  F: '#7a52b0',
  C: '#ff8a3c',
};
const PINE = [
  '...g...',
  '..ghg..',
  '..ggG..',
  '.ghggG.',
  '.gggGG.',
  'ghgggGG',
  'gggGGGG',
  '.GGGGG.',
];
const WHEAT = ['y.y.y', 'YyYyY', '.yYy.', '.jYj.', '..j..'];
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
const MOUND = ['...mmm...', '.mmmmmmM.', 'mmmmmmMMM', 'MMMMMMMMM'];
const BRICKS = ['xXxxX.', 'XXXXXX', 'xxXxxX', 'XXXXXX'];
const CACTUS = ['..v..', '..vV.', 'v.vV.', 'vVvV.', '.vvVv', '..vVv', '..vV.', '..vV.'];
const SHEEP = [
  ['..uuu..', '.uuuuuq', 'uuuuuqq', '.uUuU..', '.q.q...'],
  ['..uuu..', '.uuuuuq', 'uuuuuqq', '.uUuU..', '..q.q..'],
  ['.uuu...', 'uuuuu..', 'uuuuuq.', '.uUuUqq', '.q.q...'],
];
const ROBBER = [
  '..aaa..',
  '.aaaaa.',
  '.aiAia.',
  '.aAAAa.',
  '..aAa..',
  '.aaaaa.',
  'aaaaaaa',
  'aaaaaaa',
  '.aaaaa.',
  '.aaAaa.',
  '.AA.AA.',
];
/** a settlement: the roof in the seat's colour, a chimney, a lit window and a door (framed: 13×13) */
const HUT = outlined([
  '.......cc..',
  '.....p.cc..',
  '....pppcc..',
  '...pppppP..',
  '..pppppppP.',
  '.pppppppppP',
  'pppppppppPP',
  '.wwwwwwwwW.',
  '.wnnwwwddW.',
  '.wnnwwwddW.',
  '.WWWWWWddW.',
]);
/** the tower of a city (framed: 9×14), the flag flies from its top */
const TOWER = outlined([
  'r.r.r.r',
  'rrrrrrR',
  'rllllRR',
  'rllnlRR',
  'rllnlRR',
  'rllllRR',
  'rllllRR',
  'rllnlRR',
  'rllnlRR',
  'rllllRR',
  'rllllRR',
  'RRRRRRR',
]);
const BOAT = ['...P...', '..pP...', '.ppP...', 'ppppP..', '...O...', 'ooooooo', '.oOOOo.'];
/** a two-master passing by on the open sea, bow to the right (framed: 23×20) */
const SHIP = outlined([
  '.......Txx...........',
  '.......Txxx..........',
  '.......T......T......',
  '....uuuuuu..uuuuu....',
  '....uuuuuU..uuuuU....',
  '...uuuuuuuU.uuuuuU...',
  '...uuuuuuuU.uuuuuU...',
  '....uuuuuU..uuuuU....',
  '.......T......T......',
  '..uuuuuuuuU.uuuuuuU..',
  '..uuuuuuuuU.uuuuuuU..',
  '..uuuuuuuuU.uuuuuuU..',
  '...uuuuuuU...uuuuU...',
  '.......T......T....TT',
  'oo.....T......T...oo.',
  'ooooooooooooooooooo..',
  '.ononnonnonnonnonoO..',
  '..OOOOOOOOOOOOOOOOO..',
]);
/** the two-master sailing down-right (bow at the lower right) */
const SHIP_SE = outlined([
  '.....Txx............',
  '.....Tx.............',
  '.....T..............',
  '...uuuuU............',
  '..uuuuuuU...T.......',
  '..uuuuuuU...T.......',
  '...uuuuU..uuuuU.....',
  '.....T...uuuuuuU....',
  '..uuuuuuUuuuuuuU....',
  '.uuuuuuuuUuuuuU.....',
  '.uuuuuuuuU..T.......',
  '..uuuuuuUuuuuuuU....',
  '.oooOT..uuuuuuuuU...',
  '.ooooTO.uuuuuuuuU...',
  '..oooToouuuuuuuuU...',
  '...oooooouuuuuuU....',
  '.....ooonoOOT.......',
  '.......oooooTO......',
  '.........oooToOO....',
  '...........oooooOO..',
  '..............oooOO.',
  '.................OO.',
]);
/** … towards the viewer (bow at the bottom) */
const SHIP_S = outlined([
  '.......Txx.....',
  '.......Tx......',
  '.......T.......',
  '....uuuuuuU....',
  '...uuuuuuuuU...',
  '...uuuuuuuuU...',
  '....uuuuuuU....',
  '.......T.......',
  '...uuuuuuuuU...',
  '..uuuuuuuuuuU..',
  '..uuuuuuuuuuU..',
  '..uuuuuuuuuuU..',
  '...uuuuuuuuU...',
  '...ooooToooO...',
  '...oonoTonoO...',
  '....oooTooO....',
  '....oooTooO....',
  '.....ooooO.....',
  '.....ooooO.....',
  '......ooO......',
  '.......O.......',
]);
/** … up-right (stern towards the viewer at the lower left) */
const SHIP_NE = outlined([
  '....................',
  '....................',
  '............xxT.....',
  '.............xT.....',
  '............uUUUU...',
  '......T....uUUUUUU..',
  '......T....uUUUUUU..',
  '....uUUUU...uUUUU...',
  '...uUUUUUU....T.....',
  '...uUUUUUU.uUUUUUU..',
  '....uUUUU.uUUUUUUUU.',
  '......T...uUUUUUUUU.',
  '...uUUUUUU.uUUUUUUo.',
  '..uUUUUUUUUOooToooo.',
  '..uUUUUUUUUooooooo..',
  '...uUUUUUUnooooo....',
  '.....OTooooooo......',
  '...OooTooooo........',
  '.Ooooooooo..........',
  '.Oonoooo............',
  '.Ooooo..............',
  '.OOOOO..............',
]);
/** … away from the viewer (stern at the bottom) */
const SHIP_N = outlined([
  '.....xxT.......',
  '......xT.......',
  '.......T.......',
  '....uUUUUUU....',
  '...uUUUUUUUU...',
  '...uUUUUUUUU...',
  '....uUUUUUU....',
  '.......T.......',
  '...uUUUUUUUU...',
  '..uUUUUUUUUUU..',
  '..uUUUUUUUUUU..',
  '..uUUUUUUUUUU..',
  '...uUUUUUUUU...',
  '....ooooooo....',
  '...ooooooooo...',
  '...ooooooooo...',
  '...oonononoo...',
  '...oOOOOOOOo...',
  '....ooooooo....',
  '....OOOOOOO....',
  '...............',
]);
/**
 * The easter egg: the Black Pearl – the two-master in black, its sails ragged, a black flag with a
 * white skull pixel (from the ship's rows: colours swapped, holes torn into the sails' lower edges).
 */
const PEARL_PAL: Pal = {
  ...PAL,
  u: '#3c3644',
  U: '#26222c',
  o: '#221e26',
  O: '#0c0a10',
  n: '#b08a3a',
  T: '#1a120c',
  x: '#08080c',
};
function ragged(rows: string[]): string[] {
  const sail = (c: string | undefined) => c === 'u' || c === 'U';
  let skull = false;
  return rows.map((row, y) =>
    [...row]
      .map((c, x) => {
        if (c === 'x' && !skull) {
          skull = true;
          return 'b';
        }
        if (!sail(c)) return c;
        // the lower edge of a sail torn every few pixels, now and then a hole
        if (!sail(rows[y + 1]?.[x]) && (x + y) % 3 === 0) return '.';
        if ((x * 5 + y * 7) % 23 === 0) return 'k';
        return c;
      })
      .join(''),
  );
}
/** Mars's easter egg: a flying saucer with a green alien under the dome; its rim lights blink */
const SAUCER_ROWS = [
  '.....eeee.....',
  '....eevvee....',
  '...eeevVeee...',
  '.HHHHHHHHHHHH.',
  'HLyLLyLLyLLyLK',
  '.KKKKKKKKKKKK.',
  '...KK....KK...',
];
const SAUCER = outlined(SAUCER_ROWS);
const SAUCER_BLINK = outlined(SAUCER_ROWS.map((r) => r.replace(/y/g, 'C')));
/** the kraken's head (framed: 17×18); its tentacles are drawn around it */
const KRAKEN_ROWS = [
  '.......N.......',
  '......NmM......',
  '.....NmmmM.....',
  '....NmmmmmM....',
  '....NmmmmmM....',
  '...NmmsmmmmM...',
  '...NmmmmmsmM...',
  '..NmmmmmmmmmM..',
  '..NmsmmmmmmmM..',
  '.NMMmmmmmmmMMM.',
  '.NmmMMmmmMMmmM.',
  '.mmeeeMmMeeemM.',
  '.mmeqqemeqqemM.',
  '.mmmeeemeeemmM.',
  '..mmmmmmmmmMM..',
  '..MmMmMmMmMmM..',
];
const KRAKEN = outlined(KRAKEN_ROWS);
/** killed: crosses for eyes */
const KRAKEN_DEAD = outlined(
  KRAKEN_ROWS.map((r, y) =>
    y === 11 ? '.mmqmqMmMqmqmM.' : y === 12 ? '.mmmqmmmmmqmmM.' : y === 13 ? '.mmqmqmmmqmqmM.' : r,
  ),
);
const KRAKEN_PAL: Pal = {
  m: '#c0457e',
  M: '#7e2856',
  N: '#ef86b4',
  e: '#ffe866',
  q: '#140c1c',
  s: '#f6d2e2',
};
const GULL = [
  ['z.....z', '.z...z.', '..zZz..'],
  ['.......', 'zz.Z.zz', '..zZz..'],
  ['.......', '..zZz..', 'z.....z'],
];
const DOLPHIN_FLAT = ['......D....', '..DDDDDDD..', 'DDeeeeeeeDD', 'D..bbbbb...', 'D..........'];
const DOLPHIN_UP = [
  '.......DD',
  '......DeD',
  '.....Deb.',
  '....Deb..',
  '...Deb...',
  '..DeD....',
  '.DD......',
  'DD.......',
  'D........',
];
/** a solar panel on its stand (the plateau); its glint runs across now and then */
const PANEL = ['...EEEEEE', '..EeEeEeK', '.EeEeEeK.', 'EEEEEEK..', '...K.....', '...K.....'];
/** a methane vent: a violet mound with a dark hole (it puffs) */
const VENT = ['..fff..', '.fFqFf.', 'fFFFFFF'];
/** a small crater: only its rim (the ground shows inside) */
const CRATER = ['..MMMM..', '.M....m.', 'M......m', '.m....m.', '..mmmm..'];
const ICE = ['..b.', '.beD', 'beeD', 'eeDD'];
/** a rover driving about the ice (like the sheep: two frames, then a stop with a blinking light) */
const ROVER = [
  ['..L....', '.Lyyyy.', 'LyyyyYY', '.q.q.q.'],
  ['..L....', '.Lyyyy.', 'LyyyyYY', 'q.q.q..'],
  ['..x....', '.Lyyyy.', 'LyyyyYY', '.q.q.q.'],
];
/** the dust devil (Mars's robber): two frames of a swirling funnel */
const DEVIL = [
  ['mmMmmMm', '.mMmmM.', '.MmmMm.', '..mMm..', '..Mmm..', '...mM..', '..mM...', '...m...'],
  ['MmmMmmM', '.MmmMm.', '.mMmmM.', '..Mmm..', '..mMm..', '..Mm...', '...Mm..', '...M...'],
];
/** sandy dust, framed dark: it has to show on the darkest ground */
const DEVIL_PAL: Pal = { ...PAL, m: '#f4c89a', M: '#c8804e' };
/** a habitat: a small dome in the seat's colour, a window highlight, a steel base with an airlock (framed: 13×11) */
const HAB = outlined([
  '...ppppp...',
  '..pbpppPP..',
  '.pbppppppP.',
  '.ppppppppP.',
  'pppppppppPP',
  'pppppppppPP',
  'HHHHHHHHHHH',
  'HLLqqLLLLLK',
  'KKKqqKKKKKK',
]);
/** a dome city: a glass dome with green inside on a ring in the seat's colour (framed: 21×14) */
const DOME = outlined([
  '......eeeeeee......',
  '....eebbeeeeeeD....',
  '...ebbeeeeeeeeeD...',
  '..ebeeeeeeeeeeeeD..',
  '.ebeeeegeeeeegeeeD.',
  '.eeeeeggGeeeggGeeD.',
  'eeeeegggGGeggggGeDD',
  'eeeeggggGgggggGGeDD',
  'pppppppppppppppppPP',
  'HHHHHHHHqqHHHHHHHHK',
  'KKKKKKKKqqKKKKKKKKK',
  '.KKKKKKKKKKKKKKKKK.',
]);
/** Phobos drifting across the sky (Mars's passing ship) */
const PHOBOS = outlined([
  '...HHHL....',
  '.HHLLLLLK..',
  'HLLqLLLLKK.',
  'HLLLLLLqLKK',
  '.KLLLLqLKK.',
  '..KKKKKKK..',
]);
/** a lander hovering by its landing pad (Mars's harbour boat) */
const LANDER = ['...H...', '..HpH..', '.HLLLK.', '.HLyLK.', '.KKKKK.', 'K..K..K'];
/** the UFO (Mars's kraken): a saucer with a little green alien under the glass (framed: 19×11) */
const UFO_ROWS = [
  '......eeeee......',
  '.....ebbeeeD.....',
  '....eegqgqgeD....',
  '....eeggggGeD....',
  '..HHHHHHHHHHHHH..',
  '.HLyLLyLLyLLyLLK.',
  'HLLLLLLLLLLLLLLKK',
  '.KKKKKKKKKKKKKKK.',
  '....KKKKKKKKK....',
];
const UFO = outlined(UFO_ROWS);
/** snapped: the alien's eyes wide open */
const UFO_SNAPPED = outlined(UFO_ROWS.map((r, y) => (y === 2 ? '....eegbgbgeD....' : r)));

/** the resources on Mars: regolith, energy, water, methane, iron */
export const RES_ICON_MARS: Record<Res, string[]> = {
  wood: ['...mm..', '..mmMm.', '.mmmmMM', 'mmMmmMM', 'MMMMMMM'],
  brick: outlined(['...yy', '..yy.', '.yyyy', '..yY.', '.yY..', 'yY...']),
  wool: outlined(['..b..', '.beb.', '.bee.', 'beeeD', 'beeeD', '.DDD.']),
  grain: outlined(['..f...', '..ff..', '.ffFf.', '.fFFf.', 'ffFFff', '.FFFF.']),
  ore: ['...HHHH', '..HLLLK', '.HLLLKK', 'HLLLKK.', 'KKKKK..'],
};
export const RES_ICON: Record<Res, string[]> = {
  wood: ['..OOOO.', '.OooooO', 'OotTtoO', 'OotTtoO', 'OooooOO', '.OOOOO.'],
  brick: ['.xxXxx.', '.XXXXX.', 'xxXxxXx', 'XXXXXXX', 'xXxxXxx', 'XXXXXXX'],
  // the sheep of the pastures, framed: white on the parchment chips
  wool: outlined(SHEEP[0]),
  grain: ['.y.y.y.', 'yYyYyYy', '.yYyYy.', '..jjj..', '..jYj..', '.j.j.j.'],
  ore: ['..lll..', '.llrrR.', 'lrrsrRR', 'rrrRrRR', '.RRRRR.'],
};

/** 3×5 pixel digits (and a 1 wide colon) */
const DIGITS: Record<string, string[]> = {
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'],
  ':': ['.', '#', '.', '#', '.'],
};
const textWidth = (s: string) => [...s].reduce((w, ch) => w + DIGITS[ch][0].length + 1, -1);
function drawText(g: Pix, s: string, x: number, y: number, col: number) {
  for (const ch of s) {
    const rows = DIGITS[ch];
    rows.forEach((row, yy) => {
      for (let xx = 0; xx < row.length; xx++)
        if (row[xx] === '#') g.rect(x + xx, y + yy, 1, 1, col);
    });
    x += rows[0].length + 1;
  }
}

/** A parchment plate with an optional icon and a text (number chips, harbour signs). */
function plate(icon: Pix | null, text: string, hot: boolean, red: boolean) {
  const tw = textWidth(text);
  const iw = icon ? icon.width + 1 : 0;
  const w = 2 + iw + tw + 2;
  const h = 9;
  const g = new Pix(w, h);
  const frame = pack(hot ? '#ffd23f' : '#3b2a1a');
  g.rect(1, 0, w - 2, h, frame);
  g.rect(0, 1, w, h - 2, frame);
  g.rect(1, 1, w - 2, h - 2, pack(hot ? '#fff6c8' : '#f3e6c4'));
  g.rect(1, h - 2, w - 2, 1, pack('#d9c597'));
  if (icon) g.draw(icon, 2, Math.floor((h - icon.height) / 2));
  drawText(g, text, 2 + iw, 2, pack(red ? '#d0303a' : '#3b2a1a'));
  return g;
}
const PLATES = new Map<string, Pix>();
/** The chip in the middle of a tile: resource and number (6 and 8 in red); `hot`: just rolled. */
function token(world: World, res: Res, n: number, hot: boolean): Pix {
  const key = `t|${world}|${res}|${n}|${hot}`;
  let c = PLATES.get(key);
  if (!c)
    PLATES.set(key, (c = plate(sprites(world).icon[res], String(n), hot, n === 6 || n === 8)));
  return c;
}
/** The sign of a harbour: "3:1", or the resource and "2:1". */
function harborSign(world: World, res: Res | null): Pix {
  const key = `h|${world}|${res}`;
  let c = PLATES.get(key);
  if (!c)
    PLATES.set(
      key,
      (c = plate(res ? sprites(world).icon[res] : null, res ? '2:1' : '3:1', false, false)),
    );
  return c;
}

/**
 * The world of the icons outside an island (the resource cards, the build buttons, the legend):
 * the screens set it from the table (`inWorld` in board.tsx). An island draws in its own world.
 */
let ART: World = 'island';
export function setArtWorld(world: World) {
  ART = world;
}

interface Sprites {
  pine: Pix[];
  wheat: Pix[];
  mountain: Pix;
  boulder: Pix;
  mound: Pix;
  bricks: Pix;
  cactus: Pix;
  sheep: { r: Pix; l: Pix }[];
  robber: Pix;
  tower: Pix;
  gull: Pix[];
  dolphin: { up: Pix; flat: Pix; down: Pix }[];
  icon: Record<Res, Pix>;
  hut: Map<string, Pix>;
  boat: Map<string, Pix>;
  /** by heading: 0 sailing right, 1 down-right, 2 down (towards the viewer) … 6 up, 7 up-right */
  ship: Pix[];
  /** the easter egg by heading (Mars: the saucer), and its other frame (lights blinking) */
  egg: Pix[];
  eggBlink: Pix[];
  kraken: { live: Pix; dead: Pix; hit: Pix };
  /** Mars */
  dome: Map<string, Pix>;
  panel: Pix;
  vent: Pix;
  crater: Pix;
  ice: Pix;
  devil: Pix[];
}

const SPRITES: Partial<Record<World, Sprites>> = {};
function sprites(world: World = ART): Sprites {
  return (SPRITES[world] ??= world === 'mars' ? marsSprites() : islandSprites());
}
/** The pieces of Mars: the island's set with Mars's rocks, icons, animals, ship, boat and kraken. */
function marsSprites(): Sprites {
  const base = islandSprites();
  const P = MARS_PAL;
  const ship = sprite(PHOBOS, P);
  return {
    ...base,
    mountain: sprite(MOUNTAIN, P),
    boulder: sprite(BOULDER, P),
    sheep: ROVER.map((rows) => {
      const r = sprite(rows, P);
      return { r, l: r.flipped() };
    }),
    robber: sprite(outlined(DEVIL[0]), DEVIL_PAL),
    icon: Object.fromEntries(
      Object.entries(RES_ICON_MARS).map(([k, r]) => [k, sprite(r, { ...P, s: '#ffffff' })]),
    ) as Record<Res, Pix>,
    hut: new Map(),
    boat: new Map(),
    dome: new Map(),
    egg: Array<Pix>(8).fill(sprite(SAUCER, P)),
    eggBlink: Array<Pix>(8).fill(sprite(SAUCER_BLINK, P)),
    // Phobos only looks left or right
    ship: (() => {
      const l = ship.flipped();
      return [ship, ship, ship, l, l, l, ship, ship];
    })(),
    kraken: {
      live: sprite(UFO, P),
      dead: sprite(UFO_SNAPPED, P),
      hit: sprite(
        UFO.map((r) => r.replace(/[^.]/g, 'b')),
        P,
      ),
    },
    devil: DEVIL.map((r) => sprite(outlined(r), DEVIL_PAL)),
  };
}
function islandSprites(): Sprites {
  /** lean frames: -1 … 2 (top rows shifted most) */
  const frames = (rows: string[], trunk: number) => {
    const w = rows[0].length + 4;
    const mid = Math.floor(w / 2);
    const stem = '.'.repeat(mid) + 't' + '.'.repeat(w - mid - 1);
    return [-1, 0, 1, 2].map((l) =>
      sprite(
        [
          ...lean(rows, (y) => Math.round(l * (1 - y / rows.length) * 1.2)),
          ...Array<string>(trunk).fill(stem),
        ],
        PAL,
      ),
    );
  };
  const dUp = sprite(DOLPHIN_UP, PAL);
  const dFlat = sprite(DOLPHIN_FLAT, PAL);
  const dDown = sprite([...DOLPHIN_UP].reverse(), PAL);
  return {
    pine: frames(PINE, 2),
    wheat: frames(WHEAT, 0),
    mountain: sprite(MOUNTAIN, PAL),
    boulder: sprite(BOULDER, PAL),
    mound: sprite(MOUND, PAL),
    bricks: sprite(BRICKS, PAL),
    cactus: sprite(CACTUS, PAL),
    sheep: SHEEP.map((rows) => {
      const r = sprite(rows, PAL);
      return { r, l: r.flipped() };
    }),
    robber: sprite(ROBBER, PAL),
    tower: sprite(TOWER, PAL),
    gull: GULL.map((r) => sprite(r, PAL)),
    dolphin: [
      { up: dUp, flat: dFlat, down: dDown },
      { up: dUp.flipped(), flat: dFlat.flipped(), down: dDown.flipped() },
    ],
    icon: Object.fromEntries(
      Object.entries(RES_ICON).map(([k, r]) => [k, sprite(r, { ...PAL, s: '#ffffff' })]),
    ) as Record<Res, Pix>,
    hut: new Map(),
    boat: new Map(),
    ship: (() => {
      const [e, se, south, ne, north] = [SHIP, SHIP_SE, SHIP_S, SHIP_NE, SHIP_N].map((rows) =>
        sprite(rows, PAL),
      );
      return [e, se, south, se.flipped(), e.flipped(), ne.flipped(), north, ne];
    })(),
    ...(() => {
      const [e, se, south, ne, north] = [SHIP, SHIP_SE, SHIP_S, SHIP_NE, SHIP_N].map((rows) =>
        sprite(ragged(rows), PEARL_PAL),
      );
      const egg = [e, se, south, se.flipped(), e.flipped(), ne.flipped(), north, ne];
      return { egg, eggBlink: egg };
    })(),
    kraken: {
      live: sprite(KRAKEN, { ...PAL, ...KRAKEN_PAL }),
      dead: sprite(KRAKEN_DEAD, { ...PAL, ...KRAKEN_PAL }),
      // a hit: the whole head flashes white for a moment
      hit: sprite(
        KRAKEN.map((r) => r.replace(/[^.]/g, 'b')),
        PAL,
      ),
    },
    dome: new Map(),
    panel: sprite(PANEL, MARS_PAL),
    vent: sprite(VENT, MARS_PAL),
    crater: sprite(CRATER, MARS_PAL),
    ice: sprite(ICE, MARS_PAL),
    devil: [],
  };
}
const coloured = (cache: Map<string, Pix>, rows: string[], color: string, pal: Pal = PAL) => {
  let c = cache.get(color);
  if (!c) cache.set(color, (c = sprite(rows, { ...pal, p: color, P: shade(color, 0.7) })));
  return c;
};

/** the frame around pieces, their shadow, a flag's pole, Mars's steel */
const OUTLINE = pack('#140c1c');
const SHADOW = pack('#140c1c', 0.35);
const POLE = pack('#6b3f22');
const STEEL = pack('#d6dae2');

/**
 * A settlement (a hut) or a city (a tower with a flag behind two houses) on corner (x, y) of `g`:
 * on the island, and as the icons of the build buttons. `t`, `wave`: the flag in the wind.
 */
function drawHouse(
  g: Pix,
  x: number,
  y: number,
  color: string,
  city: boolean,
  t = 0,
  wave = 0,
  world: World = ART,
) {
  if (world === 'mars') return drawDome(g, x, y, color, city, t, wave);
  const sp = sprites('island');
  const hut = coloured(sp.hut, HUT, color);
  if (!city) {
    g.rect(x - 5, y + 3, 13, 1, SHADOW);
    g.draw(hut, x - 6, y - 10);
    return;
  }
  g.rect(x - 9, y + 5, 21, 1, SHADOW);
  const tx = x - 1;
  const ty = y - 17;
  g.draw(sp.tower, tx, ty);
  // the flag on the tower's top: a pole, the cloth waving in the seat's colour
  g.rect(tx + 3, ty - 7, 3, 7, OUTLINE);
  g.rect(tx + 4, ty - 6, 1, 6, POLE);
  drawFlag(g, tx + 5, ty - 7, color, t, wave);
  g.draw(hut, x - 10, y - 10);
  g.draw(hut, x - 2, y - 8);
}

/** A flag's cloth in the wind, from its pole at (x, y) to the right. */
function drawFlag(g: Pix, x: number, y: number, color: string, t: number, wave: number) {
  const [cloth, fold] = flagColors(color);
  for (let c = 0; c < 5; c++) {
    const off = Math.round(Math.sin(t * 7 - c * 1.3 + wave) * 0.8);
    g.rect(x + c, y + off, 1, 4, OUTLINE);
    g.rect(x + c, y + 1 + off, 1, 2, c ? cloth : fold);
  }
}
const FLAGS = new Map<string, [number, number]>();
function flagColors(color: string): [number, number] {
  let f = FLAGS.get(color);
  if (!f) FLAGS.set(color, (f = [pack(color), pack(shade(color, 0.7))]));
  return f;
}

/**
 * Mars: a habitat (a small dome) or a dome city (a glass dome on a ring in the seat's colour,
 * an antenna with the seat's flag) on corner (x, y) – in the same boxes as the island's houses.
 */
function drawDome(
  g: Pix,
  x: number,
  y: number,
  color: string,
  city: boolean,
  t: number,
  wave: number,
) {
  const sp = sprites('mars');
  if (!city) {
    g.rect(x - 5, y + 3, 13, 1, SHADOW);
    g.draw(coloured(sp.hut, HAB, color, MARS_PAL), x - 6, y - 8);
    return;
  }
  g.rect(x - 9, y + 3, 21, 1, SHADOW);
  // the antenna behind the dome, the flag waving from its top
  const px = x + 5;
  const ty = y - 20;
  g.rect(px - 1, ty, 3, 10, OUTLINE);
  g.rect(px, ty + 1, 1, 9, STEEL);
  drawFlag(g, px + 2, ty, color, t, wave);
  g.draw(coloured(sp.dome, DOME, color, MARS_PAL), x - 10, y - 11);
}

/**
 * A pixel sprite as an image URL: square (shown as a square <img> without stretching it), `pad` px
 * of room around it, scaled up 4× so the browser doesn't blur it.
 */
function iconUrl(src: Pix, pad = 1): string {
  const n = Math.max(src.width, src.height) + 2 * pad;
  return src.toCanvas(4, n, n).toDataURL();
}

const ICON_URLS = new Map<string, string>();
/** A resource's pixel icon as an image URL (for the cards on the phones and the TV). */
export function resIconUrl(res: Res, world: World = ART): string {
  const key = `${world}|${res}`;
  let u = ICON_URLS.get(key);
  // the sheep has its frame for room already
  const pad = world === 'island' && res === 'wool' ? 0 : 1;
  if (!u) ICON_URLS.set(key, (u = iconUrl(sprites(world).icon[res], pad)));
  return u;
}

/** a development card: two parchment cards, a "?" on the front one */
const DEV_CARD = outlined([
  '...wwwwwwwww',
  '...wWWWWWWWW',
  '...wW......W',
  'wwwwwwwwwW.W',
  'wwwqqqqwwW.W',
  'wwqqwwqqwW.W',
  'wwwwwwqqwW.W',
  'wwwwwqqwwW.W',
  'wwwwqqwwwW.W',
  'wwwwqqwwwWWW',
  'wwwwwwwwwW..',
  'wwwwqqwwwW..',
  'wwwwqqwwwW..',
  'wWWWWWWWWW..',
]);

export type PieceIcon = Piece | 'dev';
/** A piece's icon: its image URL and its size in pixels of the island. */
export interface PieceIconImg {
  url: string;
  w: number;
  h: number;
}
const PIECE_ICONS = new Map<string, PieceIconImg>();
/**
 * The icon of a build button and the legend of costs: a road, a settlement and a city as they stand
 * on the island (in `color`), a development card. Scaled up 4×, `w` × `h` pixels of the island.
 */
export function pieceIconUrl(kind: PieceIcon, color: string, world: World = ART): PieceIconImg {
  const key = `${world}:${kind}:${color}`;
  let icon = PIECE_ICONS.get(key);
  if (icon) return icon;
  const mars = world === 'mars';
  // the piece's box: where drawHouse draws around (x, y)
  const [w, h, x, y] =
    kind === 'city'
      ? mars
        ? [23, 25, 11, 21]
        : [23, 31, 11, 25]
      : kind === 'settlement'
        ? mars
          ? [15, 13, 7, 9]
          : [15, 15, 7, 11]
        : [19, 13, 0, 0];
  let src = new Pix(w, h);
  if (kind === 'dev') src = sprite(DEV_CARD, PAL);
  else if (kind === 'road') {
    // like an edge of a tile: 30° up, outline, colour and a light top as on the island
    const pts: [number, number][] = [];
    for (let k = 0; k <= 14; k++) pts.push([2 + k, Math.round(10 - (k * 8) / 14)]);
    drawRoad(src, pts, pack(color));
  } else drawHouse(src, x, y, color, kind === 'city', 0, 0, world);
  icon = { url: src.toCanvas(4).toDataURL(), w: src.width, h: src.height };
  PIECE_ICONS.set(key, icon);
  return icon;
}

/**
 * Roads through the points `pts`: dark outline (pass 0), the colour (1), a light top (2); all: -1.
 */
function drawRoad(g: Pix, pts: [number, number][], color: number, pass: -1 | 0 | 1 | 2 = -1) {
  if (pass <= 0) for (const [x, y] of pts) g.rect(x - 2, y - 2, 5, 5, OUTLINE);
  if (pass === -1 || pass === 1) for (const [x, y] of pts) g.rect(x - 1, y - 1, 3, 3, color);
  if (pass === -1 || pass === 2) for (const [x, y] of pts) g.rect(x - 1, y - 1, 1, 1, ROAD_TOP);
}
const ROAD_TOP = pack('#ffffff', 0.35);

// ------------------------------------------------------------------ scene

const WATER = ['#16285e', '#1f3c8c', '#2a5cc0', '#3a86db', '#62b8ee', '#a8e2ff'].map((c) =>
  pack(c),
);
const FOAM = pack('#e8fbff');
/** bubbles left behind by a breaking wave, the lip of a wave about to break */
const LACE = pack('#c4ecfc');
const SPARKLE = pack('#ffffff');
/** the surf: one wave every SURF_PERIOD s, swell crests SWELL_GAP px apart, breaking SURF_LINE px out */
const SURF_PERIOD = 4.5;
const SWELL_GAP = 7;
const SURF_LINE = 4.5;

const GROUND: Record<Terrain, number[]> = {
  forest: ['#3c9a3e', '#2f8436', '#246c2d'].map((c) => pack(c)),
  hills: ['#c97a44', '#b86a36', '#a0582a'].map((c) => pack(c)),
  pasture: ['#9ad65a', '#86c84c', '#70b23e'].map((c) => pack(c)),
  fields: ['#ecc757', '#ddb544', '#c99d33'].map((c) => pack(c)),
  mountains: ['#a8a090', '#938b7c', '#7c7568'].map((c) => pack(c)),
  desert: ['#f4e2a4', '#e9d08a', '#d9bc70'].map((c) => pack(c)),
};
const SAND = ['#f6dd94', '#e9c877', '#d4ad5c'].map((c) => pack(c));
const FLOWERS = ['#ffffff', '#ffd23f', '#ff8ac2'].map((c) => pack(c));

/** Mars: dust plain, solar plateau, ice crater, methane vents, iron slope, storm basin */
const MARS_GROUND: Record<Terrain, number[]> = {
  forest: ['#c8693f', '#b65c36', '#9e4e2e'].map((c) => pack(c)),
  hills: ['#dba45c', '#c9914c', '#b27e40'].map((c) => pack(c)),
  pasture: ['#e6eef2', '#cddde6', '#b0c6d4'].map((c) => pack(c)),
  fields: ['#957490', '#81647e', '#6c536a'].map((c) => pack(c)),
  mountains: ['#7e4736', '#6c3c2e', '#5a3126'].map((c) => pack(c)),
  desert: ['#5e392c', '#523126', '#45291f'].map((c) => pack(c)),
};
/** the rim of the plateau (Mars's beach) */
const RIM = ['#a8583a', '#93492f', '#7c3c26'].map((c) => pack(c));
/** the sky around Mars: deep space … the orange haze at the rim (by depth level 0 … 4) */
const SKY = ['#0b0710', '#120a16', '#1c0f1a', '#2c1520', '#43201f'].map((c) => pack(c));
const HAZE = pack('#7a3a26');
const STARS = ['#f4f0ff', '#c6c4d2', '#ffe8c0', '#9a92b0'].map((c) => pack(c));

const WHITE = pack('#ffffff');
const YELLOW = pack('#ffd23f');
const ORANGE = pack('#ff8a3c');
const GLOW = pack('#ffe866');
/** the storm's rain, Mars: its dust; the smoke of the chimneys, of the methane vents */
const RAIN = pack('#96b4f0', 0.7);
const DUST = [pack('#d89a6a', 0.8), pack('#a0603a', 0.8)];
const SMOKE = pack('#d8d4e4');
const METHANE = pack('#d8c0f0');
/** a tile to tap; a chip under the robber; foam at a boat's bow; shadows; a villager; the UFO's beam */
const MARK = pack('#ffffff', 0.2);
const CHIP_SHADE = pack('#140c1c', 0.55);
const BOW_FOAM = pack('#e8fbff', 0.7);
const GULL_SHADOW = pack('#0a1432', 0.25);
const ROBBER_SHADOW = pack('#0a0614', 0.4);
const SKIN = pack('#ffc7a0');
const TROUSERS = pack('#3e2d72');
const BEAM = pack('#b4ffb0', 0.25);
/** the storm's cloud (Mars: red dust): [x, y, radius, colour] */
const CLOUD: Record<World, [number, number, number, number][]> = {
  island: [
    [-7, 1, 5, pack('#4a4660')],
    [7, 1, 5, pack('#4a4660')],
    [0, 2, 6, pack('#3e3a52')],
    [-3, -2, 5, pack('#6a6684')],
    [4, -3, 5, pack('#6a6684')],
    [0, -4, 4, pack('#86829e')],
  ],
  mars: [
    [-7, 1, 5, pack('#a4684a')],
    [7, 1, 5, pack('#a4684a')],
    [0, 2, 6, pack('#8e5a40')],
    [-3, -2, 5, pack('#c88c64')],
    [4, -3, 5, pack('#c88c64')],
    [0, -4, 4, pack('#e4b088')],
  ],
};

type ObjKind =
  | 'pine'
  | 'wheat'
  | 'mountain'
  | 'boulder'
  | 'mound'
  | 'bricks'
  | 'cactus'
  | 'panel'
  | 'vent'
  | 'crater'
  | 'ice';
interface Obj {
  x: number;
  y: number;
  kind: ObjKind;
  ph: number;
}
/** the line an object stands on (a crater lies flat: what is on its rim is in front) */
const footOf = (o: Obj) => (o.kind === 'crater' ? o.y - 4 : o.y);
/** Something that moves among the objects: `y` is the line it stands on, `i` which one it is. */
interface Mover {
  y: number;
  k: 'sheep' | 'house' | 'villager' | 'robber';
  i: number;
}
/** A tile's number chip: its two pictures and where it lies. */
interface Chip {
  tile: number;
  n: number;
  x: number;
  y: number;
  cold: Pix;
  hot: Pix;
}
interface Sheep {
  hx: number;
  hy: number;
  r: number;
  ph: number;
  hex: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  /** a pixel (`pack`) */
  color: number;
  size: number;
  g: number;
}
interface Popup {
  x: number;
  y: number;
  res: Res;
  at: number;
}
interface Gull {
  x: number;
  y: number;
  vx: number;
  ph: number;
  h: number;
}
interface Dolphin {
  x: number;
  y: number;
  dir: 1 | -1;
  at: number;
  splashed: number;
}

/** Mars: a shooting star (x, y: where it starts; it streaks down to the side) */
interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  at: number;
}

/**
 * A ship passing by on the open sea (Mars: Phobos in the sky): it follows `path` from one edge of
 * the picture to another, `s` px along it (x: its middle, y: its keel; v px/s; heading: see
 * Sprites.ship).
 */
interface Ship {
  path: [number, number][];
  /** the path's length up to each point */
  at: number[];
  s: number;
  x: number;
  y: number;
  v: number;
  heading: number;
  wake: number;
  /** the easter egg (table.egg): caught – it flees; tapped – when (a splash on the phone) */
  egg?: { id: number; caught: boolean; tapped: number };
}
/** The kraken on the island: where it rose (x, y: its middle at the waterline) and what it went through. */
interface Kraken {
  id: number;
  x: number;
  y: number;
  /** when it rose, dived again (not killed), was killed; the last hit */
  at: number;
  gone: number | null;
  dead: number | null;
  hitAt: number;
}

/** Something to tap: a corner (v), an edge (e) or a tile (h). */
export interface Target {
  k: 'v' | 'e' | 'h';
  i: number;
}
export interface Targets {
  v?: number[];
  e?: number[];
  h?: number[];
}
/** The piece to show at the chosen target (half transparent). */
export type Ghost = { kind: Piece | 'robber'; seat: number } | null;

export interface IslandOptions {
  width?: number;
  height?: number;
  /** water around the island (px) */
  margin?: number;
  onTap?: ((t: Target | null) => void) | null;
  /** a tap on the kraken (it then takes the tap, no corner or edge) */
  onKraken?: ((id: number) => void) | null;
  /** a tap on the easter egg ship (it then takes the tap) */
  onEgg?: ((id: number) => void) | null;
  /** pinch/wheel zoom and panning with buttons (phone) */
  zoom?: boolean;
}

export class Island {
  W: number;
  H: number;
  /** what is shown: gets the finished picture in one copy */
  canvas: HTMLCanvasElement;
  screen: CanvasRenderingContext2D;
  /** the picture is put together here (`pix`: its pixels) */
  image: ImageData;
  pix: Pix;
  hexes: Hex[];
  harbors: Harbor[];
  g: Graph;
  /** names and pictures: the island or Mars */
  world: World;
  mars: boolean;
  s = 10;
  ox = 0;
  oy = 0;
  centers: [number, number][] = [];
  vpos: [number, number][] = [];
  hexAt: Int16Array;
  land: Uint8Array;
  wdist: Uint8Array;
  ldist: Uint8Array;
  /** Mars: the haze's phase per pixel */
  foamPh: Float32Array;
  /** the surf's phase (0…1.6, smooth so a break rolls along the coast), bubbles, ragged foam edge */
  surfPh: Float32Array;
  lace: Float32Array;
  surfEdge: Float32Array;
  depth: Uint8Array = new Uint8Array(0);
  pixels: number[][] = [];
  border: number[][] = [];
  /** the sea and, never changing, the land with the piers and harbour signs */
  ground: Pix;
  /** 1 where the piers and signs are */
  decoAt: Uint8Array;
  /** the pixels of the sea that can change (see `prepareWater`) … */
  surf = new Int32Array(0);
  swell = new Int32Array(0);
  far = new Int32Array(0);
  /** … when a crest is at each of `swell`, and the long waves' phase per column */
  swellPh = new Float64Array(0);
  columns: { sin: Float64Array; cos: Float64Array };
  /** where each harbour's boat lies */
  boatSpots: [number, number][] = [];
  /** the pixels of the roads and their colours */
  roadAt: number[] = [];
  roadCol: number[] = [];
  /** the tiles to tap: their inner pixels and their borders */
  markIn: number[] = [];
  markEdge: number[] = [];
  chips: Chip[] = [];
  /** plants and rocks, back to front (`footOf`) */
  objs: Obj[] = [];
  sheep: Sheep[] = [];
  deep: number[] = [];
  particles: Particle[] = [];
  popups: Popup[] = [];
  gulls: Gull[] = [];
  dolphins: Dolphin[] = [];
  ships: Ship[] = [];
  meteors: Meteor[] = [];
  nextMeteor = 3;
  /** where a ship (its whole picture) fits, on a grid of ROUTE_STEP px (gw × gh nodes) */
  sea: Uint8Array | null = null;
  gw = 0;
  gh = 0;
  nextShip = 12 + Math.random() * 18;
  kraken: Kraken | null = null;
  /** the last kraken seen (one that sank stays gone while the table still has it) */
  krakenSeen = 0;
  /** the last easter egg seen (one that left stays gone while the table still has it) */
  eggSeen = 0;
  colors: string[] = [];
  vb: number[] = [];
  roads: number[] = [];
  robber = 0;
  /** when a piece was built (drop-in) */
  spawnV = new Map<number, number>();
  spawnE = new Map<number, number>();
  stormPos: [number, number] = [0, 0];
  robberPos: [number, number] = [0, 0];
  targets = { v: new Set<number>(), e: new Set<number>(), h: new Set<number>() };
  selected: Target | null = null;
  ghost: Ghost = null;
  /** the rolled sum and when it was shown (chips with that number flash) */
  rolled: number | null = null;
  rolledAt = -99;
  /** zoom (phone): the canvas is scaled and moved inside `wrap` (ZoomView) */
  zoom: ZoomView | null = null;
  wrap: HTMLElement | null = null;
  flash = 0;
  /** the lightning bolt under the robber's cloud (s left) – only there, the screen stays as it is */
  bolt = 0;
  t = 0;
  lastWater = -1;
  /** steps of what drips steadily that are due */
  stream = 0;
  /** something changed: the next frame shows it */
  changed = true;
  /** the canvas is on the screen (scrolled away it is not drawn) */
  seen = true;
  watch: IntersectionObserver;
  nextGull = 1;
  nextDolphin = 2.5;
  nextBolt = 4;
  raf = 0;
  last = 0;
  destroyed = false;
  onTap: ((t: Target | null) => void) | null;
  onKraken: ((id: number) => void) | null;
  onEgg: ((id: number) => void) | null;

  constructor(
    parent: HTMLElement,
    table: Table,
    {
      width = 448,
      height = 336,
      margin = 10,
      onTap = null,
      onKraken = null,
      onEgg = null,
      zoom = false,
    }: IslandOptions = {},
  ) {
    this.W = width;
    this.H = height;
    this.onTap = onTap;
    this.onKraken = onKraken;
    this.onEgg = onEgg;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'bs-island';
    this.canvas.width = width;
    this.canvas.height = height;
    // opaque: the sea covers everything anyway (cheaper to composite); on the CPU
    // (`willReadFrequently`): it only gets whole pictures, and on some phones (Pixel 7, Chrome) a
    // GPU canvas flickered
    this.screen = this.canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    this.image = this.screen.createImageData(width, height);
    this.pix = new Pix(width, height, new Uint32Array(this.image.data.buffer));
    this.ground = new Pix(width, height);
    const column = (fn: (a: number) => number) =>
      Float64Array.from({ length: width }, (_, x) => fn(x * 0.13));
    this.columns = { sin: column(Math.sin), cos: column(Math.cos) };
    this.hexes = table.hexes;
    this.harbors = table.harbors;
    this.world = table.world === 'mars' ? 'mars' : 'island';
    this.mars = this.world === 'mars';
    if (this.mars) this.canvas.style.background = '#0b0710';
    this.g = graphOf(table.hexes);
    const n = width * height;
    this.hexAt = new Int16Array(n);
    this.land = new Uint8Array(n);
    this.wdist = new Uint8Array(n);
    this.ldist = new Uint8Array(n);
    this.foamPh = new Float32Array(n);
    this.surfPh = new Float32Array(n);
    this.lace = new Float32Array(n);
    this.surfEdge = new Float32Array(n);
    this.decoAt = new Uint8Array(n);
    this.layout(margin);
    this.rasterize();
    this.paintLand();
    this.placeObjects();
    this.drawHarbors();
    this.prepareWater();
    this.findSea();
    this.hexes.forEach((h, tile) => {
      const res = YIELD[h.t];
      if (!h.n || !res) return;
      const cold = token(this.world, res, h.n, false);
      const [x, y] = this.centers[tile];
      this.chips.push({
        tile,
        n: h.n,
        x: x - Math.floor(cold.width / 2),
        y: y - 4,
        cold,
        hot: token(this.world, res, h.n, true),
      });
    });
    this.robber = table.robber;
    this.stormPos = [...this.robberSpot(table.robber, 'cloud')];
    this.robberPos = [...this.robberSpot(table.robber, 'figure')];
    this.setTable(table);
    if (zoom) {
      this.zoom = new ZoomView(this.canvas, { cls: 'bs-zoomwrap' });
      this.wrap = this.zoom.wrap;
      parent.append(this.wrap);
    } else parent.append(this.canvas);
    // with zoom the wrapper captures the pointer, so the click arrives there (not on the canvas)
    if (onTap || onKraken || onEgg) (this.wrap ?? this.canvas).addEventListener('click', this.tap);
    this.watch = new IntersectionObserver((e) => {
      this.seen = e[e.length - 1].isIntersecting;
      this.changed = true;
    });
    this.watch.observe(this.canvas);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- setup

  layout(margin: number) {
    const { g } = this;
    const xs = g.vx.map((x) => (x * SQ3) / 2);
    const ys = g.vy.map((y) => y / 2);
    // room for the harbours outside the coast
    const pad = 0.9;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    this.s = Math.min((this.W - 2 * margin) / (maxX - minX), (this.H - 2 * margin) / (maxY - minY));
    this.ox = this.W / 2 - (this.s * (minX + maxX)) / 2;
    this.oy = this.H / 2 - (this.s * (minY + maxY)) / 2;
    this.centers = this.hexes.map((h) => [
      Math.round(this.ox + this.s * SQ3 * (h.q + h.r / 2)),
      Math.round(this.oy + this.s * 1.5 * h.r),
    ]);
    this.vpos = g.vx.map((x, v) => [
      Math.round(this.ox + ((x * SQ3) / 2) * this.s),
      Math.round(this.oy + (g.vy[v] / 2) * this.s),
    ]);
  }

  /** pixel → tile; the coast wobbles a little outside the tiles (corners stand on the beach) */
  rasterize() {
    const { W, H, s } = this;
    const idx = new Map(this.hexes.map((t, i) => [hexKey(t.q, t.r), i]));
    const hexOf = (px: number, py: number) => {
      const qf = (SQ3 / 3) * px - py / 3;
      const rf = (2 / 3) * py;
      let cx = Math.round(qf);
      let cz = Math.round(rf);
      const cy = Math.round(-qf - rf);
      const dx = Math.abs(cx - qf);
      const dy = Math.abs(cy + qf + rf);
      const dz = Math.abs(cz - rf);
      if (dx > dy && dx > dz) cx = -cy - cz;
      else if (dy <= dz) cz = -cx - cy;
      return idx.get(hexKey(cx, cz)) ?? -1;
    };
    const mid = this.hexes.reduce(
      (a, h) => [a[0] + SQ3 * (h.q + h.r / 2), a[1] + 1.5 * h.r],
      [0, 0],
    );
    const bcx = mid[0] / this.hexes.length;
    const bcy = mid[1] / this.hexes.length;
    this.pixels = this.hexes.map(() => []);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const px = (x + 0.5 - this.ox) / s;
        const py = (y + 0.5 - this.oy) / s;
        let t = hexOf(px, py);
        if (t < 0) {
          const dx = bcx - px;
          const dy = bcy - py;
          const dl = Math.hypot(dx, dy) || 1;
          const jx = (noise(x * 0.12, y * 0.12, 1) - 0.5) * 0.3 + (dx / dl) * 0.17;
          const jy = (noise(x * 0.12, y * 0.12, 2) - 0.5) * 0.3 + (dy / dl) * 0.17;
          t = hexOf(px + jx, py + jy);
        }
        this.hexAt[i] = t;
        if (t >= 0) {
          this.land[i] = 1;
          this.pixels[t].push(i);
        }
      }
    }
    // tile borders (pixels next to another tile)
    this.border = this.hexes.map(() => []);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const t = this.hexAt[i];
        if (t < 0) continue;
        const diff = (j: number) => this.hexAt[j] !== t;
        if (
          (x > 0 && diff(i - 1)) ||
          (x < W - 1 && diff(i + 1)) ||
          (y > 0 && diff(i - W)) ||
          (y < H - 1 && diff(i + W))
        )
          this.border[t].push(i);
      }
    }
    // distance to the coast, from both sides (BFS)
    const bfs = (out: Uint8Array, from: (i: number) => boolean, inside: (i: number) => boolean) => {
      const q = new Int32Array(W * H);
      let head = 0;
      let tail = 0;
      out.fill(255);
      for (let i = 0; i < W * H; i++)
        if (from(i)) {
          out[i] = 0;
          q[tail++] = i;
        }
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
    bfs(
      this.wdist,
      (i) => this.land[i] === 1,
      (i) => this.land[i] === 0,
    );
    bfs(
      this.ldist,
      (i) => this.land[i] === 0,
      (i) => this.land[i] === 1,
    );
    this.depth = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const x = i % W;
      const y = Math.floor(i / W);
      this.foamPh[i] = noise(x * 0.07, y * 0.07, 3) * 9;
      this.surfPh[i] = noise(x * 0.035, y * 0.035, 7) * 1.6;
      this.lace[i] = hash(x, y, 41);
      this.surfEdge[i] = (noise(x * 0.22, y * 0.22, 3) - 0.5) * 1.4;
      // depth level 0 (deep) … 4 (shallow): distance to the coast, made wobbly with noise
      const d =
        this.wdist[i] + (noise(x * 0.09, y * 0.09, 12) - 0.5) * 9 + (hash(x, y, 13) - 0.5) * 1.5;
      this.depth[i] = d < 5 ? 4 : d < 10 ? 3 : d < 17 ? 2 : d < 27 ? 1 : 0;
      if (this.land[i] === 0 && this.wdist[i] >= 9) this.deep.push(i);
    }
  }

  /** The land (static): beach at the coast, the ground of every terrain, a seam between tiles. */
  paintLand() {
    const { W, H } = this;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!this.land[i]) continue;
        const ti = this.hexAt[i];
        const terr = this.hexes[ti].t;
        const n = noise(x * 0.25, y * 0.25, 4) * 0.7 + hash(x, y, 5) * 0.3;
        let k = n < 0.38 ? 0 : n < 0.66 ? 1 : 2;
        const ld = this.ldist[i];
        let col: number;
        if (this.mars) col = this.marsGround(x, y, ti, terr, k, ld);
        else if (terr !== 'desert' && (ld <= 2 || (ld === 3 && hash(x, y, 6) < 0.5))) {
          col = SAND[ld === 1 && hash(x, y, 7) < 0.3 ? 2 : k === 2 ? 1 : 0];
        } else {
          if (terr === 'fields') {
            // rows of wheat
            const row = Math.floor((y + noise(x * 0.1, y * 0.1, 14) * 3) / 2) % 2;
            k = row ? Math.min(2, k + 1) : Math.max(0, k - 1);
          } else if (terr === 'desert') {
            // dune ripples
            if (Math.sin(x * 0.32 + y * 0.85 + noise(x * 0.08, y * 0.08, 15) * 6) > 0.75) k = 2;
          }
          col = GROUND[terr][k];
          if (terr === 'pasture' && hash(x, y, 8) < 0.025)
            col = FLOWERS[Math.floor(hash(x, y, 9) * 3)];
          if (terr === 'mountains' && hash(x, y, 10) < 0.04) col = pack('#c6c0b0');
          if (terr === 'hills' && noise(x * 0.3, y * 0.3, 16) > 0.78) col = pack('#8e4524');
          if (terr === 'forest' && hash(x, y, 17) < 0.02) col = pack('#5cc04a');
        }
        // a darker seam between tiles: the roads run along it
        const right = x < W - 1 ? this.hexAt[i + 1] : -1;
        const down = y < H - 1 ? this.hexAt[i + W] : -1;
        if ((right >= 0 && right !== ti) || (down >= 0 && down !== ti)) col = darker(col, 0.8);
        this.ground.data[i] = col;
      }
    }
  }

  /** Mars's ground at (x, y): a rusty rim at the edge, then the terrain with its marks. */
  marsGround(x: number, y: number, ti: number, terr: Terrain, k: number, ld: number): number {
    if (ld <= 1 || (ld === 2 && hash(x, y, 6) < 0.5)) return RIM[ld === 1 ? 2 : k === 2 ? 1 : 0];
    if (terr === 'pasture') {
      // the ice in a crater: a darker ring inside the tile, cracks
      const d = this.inner(ti, x, y);
      if (d > 0.56 && d < 0.64) return pack('#8fa8b8');
      if (d >= 0.64) k = Math.min(2, k + 1);
      if (hash(x, y, 18) < 0.02) return pack('#9fb8c8');
    } else if (terr === 'hills') {
      // fine stripes on the plateau
      if ((x + y * 2) % 9 === 0 && hash(x, y, 19) < 0.5) k = 2;
    } else if (terr === 'fields') {
      if (noise(x * 0.3, y * 0.3, 16) > 0.74) return pack('#b494b0');
    } else if (terr === 'desert') {
      if (Math.sin(x * 0.32 + y * 0.85 + noise(x * 0.08, y * 0.08, 15) * 6) > 0.75) k = 0;
    } else if (terr === 'forest') {
      if (hash(x, y, 17) < 0.03) return pack('#7a3a24');
      if (noise(x * 0.2, y * 0.2, 20) > 0.8) k = 0;
    } else if (terr === 'mountains') {
      if (hash(x, y, 10) < 0.04) return pack('#a8664c');
    }
    return MARS_GROUND[terr][k];
  }

  /** How far a point is from the centre of tile ti (0 centre … 1 its edge). */
  inner(ti: number, x: number, y: number) {
    const [cx, cy] = this.centers[ti];
    const dx = Math.abs(x + 0.5 - cx) / this.s;
    const dy = Math.abs(y + 0.5 - cy) / this.s;
    return Math.max(dx / (SQ3 / 2), dx / SQ3 + dy);
  }

  /** Plants, rocks and animals, away from the chip in the middle and the corners. */
  placeObjects() {
    const { W, s } = this;
    this.hexes.forEach((t, ti) => {
      const rnd = rng(ti * 7919 + 17);
      const [cx, cy] = this.centers[ti];
      const mine: Obj[] = [];
      const ok = (x: number, y: number, clear: number, gap: number) => {
        const i = y * W + x;
        if (this.hexAt[i] !== ti || this.ldist[i] < 3) return false;
        if (this.inner(ti, x, y) > 0.74) return false;
        if (Math.hypot(x - cx, (y - cy) * 1.25) < clear * s) return false;
        return mine.every((o) => Math.hypot(o.x - x, o.y - y) >= gap);
      };
      const spot = (clear: number, gap: number): [number, number] | null => {
        for (let a = 0; a < 80; a++) {
          const p = this.pixels[ti][Math.floor(rnd() * this.pixels[ti].length)];
          const x = p % W;
          const y = Math.floor(p / W);
          if (ok(x, y, clear, gap)) return [x, y];
        }
        return null;
      };
      const scatter = (kind: ObjKind, n: number, clear: number, gap: number) => {
        for (let k = 0; k < n; k++) {
          const p = spot(clear, gap);
          if (p) mine.push({ x: p[0], y: p[1], kind, ph: rnd() * 6.28 });
        }
      };
      if (this.mars) {
        if (t.t === 'forest') {
          scatter('boulder', 3, 0.42, 7);
          scatter('crater', 1, 0.45, 10);
        } else if (t.t === 'hills')
          scatter('panel', Math.max(3, Math.round((s * s) / 90)), 0.42, 10);
        else if (t.t === 'fields') scatter('vent', 3, 0.42, 9);
        else if (t.t === 'mountains') {
          mine.push({
            x: Math.round(cx - s * 0.05),
            y: Math.round(cy - s * 0.32),
            kind: 'mountain',
            ph: 0,
          });
          scatter('boulder', 2, 0.45, 6);
        } else if (t.t === 'desert') {
          scatter('crater', 2, 0.42, 10);
          scatter('boulder', 1, 0.4, 6);
        } else if (t.t === 'pasture') {
          scatter('ice', 2, 0.42, 8);
          // two rovers drive about the ice (they move like the sheep)
          for (let k = 0; k < 2; k++) {
            const p = spot(0.42, 8);
            if (!p) continue;
            this.sheep.push({ hx: p[0], hy: p[1], r: s * 0.08, ph: rnd() * 6.28, hex: ti });
          }
        }
      } else if (t.t === 'forest') scatter('pine', Math.max(4, Math.round((s * s) / 26)), 0.4, 5);
      else if (t.t === 'fields') scatter('wheat', Math.max(6, Math.round((s * s) / 16)), 0.38, 4);
      else if (t.t === 'hills') {
        scatter('mound', 2, 0.45, 9);
        scatter('bricks', 1, 0.42, 7);
      } else if (t.t === 'mountains') {
        mine.push({
          x: Math.round(cx - s * 0.05),
          y: Math.round(cy - s * 0.32),
          kind: 'mountain',
          ph: 0,
        });
        scatter('boulder', 2, 0.45, 6);
      } else if (t.t === 'desert') {
        scatter('cactus', 2, 0.4, 8);
        scatter('boulder', 1, 0.4, 6);
      } else if (t.t === 'pasture') {
        for (let k = 0; k < 3; k++) {
          const p = spot(0.42, 8);
          if (!p) continue;
          this.sheep.push({ hx: p[0], hy: p[1], r: s * 0.08, ph: rnd() * 6.28, hex: ti });
          mine.push({ x: p[0], y: p[1], kind: 'boulder', ph: -1 });
        }
        mine.splice(0);
      }
      this.objs.push(...mine);
    });
    this.objs.sort((a, b) => footOf(a) - footOf(b));
  }

  /** Where the robber stands (left of the chip) and its cloud floats (above). */
  robberSpot(hex: number, what: 'figure' | 'cloud'): [number, number] {
    const [x, y] = this.centers[hex] ?? [this.W / 2, this.H / 2];
    const desert = this.hexes[hex]?.t === 'desert';
    if (what === 'cloud') return [x, y - this.s * 0.6];
    return desert ? [x, y + 3] : [x - this.s * 0.42, y + 3];
  }

  /** The outward direction of a coastal edge and its two corners. */
  edgeOut(e: number) {
    const [a, b] = this.g.eV[e];
    const A = this.vpos[a];
    const B = this.vpos[b];
    const C = this.centers[this.g.eHex[e][0]];
    const mx = (A[0] + B[0]) / 2;
    const my = (A[1] + B[1]) / 2;
    const l = Math.hypot(mx - C[0], my - C[1]) || 1;
    return { A, B, mx, my, nx: (mx - C[0]) / l, ny: (my - C[1]) / l };
  }

  /** Harbours: a pier from each of the two corners into the sea, the sign with the rate. */
  drawHarbors() {
    const { s, W, H } = this;
    const g = new Pix(W, H);
    for (const h of this.harbors) {
      const { A, B, mx, my, nx, ny } = this.edgeOut(h.e);
      for (const P of [A, B]) {
        const len = Math.round(s * 0.5);
        for (let k = 0; k <= len; k++) {
          const px = Math.round(P[0] + nx * k + (mx - P[0]) * 0.12 * (k / len));
          const py = Math.round(P[1] + ny * k + (my - P[1]) * 0.12 * (k / len));
          // a wooden pier (Mars: a steel gangway to the landing pad)
          g.rect(px - 1, py - 1, 3, 3, pack(this.mars ? '#2a2a36' : '#4a2a16'));
          const plank = this.mars
            ? k % 3 === 0
              ? '#5c6270'
              : '#9aa0ac'
            : k % 3 === 0
              ? '#6b3f22'
              : '#a0663a';
          g.rect(px - 1, py - 1, 2, 2, pack(plank));
          if (k % 4 === 2 && k > s * 0.2)
            g.rect(px, py + 1, 1, 2, pack(this.mars ? '#ff8a3c' : '#3a2210'));
        }
      }
      const sign = harborSign(this.world, h.res);
      const sx = Math.round(mx + nx * s * 0.72 - sign.width / 2);
      const sy = Math.round(my + ny * s * 0.72 - sign.height / 2);
      g.draw(sign, sx, sy);
    }
    // what the piers and signs cover: boats, ships and the kraken stay off it
    g.data.forEach((c, i) => {
      if (!c) return;
      this.decoAt[i] = 1;
      this.ground.data[i] = c;
    });
    this.boatSpots = this.harbors.map((h) => this.mooring(h.e));
  }

  /**
   * Is the box (x0, y0)–(x1, y1) open water: no land, `coast` px or more from it, nothing of a
   * harbour on it? Rows above the top of the island picture count as water (a ship's masts).
   */
  free(x0: number, y0: number, x1: number, y1: number, coast: number): boolean {
    const { W, H } = this;
    if (x0 < 0 || x1 >= W || y1 >= H) return false;
    for (let y = Math.max(0, y0); y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (this.land[i] || this.wdist[i] < coast || this.decoAt[i]) return false;
      }
    return true;
  }

  /**
   * Where the boat of a harbour lies: next to a pier, between the two, next to the other – the
   * first spot that is water (the coast bulges at some corners), else further out to sea.
   */
  mooring(e: number): [number, number] {
    const { A, B, mx, my, nx, ny } = this.edgeOut(e);
    const l = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1;
    const tx = (A[0] - B[0]) / l;
    const ty = (A[1] - B[1]) / l;
    const { s } = this;
    // the boat (7×7, drawn from x-3, y-5) plus the room it bobs about in
    const fits = (x: number, y: number) => this.free(x - 5, y - 6, x + 5, y + 2, 2);
    for (const out of [0.42, 0.6, 0.8, 1, 1.25, 1.5])
      for (const along of [0.72, 0, -0.72]) {
        const x = Math.round(mx + nx * s * out + tx * s * along);
        const y = Math.round(my + ny * s * out + ty * s * along);
        if (fits(x, y)) return [x, y];
      }
    return [Math.round(mx + nx * s * 0.42), Math.round(my + ny * s * 0.42)];
  }

  /**
   * Where ships may sail: the nodes of a ROUTE_STEP grid where a whole ship (any heading) stays
   * SHIP_CLEAR px or more off the coast, clear of piers and signs. Outside the picture is open sea
   * (ships come in from there; the tops of their masts may stand above it).
   */
  findSea() {
    const { W, H } = this;
    const pics = sprites(this.world).ship;
    const bw = Math.max(...pics.map((c) => c.width));
    const bh = Math.max(...pics.map((c) => c.height));
    // a summed table of the pixels a ship must stay off
    const W1 = W + 1;
    const sat = new Int32Array(W1 * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (this.land[i] || this.wdist[i] < SHIP_CLEAR || this.decoAt[i]) row++;
        sat[(y + 1) * W1 + x + 1] = sat[y * W1 + x + 1] + row;
      }
    }
    const bad = (x0: number, y0: number, x1: number, y1: number) => {
      x0 = Math.max(0, x0);
      y0 = Math.max(0, y0);
      x1 = Math.min(W - 1, x1);
      y1 = Math.min(H - 1, y1);
      if (x0 > x1 || y0 > y1) return 0;
      return (
        sat[(y1 + 1) * W1 + x1 + 1] -
        sat[y0 * W1 + x1 + 1] -
        sat[(y1 + 1) * W1 + x0] +
        sat[y0 * W1 + x0]
      );
    };
    const gw = (this.gw = Math.floor((W - 1) / ROUTE_STEP) + 1);
    const gh = (this.gh = Math.floor((H - 1) / ROUTE_STEP) + 1);
    const sea = (this.sea = new Uint8Array(gw * gh));
    const half = Math.ceil(bw / 2);
    for (let gy = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++) {
        const x = gx * ROUTE_STEP;
        const y = gy * ROUTE_STEP;
        sea[gy * gw + gx] = bad(x - half, y - bh + 1, x + half, y + 1) ? 0 : 1;
      }
  }

  /**
   * A way across the open sea, from one edge of the picture to another (null: there is none):
   * the cheapest on the grid, where water closer than SHIP_ROOM to the coast costs more – the
   * ships keep well off the island and turn around its corners. Smoothed, and begun and ended
   * outside the picture.
   */
  route(): [number, number][] | null {
    const { gw, gh, sea, W, H } = this;
    if (!sea) return null;
    const n = gw * gh;
    const pics = sprites(this.world).ship;
    const bw = Math.max(...pics.map((c) => c.width));
    const bh = Math.max(...pics.map((c) => c.height));
    const side = (k: number) => {
      const gx = k % gw;
      const gy = Math.floor(k / gw);
      return gx === 0 ? 0 : gx === gw - 1 ? 2 : gy === 0 ? 1 : gy === gh - 1 ? 3 : -1;
    };
    const edges: number[] = [];
    for (let k = 0; k < n; k++) if (sea[k] && side(k) >= 0) edges.push(k);
    if (edges.length < 2) return null;
    const start = edges[Math.floor(Math.random() * edges.length)];
    const pos = (k: number): [number, number] => [
      (k % gw) * ROUTE_STEP,
      Math.floor(k / gw) * ROUTE_STEP,
    ];
    const room = (k: number) => {
      const [x, y] = pos(k);
      return this.wdist[Math.min(H - 1, y) * W + Math.min(W - 1, x)];
    };
    // Dijkstra on the grid (8 neighbours, no cutting past a corner of land)
    const dist = new Float32Array(n).fill(Infinity);
    const from = new Int32Array(n).fill(-1);
    const heap: number[] = [];
    const push = (k: number) => {
      heap.push(k);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (dist[heap[p]] <= dist[heap[i]]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          const a = 2 * i + 1;
          const b = a + 1;
          let m = i;
          if (a < heap.length && dist[heap[a]] < dist[heap[m]]) m = a;
          if (b < heap.length && dist[heap[b]] < dist[heap[m]]) m = b;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    dist[start] = 0;
    push(start);
    const done = new Uint8Array(n);
    while (heap.length) {
      const k = pop();
      if (done[k]) continue;
      done[k] = 1;
      const gx = k % gw;
      const gy = Math.floor(k / gw);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = gx + dx;
          const y = gy + dy;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const j = y * gw + x;
          if (!sea[j] || done[j]) continue;
          if (dx && dy && !(sea[gy * gw + x] && sea[y * gw + gx])) continue;
          const near = Math.max(0, SHIP_ROOM - room(j)) / SHIP_ROOM;
          // close under the top edge the masts are cut off: a little dearer too
          const cut = Math.max(0, bh - y * ROUTE_STEP) / bh;
          const d = dist[k] + (dx && dy ? Math.SQRT2 : 1) * (1 + 4 * near + 2 * cut);
          if (d < dist[j]) {
            dist[j] = d;
            from[j] = k;
            push(j);
          }
        }
    }
    // the far end: another edge, a good way off
    const [sx, sy] = pos(start);
    const ends = edges.filter((k) => {
      const [x, y] = pos(k);
      return (
        side(k) !== side(start) &&
        dist[k] < Infinity &&
        Math.hypot(x - sx, y - sy) > Math.min(W, H) * 0.6
      );
    });
    if (!ends.length) return null;
    const goal = ends[Math.floor(Math.random() * ends.length)];
    const pts: [number, number][] = [];
    for (let k = goal; k >= 0; k = from[k]) pts.unshift(pos(k));
    // smoothed: no zigzag of grid steps (a moving average stays in the open water around it)
    const out = pts.map((p, i): [number, number] => {
      if (i < 2 || i > pts.length - 3) return p;
      let x = 0;
      let y = 0;
      for (let d = -2; d <= 2; d++) {
        x += pts[i + d][0];
        y += pts[i + d][1];
      }
      return [x / 5, y / 5];
    });
    // in from outside the picture, out again
    const outside = ([x, y]: [number, number], k: number): [number, number] => {
      const sd = side(k);
      return sd === 0 ? [-bw, y] : sd === 2 ? [W + bw, y] : sd === 1 ? [x, -2] : [x, H + bh];
    };
    return [outside(out[0], start), ...out, outside(out[out.length - 1], goal)];
  }

  /** A ship setting out on `path` at `v` px/s. */
  ship(path: [number, number][], v: number): Ship {
    const at = [0];
    for (let i = 1; i < path.length; i++)
      at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return { path, at, s: 0, x: path[0][0], y: path[0][1], v, heading: -1, wake: 0 };
  }

  /** The easter egg of the table: sets out across the sea (new), leaves (gone), flees (caught). */
  setEgg(e: EggInfo | null) {
    if (e && e.id !== this.eggSeen) {
      this.eggSeen = e.id;
      const path = e.dead === null ? this.route() : null;
      if (path) {
        const sh = this.ship(path, 1);
        // across in time (a few seconds to spare)
        sh.v = sh.at[sh.at.length - 1] / (EGG_SHOW_MS / 1000 - 4);
        sh.egg = { id: e.id, caught: false, tapped: -9 };
        this.ships.push(sh);
      }
    }
    const sh = this.ships.find((x) => x.egg);
    if (!sh?.egg) return;
    if (!e || e.id !== sh.egg.id) {
      this.ships = this.ships.filter((x) => x !== sh);
      return;
    }
    if (e.dead !== null && !sh.egg.caught) {
      sh.egg.caught = true;
      // the Black Pearl fires a broadside and makes off; the saucer zooms away in a shower of sparks
      for (let n = 0; n < 18; n++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.push({
          x: sh.x + (Math.random() - 0.5) * 14,
          y: sh.y - 6 + (Math.random() - 0.5) * 6,
          vx: Math.cos(a) * (4 + Math.random() * 10),
          vy: Math.sin(a) * 4 - 4,
          life: 0,
          max: 0.9 + Math.random() * 0.6,
          color: pack(
            this.mars
              ? Math.random() < 0.5
                ? '#b4ffb0'
                : '#f4f0ff'
              : Math.random() < 0.5
                ? '#d8d4e4'
                : '#9a92b0',
          ),
          size: this.mars ? 1 : 2,
          g: this.mars ? 0 : -2,
        });
      }
      if (!this.mars) this.splash(sh.x, sh.y);
    }
  }

  /** Where a ship is `s` px along its path. */
  along(sh: Ship, s: number): [number, number] {
    const { path, at } = sh;
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const f = Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1)));
    return [
      path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f,
      path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f,
    ];
  }

  /** Where the kraken rises off coastal edge e: open water as near that coast as it fits. */
  krakenSpot(e: number): [number, number] | null {
    const { mx, my, nx, ny } = this.edgeOut(e);
    const { s, W } = this;
    // its head and four tentacles, from the waterline (x, y) up
    const fits = (x: number, y: number) => this.free(x - 20, y - 18, x + 20, y + 3, 3);
    for (const out of [1.1, 1.35, 1.6, 1.9, 2.2, 2.6, 3])
      for (const along of [0, 0.4, -0.4, 0.8, -0.8]) {
        const x = Math.round(mx + nx * s * out - ny * s * along);
        const y = Math.round(my + ny * s * out + nx * s * along);
        if (fits(x, y)) return [x, y];
      }
    // else the nearest spot in the deep water that fits
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let k = 0; k < this.deep.length; k += 5) {
      const x = this.deep[k] % W;
      const y = Math.floor(this.deep[k] / W);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd && fits(x, y)) {
        bd = d;
        best = [x, y];
      }
    }
    return best;
  }

  /** The kraken of the table: rises (new), dives again (gone), sinks (killed). */
  setKraken(k: KrakenInfo | null) {
    if (k && k.id !== this.krakenSeen) {
      this.krakenSeen = k.id;
      const at = this.krakenSpot(k.edge);
      this.kraken = at && {
        id: k.id,
        x: at[0],
        y: at[1],
        at: this.t,
        gone: null,
        dead: null,
        hitAt: -9,
      };
      if (at) for (const dx of [-14, 0, 14]) this.splash(at[0] + dx, at[1]);
    }
    const kr = this.kraken;
    if (!kr) return;
    if (k?.id === kr.id && k.dead !== null && kr.dead === null) {
      kr.dead = this.t;
      // a cloud of ink where it goes down (Mars: the camera flashes, sparks as the UFO zooms off)
      if (this.mars) this.flash = 0.3;
      for (let n = 0; n < 26; n++) {
        const a = Math.random() * Math.PI * 2;
        const v = 4 + Math.random() * 10;
        this.particles.push({
          x: kr.x + Math.cos(a) * 4,
          y: kr.y - 6 + Math.sin(a) * 3,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v * 0.5,
          life: 0,
          max: 1.6 + Math.random(),
          color: pack(this.mars ? (n % 3 ? '#ffe866' : '#b4ffb0') : n % 3 ? '#2a1838' : '#4a2a5a'),
          size: 2,
          g: 0,
        });
      }
    }
    if (!k && kr.dead === null && kr.gone === null) kr.gone = this.t;
  }

  // --------------------------------------------------------------- state

  setTable(t: Table) {
    const changed =
      t.vb.join() !== this.vb.join() ||
      t.roads.join() !== this.roads.join() ||
      t.seats.map((s) => s.color).join() !== this.colors.join();
    this.colors = t.seats.map((s) => s.color);
    this.vb = [...t.vb];
    this.roads = [...t.roads];
    this.robber = t.robber;
    if (changed) this.drawRoads();
    this.setKraken(t.kraken ?? null);
    this.setEgg(t.egg ?? null);
    this.changed = true;
  }

  /**
   * All roads: corner to corner, so a road runs under the house at its end and roads that meet
   * join – every outline first, then every colour (no dark seam where two roads meet).
   */
  drawRoads() {
    const g = new Pix(this.W, this.H);
    const built = this.roads.flatMap((seat, e) => (seat >= 0 ? [e] : []));
    for (const pass of [0, 1, 2] as const)
      for (const e of built)
        drawRoad(g, this.edgePts(e), pack(this.colors[this.roads[e]] || '#ffffff'), pass);
    this.roadAt = [];
    this.roadCol = [];
    g.data.forEach((c, i) => {
      if (!c) return;
      this.roadAt.push(i);
      this.roadCol.push(c);
    });
  }

  /** The points of a road along edge e, corner to corner. */
  edgePts(e: number): [number, number][] {
    const [a, b] = this.g.eV[e];
    const [x0, y0] = this.vpos[a];
    const [x1, y1] = this.vpos[b];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const pts: [number, number][] = [];
    for (let k = 0; k <= n; k++)
      pts.push([Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)]);
    return pts;
  }

  /** What can be tapped (glows), the chosen target and the piece to show there. */
  setTargets(t: Targets | null, selected: Target | null = null, ghost: Ghost = null) {
    this.targets = { v: new Set(t?.v ?? []), e: new Set(t?.e ?? []), h: new Set(t?.h ?? []) };
    this.selected = selected;
    this.ghost = ghost;
    this.markIn = [];
    this.markEdge = [];
    for (const ti of this.targets.h) {
      const edge = new Set(this.border[ti]);
      for (const i of this.pixels[ti] || []) (edge.has(i) ? this.markEdge : this.markIn).push(i);
    }
    this.changed = true;
  }

  /** A piece appears (before the new table arrives): drop-in with dust. */
  built(kind: Piece, at: number, seat: number) {
    const color = this.colors[seat] || '#ffffff';
    this.changed = true;
    let x: number;
    let y: number;
    if (kind === 'road') {
      if (this.roads[at] !== seat) {
        this.roads[at] = seat;
        this.drawRoads();
      }
      this.spawnE.set(at, this.t);
      const [a, b] = this.g.eV[at];
      x = (this.vpos[a][0] + this.vpos[b][0]) / 2;
      y = (this.vpos[a][1] + this.vpos[b][1]) / 2;
    } else {
      this.vb[at] = seat * 2 + (kind === 'city' ? 1 : 0);
      this.spawnV.set(at, this.t);
      [x, y] = this.vpos[at];
    }
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      this.particles.push({
        x,
        y: y + 2,
        vx: Math.cos(a) * 14,
        vy: Math.sin(a) * 6 - 4,
        life: 0,
        max: 0.7,
        color: pack(this.mars ? '#d89a6a' : '#e9d7a8'),
        size: 2,
        g: 10,
      });
    }
    for (let k = 0; k < 8; k++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y - 14,
        vx: (Math.random() - 0.5) * 10,
        vy: -20 - Math.random() * 15,
        life: 0,
        max: 0.9,
        color: pack(color),
        size: 1,
        g: 30,
      });
    }
  }

  /** The dice fell: chips with the sum flash, the yields rise from the buildings once the dice settled (`delay` s). */
  harvest(dice: [number, number], gains: Gain[], delay = 1.3) {
    this.rolled = dice[0] + dice[1];
    this.rolledAt = this.t + delay;
    if (this.rolled === 7) this.flash = 0.3;
    gains.forEach((g, k) => {
      const [x, y] = this.vpos[g.v] || this.centers[g.hex] || [0, 0];
      for (let n = 0; n < g.n; n++)
        this.popups.push({
          x: x + n * 5 - (g.n - 1) * 2.5,
          y: y - 13,
          res: g.res,
          at: this.t + delay + k * 0.05 + n * 0.18,
        });
    });
  }

  /** The robber moves (dust where it lands). */
  robberMoved(hex: number) {
    this.robber = hex;
    const [x, y] = this.robberSpot(hex, 'figure');
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * 12,
        vy: Math.sin(a) * 5 - 3,
        life: 0,
        max: 0.6,
        color: pack(this.mars ? '#a0603a' : '#5a5070'),
        size: 2,
        g: 8,
      });
    }
    this.flash = 0.25;
    this.bolt = 0.25;
  }

  tap = (e: MouseEvent) => {
    if (this.zoom?.dragged) return;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * this.W;
    const y = ((e.clientY - r.top) / r.height) * this.H;
    // the kraken first: a hit makes it flinch (the phone counts them)
    const k = this.kraken;
    if (
      k &&
      this.onKraken &&
      k.gone === null &&
      k.dead === null &&
      this.t - k.at > 0.3 &&
      Math.hypot(x - k.x, (y - (k.y - 7)) * 1.2) < Math.max(20, this.s * 0.7)
    ) {
      k.hitAt = this.t;
      this.splash(k.x + (Math.random() - 0.5) * 24, k.y);
      this.onKraken(k.id);
      return;
    }
    // the easter egg: one tap catches it (the server decides who was first)
    const egg = this.ships.find((x) => x.egg && !x.egg.caught);
    if (egg?.egg && this.onEgg && egg.heading >= 0) {
      const img = sprites(this.world).egg[egg.heading];
      const pad = Math.max(6, this.s * 0.25);
      if (
        Math.abs(x - egg.x) < img.width / 2 + pad &&
        y > egg.y - img.height - pad &&
        y < egg.y + pad
      ) {
        if (!this.mars && this.t - egg.egg.tapped > 0.4) this.splash(egg.x, egg.y);
        egg.egg.tapped = this.t;
        this.onEgg(egg.egg.id);
        return;
      }
    }
    if (!this.onTap) return;
    let best: Target | null = null;
    let bd = Infinity;
    const consider = (k: Target['k'], i: number, px: number, py: number, reach: number) => {
      const d = Math.hypot(px - x, py - y) / reach;
      if (d < 1 && d < bd) {
        bd = d;
        best = { k, i };
      }
    };
    // generous for fingers: only legal spots can be tapped, and the nearest one wins
    for (const v of this.targets.v) consider('v', v, ...this.vpos[v], this.s * 0.95);
    for (const e of this.targets.e) {
      const [a, b] = this.g.eV[e];
      consider(
        'e',
        e,
        (this.vpos[a][0] + this.vpos[b][0]) / 2,
        (this.vpos[a][1] + this.vpos[b][1]) / 2,
        this.s * 0.8,
      );
    }
    for (const h of this.targets.h) consider('h', h, ...this.centers[h], this.s * 0.95);
    this.onTap?.(best);
  };

  // ---------------------------------------------------------------- frame

  frame = (now: number) => {
    if (this.destroyed) return;
    // the next frame first: a frame that fails is skipped (the screen keeps the last whole one)
    this.raf = requestAnimationFrame(this.frame);
    const ms = now - this.last;
    if (!this.changed && ms < 1000 / TICK_FPS - TICK_SLACK) return;
    this.changed = false;
    // the first frame's time can be from before the constructor ran: never run backwards
    // (a negative time made the sprite frames negative – sheep[-1] – and stopped the island)
    const dt = Math.max(0, Math.min(0.1, ms / 1000));
    this.last = Math.max(this.last, now);
    this.t += dt;
    this.step(dt);
    if (this.seen) this.draw();
  };

  /** wind strength: gusts roll across the island from the left */
  gust(x: number): number {
    return Math.sin(this.t * 1.5 - x * 0.04) * 0.6 + Math.sin(this.t * 0.37 + x * 0.01) * 0.4;
  }

  step(dt: number) {
    const { W, H } = this;
    // the robber walks, its cloud drifts after it
    const cloud = this.robberSpot(this.robber, 'cloud');
    const fig = this.robberSpot(this.robber, 'figure');
    const k = Math.min(1, dt * 1.6);
    this.stormPos[0] += (cloud[0] - this.stormPos[0]) * k;
    this.stormPos[1] += (cloud[1] - this.stormPos[1]) * k;
    const kf = Math.min(1, dt * 3);
    this.robberPos[0] += (fig[0] - this.robberPos[0]) * kf;
    this.robberPos[1] += (fig[1] - this.robberPos[1]) * kf;
    // gulls (no birds on Mars: shooting stars instead)
    if (this.mars) this.stepMeteors(dt);
    else if ((this.nextGull -= dt) <= 0) {
      this.nextGull = 3 + Math.random() * 6;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const n = 1 + Math.floor(Math.random() * 3);
      const y0 = 20 + Math.random() * (H - 60);
      for (let k = 0; k < n; k++) {
        this.gulls.push({
          x: dir > 0 ? -10 - k * 9 : W + 10 + k * 9,
          y: y0 + k * 6 * (k % 2 ? 1 : -1),
          vx: dir * (22 + Math.random() * 8),
          ph: Math.random() * 6,
          h: 10 + Math.random() * 8,
        });
      }
    }
    for (const g of this.gulls) g.x += g.vx * dt;
    this.gulls = this.gulls.filter((g) => g.x > -30 && g.x < W + 30);
    // dolphins
    if (!this.mars && (this.nextDolphin -= dt) <= 0 && this.deep.length) {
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
        if (Math.random() < 0.4)
          this.dolphins.push({ x: x - dir * 9, y: y + 3, dir, at: this.t + 0.35, splashed: 0 });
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
    // now and then a big ship passes by on the open sea (one at a time), well off the coast
    if (!this.ships.length && (this.nextShip -= dt) <= 0) {
      this.nextShip = 25 + Math.random() * 35;
      const path = this.route();
      if (path) this.ships.push(this.ship(path, 8 + Math.random() * 5));
    }
    for (const sh of this.ships) {
      // the easter egg keeps its own pace (across in EGG_SHOW_MS); caught, it makes off
      sh.s += sh.v * (sh.egg ? (sh.egg.caught ? 6 : 1) : this.mars ? 0.5 : 1) * dt;
      [sh.x, sh.y] = this.along(sh, sh.s);
      // the heading (one of eight) from a little way ahead; it only turns once clearly off the old one
      const [ax, ay] = this.along(sh, sh.s + 8);
      const a = Math.atan2(ay - sh.y, ax - sh.x);
      const off = (h: number) =>
        Math.abs(((a - (h * Math.PI) / 4 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (sh.heading < 0 || off(sh.heading) > Math.PI / 8 + 0.15)
        sh.heading = (Math.round(a / (Math.PI / 4)) + 8) % 8;
      if (this.mars || (sh.wake -= dt) > 0) continue;
      sh.wake = 0.1;
      // foam trailing behind the stern
      const cx = Math.cos((sh.heading * Math.PI) / 4);
      const cy = Math.sin((sh.heading * Math.PI) / 4);
      this.particles.push({
        x: sh.x - cx * (9 + Math.random() * 3),
        y: sh.y - cy * 5 - Math.random() * 2,
        vx: -cx * (2 + Math.random() * 3),
        vy: -cy * (1 + Math.random() * 2),
        life: 0,
        max: 1 + Math.random() * 0.6,
        color: Math.random() < 0.5 ? FOAM : WATER[5],
        size: 1,
        g: 0,
      });
    }
    this.ships = this.ships.filter((sh) => sh.s < sh.at[sh.at.length - 1]);
    // the kraken: bubbles while it sinks; gone once it is under
    const kr = this.kraken;
    if (kr) {
      if (!this.mars && kr.dead !== null && this.t - kr.dead < 1.8 && Math.random() < dt * 30)
        this.particles.push({
          x: kr.x + (Math.random() - 0.5) * 22,
          y: kr.y,
          vx: 0,
          vy: -10 - Math.random() * 8,
          life: 0,
          max: 0.5,
          color: WATER[5],
          size: 1,
          g: 0,
        });
      if (
        (kr.gone !== null && this.t - kr.gone > 0.7) ||
        (kr.dead !== null && this.t - kr.dead > 2.2)
      )
        this.kraken = null;
    }
    this.stream += dt * STREAM_FPS;
    const drips = Math.floor(this.stream);
    this.stream -= drips;
    // chimney smoke (Mars: the methane vents puff instead)
    if (this.mars) this.puff(drips);
    else
      this.vb.forEach((b, v) => {
        if (b < 0) return;
        const city = vbCity(b);
        if (hash(v, Math.floor(this.t * 1.3), 11) > (city ? 0.05 : 0.025)) return;
        const [x, y] = this.vpos[v];
        const ch = city ? [x + 6, y - 9] : [x + 2, y - 11];
        for (let n = 0; n < drips && this.particles.length < 400; n++)
          this.drip(n, {
            x: ch[0],
            y: ch[1],
            vx: 4 + this.gust(x) * 4,
            vy: -6,
            life: 0,
            max: 2.2,
            color: SMOKE,
            size: 1,
            g: -1,
          });
      });
    // rain under the robber's cloud, now and then a bolt (Mars: dust blowing, no lightning)
    for (let k = 0; k < drips * 2; k++) {
      this.drip(
        k >> 1,
        this.mars
          ? {
              x: this.stormPos[0] + (Math.random() - 0.7) * 26,
              y: this.stormPos[1] + 2 + Math.random() * 14,
              vx: 26 + Math.random() * 14,
              vy: 4,
              life: 0,
              max: 0.5,
              color: Math.random() < 0.5 ? DUST[0] : DUST[1],
              size: 1,
              g: 0,
            }
          : {
              x: this.stormPos[0] + (Math.random() - 0.5) * 22,
              y: this.stormPos[1] + 4,
              vx: 10,
              vy: 70,
              life: 0,
              max: 0.22,
              color: RAIN,
              size: 1,
              g: 0,
            },
      );
    }
    if (!this.mars && (this.nextBolt -= dt) <= 0) {
      this.nextBolt = 3 + Math.random() * 7;
      this.bolt = 0.25;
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
    if (this.bolt > 0) this.bolt -= dt;
  }

  /** Mars: a shooting star now and then, high in the sky – its whole streak well off the planet. */
  stepMeteors(dt: number) {
    const { W, H } = this;
    if ((this.nextMeteor -= dt) <= 0) {
      this.nextMeteor = 4 + Math.random() * 7;
      for (let tries = 0; tries < 8; tries++) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        const m = {
          x: dir > 0 ? Math.random() * W * 0.6 : W * 0.4 + Math.random() * W * 0.6,
          y: 4 + Math.random() * 30,
          vx: dir * (70 + Math.random() * 40),
          vy: 28 + Math.random() * 16,
          at: this.t,
        };
        let clear = true;
        for (let k = 0; k <= 9 && clear; k++) {
          const x = Math.round(m.x + m.vx * k * 0.1);
          const y = Math.round(m.y + m.vy * k * 0.1);
          if (x >= 0 && x < W && y >= 0 && y < H) clear = this.wdist[y * W + x] >= SHIP_CLEAR;
        }
        if (clear) {
          this.meteors.push(m);
          break;
        }
      }
    }
    this.meteors = this.meteors.filter((m) => this.t - m.at < 0.9);
  }

  /** One of a steady stream of particles: `n` steps of the stream (STREAM_FPS) old already. */
  drip(n: number, p: Particle) {
    p.life = n / STREAM_FPS;
    p.x += p.vx * p.life;
    p.y += p.vy * p.life;
    this.particles.push(p);
  }

  /** Mars: the methane vents puff violet now and then. */
  puff(drips: number) {
    for (const o of this.objs) {
      if (o.kind !== 'vent' || hash(o.x, Math.floor(this.t * 2 + o.ph), 23) > 0.04) continue;
      for (let n = 0; n < drips && this.particles.length < 400; n++)
        this.drip(n, {
          x: o.x,
          y: o.y - 3,
          vx: 3 + this.gust(o.x) * 3,
          vy: -7,
          life: 0,
          max: 1.8,
          color: METHANE,
          size: 1,
          g: -1,
        });
    }
  }

  splash(x: number, y: number) {
    for (let k = 0; k < 9; k++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 4,
        y,
        vx: (Math.random() - 0.5) * 22,
        vy: -18 - Math.random() * 16,
        life: 0,
        max: 0.7,
        color: pack(this.mars ? (k % 3 ? '#f4f0ff' : '#b4ffb0') : k % 3 ? '#e8fbff' : '#a8e2ff'),
        size: 1,
        g: 70,
      });
    }
  }

  /**
   * The sea: depth bands (wobbly, from the distance to the coast plus noise), swell rolling in
   * towards the coast and breaking on the beach, calm dashes far out, sparkles on the swell.
   * Most of it never changes: painted here once, only the rest is looked at again by `water`:
   *
   * - `surf`: next to the coast, where the waves break (Mars: the shimmering haze)
   * - `swell`: where crests pass (they thin out further away)
   * - `far`: the open sea with its slow dashes (Mars: the stars that twinkle)
   */
  prepareWater() {
    const { W, H, depth, wdist, surfPh } = this;
    const g = this.ground.data;
    const surf: number[] = [];
    const swell: number[] = [];
    const far: number[] = [];
    const ph: number[] = [];
    for (let i = 0; i < W * H; i++) {
      if (this.land[i] || this.decoAt[i]) continue;
      const x = i % W;
      const y = Math.floor(i / W);
      const d = wdist[i];
      if (this.mars) {
        const star = hash(x, y, 31);
        const lit = depth[i] <= 2 && star < 0.006;
        g[i] = lit ? STARS[Math.floor(hash(x, y, 32) * 3)] : SKY[Math.min(4, depth[i])];
        if (d <= 2) surf.push(i);
        else if (lit && star < 0.002) far.push(i);
        continue;
      }
      g[i] = WATER[Math.min(5, depth[i])];
      if (d <= SURF_LINE) surf.push(i);
      else if (d >= 24) far.push(i);
      else if (noise(x * 0.18, y * 0.18, 9) > 0.3 + ((d - SURF_LINE) / 24) * 0.6) {
        swell.push(i);
        ph.push((d - SURF_LINE) / SWELL_GAP + surfPh[i]);
      }
    }
    this.surf = Int32Array.from(surf);
    this.swell = Int32Array.from(swell);
    this.far = Int32Array.from(far);
    this.swellPh = Float64Array.from(ph);
  }

  /**
   * The sea moves. Every wave lives through one cycle (`SURF_PERIOD`, offset along the coast by
   * `surfPh`, so a break rolls along the beach): its crest rolls in (a white lip just before the
   * surf line), the foam runs up the beach (first third), then thins to bubbles and drains back.
   */
  water() {
    if (this.mars) return this.sky();
    const { W, t, depth, wdist, surf, swell, swellPh, far } = this;
    const g = this.ground.data;
    for (const i of surf) g[i] = this.surfAt(i);
    // swell crests, parallel to the coast, rolling in
    const cycle = t / SURF_PERIOD;
    const frame = Math.floor(t * 2);
    for (let k = 0; k < swell.length; k++) {
      const i = swell[k];
      let q = cycle + swellPh[k];
      q -= Math.floor(q);
      let lv = depth[i];
      if (q < 0.17) {
        if (q < 0.09 && wdist[i] <= SURF_LINE + 3) {
          g[i] = LACE;
          continue;
        }
        lv++;
        if (lv <= 3 && hash(i % W, Math.floor(i / W), frame) < 0.004) {
          g[i] = SPARKLE;
          continue;
        }
      }
      g[i] = WATER[lv > 5 ? 5 : lv];
    }
    // far out: a few slow dashes, where the crests (or the troughs) of two long waves meet
    const { sin, cos } = this.columns;
    let y = -1;
    let end = 0;
    let rs = 0;
    let rc = 0;
    for (let k = 0; k < far.length; k++) {
      const i = far[k];
      if (i >= end) {
        y = Math.floor(i / W);
        end = (y + 1) * W;
        rs = Math.sin(y * 0.05 + t * 0.35);
        rc = Math.cos(y * 0.05 + t * 0.35);
      }
      const x = i - end + W;
      // sin(x * 0.13 + y * 0.05 + t * 0.35); most pixels are out after this one
      const a = sin[x] * rc + cos[x] * rs;
      const dash =
        (a > 0.93 || a < -0.93) && a * Math.sin(y * 0.4 - t * 0.25 + x * 0.02) > 0.93 ? 1 : 0;
      g[i] = WATER[depth[i] + dash];
    }
  }

  /** The breaking waves at pixel i of the surf, right now. */
  surfAt(i: number): number {
    const { W, t, lace, surfEdge } = this;
    const d = this.wdist[i];
    const cyc = (((t / SURF_PERIOD + this.surfPh[i]) % 1) + 1) % 1;
    if (cyc < 0.32) {
      // the foam runs up the beach, easing out
      const u = 1 - cyc / 0.32;
      const front = SURF_LINE - (SURF_LINE - 0.6) * (1 - u * u) + surfEdge[i];
      if (d >= front && d < front + 1.4) return FOAM;
      if (d >= front + 1.4 && lace[i] < 0.55) return LACE;
    } else {
      // … and drains back, the bubbles popping one by one
      const k = (cyc - 0.32) / 0.68;
      const reach = 1 + (SURF_LINE - 1) * (1 - k) * 0.8;
      if (d <= reach && lace[i] < 0.5 * (1 - k) ** 2)
        return k < 0.25 && lace[i] < 0.15 ? FOAM : LACE;
    }
    // the wet edge glints
    if (d === 1)
      return noise((i % W) * 0.3, Math.floor(i / W) * 0.3 + t * 0.3, 8) > 0.62 ? LACE : WATER[5];
    return WATER[Math.min(5, this.depth[i])];
  }

  /**
   * Mars: the sky instead of the sea – darker away from the planet, an orange haze shimmering at
   * the rim, stars (most steady, some twinkle; none in the haze).
   */
  sky() {
    const { W, t, wdist, depth, foamPh } = this;
    const g = this.ground.data;
    for (const i of this.surf)
      g[i] =
        Math.sin(t * 1.4 - wdist[i] * 1.2 + foamPh[i]) > 0.55 ? HAZE : SKY[Math.min(4, depth[i])];
    const frame = Math.floor(t * 3);
    for (const i of this.far) {
      const x = i % W;
      const y = Math.floor(i / W);
      g[i] = STARS[hash(x, y, frame) < 0.3 ? 3 : Math.floor(hash(x, y, 32) * 3)];
    }
  }

  /** drop-in offset of a new piece (px, negative = above) */
  drop(since: number) {
    if (since < 0.5) return Math.round(-14 * (1 - since / 0.5) ** 2);
    if (since < 0.7) return -Math.round(Math.sin(((since - 0.5) / 0.2) * Math.PI) * 2);
    return 0;
  }

  draw() {
    const { pix, t, W } = this;
    const sp = sprites(this.world);
    const wf = Math.floor(t * WATER_FPS);
    if (wf !== this.lastWater) {
      this.lastWater = wf;
      this.water();
    }
    pix.data.set(this.ground.data);

    // tiles to tap (the robber), blinking
    if (this.targets.h.size) {
      pix.alpha = 0.55 + Math.sin(t * 5) * 0.35;
      for (const i of this.markIn) pix.dot(i, MARK);
      for (const i of this.markEdge) pix.dot(i, WHITE);
      pix.alpha = 1;
    }
    if (this.selected?.k === 'h' && this.border[this.selected.i]) {
      const c = Math.floor(t * 6) % 2 ? YELLOW : WHITE;
      for (const i of this.border[this.selected.i]) pix.data[i] = c;
    }

    // roads (a new one flashes white for a moment)
    const { roadAt, roadCol } = this;
    for (let k = 0; k < roadAt.length; k++) pix.data[roadAt[k]] = roadCol[k];
    for (const [e, at] of this.spawnE) {
      const u = t - at;
      if (u > 0.6) {
        this.spawnE.delete(e);
        continue;
      }
      pix.alpha = 1 - u / 0.6;
      drawRoad(pix, this.edgePts(e), WHITE);
      pix.alpha = 1;
    }

    // harbour boats (on the water next to their piers: see mooring())
    // (Mars: a lander hovering by its landing pad, its thrusters flickering)
    const boat = this.mars
      ? coloured(sp.boat, LANDER, '#ff8a3c', MARS_PAL)
      : coloured(sp.boat, BOAT, '#f4f0ff');
    this.boatSpots.forEach(([x, y], k) => {
      const bx = Math.round(x + Math.cos(t * 0.4 + k) * 1.5);
      const by = Math.round(y + Math.sin(t * 2 + k) * (this.mars ? 1.5 : 0.8));
      pix.draw(boat, bx - 3, by - 5);
      if (this.mars) {
        const fire = Math.floor(t * 10 + k) % 2 ? YELLOW : ORANGE;
        pix.rect(bx, by + 2, 1, 1 + (Math.floor(t * 7 + k) % 2), fire);
      } else pix.rect(Math.floor(t * 3 + k) % 2 ? bx - 3 : bx + 4, by + 2, 1, 1, BOW_FOAM);
    });

    // shooting stars (Mars): a bright head with a fading tail
    for (const m of this.meteors) {
      const u = t - m.at;
      for (let k = 0; k < 6; k++) {
        const uu = u - k * 0.02;
        if (uu < 0) continue;
        pix.alpha = (1 - k / 6) * Math.max(0, 1 - u / 0.9);
        const c = k ? STARS[2] : WHITE;
        pix.rect(Math.round(m.x + m.vx * uu), Math.round(m.y + m.vy * uu), 1, 1, c);
      }
      pix.alpha = 1;
    }

    // gull shadows (none on Mars: there are no gulls)
    for (const g of this.gulls)
      pix.rect(Math.round(g.x - 2), Math.round(g.y + g.h), 5, 1, GULL_SHADOW);

    // dolphins (below the objects: they are in the open sea)
    for (const d of this.dolphins) {
      const u = (t - d.at) / 1.3;
      if (u < 0 || u > 1) continue;
      const x = d.x + d.dir * u * 26;
      const y = d.y - Math.sin(u * Math.PI) * 13;
      const set = sp.dolphin[d.dir > 0 ? 0 : 1];
      const img = u < 0.35 ? set.up : u < 0.65 ? set.flat : set.down;
      pix.draw(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
    }

    // ships passing by, rocking a little
    for (const sh of this.ships) {
      const img = sh.egg
        ? (Math.floor(t * 4) % 2 ? sp.eggBlink : sp.egg)[sh.heading]
        : sp.ship[sh.heading];
      const bob =
        sh.egg && this.mars
          ? Math.round(Math.sin(t * 3) * 1.5)
          : Math.round(Math.sin(t * 1.4 + sh.v) * 0.6);
      pix.draw(img, Math.round(sh.x - img.width / 2), Math.round(sh.y) - img.height + 1 + bob);
    }

    this.drawKraken();

    // the chips: resource and number in the middle of every tile; the rolled number flashes
    const hot =
      this.rolled !== null &&
      t >= this.rolledAt &&
      t - this.rolledAt < 4.5 &&
      Math.floor((t - this.rolledAt) * 4) % 2 === 0;
    for (const c of this.chips) {
      pix.draw(hot && c.n === this.rolled ? c.hot : c.cold, c.x, c.y);
      if (c.tile === this.robber) pix.rect(c.x, c.y, c.cold.width, c.cold.height, CHIP_SHADE);
    }

    // objects, animals, buildings and the robber, back to front
    const movers: Mover[] = this.sheep.map((_, i) => ({ y: this.sheepAt(i)[1], k: 'sheep', i }));
    this.vb.forEach((b, i) => {
      if (b < 0) return;
      movers.push({ y: this.vpos[i][1] + 2, k: 'house', i });
      movers.push({ y: this.villagerAt(i)[1], k: 'villager', i });
    });
    movers.push({ y: this.robberPos[1], k: 'robber', i: 0 });
    movers.sort((a, b) => a.y - b.y);
    let next = 0;
    for (const m of movers) {
      while (next < this.objs.length && footOf(this.objs[next]) <= m.y)
        this.drawObj(this.objs[next++], sp);
      this.drawMover(m, sp);
    }
    while (next < this.objs.length) this.drawObj(this.objs[next++], sp);

    this.drawTargets();

    // harvest icons rising from the buildings
    for (const p of this.popups) {
      const u = t - p.at;
      if (u < 0) continue;
      const img = sp.icon[p.res];
      const y = p.y - Math.min(1, u / 0.5) * 10 - (u > 1 ? (u - 1) * 10 : 0);
      pix.alpha = u > 1.1 ? Math.max(0, 1 - (u - 1.1) / 0.5) : 1;
      pix.draw(img, Math.round(p.x - img.width / 2), Math.round(y - img.height));
      pix.alpha = 1;
    }

    // particles
    for (const p of this.particles) {
      const smoke = p.g === -1;
      if (smoke) pix.alpha = Math.max(0, 0.8 - p.life / p.max);
      const sz = smoke ? (p.life > p.max * 0.4 ? 2 : 1) : p.size;
      if (p.vy > 60) pix.rect(Math.round(p.x), Math.round(p.y), 1, 3, p.color);
      else pix.rect(Math.round(p.x), Math.round(p.y), sz, sz, p.color);
      pix.alpha = 1;
    }

    this.drawStorm(...this.stormPos);

    // gulls
    for (const g of this.gulls) {
      const f = Math.floor(t * 6 + g.ph) % 4;
      const img = sp.gull[f === 3 ? 1 : f];
      pix.draw(img, Math.round(g.x - 3), Math.round(g.y + Math.sin(t * 2 + g.ph) * 2));
    }

    if (this.flash > 0) pix.rect(0, 0, W, this.H, pack('#fffff0', Math.min(0.3, this.flash * 1.2)));
    // the finished picture in one go (never a half-drawn one)
    this.screen.putImageData(this.image, 0, 0);
  }

  /** A plant, a rock, a panel … (plants lean in the wind). */
  drawObj(o: Obj, sp: Sprites) {
    const { pix, t } = this;
    switch (o.kind) {
      case 'mountain':
        return pix.draw(sp.mountain, o.x - 6, o.y - 9);
      case 'boulder':
        return pix.draw(sp.boulder, o.x - 2, o.y - 2);
      case 'mound':
        return pix.draw(sp.mound, o.x - 4, o.y - 3);
      case 'bricks':
        return pix.draw(sp.bricks, o.x - 3, o.y - 3);
      case 'cactus':
        return pix.draw(sp.cactus, o.x - 2, o.y - 7);
      case 'vent':
        return pix.draw(sp.vent, o.x - 3, o.y - 2);
      case 'crater':
        return pix.draw(sp.crater, o.x - 4, o.y - 2);
      case 'ice':
        return pix.draw(sp.ice, o.x - 2, o.y - 3);
      case 'panel': {
        pix.draw(sp.panel, o.x - 4, o.y - 5);
        // a glint runs across the panel now and then
        const u = (t * 0.7 + o.ph) % 4;
        if (u < 1) pix.rect(o.x - 3 + Math.floor(u * 6), o.y - 4, 1, 1, WHITE);
        return;
      }
      default: {
        const g = this.gust(o.x) + Math.sin(t * 2.3 + o.ph) * 0.25;
        const f = g > 0.85 ? 3 : g > 0.35 ? 2 : g < -0.75 ? 0 : 1;
        const img = (o.kind === 'pine' ? sp.pine : sp.wheat)[f];
        pix.draw(img, o.x - Math.floor(img.width / 2), o.y - img.height + 1);
      }
    }
  }

  drawMover({ k, i }: Mover, sp: Sprites) {
    const { pix, t } = this;
    if (k === 'robber') return this.drawRobber(...this.robberPos, 1);
    if (k === 'sheep') {
      const sh = this.sheep[i];
      const [x, y] = this.sheepAt(i);
      const dir = Math.cos(t * 0.18 + sh.ph) >= 0 ? 'r' : 'l';
      const graze = Math.sin(t * 0.5 + sh.ph * 3) > 0.55;
      const f = graze ? 2 : Math.floor(t * 3 + sh.ph) % 2;
      return pix.draw(sp.sheep[f][dir], x - 3, y - 4);
    }
    const color = this.colors[vbSeat(this.vb[i])] || '#ffffff';
    if (k === 'villager') {
      const [x, y] = this.villagerAt(i);
      return this.drawVillager(x, y, color, Math.cos(t * 0.5 + i * 2.1) > 0 ? 1 : -1);
    }
    const [x, y] = this.vpos[i];
    const since = this.spawnV.has(i) ? t - this.spawnV.get(i)! : 9;
    this.drawHouse(x, y + this.drop(since), color, vbCity(this.vb[i]), i);
  }

  /** Where sheep i is: slow loops around a spot; now and then they graze. */
  sheepAt(i: number): [number, number] {
    const sh = this.sheep[i];
    const a = this.t * 0.18 + sh.ph;
    return [
      Math.round(sh.hx + Math.sin(a) * sh.r * 2),
      Math.round(sh.hy + Math.sin(a * 0.7) * sh.r),
    ];
  }

  /** Where the villager of the house on corner v is, walking around it. */
  villagerAt(v: number): [number, number] {
    const [x, y] = this.vpos[v];
    const a = this.t * 0.5 + v * 2.1;
    return [Math.round(x + Math.sin(a) * this.s * 0.36), Math.round(y + 6 + Math.cos(a) * 1.5)];
  }

  /** Corners and edges to tap: blinking rings and dashes; the chosen one as a ghost piece. */
  drawTargets() {
    const { pix, t } = this;
    const lit = Math.floor(t * 4) % 2 === 0 ? WHITE : YELLOW;
    const sel = this.selected;
    for (const v of this.targets.v) {
      if (sel?.k === 'v' && sel.i === v) continue;
      const [x, y] = this.vpos[v];
      pix.rect(x - 3, y - 2, 7, 5, OUTLINE);
      pix.rect(x - 2, y - 3, 5, 7, OUTLINE);
      pix.rect(x - 2, y - 1, 5, 3, lit);
      pix.rect(x - 1, y - 2, 3, 5, lit);
      pix.rect(x - 1, y - 1, 3, 3, OUTLINE);
    }
    for (const e of this.targets.e) {
      if (sel?.k === 'e' && sel.i === e) continue;
      const [a, b] = this.g.eV[e];
      const [ax, ay] = this.vpos[a];
      const [bx, by] = this.vpos[b];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let k = Math.round(n * 0.22); k <= n * 0.78; k++) {
        if ((k + Math.floor(t * 8)) % 4 > 1) continue;
        const x = Math.round(ax + ((bx - ax) * k) / n);
        const y = Math.round(ay + ((by - ay) * k) / n);
        pix.rect(x - 1, y - 1, 3, 3, OUTLINE);
        pix.rect(x, y, 1, 1, lit);
      }
    }
    if (!sel || !this.ghost) return;
    const color = this.colors[this.ghost.seat] || '#ffffff';
    pix.alpha = 0.6 + Math.sin(t * 6) * 0.25;
    if (sel.k === 'e') drawRoad(pix, this.edgePts(sel.i), pack(color));
    else if (sel.k === 'v') {
      const [x, y] = this.vpos[sel.i];
      this.drawHouse(x, y, color, this.ghost.kind === 'city', sel.i);
    } else if (sel.k === 'h') {
      const [x, y] = this.robberSpot(sel.i, 'figure');
      this.drawRobber(x, y, 0);
    }
    pix.alpha = 1;
  }

  /**
   * A settlement (a hut) or a city (a tower with a flag behind two houses) standing on corner
   * (x, y) – over the ends of the roads that meet there. `wave`: the flag's phase.
   */
  drawHouse(x: number, y: number, color: string, city: boolean, wave: number) {
    drawHouse(this.pix, x, y, color, city, this.t, wave, this.world);
  }

  /** A villager (Mars: an astronaut – white helmet and boots, the suit in the seat's colour). */
  drawVillager(x: number, y: number, color: string, dir: number) {
    const { pix, t } = this;
    const step = Math.floor(t * 6) % 2;
    pix.rect(x, y - 4, 1, 1, this.mars ? STARS[0] : SKIN);
    pix.rect(x, y - 3, 1, 2, flagColors(color)[0]);
    // legs: together, then a step in the walking direction
    const legs = this.mars ? STEEL : TROUSERS;
    pix.rect(x, y - 1, 1, 1, legs);
    if (step) pix.rect(x + dir, y - 1, 1, 1, legs);
  }

  /** The robber: a hooded figure with glowing eyes and a shadow; it bobs a little (Mars: a dust devil, swirling). */
  drawRobber(x: number, y: number, bob: number) {
    const { pix, t } = this;
    const sp = sprites(this.world);
    const img = this.mars ? sp.devil[Math.floor(t * 8) % 2] : sp.robber;
    const b = bob ? Math.round(Math.sin(t * 2.5)) : 0;
    pix.rect(Math.round(x) - 4, Math.round(y), 9, 2, ROBBER_SHADOW);
    if (this.mars) pix.draw(img, Math.round(x - 4), Math.round(y - 9 + b));
    else pix.draw(img, Math.round(x - 3), Math.round(y - 10 + b));
  }

  /**
   * The kraken: its head and four waving tentacles out of the water (only what is above the
   * waterline), rising in 0.6 s; a hit flashes and shakes it; killed, it goes limp and sinks.
   */
  drawKraken() {
    const k = this.kraken;
    if (!k) return;
    if (this.mars) return this.drawUfo(k);
    const { pix, t } = this;
    const sp = sprites('island').kraken;
    let up = Math.min(1, (t - k.at) / 0.6);
    if (k.gone !== null) up = Math.min(up, 1 - (t - k.gone) / 0.6);
    if (k.dead !== null) up = Math.min(up, 1 - (t - k.dead) / 1.8);
    if (up <= 0) return;
    const e = up * up * (3 - 2 * up);
    const sink = Math.round((1 - e) * 24);
    const dead = k.dead !== null;
    const flash = t - k.hitAt < 0.12;
    const x = k.x + (t - k.hitAt < 0.3 ? Math.round(Math.sin(t * 80) * 1.5) : 0);
    const wl = k.y;
    const bob = dead ? 0 : Math.round(Math.sin(t * 2.2));
    pix.bottom = wl + 1;
    // tentacles: [offset, length, phase]; the outlines first, then the colour and the suckers
    const arms: [number, number, number][] = [
      [-17, 15, 0],
      [-11, 11, 1.9],
      [11, 12, 3.3],
      [17, 16, 4.6],
    ];
    const sway = dead ? 0.6 : 3;
    const skin = pack(flash ? '#eef2fc' : '#c0457e');
    const sucker = pack('#f6d2e2');
    for (const pass of [0, 1])
      for (const [dx, h, ph] of arms) {
        const side = Math.sign(dx);
        for (let j = 0; j <= h; j++) {
          const f = j / h;
          const px = Math.round(
            x + dx + Math.sin(t * 3 + ph + j * 0.4) * sway * f + side * f * f * (dead ? 1 : 4),
          );
          const py = wl + 2 + sink + bob - j;
          const w = f < 0.45 ? 3 : f < 0.8 ? 2 : 1;
          const lx = px - (w >> 1);
          if (pass === 0) {
            pix.rect(lx - 1, py - 1, w + 2, 3, OUTLINE);
            continue;
          }
          pix.rect(lx, py, w, 1, skin);
          if (!flash && w > 1 && j % 3 === 1)
            pix.rect(side > 0 ? lx : lx + w - 1, py, 1, 1, sucker);
        }
      }
    const img = flash ? sp.hit : dead ? sp.dead : sp.live;
    pix.draw(img, x - Math.floor(img.width / 2), wl - 13 + sink + bob);
    pix.bottom = this.H;
    // foam where it breaks the surface
    const foam = pack('#e8fbff', 0.85);
    const frame = Math.floor(t * 8);
    for (let dx = -21; dx <= 21; dx++)
      if (hash(dx, frame, 21) < 0.5 * e)
        pix.rect(x + dx, wl + (hash(dx, frame, 22) < 0.5 ? 0 : 1), 1, 1, foam);
  }

  /**
   * Mars's kraken: a UFO hovering off the rim with a little alien under its glass, its lights
   * running; a hit flashes and shakes it; snapped (killed), it zooms off upwards; gone, it fades.
   */
  drawUfo(k: Kraken) {
    const { pix, t } = this;
    const sp = sprites('mars').kraken;
    let a = Math.min(1, (t - k.at) / 0.5);
    let lift = 0;
    if (k.gone !== null) a = Math.min(a, 1 - (t - k.gone) / 0.6);
    if (k.dead !== null) {
      const u = t - k.dead;
      lift = Math.round(u * u * 60);
      a = Math.min(a, 1 - u / 1.8);
    }
    if (a <= 0) return;
    const flash = t - k.hitAt < 0.12;
    const x = k.x + (t - k.hitAt < 0.3 ? Math.round(Math.sin(t * 80) * 1.5) : 0);
    const y = k.y - 8 - lift + Math.round(Math.sin(t * 2.2) * 1.5);
    const img = flash ? sp.hit : k.dead !== null ? sp.dead : sp.live;
    pix.alpha = a;
    // a pale beam under it while it hovers
    if (k.dead === null)
      for (let yy = 0; yy < 8; yy++) pix.rect(x - 2 - (yy >> 1), y + 6 + yy, 5 + yy, 1, BEAM);
    pix.draw(img, x - Math.floor(img.width / 2), y - 5);
    // the running lights
    if (!flash) pix.rect(x - 6 + (Math.floor(t * 8) % 4) * 3, y + 1, 1, 1, GLOW);
    pix.alpha = 1;
  }

  /** The robber's cloud (Mars: a cloud of red dust), now and then a bolt under it. */
  drawStorm(sx: number, sy: number) {
    const { pix, t } = this;
    const x = Math.round(sx + Math.sin(t * 0.8) * 1.5);
    const y = Math.round(sy);
    pix.alpha = 0.92;
    for (const [dx, dy, r, c] of CLOUD[this.world])
      for (let yy = -r; yy <= r; yy++) {
        const w = Math.round(Math.sqrt(r * r - yy * yy));
        pix.rect(x + dx - w, y + dy + yy, w * 2 + 1, 1, c);
      }
    pix.alpha = 1;
    if (!this.mars && this.bolt > 0.08) {
      let lx = x;
      for (let k = 0; k < 5; k++) {
        pix.rect(lx, y + 7 + k * 2, 1, 2, GLOW);
        lx += k % 2 ? 1 : -1;
      }
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    (this.wrap ?? this.canvas).removeEventListener('click', this.tap);
    this.canvas.remove();
    this.wrap?.remove();
  }
}

export { RES };
