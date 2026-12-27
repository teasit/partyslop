import type { TrackDef } from '../track.ts';

/**
 * Dschungeltempel: a figure of eight through the jungle. Round a cliff with a waterfall, up and over
 * the gorge on a rope bridge, through the hall of a stepped pyramid, down its stairs, out round a
 * swamp and round the pool of the river.
 */
export const tempel: TrackDef = {
  id: 'tempel',
  music: 'kartTempel',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x8fd3ff,
    ground: 0x35702f,
    grass: 0x3f8436,
    wall: [0xc98a3a, 0x5a3a20],
    land: 'jungle',
    mood: 'day',
    relief: 'hills',
  },
  segs: [
    // the village, then under the rope bridge
    { len: 84 },
    { len: 26, items: true },
    { len: 38, boost: 0, adjust: true },
    { len: 50, turn: 90, bank: 8 },
    // out round the cliff (4 … 8): the secret way goes on straight into the waterfall
    { len: 18 },
    { len: 30, turn: -40 },
    { len: 124, turn: 170, items: true },
    { len: 30, turn: -40 },
    { len: 14 },
    { len: 50, turn: 90, bank: 8 },
    // up to the bridge, over it (it sags) and into the forest on the hill
    { len: 6 },
    { len: 16, pitch: 10 },
    { len: 38 },
    { len: 16, pitch: -10 },
    { len: 10, pitch: -5 },
    { len: 14 },
    { len: 24, pitch: 10 },
    { len: 14 },
    { len: 10, pitch: -5 },
    { len: 40, adjust: true, items: true },
    { len: 50, turn: -90, bank: -8 },
    // the pyramid (21 … 22), and down its stairs
    { len: 58, boost: 0 },
    { len: 46 },
    { len: 10, pitch: -10 },
    { len: 41 },
    { len: 16, pitch: 10 },
    // out round the swamp (26 … 30), the muddy trail goes through it
    { len: 12 },
    { len: 30, turn: 40 },
    { len: 124, turn: -170, items: true },
    { len: 30, turn: 40 },
    { len: 12 },
    { len: 50, turn: -90, bank: -8 },
    // round the pool of the river (32 … 36), the jump goes over it
    { len: 12, boost: 0 },
    { len: 48, turn: 75 },
    { len: 116, turn: -150, items: true },
    { len: 48, turn: 75 },
    { len: 14 },
    { len: 30 },
  ],
  cuts: [
    { from: [4, 4], to: [8, -2], road: 3.2, wall: 4.4, secret: true },
    { from: [26, 2], to: [30, -2], road: 3, wall: 4.2, mud: true },
    { from: [32, 3], to: [36, -3], road: 3, wall: 4.2, jump: { up: 1.5, gap: 16 } },
  ],
  tunnels: [{ from: [22, 0], to: [22, -0.5], look: 'stone' }],
};
