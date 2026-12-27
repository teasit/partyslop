import type { TrackDef } from '../track.ts';

/** Korallenriff */
export const riff: TrackDef = {
  id: 'riff',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x7fe0f0,
    ground: 0xe6d09a,
    grass: 0xd8c088,
    wall: [0xff7a5a, 0xf4f0ff],
    land: 'reef',
    mood: 'day',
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
