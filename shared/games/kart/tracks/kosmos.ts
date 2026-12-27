import type { TrackDef } from '../track.ts';

/** Sternenstraße: a road of light through outer space, nothing under it but stars. */
export const kosmos: TrackDef = {
  id: 'kosmos',
  music: 'kartKosmos',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x0a0722,
    ground: 0x6a5c92,
    grass: 0x3a2c78,
    wall: [0x3ef2ff, 0xff4fd8],
    night: true,
    land: 'space',
    mood: 'cosmos',
    // dark blue, violet, magenta, back, and over to teal
    asphalt: [
      0x151f5c, 0x221a6f, 0x2d155c, 0x4a1a6f, 0x4e155c, 0x6f1a6c, 0x5c1549, 0x6f1a44, 0x5c1528,
      0x6f1a44, 0x5c1549, 0x6f1a6f, 0x49155c, 0x421a6f, 0x21155c, 0x1a226f, 0x152f5c, 0x144059,
      0x11424a, 0x145952, 0x11444a, 0x144259, 0x15375c, 0x1a336f,
    ],
    relief: 'none',
  },
  // four corners to each side: the spiral crosses over the drop, as in a figure of eight
  segs: [
    { len: 70, adjust: true },
    { len: 50, turn: -90, bank: -8 },
    // the big drop: the road falls away, the spiral round the sun in sight
    { len: 16, pitch: -12 },
    { len: 40 },
    { len: 22, pitch: 12 },
    { len: 20, items: true },
    // the spiral, up and over the drop
    { len: 50, turn: 90, bank: 12 },
    { len: 18, pitch: 13 },
    { len: 16, boost: 0 },
    { len: 22, pitch: -13 },
    { len: 50, turn: 90, bank: 12 },
    { len: 16, pitch: 10 },
    { len: 6, items: true },
    { len: 20, pitch: -10 },
    { len: 50, turn: 90, bank: 12 },
    { len: 16, pitch: 13.5 },
    { len: 14 },
    { len: 24, pitch: -13.5 },
    // through the station, a double boost into the looping
    { len: 6 },
    { len: 20, boost: -2.2 },
    { len: 20, boost: 2.2 },
    { len: 70, loop: 16 },
    { len: 7 },
    { len: 50, turn: 90, bank: 8 },
    // out round the void (the jump goes straight across)
    { len: 6 },
    { len: 46, turn: -74 },
    { len: 100, turn: 148, items: true },
    { len: 46, turn: -74 },
    { len: 7 },
    { len: 50, turn: -90, bank: -8 },
    { len: 16, pitch: -13 },
    { len: 18.5 },
    { len: 16, pitch: 13 },
    { len: 50, turn: -90, bank: -8 },
    // along the moon base (a hidden way through the asteroid)
    { len: 24, items: true, adjust: true },
    { len: 46, turn: 74 },
    { len: 100, turn: -148, items: true },
    { len: 46, turn: 74 },
    { len: 18 },
    { len: 50, turn: -90, bank: -8 },
    { len: 30 },
  ],
  cuts: [
    { from: [24, 2], to: [28, -2], road: 3, wall: 4.2, jump: { up: 1.1, gap: 14 } },
    { from: [34, -6], to: [38, 6], road: 3, wall: 4.4, secret: true },
  ],
  tunnels: [{ from: [17, 12], to: [20, -2], look: 'rings' }],
};
