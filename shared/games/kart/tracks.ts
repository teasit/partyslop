/**
 * Vollgas – the tracks. See track.ts for how a track is written (turtle segments).
 * Turns sum to 360° (or 0: a figure of eight), pitches to 0 (a loop counts as 0), turns never on a slope.
 * Shortcuts (`cuts`) leave and join on flat road without bank, and only pay off with a risk: mud is
 * slower than the way round unless the kart boosts through it, a jump needs speed and a good aim.
 */
import { Track, type TrackDef } from './track.ts';
import { gipfel } from './tracks/gipfel.ts';
import { kosmos } from './tracks/kosmos.ts';
import { riff } from './tracks/riff.ts';
import { skyline } from './tracks/skyline.ts';
import { tempel } from './tracks/tempel.ts';

/** Sonnenring: banked turns, a crest jump, an S, a long drift hairpin. */
const sonnenring: TrackDef = {
  id: 'sonnenring',
  music: 'kartSonnenring',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x8fd3ff,
    ground: 0x5cae48,
    grass: 0x6cc24f,
    wall: [0xff4057, 0xf4f0ff],
    land: 'meadow',
    mood: 'day',
  },
  segs: [
    { len: 70, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 40, items: true, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 30, boost: 0 },
    // the crest: up, a sharp top, down, level again – fast karts fly
    { len: 14, pitch: 14 },
    { len: 6, pitch: -28 },
    { len: 12 },
    { len: 12, pitch: 14 },
    { len: 40 },
    { len: 30, turn: -45, bank: -5 },
    { len: 30, turn: 45, bank: 5 },
    { len: 90, turn: 135, bank: 12 },
    { len: 90, items: true },
    { len: 40, turn: 45, bank: 6 },
    { len: 40 },
  ],
};

/** Looping-Allee: a hairpin, a double boost into a looping, a chicane, a hump. */
const loopingAllee: TrackDef = {
  id: 'looping',
  music: 'kartLooping',
  road: 5.5,
  wall: 7,
  theme: {
    sky: 0xffc89a,
    ground: 0xc9a36a,
    grass: 0xd8b878,
    wall: [0x4a8cff, 0xf4f0ff],
    land: 'desert',
    mood: 'sunset',
  },
  segs: [
    { len: 60, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 40, items: true, adjust: true },
    { len: 60, turn: 90, bank: 10 },
    { len: 20 },
    { len: 22, boost: -2.2 },
    { len: 22, boost: 2.2 },
    { len: 70, loop: 16 },
    { len: 25 },
    { len: 50, turn: 90, bank: 8 },
    { len: 22, turn: -45, bank: -4 },
    { len: 22, turn: 45, bank: 4 },
    { len: 30, items: true },
    { len: 20, pitch: 8 },
    { len: 20, pitch: -16 },
    { len: 20, pitch: 8 },
    { len: 50, turn: 90, bank: 8 },
    { len: 40 },
  ],
};

/** Neon-Acht: a figure of eight at night; its bridge crosses over the start straight. */
const neonAcht: TrackDef = {
  id: 'neon',
  music: 'kartNeon',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x1b1240,
    ground: 0x1d1a45,
    grass: 0x2b2a6a,
    wall: [0xff4f9a, 0x3ef2ff],
    night: true,
    land: 'neon',
    mood: 'synthwave',
  },
  segs: [
    { len: 100, adjust: true, boost: -3 },
    { len: 50, turn: 90, bank: 8 },
    { len: 40, items: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 26, boost: 0 },
    { len: 70, turn: 90, bank: 10 },
    // up, over the start straight, down
    { len: 6 },
    { len: 16, pitch: 12 },
    { len: 14 },
    { len: 16, pitch: -12 },
    { len: 20 },
    { len: 16, pitch: -12 },
    { len: 14 },
    { len: 16, pitch: 12 },
    { len: 50, turn: -90, bank: -8 },
    { len: 40, items: true },
    { len: 70, turn: -90, bank: -10 },
    { len: 20, adjust: true },
    { len: 45, turn: -90, bank: -8 },
    { len: 50 },
  ],
};

