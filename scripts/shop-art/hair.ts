// Hairdos for women. A hairdo is a crown, a fringe and sides of some length around the 40×40 head
// (hairdo() paints it from the front, the side and behind), plus buns, braids, bows … on top.
// Coordinates of the extras: x = 0 is the middle of the head, y = 0 its top edge.
import { Pic, bow, flower, frames, noise, ramp, tint, type ItemArt } from './kit.ts';

type Extra = (p: Pic, frame: number) => void;
interface Hairdo {
  color: string;
  /** colours from the roots to the tips (instead of `color`), or per place and frame */
  tips?: string[];
  paint?: (x: number, y: number, frame: number) => string | undefined;
  /** rows above the head (the crown) and free rows above that for extras */
  up?: number;
  room?: number;
  /** how far down the sides and the back reach (rows from the top of the head; 40 = the chin) */
  len: number;
  backLen?: number;
  /** how far down the extras hang (braids, tails) */
  drop?: number;
  /** pixels wider than the head at the tips; `pad`: free columns for extras */
  vol?: number;
  pad?: number;
  wave?: number;
  freq?: number;
  /** the lower edge of the fringe at x (−15 … 15) */
  fringe: (x: number) => number;
  frames?: number;
  /** what else belongs to it; from the side the same as in front and behind its mirror
   * image, unless given */
  front?: Extra;
  back?: Extra;
  side?: Extra;
}

export const straight = (y: number) => () => y;
/** parted in the middle, falling to both sides */
export const curtain =
  (y: number, k = 0.055) =>
  (x: number) =>
    y + x * x * k;
/** swept from a parting at x0 */
const swept =
  (y: number, x0: number, k = 0.32) =>
  (x: number) =>
    y + Math.abs(x - x0) * k;
/** combed back: only the hairline */
export const sleek = (x: number) => 5 + Math.abs(x) * 0.18;

function hairdo(
  s: Hairdo,
): Pick<ItemArt, 'front' | 'back' | 'side'> & { offset: [number, number] } {
  const up = s.up ?? 3;
  const top = up + (s.room ?? 0);
  const vol = s.vol ?? 0;
  const wave = s.wave ?? 0;
  const freq = s.freq ?? 0.55;
  const half = 23 + Math.max(0, vol) + Math.ceil(wave) + (s.pad ?? 0);
  const backLen = s.backLen ?? s.len;
  const h = top + Math.max(s.len, backLen, s.drop ?? 0, 16) + 1;
  /** half the width of the hair in a row */
  const reach = (y: number, len: number) => {
    if (y < 8) return 22 * Math.sqrt(Math.max(0, 1 - ((8 - y) / (8.5 + up)) ** 2));
    const t = Math.min(1, (y - 8) / Math.max(1, len - 8));
    return 22 + vol * t + (y > 10 ? wave * Math.sin(y * freq) : 0);
  };
  const tone = (x: number, y: number, len: number, frame: number) => {
    const base = s.paint?.(x, y, frame) ?? (s.tips ? ramp(s.tips, (y + up) / (len + up)) : s.color);
    const shift = Math.round(wave * Math.sin(y * freq));
    const col = Math.floor(x) + 60 - shift;
    if (y >= -1 && y <= 1 && Math.abs(x) > 4 && Math.abs(x) < 14) return tint(base, 0.35);
    if (col % 4 === 0 && noise(col, Math.floor(y / 6)) < 0.75) return tint(base, -0.28);
    if (col % 4 === 2 && noise(col + 9, Math.floor(y / 5)) < 0.3) return tint(base, 0.22);
    return base;
  };
  const jag = (x: number) => (Math.abs(Math.floor(x)) % 4 < 2 ? 0 : 1);
  const draw = (w: number, inside: (x: number, y: number) => boolean, len: number, extra?: Extra) =>
    frames(s.frames ?? 1, w * 2, h, (p, frame) => {
      p.origin(w, top);
      for (let y = -up; y <= h - top; y++)
        for (let i = -w; i < w; i++) {
          const x = i + 0.5;
          if (inside(x, y)) p.p(i, y, tone(x, y, len, frame));
        }
      extra?.(p, frame);
    });
  // the extras in front, seen from behind
  const turned: Extra = (p, frame) => {
    const o = new Pic(p.w, p.h).origin(p.ox, p.oy);
    s.front?.(o, frame);
    o.mirrored().d.forEach((c, i) => {
      if (c) p.d[i] = c;
    });
  };
  return {
    offset: [0, h - top],
    front: draw(
      half,
      (x, y) => {
        const a = Math.abs(x);
        if (a > reach(y, s.len) || y >= s.len - jag(x)) return false;
        return a >= 15 || y < s.fringe(x);
      },
      s.len,
      s.front,
    ),
    back: draw(
      half,
      (x, y) => Math.abs(x) <= reach(y, backLen) && y < backLen - jag(x),
      backLen,
      s.back ?? turned,
    ),
    side: draw(
      half,
      (x, y) => {
        // facing right: the face is free from the ear (x = −2) on
        const r = reach(y, backLen) * 0.88;
        if (x < -r || x > Math.min(r, 19) || y >= backLen - jag(x)) return false;
        return x < -2 || y < s.fringe(x > 8 ? 0 : 10);
      },
      backLen,
      s.side ?? s.front,
    ),
  };
}

