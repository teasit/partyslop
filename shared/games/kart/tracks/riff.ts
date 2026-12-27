import type { TrackDef } from '../track.ts';

/**
 * Korallenriff: a figure of eight between an island and the sea. From the beach onto a pier, down a
 * glass tunnel to the sea floor, round a sunken galleon in the reef, up again under the pier, and
 * back over the island: a hill, a boardwalk round the harbour bay.
 */
export const riff: TrackDef = {
  id: 'riff',
  music: 'kartRiff',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x7fe0f0,
    ground: 0xeed39a,
    grass: 0xe6c67c,
    wall: [0xff7a5a, 0xf4f0ff],
    land: 'reef',
    mood: 'day',
    relief: 'hills',
  },
  segs: [
    // the beach, a pier out to sea, over the tunnel
    { len: 90, adjust: true },
    { len: 70, boost: 0 },
    // 2: round the lighthouse
    { len: 20 },
    { len: 44, turn: 70 },
    { len: 104, turn: -160, items: true },
    { len: 16 },
    // 6: the dive
    { len: 20, pitch: -15 },
    { len: 32.68 },
    { len: 20, pitch: 15 },
    { len: 24 },
    // 10: the reef: out round the wreck
    { len: 30, turn: 50 },
    { len: 122, turn: -190, items: true },
    { len: 30, turn: 50 },
    { len: 24 },
    { len: 60, turn: -90, bank: -8 },
    // 15: north, and up under the pier
    { len: 60, items: true, adjust: true },
    { len: 20, pitch: 15 },
    { len: 32.68 },
    { len: 20, pitch: -15 },
    { len: 50, boost: 0 },
    // 20: the island: over the hill
    { len: 62, turn: 90, bank: 8 },
    { len: 14, pitch: 13 },
    { len: 10 },
    { len: 7, pitch: -26 },
    { len: 10.38 },
    { len: 14, pitch: 13 },
    // 26: round the harbour bay (the jump goes across its mouth)
    { len: 28 },
    { len: 32, turn: -50 },
    { len: 122, turn: 190, items: true },
    { len: 32, turn: -50 },
    { len: 26, boost: 0 },
    { len: 62, turn: 90, bank: 8 },
    { len: 42 },
  ],
  cuts: [
    { from: [9, 8], to: [13, -6], road: 3.4, wall: 4.4, secret: true },
    {
      from: [26, 10],
      to: [30, -6],
      road: 3.6,
      wall: 5,
      reach: 45,
      jump: { up: 1.2, gap: 14 },
      pier: true,
    },
  ],
  // (the glass is broken where the way to the wreck leaves and joins)
  tunnels: [
    { from: [6, 4], to: [9, 9], look: 'glass' },
    { from: [11, 14], to: [11, -14], look: 'glass' },
    { from: [13, 18], to: [18, -4], look: 'glass' },
  ],
  piers: [
    { from: [1, 24], to: [8, -1] },
    { from: [27, 14], to: [29, -14] },
  ],
};
