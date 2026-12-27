import type { TrackDef } from '../track.ts';

/** Frostgipfel */
export const gipfel: TrackDef = {
  id: 'gipfel',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x20305a,
    ground: 0xdfeaf6,
    grass: 0xeef5ff,
    wall: [0x4a8cff, 0xf4f0ff],
    land: 'snow',
    mood: 'winter',
    relief: 'hills',
  },
  segs: [
    { len: 80, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 90, items: true, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    { len: 30, boost: 0 },
    { len: 14, pitch: 10 },
    { len: 14, pitch: -20 },
    { len: 14, pitch: 10 },
    { len: 60 },
    { len: 50, turn: 90, bank: 8 },
    { len: 90 },
    { len: 50, turn: 90, bank: 8 },
    { len: 30 },
  ],
};
