import type { TrackDef } from '../track.ts';

/** Sternenstraße */
export const kosmos: TrackDef = {
  id: 'kosmos',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x0a0722,
    ground: 0x2c2258,
    grass: 0x4a3c80,
    wall: [0x3ef2ff, 0xc84a9a],
    land: 'space',
    mood: 'space',
    relief: 'none',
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
