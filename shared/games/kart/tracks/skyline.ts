import type { TrackDef } from '../track.ts';

/**
 * Skyline: a big city by the harbour at dusk. A hairpin at the quay, a wide sweep round the dock,
 * up onto the motorway: over a suspension bridge, over the start straight and round the interchange,
 * then the canyon between the skyscrapers, the lake in the park and the tunnel under the station.
 */
export const skyline: TrackDef = {
  id: 'skyline',
  music: 'kartSkyline',
  road: 6,
  wall: 8,
  theme: {
    sky: 0x3a2a5a,
    ground: 0x2a2838,
    grass: 0x3a3750,
    asphalt: [0x1b1930, 0x201d36],
    wall: [0xffb52e, 0x2a2148],
    night: true,
    land: 'city',
    mood: 'city',
    relief: 'flat',
  },
  segs: [
    // past the stands, under the bridge
    { len: 90 },
    { len: 30, turn: -60, bank: -5 },
    { len: 60, turn: -120, bank: -5 },
    // the quay: under the bridge again, a hop over the rails of the cranes
    { len: 40, items: true },
    { len: 12, pitch: 12 },
    { len: 9, pitch: -24 },
    { len: 12, pitch: 12 },
    { len: 18 },
    // round the dock
    { len: 144, turn: 180, bank: 5 },
    { len: 10, boost: 0 },
    // up onto the motorway
    { len: 16, pitch: 12 },
    { len: 22 },
    { len: 18, pitch: -12 },
    { len: 47, turn: 90, bank: 9 },
    // the suspension bridge
    { len: 94, items: true },
    { len: 30, boost: 2.6 },
    // round the interchange (the unfinished exit goes straight on)
    { len: 42, turn: -70 },
    { len: 100, turn: 160, bank: 8 },
    { len: 34 },
    { len: 18, pitch: -12 },
    { len: 22 },
    { len: 16, pitch: 12 },
    // between the skyscrapers (the back alley goes straight through)
    { len: 40, items: true, adjust: true },
    { len: 43, turn: -74, bank: -5 },
    { len: 43, turn: 74, bank: 5 },
    { len: 43, turn: 74 },
    { len: 43, turn: -74 },
    { len: 16 },
    // round the lake in the park
    { len: 52, turn: 90, bank: 5 },
    { len: 18, boost: 0, adjust: true },
    { len: 52, turn: 90, bank: 5 },
    // the tunnel under the station
    { len: 72 },
    { len: 24, items: true },
    { len: 54 },
  ],
  cuts: [
    {
      from: [15, 2],
      to: [18, -1],
      reach: 42,
      road: 3,
      wall: 4.2,
      jump: { up: 0.9, gap: 13 },
      pier: true,
    },
    { from: [22, -8], to: [27, 8], road: 3, wall: 4.2, secret: true },
  ],
  tunnels: [{ from: [31, 8], to: [31, -4], look: 'concrete' }],
};
