import type { TrackDef } from '../track.ts';

/** Dschungeltempel */
export const tempel: TrackDef = {
  id: 'tempel',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x8fd3ff,
    ground: 0x3f7a34,
    grass: 0x4f9440,
    wall: [0xc98a3a, 0x5a3a20],
    land: 'jungle',
    mood: 'day',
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