/** A bun with a swirl. */
function bun(p: Pic, x: number, y: number, r: number, c: string) {
  p.ell(x, y, r, r, c);
  p.ell(x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.4, tint(c, 0.25));
  p.line(x - r * 0.5, y + r * 0.5, x + r * 0.5, y + r * 0.3, tint(c, -0.3));
  p.line(x + r * 0.5, y - r * 0.4, x + r * 0.5, y + r * 0.3, tint(c, -0.3));
}
/** A braid hanging down from (x, y): `w` wide, `n` rows long, leaning by `lean` pixels. */
function braid(p: Pic, x: number, y: number, w: number, n: number, c: string, lean = 0) {
  for (let i = 0; i < n; i++) {
    const m = i % 5;
    const cx = Math.round(x + (lean * i) / n);
    const ww = m === 4 ? w - 2 : w;
    for (let j = 0; j < ww; j++) {
      const px = cx - Math.floor(ww / 2) + j;
      const v = Math.abs(j - (ww - 1) / 2) + m;
      p.p(
        px,
        y + i,
        m === 4 || Math.round(v) % 5 === 4 ? tint(c, -0.32) : m === 0 ? tint(c, 0.2) : c,
      );
    }
  }
}
/** A tail of hair along points, thick in the middle. */
function tail(p: Pic, pts: [number, number][], w: number, c: string) {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    for (let k = 0; k <= 20; k++) {
      const t = (i - 1 + k / 20) / (pts.length - 1);
      const r = (w / 2) * Math.min(1, 0.6 + t * 1.4, (1.08 - t) * 2.6);
      p.ell(
        x0 + ((x1 - x0) * k) / 20,
        y0 + ((y1 - y0) * k) / 20,
        Math.max(1, r),
        Math.max(1, r),
        c,
      );
    }
  }
  p.map((x, y, was) =>
    was === c && noise(x + 40, Math.floor((y + 40) / 6)) < 0.3
      ? tint(c, x % 2 ? -0.28 : 0.2)
      : undefined,
  );
}
export const hair = (
  id: string,
  de: string,
  en: string,
  s: Hairdo,
  meta: Record<string, unknown> = {},
): ItemArt => {
  const { offset, ...pictures } = hairdo(s);
  const anim = s.frames ? { frames: s.frames } : {};
  return {
    id: `hair-${id}`,
    de,
    en,
    meta: { bevel: true, ...anim, ...meta, offset },
    ...pictures,
  };
};

const BLOND = '#f0cf6a';
const BROWN = '#7a4526';
const BLACK = '#2a2433';
const RED = '#c2502a';
const GOLD = '#ffd23f';

