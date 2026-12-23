/**
 * Vollgas – the tracks. See track.ts for how a track is written (turtle segments).
 * Turns sum to 360° (or 0: a figure of eight), pitches to 0 (a loop counts as 0), turns never on a slope.
 */
import { Track, type TrackDef } from './track.ts';

/** Sonnenring: banked turns, a crest jump, an S, a long drift hairpin. */
const sonnenring: TrackDef = {
  id: 'sonnenring',
  road: 6,
  wall: 8,
  theme: { sky: 0x8fd3ff, ground: 0x5cae48, grass: 0x6cc24f, wall: [0xff4057, 0xf4f0ff] },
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
  road: 5.5,
  wall: 7,
  theme: { sky: 0xffc89a, ground: 0xc9a36a, grass: 0xd8b878, wall: [0x4a8cff, 0xf4f0ff] },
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
  road: 6,
  wall: 8,
  theme: {
    sky: 0x1b1240,
    ground: 0x1d1a45,
    grass: 0x2b2a6a,
    wall: [0xff4f9a, 0x3ef2ff],
    night: true,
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

export const TRACK_DEFS: TrackDef[] = [sonnenring, loopingAllee, neonAcht];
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
