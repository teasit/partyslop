import type { TrackDef } from '../track.ts';

/** Skyline */
export const skyline: TrackDef = {
  id: 'skyline',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x3a2a5a,
    ground: 0x3a3a48,
    grass: 0x4a4a58,
    wall: [0xffd23f, 0x25213f],
    land: 'city',
    mood: 'city',
    relief: 'flat',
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