export const HAIR: ItemArt[] = [
  hair('ponytail', 'Hoher Pferdeschwanz', 'High ponytail', {
    color: BROWN,
    drop: 37,
    len: 14,
    backLen: 24,
    room: 9,
    pad: 8,
    fringe: sleek,
    front: (p) => {
      tail(
        p,
        [
          [2, -7],
          [16, -9],
          [25, 0],
          [27, 14],
          [25, 26],
        ],
        9,
        BROWN,
      );
      p.r(-3, -7, 7, 3, '#ff4f9a');
    },
    back: (p) => {
      tail(
        p,
        [
          [0, -6],
          [-2, 4],
          [2, 18],
          [0, 34],
        ],
        13,
        tint(BROWN, 0.1),
      );
      p.r(-4, -7, 8, 3, '#ff4f9a');
    },
    side: (p) => {
      tail(
        p,
        [
          [-8, -6],
          [-22, -8],
          [-27, 4],
          [-26, 20],
        ],
        9,
        BROWN,
      );
      p.r(-10, -7, 4, 5, '#ff4f9a');
    },
  }),
  hair('spacebuns', 'Space Buns', 'Space buns', {
    color: '#ff8ac0',
    len: 32,
    room: 9,
    fringe: curtain(6),
    front: (p) => {
      for (const x of [-14, 14]) {
        bun(p, x, -4, 7, '#ff8ac0');
        p.r(x - 4, 2, 8, 2, '#6fe0ff');
      }
    },
    side: (p) => {
      bun(p, -4, -4, 7, '#ff8ac0');
      p.r(-8, 2, 8, 2, '#6fe0ff');
    },
  }),
  hair('boxerbraids', 'Boxer Braids', 'Boxer braids', {
    color: BLOND,
    drop: 48,
    len: 15,
    backLen: 30,
    pad: 2,
    fringe: sleek,
    front: (p) => {
      p.r(0, -3, 1, 8, tint(BLOND, -0.4));
      for (const x of [-19, 19]) {
        braid(p, x, 14, 7, 30, BLOND);
        p.r(x - 2, 43, 5, 2, '#222233');
        p.r(x - 2, 45, 4, 3, BLOND);
      }
    },
    back: (p) => {
      p.r(0, -3, 1, 32, tint(BLOND, -0.4));
      for (const x of [-9, 9]) braid(p, x, 2, 9, 40, BLOND);
    },
    side: (p) => {
      braid(p, -6, 6, 8, 38, BLOND, -6);
      p.r(-14, 43, 5, 2, '#222233');
    },
  }),
  hair('beachwaves', 'Strandwellen', 'Beach waves', {
    color: BLOND,
    tips: ['#a8713a', '#c48f4a', '#e0b45c', '#f0cf6a', '#fbe79a'],
    len: 50,
    vol: 4,
    wave: 1.8,
    fringe: curtain(5),
  }),
  hair('frenchbob', 'French Bob', 'French bob', {
    color: BLACK,
    len: 33,
    vol: 3,
    fringe: straight(12),
  }),
  hair('pixie', 'Pixie-Cut', 'Pixie cut', {
    color: '#e8e4f4',
    len: 18,
    backLen: 30,
    vol: 0,
    up: 4,
    fringe: swept(6, 12, 0.36),
  }),
  hair('hollywood', 'Hollywood-Wellen', 'Hollywood waves', {
    color: '#d8452a',
    len: 48,
    vol: 5,
    wave: 2.6,
    freq: 0.42,
    fringe: swept(5, 9, 0.42),
    back: () => {},
    front: (p) => {
      p.r(14, 7, 7, 2, GOLD);
      p.r(15, 9, 5, 1, '#ffffff');
    },
  }),
  hair('boxbraids', 'Box Braids mit Perlen', 'Box braids with beads', {
    color: '#3a2430',
    len: 50,
    vol: 3,
    fringe: curtain(5, 0.03),
    paint: (x, y) => {
      const c = Math.floor(x + 60) % 5;
      if (y > 3 && c === 0) return '#170d14';
      if (y > 40 && y < 46 && c > 1 && c < 4)
        return noise(Math.floor((x + 60) / 5), y >> 1) < 0.5 ? GOLD : '#3ee0d0';
      return Math.floor(y) % 4 === 0 && y > 3 ? '#22141c' : undefined;
    },
  }),
  hair('crownbraid', 'Flechtkranz mit Blümchen', 'Crown braid with flowers', {
    color: '#b8763a',
    len: 16,
    backLen: 28,
    room: 2,
    pad: 1,
    fringe: sleek,
    front: (p) => {
      for (let a = 0; a <= 24; a++) {
        const t = (a / 24) * Math.PI;
        const x = -Math.cos(t) * 21;
        const y = 9 - Math.sin(t) * 11;
        p.ell(x, y, 3.2, 3.2, a % 2 ? '#b8763a' : tint('#b8763a', 0.2));
        p.p(x, y + 1, tint('#b8763a', -0.4));
      }
      for (const [x, y, c] of [
        [-17, 2, '#ffffff'],
        [-8, -2, '#ff9ac8'],
        [3, -2, '#ffffff'],
        [13, 0, '#ff9ac8'],
      ] as const)
        flower(p, x, y, c);
    },
  }),
  hair('ringlets', 'Korkenzieherlocken', 'Ringlet curls', {
    color: '#e8a83a',
    len: 46,
    vol: 5,
    fringe: curtain(6),
    paint: (x, y) => {
      if (y < 9) return undefined;
      const k = (y + Math.floor((x + 60) / 6) * 3) % 6;
      return k < 1 ? '#a86c1c' : k > 4 ? '#ffd27a' : undefined;
    },
    front: (p) => bow(p, 0, -1, '#5a8aff', 5),
    back: (p) => bow(p, 0, 6, '#5a8aff', 7),
    side: (p) => bow(p, -10, 1, '#5a8aff', 4),
  }),
  hair('hime', 'Hime-Schnitt', 'Hime cut', {
    color: '#1e1a34',
    len: 30,
    backLen: 56,
    vol: 1,
    fringe: straight(13),
    back: () => {},
    front: (p) => {
      // the long hair behind the chin-long sides
      for (const x of [-22, 17])
        for (let y = 30; y < 55; y++)
          for (let i = 0; i < 6; i++) p.p(x + i, y, i % 3 ? '#1e1a34' : '#0e0b1c');
    },
    side: (p) => p.r(-6, 13, 5, 18, '#2e2850'),
  }),
  hair('halfup', 'Halboffen mit Schleife', 'Half up with a bow', {
    color: '#9a5a34',
    len: 48,
    vol: 3,
    room: 5,
    wave: 1,
    fringe: curtain(5, 0.045),
    front: (p) => bow(p, 0, -3, '#e0304a', 8),
    back: (p) => {
      bow(p, 0, 7, '#e0304a', 9);
      p.r(-4, 10, 3, 10, '#b81f38');
      p.r(2, 10, 3, 10, '#b81f38');
    },
    side: (p) => bow(p, -12, 2, '#e0304a', 5),
  }),
  hair('exambun', 'Prüfungsphasen-Dutt mit Bleistift', 'Finals week bun with a pencil', {
    color: '#8a5a3a',
    len: 17,
    backLen: 24,
    room: 12,
    fringe: (x) => 6 + Math.abs(x) * 0.15 + (Math.abs(Math.floor(x)) % 7 === 3 ? 4 : 0),
    front: (p) => {
      bun(p, 0, -7, 8, '#8a5a3a');
      // hair that got away, and the pencil
      p.line(-9, -11, -12, -14, '#8a5a3a');
      p.line(7, -13, 10, -14, '#8a5a3a');
      p.line(-13, -3, 12, -12, '#ffc93a', 2);
      p.r(-14, -3, 2, 2, '#f2c79b');
      p.r(12, -13, 2, 3, '#ff7aa8');
    },
  }),
  hair('sideponytail', 'Achtziger-Seitenzopf', 'Eighties side ponytail', {
    color: '#f2b23a',
    drop: 34,
    len: 15,
    backLen: 26,
    up: 5,
    room: 3,
    pad: 10,
    fringe: (x) => 7 + (Math.abs(Math.floor(x)) % 4) + (x < 0 ? 2 : 0),
    front: (p) => {
      tail(
        p,
        [
          [18, 0],
          [27, 2],
          [30, 14],
          [28, 28],
        ],
        11,
        '#f2b23a',
      );
      p.r(17, -3, 5, 7, '#3ee0d0');
      p.r(18, -2, 2, 5, '#ff4fd0');
    },
    back: (p) => {
      tail(
        p,
        [
          [-18, 0],
          [-27, 2],
          [-30, 14],
          [-28, 28],
        ],
        11,
        '#f2b23a',
      );
      p.r(-22, -3, 5, 7, '#3ee0d0');
      p.r(-20, -2, 2, 5, '#ff4fd0');
    },
    side: (p) => {
      tail(
        p,
        [
          [-4, 2],
          [-10, 8],
          [-10, 20],
          [-6, 30],
        ],
        11,
        '#f2b23a',
      );
      p.r(-7, 0, 7, 4, '#3ee0d0');
      p.r(-5, 1, 4, 2, '#ff4fd0');
    },
  }),
  hair(
    'mermaid',
    'Schillernde Meerjungfrau',
    'Shimmering mermaid',
    {
      color: '#3ec8c0',
      len: 54,
      vol: 6,
      wave: 2.2,
      frames: 6,
      fringe: curtain(5),
      paint: (x, y, f) =>
        ['#3ee0d0', '#3aa8e8', '#6a7cf0', '#a86cf0', '#6a7cf0', '#3aa8e8'][
          (((Math.floor((y + Math.abs(x) * 0.4) / 7) - f) % 6) + 6) % 6
        ],
      front: (p) => {
        flower(p, 16, 6, '#ff9a7a', '#fff2d0');
        flower(p, 20, 11, '#ffd0c0', '#ff9a7a');
      },
      back: () => {},
      side: (p) => flower(p, 0, 6, '#ff9a7a', '#fff2d0'),
    },
    { tier: 'epic', frameMs: 170 },
  ),
  hair('egirl', 'E-Girl-Strähnen', 'E-girl streaks', {
    color: BLACK,
    len: 47,
    vol: 1,
    fringe: curtain(6, 0.06),
    paint: (x, y) => {
      const a = Math.abs(x);
      return a > 2 && a < 20 && a > 15 - Math.max(0, 11 - y) * 1.2 && a < 19 && y > 0
        ? '#4ff07a'
        : undefined;
    },
    back: () => {},
  }),
  hair('beehive', 'Bienenkorb', 'Beehive', {
    color: '#4a2a1c',
    len: 24,
    up: 14,
    vol: 1,
    fringe: swept(6, -11, 0.28),
    paint: (x, y) => (y < 2 && (y + 20) % 5 === 0 ? '#2e1810' : undefined),
    front: (p) => {
      p.r(-20, 1, 40, 3, '#ff6a4a');
      p.r(-20, 1, 40, 1, '#ff9a7a');
      p.map((x, y, c) => (y >= 1 && y <= 3 && Math.abs(x) > 19 ? null : c));
    },
  }),
  hair('curtainbangs', 'Curtain Bangs', 'Curtain bangs', {
    color: RED,
    len: 46,
    vol: 2,
    wave: 0.8,
    freq: 0.3,
    fringe: (x) => 5 + Math.abs(x) ** 1.35 * 0.36,
  }),
  hair('curlers', 'Lockenwickler', 'Hair curlers', {
    color: '#c89a5a',
    len: 18,
    backLen: 30,
    room: 6,
    pad: 1,
    fringe: (x) => 6 + Math.abs(x) * 0.1,
    front: (p) => {
      const roll = (x: number, y: number, c: string) => {
        p.r(x - 5, y - 3, 10, 6, c);
        for (let i = -4; i < 5; i += 2) p.r(x + i, y - 2, 1, 4, tint(c, -0.28));
        p.r(x - 5, y - 3, 10, 1, tint(c, 0.4));
      };
      roll(-12, -1, '#ff8ac0');
      roll(0, -5, '#7ad8ff');
      roll(12, -1, '#ff8ac0');
      roll(-18, 7, '#7ad8ff');
      roll(18, 7, '#7ad8ff');
      roll(0, 2, '#ffd76a');
    },
  }),
  hair(
    'rapunzel',
    'Turmzopf mit Blüten',
    'Tower braid with blossoms',
    {
      color: '#ffd76a',
      drop: 59,
      len: 20,
      backLen: 34,
      pad: 2,
      fringe: swept(5, -8, 0.36),
      front: (p) => {
        braid(p, 20, 14, 10, 45, '#ffd76a', -4);
        for (const [x, y, c] of [
          [18, 18, '#ff8ac0'],
          [22, 28, '#b48cff'],
          [17, 37, '#ffffff'],
          [18, 47, '#ff8ac0'],
          [17, 55, '#b48cff'],
        ] as const)
          flower(p, x, y, c);
      },
      back: (p) => {
        braid(p, 0, 12, 13, 47, '#ffd76a');
        for (const [x, y, c] of [
          [-4, 20, '#ff8ac0'],
          [4, 32, '#b48cff'],
          [-4, 44, '#ffffff'],
          [3, 54, '#ff8ac0'],
        ] as const)
          flower(p, x, y, c);
      },
      side: (p) => {
        braid(p, -8, 14, 11, 45, '#ffd76a', -4);
        flower(p, -8, 22, '#ff8ac0');
        flower(p, -11, 36, '#b48cff');
        flower(p, -9, 50, '#ffffff');
      },
    },
    { tier: 'rare' },
  ),
];