/** Palmenbucht: a beach; the road swings out round a bay, a sandy track goes straight across. */
const palmenbucht: TrackDef = {
  id: 'palmen',
  music: 'kartPalmen',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x7fe0f0,
    ground: 0xf0d79a,
    grass: 0xe6c67c,
    wall: [0x1fa39a, 0xf4f0ff],
    land: 'beach',
    mood: 'day',
  },
  segs: [
    { len: 60, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 30, items: true, adjust: true },
    // the bay: out to the right, round it, back
    { len: 30 },
    { len: 44, turn: -70 },
    { len: 8 },
    { len: 105, turn: 140 },
    { len: 8 },
    { len: 44, turn: -70 },
    { len: 30 },
    { len: 50, turn: 90, bank: 8 },
    { len: 105, items: true },
    { len: 60, turn: 90, bank: 8 },
    { len: 30, boost: 0 },
    // a hop over the dune
    { len: 12, pitch: 12 },
    { len: 6, pitch: -24 },
    { len: 12 },
    { len: 12, pitch: 12 },
    { len: 60 },
    { len: 34, turn: 45, bank: 5 },
    { len: 34, turn: -45, bank: -5 },
    { len: 40, items: true },
    { len: 50, turn: 90, bank: 8 },
    // (the grid stands here: no boxes)
    { len: 24 },
  ],
  cuts: [{ from: [3, 8], to: [9, -8], road: 3, wall: 4.2, mud: true, pool: true }],
};

/** Vulkan: a night race round a crater; a jump over the lava, a muddy way past the last corners. */
const vulkan: TrackDef = {
  id: 'vulkan',
  music: 'kartVulkan',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x3a1420,
    ground: 0x33222c,
    grass: 0x4a3038,
    wall: [0xff7a1c, 0xffd23f],
    night: true,
    land: 'volcano',
    mood: 'volcano',
  },
  segs: [
    { len: 70, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 44, items: true },
    // up the flank of the volcano, along it and down again
    { len: 16, pitch: 10 },
    { len: 20 },
    { len: 16, pitch: -10 },
    { len: 60, turn: 90, bank: 10 },
    { len: 16, pitch: -10 },
    { len: 10 },
    { len: 16, pitch: 10 },
    { len: 12, boost: 0 },
    // round the lava lake: to the left, a wide right, to the left (the jump goes straight across)
    // the long way has two rows of boxes, or nobody would take it
    { len: 30 },
    { len: 48, turn: 75, items: true },
    { len: 110, turn: -150 },
    { len: 48, turn: 75, items: true },
    { len: 30 },
    { len: 60, turn: 90, bank: 10 },
    { len: 30, items: true, adjust: true },
    { len: 40, turn: 60, bank: 6 },
    { len: 40, turn: -60, bank: -6 },
    { len: 50, turn: 90, bank: 8 },
    { len: 20 },
  ],
  cuts: [
    { from: [11, 6], to: [15, -6], road: 3, wall: 4.2, jump: { up: 1.5, gap: 16 }, pool: true },
  ],
};

export const TRACK_DEFS: TrackDef[] = [
  sonnenring,
  loopingAllee,
  neonAcht,
  palmenbucht,
  vulkan,
  gipfel,
  tempel,
  riff,
  skyline,
  kosmos,
];
export const TRACK_IDS = TRACK_DEFS.map((t) => t.id);

const cache = new Map<string, Track>();

/** The built track (cached: building takes a few ms). */
export function getTrack(id: string): Track {
  let t = cache.get(id);
  if (!t) {
    const def = TRACK_DEFS.find((d) => d.id === id) ?? TRACK_DEFS[0];
    t = new Track(def);
    cache.set(id, t);
  }
  return t;
}
