import type { TrackDef } from '../track.ts';

/**
 * Frostgipfel: up a mountain in hairpins, through an ice cave, over a ski jump at the summit and
 * down again past a ski village round a frozen lake.
 */
export const gipfel: TrackDef = {
  id: 'gipfel',
  music: 'kartGipfel',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x20305a,
    ground: 0xdfeaf6,
    grass: 0xeef5ff,
    wall: [0x4a8cff, 0xf4f0ff],
    night: true,
    land: 'snow',
    mood: 'winter',
    relief: 'hills',
  },
  segs: [
    // the valley
    { len: 80, adjust: true, boost: 0 },
    { len: 52, turn: 90, bank: 8 },
    { len: 26 },
    // the hairpin round a spur of rock (the crevasse goes through it)
    { len: 37, turn: -70 },
    { len: 12, pitch: 11 },
    { len: 6 },
    { len: 16, pitch: -11 },
    { len: 37, turn: 70, bank: 8, items: true },
    { len: 37, turn: 70 },
    { len: 12, pitch: 11 },
    { len: 16, boost: 0 },
    { len: 16, pitch: -11 },
    { len: 37, turn: -70 },
    { len: 16 },
    { len: 50, turn: 90, bank: 8 },
    // the ice cave, still climbing
    { len: 14 },
    { len: 12, pitch: 11 },
    { len: 28 },
    { len: 18, pitch: -11 },
    { len: 97, turn: -180, bank: -10 },
    // the last climb, the summit
    { len: 10, items: true },
    { len: 12, pitch: 11 },
    { len: 18 },
    { len: 18, pitch: -11 },
    { len: 97, turn: 180, bank: 12 },
    // the ski jump
    { len: 14, boost: 0 },
    { len: 14, pitch: 6 },
    { len: 8, pitch: -20 },
    { len: 58 },
    { len: 18, pitch: 14 },
    { len: 10 },
    { len: 66, turn: 90, bank: 10 },
    // sweeping down to the village
    { len: 40, turn: 45, bank: 6, items: true },
    { len: 13, pitch: -14 },
    { len: 18 },
    { len: 15, pitch: 14 },
    { len: 40, turn: -45, bank: -6 },
    // round the frozen lake
    { len: 18 },
    { len: 46, turn: 75 },
    { len: 8 },
    { len: 53, turn: -75 },
    { len: 53, turn: -75, items: true },
    { len: 46, turn: 75 },
    { len: 18, adjust: true },
    { len: 52, turn: 90, bank: 8 },
    { len: 34 },
  ],
  tunnels: [{ from: [15, 10], to: [19, 14], look: 'ice' }],
  cuts: [
    { from: [2, -4], to: [13, -4], road: 3.4, wall: 4.6, level: 38, secret: true },
    { from: [37, -2], to: [43, 4], road: 3, wall: 4.2, mud: true, pool: true },
  ],
};
