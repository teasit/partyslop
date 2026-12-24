// Funny hair, for everybody.
import { INK, flower, noise, ramp, tint, type ItemArt } from './kit.ts';
import { curtain, hair, sleek, straight } from './hair.ts';

const LAWN = ['#7ad84a', '#4ab02e', '#2e8a24'];

export const FUN_HAIR: ItemArt[] = [
  hair('spaghetti', 'Spaghetti Bolognese', 'Spaghetti bolognese', {
    color: '#f4d47a',
    len: 34,
    vol: 3,
    wave: 1.6,
    freq: 0.7,
    up: 5,
    room: 6,
    fringe: (x) => 9 + (Math.abs(Math.floor(x)) % 5 === 2 ? 4 : 0),
    paint: (x, y) => ((Math.floor(x) + 60) % 3 ? undefined : y % 7 < 5 ? '#c89a3a' : '#fff0b0'),
    front: (p) => {
      p.ell(0, -2, 15, 5, '#c8321e');
      p.r(-12, 2, 3, 4, '#c8321e');
      p.r(7, 2, 4, 3, '#c8321e');
      for (const [x, y] of [
        [-7, -4],
        [1, -6],
        [8, -3],
      ]) {
        p.ell(x, y, 4, 3.6, '#7a3a1e');
        p.r(x - 2, y - 2, 2, 1, '#b0683a');
      }
      p.r(-2, -10, 3, 2, '#4ab04a');
      p.r(1, -9, 3, 2, '#2e8a34');
    },
  }),
  hair(
    'onfire',
    'Alles unter Kontrolle',
    'Everything is fine',
    {
      color: '#ff7a1e',
      len: 14,
      backLen: 26,
      up: 4,
      room: 12,
      pad: 2,
      frames: 4,
      fringe: sleek,
      paint: (_x, y) => ramp(['#ffb42a', '#ff8a1e', '#f0501a', '#c82a1a'], (y + 4) / 30),
      front: (p, f) => {
        for (let x = -19; x < 19; x++) {
          const k = Math.sin((x + f * 5) * 0.75) + Math.sin((x - f * 3) * 0.37) * 1.3;
          const h = Math.round((9 + k * 4) * (1 - (Math.abs(x) / 22) ** 3));
          const y1 = 5 - Math.round(4 * Math.sqrt(1 - (x / 20) ** 2));
          for (let y = -h; y < y1; y++)
            p.p(x, y, ramp(['#ff5a1a', '#ff8a1e', '#ffc42a', '#fff0a0'], (y + h) / (h + 3)));
        }
      },
    },
    { frameMs: 110, tier: 'epic' },
  ),
  hair('palmtree', 'Palme (Urlaub eingereicht)', 'Palm tree (on leave)', {
    color: '#8a5a34',
    len: 13,
    backLen: 24,
    room: 13,
    pad: 1,
    fringe: sleek,
    front: (p) => {
      for (let y = -8; y < 0; y++) p.r(-2, y, 5, 1, y % 3 ? '#a8713e' : '#7a4a24');
      p.r(-3, -3, 7, 2, '#ff4f9a');
      for (const [x, y] of [
        [-15, -7],
        [-12, -13],
        [13, -13],
        [16, -7],
        [-5, -16],
        [6, -16],
      ]) {
        p.line(0, -10, x, y, '#2e9a3a', 2);
        p.line(0, -11, x, y - 1, '#5ac84a');
        p.r(x, y, 2, 3, '#2e9a3a');
      }
      p.ell(-2, -8, 2, 2, '#6a3e1e');
      p.ell(3, -8, 2, 2, '#6a3e1e');
    },
  }),
  hair('broccoli', 'Brokkoli-Cut (wörtlich)', 'Broccoli cut (literally)', {
    color: '#3e8a34',
    len: 13,
    backLen: 22,
    up: 4,
    room: 9,
    pad: 3,
    fringe: straight(6),
    front: (p) => {
      for (const [x, y, r] of [
        [-17, 1, 6],
        [17, 1, 6],
        [-10, -4, 7],
        [10, -4, 7],
        [0, -6, 7],
        [-12, 5, 5],
        [-4, 5, 5],
        [4, 5, 5],
        [12, 5, 5],
      ]) {
        p.ell(x, y, r, r * 0.9, '#3e8a34');
        p.ell(x - 1, y - 2, r * 0.6, r * 0.5, '#5cb048');
      }
      p.map((x, y, c) =>
        y < 11 && noise(x, y) < 0.16 ? (noise(y, x) < 0.5 ? '#86d468' : '#2a6624') : c,
      );
    },
  }),
  hair('toyfigure', 'Spielfiguren-Frisur (klick!)', 'Toy figure hair (click!)', {
    color: '#5a3416',
    len: 24,
    backLen: 28,
    up: 5,
    fringe: (x) => (Math.abs(x) < 6 ? 8 : 10),
    paint: () => '#6a4020',
    front: (p) => {
      p.map((_x, y, c) => (y < 22 ? '#6a4020' : c));
      p.r(-14, 0, 10, 2, '#a87444');
    },
    back: (p) => {
      p.map(() => '#6a4020');
      for (const x of [-13, -5, 4, 12]) p.r(x, 14, 1, 13, '#3e2410');
      p.r(-14, 0, 10, 2, '#a87444');
    },
  }),
  hair('mop', 'Wischmopp (frisch ausgewrungen)', 'Mop (freshly wrung out)', {
    color: '#e8e4dc',
    len: 37,
    vol: 4,
    wave: 1,
    up: 4,
    room: 10,
    fringe: (x) => 12 + (Math.abs(Math.floor(x)) % 4 === 1 ? 3 : 0),
    paint: (x, y) => {
      const c = (Math.floor(x) + 60) % 4;
      return c === 0 ? '#a8a49c' : c === 2 && y % 5 < 3 ? '#ffffff' : undefined;
    },
    front: (p) => {
      p.r(-7, -6, 14, 4, '#3a8ae0');
      p.r(-7, -3, 14, 1, '#1e5aa0');
      p.r(-2, -14, 4, 8, '#d8a05a');
      p.r(-2, -14, 1, 8, '#f0c88a');
    },
  }),
  hair('cactus', 'Kaktus (nicht umarmen)', 'Cactus (no hugs)', {
    color: '#3a9a4a',
    len: 13,
    backLen: 26,
    up: 6,
    room: 9,
    fringe: straight(6),
    paint: (x, y) => {
      const c = (Math.floor(x) + 60) % 6;
      if (c === 0) return '#24703a';
      return c === 3 && Math.floor(y + 20) % 4 === 1 ? '#fff4c0' : '#3a9a4a';
    },
    front: (p) => {
      p.r(11, -11, 6, 9, '#3a9a4a');
      p.r(13, -11, 1, 8, '#24703a');
      p.p(11, -8, '#fff4c0');
      p.p(16, -6, '#fff4c0');
      flower(p, -4, -9, '#ff5a9a');
      flower(p, 3, -10, '#ff8ac0');
    },
  }),
  hair(
    'socket',
    'In die Steckdose gefasst',
    'Stuck a fork in the socket',
    {
      color: '#3a3040',
      len: 14,
      backLen: 24,
      up: 3,
      room: 13,
      pad: 6,
      frames: 2,
      fringe: straight(6),
      front: (p, f) => {
        for (let i = 0; i < 15; i++) {
          const a = ((i + 0.5) / 15) * Math.PI;
          const r = (i % 2 ? 13 : 16) + ((i + f) % 3);
          const [x, y] = [-Math.cos(a), -Math.sin(a)];
          p.line(x * 16, 7 + y * 7, x * (16 + r * 0.7), 7 + y * (7 + r), '#3a3040', 2);
          p.p(x * (16 + r * 0.7), 7 + y * (7 + r), '#7a6a88');
        }
        const sparks = [
          [-9, -12, 21, -6],
          [-20, -8, 12, -10],
        ][f];
        for (const i of [0, 2]) {
          const [x, y] = [sparks[i], sparks[i + 1]];
          p.r(x + 1, y - 2, 2, 2, '#ffe83a');
          p.r(x, y, 3, 1, '#ffe83a');
          p.r(x, y + 1, 1, 2, '#ffe83a');
        }
      },
    },
    { frameMs: 180, tier: 'rare' },
  ),
  hair(
    'candyfloss',
    'Zuckerwatte',
    'Candyfloss',
    {
      color: '#ffb0dc',
      len: 24,
      backLen: 30,
      vol: 3,
      up: 6,
      room: 9,
      pad: 3,
      fringe: straight(8),
      paint: (x, y) => ramp(['#ffb0dc', '#e8b8f4', '#b8c8ff', '#a0e0ff'], (x + 24 + y * 0.6) / 64),
      front: (p) => {
        for (const [x, y, r, c] of [
          [-15, -1, 8, '#ffb0dc'],
          [-6, -7, 8, '#ffc0e4'],
          [6, -7, 8, '#dcc0ff'],
          [15, -1, 8, '#b0d4ff'],
          [-21, 11, 5, '#ffb0dc'],
          [21, 11, 5, '#a8e0ff'],
        ] as const) {
          p.ell(x, y, r, r * 0.9, c);
          p.ell(x - 2, y - 2, r * 0.5, r * 0.4, tint(c, 0.5));
        }
        p.map((x, y, c) => (noise(x, y) < 0.07 ? '#ffffff' : c));
      },
    },
    { tier: 'rare' },
  ),
  hair('halfshaved', 'Akku vom Rasierer leer', 'Clippers ran out of battery', {
    color: '#6a4226',
    len: 27,
    backLen: 28,
    vol: 2,
    up: 4,
    fringe: (x) => (x < 1 ? 11 : 6),
    // stubble where the clippers still worked: the left half of the head
    front: (p) =>
      p.map((x, y, c) =>
        x > (y % 4 === 0 ? 2 : 1) ? (y > 1 && (x + y * 2 + 90) % 5 === 0 ? '#8a6a54' : null) : c,
      ),
    back: (p) =>
      p.map((x, y, c) =>
        x < (y % 4 === 0 ? -3 : -2) ? (y > 1 && (y * 2 - x + 90) % 5 === 0 ? '#8a6a54' : null) : c,
      ),
    side: () => {},
  }),
  hair('judge', 'Richter im Gruppenchat', 'Judge of the group chat', {
    color: '#f0ece4',
    len: 42,
    vol: 2,
    up: 5,
    pad: 1,
    fringe: curtain(6, 0.02),
    paint: (x, y) => {
      const row = Math.floor((y + 6) / 5);
      const u = (Math.floor(x) + 60 + (row % 2) * 3) % 6;
      const v = (Math.floor(y) + 6) % 5;
      return v === 4 || u === 5 ? '#b8b0a8' : u === 2 && v === 2 ? '#c8c0b8' : '#f0ece4';
    },
    front: (p) => p.r(0, -4, 1, 9, '#b8b0a8'),
    back: (p) => {
      p.r(-4, 30, 8, 3, INK);
      p.r(-6, 28, 4, 6, INK);
      p.r(2, 28, 4, 6, INK);
    },
  }),
  hair('lawn', 'Rasen betreten verboten', 'Keep off the grass', {
    color: LAWN[1],
    len: 11,
    backLen: 20,
    up: 3,
    room: 12,
    fringe: (x) => 5 + (Math.abs(Math.floor(x)) % 3),
    paint: (x, y) => LAWN[Math.floor(noise(Math.floor(x), Math.floor(y / 2)) * 3)],
    front: (p) => {
      for (let x = -18; x < 18; x += 2) {
        const y = -Math.round(Math.sqrt(1 - (x / 21) ** 2) * 3);
        p.r(x, y - 1 - Math.floor(noise(x, 7) * 3), 1, 4, LAWN[Math.abs(x / 2) % 2]);
      }
      p.r(6, -8, 2, 8, '#8a5a30');
      p.r(1, -14, 12, 7, '#fff4d8');
      p.r(1, -8, 12, 1, '#c8b48a');
      p.line(4, -12, 9, -10, '#e0303a', 2);
      p.line(9, -12, 4, -10, '#e0303a', 2);
      flower(p, -10, -7, '#ffffff');
      p.r(-10, -4, 1, 3, '#2e8a24');
      flower(p, -3, -6, '#ffd23f', '#c86a1a');
    },
  }),
];
