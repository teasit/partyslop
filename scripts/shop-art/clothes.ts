// Outfits and skirts / trousers for women. x = 0 … 23 are the columns of the torso, y = 0 … 27 its
// rows; a skirt goes on below (`skirt` rows over the legs) and gets wider (`wrap` pixels per side).
import {
  SKIN,
  SKIN_SHADE,
  bow,
  flower,
  frames,
  heart,
  noise,
  ramp,
  sparkle,
  tint,
  type ItemArt,
  type Pic,
} from './kit.ts';

type Paint = (p: Pic, frame: number) => void;
interface Garment {
  skirt?: number;
  wrap?: number;
  n?: number;
  meta?: Record<string, unknown>;
  limb: Record<string, unknown>;
  /** the same from both sides, then what only the front / the back has */
  base: Paint;
  front?: Paint;
  back?: Paint;
  pattern?: Pic;
}

/** The side of a garment: the middle of the front, each row as much wider than the torso as there. */
function fromSide(p: Pic, wrap: number): Pic {
  const w = 14 + 2 * wrap;
  const [o] = frames(1, w, p.h, () => {});
  for (let y = 0; y < p.h; y++) {
    let x0 = 0;
    while (x0 < p.w && !p.d[y * p.w + x0]) x0++;
    if (x0 === p.w) continue;
    for (let x = x0; x < w - x0; x++) o.d[y * w + x] = p.d[y * p.w + x + 5];
  }
  return o;
}

function garment(
  slot: 'outfit' | 'pants',
  id: string,
  de: string,
  en: string,
  { skirt = 0, wrap = 0, n = 1, meta, limb, base, front, back, pattern }: Garment,
): ItemArt {
  const h = (slot === 'outfit' ? 28 : 8) + skirt;
  const make = (extra?: Paint) =>
    frames(n, 24 + 2 * wrap, h, (p, i) => {
      p.origin(wrap, 0);
      base(p, i);
      extra?.(p, i);
    });
  const pictures = make(front);
  return {
    id: `${slot}-${id}`,
    de,
    en,
    meta: {
      ...(n > 1 ? { frames: n } : {}),
      ...meta,
      ...(slot === 'pants' ? { offset: [0, 20] } : {}),
      ...(wrap ? { wrap } : {}),
      ...(skirt ? { skirt } : {}),
      limb,
    },
    front: pictures,
    back: make(back),
    side: pictures.map((p) => fromSide(p, wrap)),
    pattern,
  };
}
const outfit = (id: string, de: string, en: string, g: Garment) => garment('outfit', id, de, en, g);
const pants = (id: string, de: string, en: string, g: Garment) => garment('pants', id, de, en, g);

/** A skirt from row y0 to y1, `flare` pixels wider on each side at the hem, with folds. */
function flared(
  p: Pic,
  y0: number,
  y1: number,
  flare: number,
  c: string | ((x: number, y: number) => string),
  { folds = 4, curve = 1 }: { folds?: number; curve?: number } = {},
) {
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / Math.max(1, y1 - y0 - 1);
    const f = Math.round(flare * t ** curve);
    for (let x = -f; x < 24 + f; x++) {
      const base = typeof c === 'string' ? c : c(x, y);
      // the folds fan out with the skirt
      const u = Math.round(((x - 12) * 12) / (12 + f)) + 48;
      const fold = folds && y > y0 + 1 ? u % folds : 1;
      p.p(x, y, fold === 0 ? tint(base, -0.2) : fold === 2 ? tint(base, 0.12) : base);
    }
  }
}
/** The bare neck and shoulders above a neckline: `edge(a)` is its row, a = 0 … 11 from the middle. */
function neckline(p: Pic, edge: (a: number) => number) {
  for (let x = 0; x < 24; x++) {
    const a = Math.abs(x - 11.5);
    const y1 = Math.round(edge(a));
    for (let y = 0; y < y1; y++) p.p(x, y, y === 0 && a < 7 ? SKIN_SHADE : SKIN);
  }
}
const strapless = (y: number) => () => y;
const sweetheart = (y: number) => (a: number) => y + (a < 2 ? 2 : a < 8 ? 0 : 1);
const vneck =
  (depth: number, w = 6) =>
  (a: number) =>
    a < w ? depth * (1 - a / w) + 1 : 0;
const round =
  (depth: number, w = 6) =>
  (a: number) =>
    a < w ? depth * Math.sqrt(1 - (a / w) ** 2) : 0;
const straps = (p: Pic, c: string, y: number, x = 4) => {
  p.r(x, 0, 2, y, c);
  p.r(22 - x, 0, 2, y, c);
};
const BARE = { sleeve: SKIN, hand: SKIN, legs: SKIN };
const GOLD = '#ffd23f';

export const OUTFITS: ItemArt[] = [
  outfit('ballgown', 'Ballkleid', 'Ball gown', {
    skirt: 16,
    wrap: 8,
    limb: { sleeve: SKIN, hand: '#ffffff', legs: SKIN },
    meta: { tier: 'rare' },
    base: (p) => {
      p.r(0, 0, 24, 15, '#5aa8f0');
      flared(p, 14, 44, 8, '#7ac0ff', { curve: 0.6, folds: 5 });
      // the overskirt in swags
      for (let x = -6; x < 30; x++) {
        const y = 18 + Math.round(3 * Math.abs(Math.sin((x + 6) / 5.8)));
        for (let j = 15; j < y; j++) if (p.get(x, j)) p.p(x, j, '#a8dcff');
      }
      p.r(0, 14, 24, 1, '#ffffff');
    },
    front: (p) => {
      neckline(p, sweetheart(5));
      p.r(11, 8, 2, 6, '#a8dcff');
      sparkle(p, 11, 9);
      sparkle(p, 3, 34);
      sparkle(p, 20, 28);
    },
    back: (p) => {
      neckline(p, strapless(6));
      bow(p, 12, 16, '#ffffff', 6);
    },
  }),
  outfit('littleblack', 'Das kleine Schwarze', 'Little black dress', {
    skirt: 6,
    limb: BARE,
    base: (p) => {
      p.r(0, 0, 24, 34, '#1e1a28');
      p.r(1, 17, 22, 1, '#3e3850');
      p.r(3, 20, 2, 12, '#322c42');
    },
    front: (p) => {
      neckline(p, sweetheart(5));
      straps(p, '#1e1a28', 6);
      for (let x = 7; x < 17; x++) p.p(x, 2 + (x > 8 && x < 15 ? 1 : 0), '#fff6ec');
    },
    back: (p) => {
      neckline(p, vneck(12, 7));
      straps(p, '#1e1a28', 4, 2);
    },
  }),
  outfit('wedding', 'Brautkleid', 'Wedding dress', {
    skirt: 17,
    wrap: 8,
    limb: { sleeve: '#f4f0fa', hand: SKIN, legs: SKIN },
    meta: { tier: 'epic' },
    base: (p) => {
      p.r(0, 0, 24, 16, '#f8f6ff');
      flared(p, 14, 45, 8, '#f8f6ff', { curve: 0.8, folds: 6 });
      for (let y = 26; y < 45; y++)
        for (let x = -8; x < 32; x++)
          if (p.get(x, y) && (x * 3 + y * 7 + 80) % 23 === 0) p.p(x, y, '#d8c8e8');
      for (let x = -8; x < 32; x++) if (p.get(x, 44) && x % 3 === 0) p.p(x, 44, null);
      p.r(0, 14, 24, 2, '#d8cce8');
    },
    front: (p) => {
      for (let y = 3; y < 14; y += 2)
        for (let x = 1; x < 23; x += 3) p.p(x + (y % 4 === 1 ? 1 : 0), y, '#dccfea');
      neckline(p, vneck(7, 7));
      sparkle(p, 12, 15, '#ffe9a0');
    },
    back: (p) => {
      for (let y = 3; y < 14; y += 2) p.r(11, y, 2, 1, '#b8a8d0');
      bow(p, 12, 16, '#ffffff', 7);
    },
  }),
  outfit('sundress', 'Blümchen-Sommerkleid', 'Floral summer dress', {
    skirt: 8,
    wrap: 4,
    limb: BARE,
    base: (p) => {
      p.r(0, 0, 24, 15, '#ffe27a');
      flared(p, 15, 36, 4, '#ffe27a');
      for (const [x, y, c] of [
        [3, 9, '#ff6a8a'],
        [19, 12, '#ffffff'],
        [1, 21, '#ffffff'],
        [10, 24, '#ff6a8a'],
        [20, 22, '#ff6a8a'],
        [4, 31, '#ff6a8a'],
        [16, 31, '#ffffff'],
        [24, 31, '#ffffff'],
      ] as const)
        flower(p, x, y, c, '#e8902a');
      p.r(0, 15, 24, 1, '#e8902a');
    },
    front: (p) => {
      neckline(p, sweetheart(5));
      straps(p, '#ffe27a', 6);
    },
    back: (p) => {
      neckline(p, strapless(6));
      straps(p, '#ffe27a', 6);
    },
  }),
  outfit('polkadot', 'Petticoat mit Punkten', 'Polka dot petticoat', {
    skirt: 7,
    wrap: 6,
    limb: BARE,
    base: (p) => {
      const dots = (x: number, y: number) =>
        (y % 4 === 0 && (x + 80) % 6 === 0) || (y % 4 === 2 && (x + 83) % 6 === 0)
          ? '#ffffff'
          : '#d8203a';
      for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) p.p(x, y, dots(x, y));
      flared(p, 15, 33, 6, dots, { folds: 0, curve: 0.7 });
      for (let x = -6; x < 30; x++) p.r(x, 33, 1, 1 + ((x + 60) % 3 ? 1 : 0), '#ffffff');
      p.r(0, 13, 24, 3, '#1e1a28');
    },
    front: (p) => {
      p.r(10, 13, 4, 3, GOLD);
      neckline(p, sweetheart(5));
      p.line(4, 5, 8, 0, '#d8203a', 2);
      p.line(18, 5, 14, 0, '#d8203a', 2);
    },
    back: (p) => neckline(p, strapless(5)),
  }),
  outfit('flapperdress', 'Charleston-Fransenkleid', 'Fringed flapper dress', {
    skirt: 7,
    wrap: 1,
    limb: BARE,
    base: (p) => {
      p.r(0, 0, 24, 28, '#1f6a5a');
      for (let y = 9; y < 35; y++)
        for (let x = 0; x < 24; x++) {
          const tier = Math.floor((y - 9) / 7);
          const hang = (y - 9) % 7;
          p.p(
            x,
            y,
            hang === 0 ? GOLD : (x + tier) % 2 ? '#2f9a80' : hang > 4 ? '#154a40' : '#1f6a5a',
          );
        }
      for (let x = 0; x < 24; x += 2) p.p(x, 34, null);
    },
    front: (p) => {
      neckline(p, vneck(6, 7));
      for (let i = 0; i < 9; i++) {
        p.p(8 + Math.floor(i / 3), 2 + i, '#fff6ec');
        p.p(15 - Math.floor(i / 3), 2 + i, '#fff6ec');
      }
    },
    back: (p) => neckline(p, vneck(9, 8)),
  }),
  outfit('cheerleader', 'Cheerleader-Uniform', 'Cheerleader uniform', {
    skirt: 4,
    wrap: 3,
    limb: { ...BARE, sleeve: '#ffffff' },
    base: (p) => {
      p.r(0, 0, 24, 18, '#2a4ad0');
      p.r(0, 14, 24, 1, '#ffffff');
      p.r(0, 16, 24, 1, GOLD);
      flared(p, 18, 32, 3, (x) => ((x + 60) % 6 < 3 ? '#2a4ad0' : '#ffffff'), { folds: 0 });
      p.r(-3, 31, 30, 1, GOLD);
    },
    front: (p) => {
      neckline(p, vneck(4, 5));
      // P for partyslop
      p.spr(9, 6, ['yyyyy.', 'yy..yy', 'yy..yy', 'yyyyy.', 'yy....', 'yy....', 'yy....'], {
        y: GOLD,
      });
    },
    back: (p) => p.spr(9, 5, ['yy.yy', '.yyy.', 'yyyyy', '..y..', '..y..'], { y: GOLD }),
  }),
  outfit('tutu', 'Ballerina mit Tutu', 'Ballerina tutu', {
    skirt: 1,
    wrap: 8,
    limb: { sleeve: SKIN, hand: SKIN, legs: '#ffd8e4' },
    base: (p) => {
      p.r(0, 0, 24, 29, '#ff9ac0');
      for (let y = 18; y < 28; y++) {
        const f = Math.round(8 * Math.sin(((y - 17) / 11) * Math.PI * 0.62));
        for (let x = -f; x < 24 + f; x++)
          p.p(
            x,
            y,
            (x * 2 + y * 3 + 90) % 7 === 0 ? '#ffffff' : (x + y + 60) % 3 ? '#ffc4dc' : '#ffaacc',
          );
      }
      p.r(0, 17, 24, 1, '#e06a9a');
    },
    front: (p) => {
      neckline(p, sweetheart(5));
      straps(p, '#ff9ac0', 6, 5);
      p.r(11, 8, 2, 8, '#ffc4dc');
    },
    back: (p) => {
      neckline(p, round(9, 9));
      bow(p, 12, 17, '#ffffff', 4);
    },
  }),
  outfit('sari', 'Sari', 'Sari', {
    skirt: 15,
    wrap: 1,
    limb: { sleeve: SKIN, hand: SKIN, legs: '#c8286a' },
    base: (p) => {
      p.r(0, 0, 24, 9, '#e8902a');
      p.r(0, 9, 24, 5, SKIN);
      flared(p, 14, 43, 1, '#d83a7a', { folds: 5 });
      p.r(-1, 40, 26, 2, GOLD);
      p.r(0, 14, 24, 1, GOLD);
    },
    front: (p) => {
      neckline(p, round(3, 6));
      // the drape over one shoulder
      for (let i = 0; i < 24; i++) {
        const x = 23 - i;
        const y = Math.round(i * 0.78);
        p.r(x, y, 1, 8, '#d83a7a');
        p.p(x, y, GOLD);
        p.p(x, y + 7, GOLD);
      }
    },
    back: (p) => {
      p.r(0, 0, 9, 24, '#d83a7a');
      p.r(8, 0, 1, 24, GOLD);
      p.r(0, 22, 9, 2, GOLD);
    },
  }),
  outfit('mermaidtail', 'Meerjungfrauen-Kostüm', 'Mermaid costume', {
    skirt: 16,
    wrap: 4,
    limb: { sleeve: SKIN, hand: SKIN, legs: '#2a9a90' },
    meta: { tier: 'rare' },
    base: (p) => {
      p.r(0, 0, 24, 16, SKIN);
      for (let y = 14; y < 44; y++) {
        // slim at the knees, then the fin
        const f =
          y > 37 ? Math.round((y - 37) * 0.7) : y > 28 ? -Math.min(3, Math.floor((y - 28) / 2)) : 0;
        for (let x = -f; x < 24 + f; x++) {
          const scale = (x + (Math.floor(y / 3) % 2) * 2 + 60) % 4;
          p.p(
            x,
            y,
            y > 37
              ? (x + 60) % 3
                ? '#5ae0c8'
                : '#2a9a90'
              : y % 3 === 0 && scale < 2
                ? '#8af0d8'
                : scale === 3
                  ? '#249086'
                  : '#34b8a8',
          );
        }
      }
      p.r(10, 41, 4, 3, null);
      p.r(0, 14, 24, 1, GOLD);
    },
    front: (p) => {
      for (const x of [7, 17]) {
        p.ell(x, 7, 4, 3.4, '#a86cf0');
        for (const i of [-2, 0, 2]) p.r(x + i, 5, 1, 4, '#c89aff');
      }
      p.r(10, 7, 4, 1, '#7a4ac0');
      p.r(11, 11, 2, 1, SKIN_SHADE);
    },
    back: (p) => p.r(0, 7, 24, 1, '#7a4ac0'),
  }),
  outfit('witch', 'Hexenkleid', 'Witch dress', {
    skirt: 13,
    wrap: 5,
    limb: { sleeve: '#3a2458', hand: SKIN, legs: '#6a3a9a' },
    base: (p) => {
      p.r(0, 0, 24, 16, '#2a1a42');
      flared(p, 15, 41, 5, '#3a2458', { folds: 5 });
      // a ragged hem
      for (let x = -5; x < 29; x++) for (let y = 38 + ((x * x) % 3); y < 41; y++) p.p(x, y, null);
      p.r(0, 14, 24, 3, '#8a4ad0');
    },
    front: (p) => {
      p.r(10, 13, 4, 5, '#ffb03a');
      p.r(11, 14, 2, 3, '#2a1a42');
      neckline(p, vneck(5, 6));
      for (let y = 7; y < 13; y += 2) p.r(10, y, 4, 1, '#8a4ad0');
      p.spr(16, 24, ['.yy', 'yy.', 'yy.', '.yy'], { y: GOLD });
      p.p(5, 30, GOLD);
      p.p(20, 34, GOLD);
    },
  }),
  outfit('powersuit', 'Chefinnen-Anzug', 'Boss lady suit', {
    limb: { sleeve: '#f04a8a', hand: SKIN, legs: '#f04a8a' },
    base: (p) => {
      p.r(0, 0, 24, 28, '#f04a8a');
      p.r(0, 27, 24, 1, '#b82a62');
    },
    front: (p) => {
      for (let y = 0; y < 14; y++) {
        const half = Math.round(6 - y * 0.42);
        if (half > 0) p.r(12 - half, y, half * 2, 1, y < 4 ? SKIN : '#ffffff');
        p.r(12 - half - 3, y, 3, 1, '#ff7aac');
        p.r(12 + half, y, 3, 1, '#ff7aac');
      }
      p.r(12, 14, 1, 13, '#b82a62');
      p.r(10, 16, 2, 2, GOLD);
      p.r(10, 21, 2, 2, GOLD);
      p.r(3, 19, 5, 1, '#b82a62');
      p.r(16, 19, 5, 1, '#b82a62');
    },
    back: (p) => p.r(12, 16, 1, 12, '#b82a62'),
  }),
  outfit('croptop', '„Girls Night“-Croptop', '“Girls night” crop top', {
    limb: { sleeve: SKIN, hand: SKIN, legs: '#5a8ad8' },
    base: (p) => {
      p.r(0, 0, 24, 14, '#ffffff');
      p.r(0, 13, 24, 1, '#d0d0e0');
      p.r(0, 14, 24, 8, SKIN);
      p.r(0, 22, 24, 6, '#5a8ad8');
      p.r(0, 22, 24, 1, '#3a62a8');
    },
    front: (p) => {
      neckline(p, round(3, 6));
      heart(p, 12, 8, '#ff3a7a');
      p.r(5, 8, 3, 1, '#ff3a7a');
      p.r(16, 8, 3, 1, '#ff3a7a');
      p.p(11, 18, SKIN_SHADE);
      p.r(11, 23, 2, 2, GOLD);
    },
    back: (p) => {
      p.r(3, 24, 6, 4, '#4a76c0');
      p.r(15, 24, 6, 4, '#4a76c0');
    },
  }),
  outfit('dungaree', 'Latzkleid mit Ringelshirt', 'Dungaree dress', {
    skirt: 6,
    wrap: 2,
    limb: { sleeve: '#f4f4fa', hand: SKIN, legs: SKIN },
    base: (p) => {
      for (let y = 0; y < 14; y++) p.r(0, y, 24, 1, y % 4 < 2 ? '#ffffff' : '#e0405a');
      flared(p, 13, 34, 2, '#4a76c0', { folds: 0 });
      p.r(0, 13, 24, 2, '#365a98');
      p.r(-2, 33, 28, 1, '#8ab0e8');
    },
    front: (p) => {
      p.r(5, 6, 14, 8, '#4a76c0');
      p.r(9, 8, 6, 4, '#5a8ad8');
      p.r(4, 0, 3, 7, '#4a76c0');
      p.r(17, 0, 3, 7, '#4a76c0');
      p.r(5, 6, 2, 2, GOLD);
      p.r(17, 6, 2, 2, GOLD);
      p.r(3, 20, 6, 6, '#365a98');
      p.r(15, 20, 6, 6, '#365a98');
      flower(p, 12, 10, '#ffffff');
    },
    back: (p) => {
      for (let i = 0; i < 13; i++) {
        p.r(4 + i, i, 3, 1, '#4a76c0');
        p.r(17 - i, i, 3, 1, '#4a76c0');
      }
    },
  }),
  outfit('flamenco', 'Flamenco-Kleid', 'Flamenco dress', {
    skirt: 15,
    wrap: 6,
    limb: BARE,
    base: (p) => {
      p.r(0, 0, 24, 24, '#c8142e');
      for (let t = 0; t < 4; t++) {
        const f = [0, 2, 4, 6][t];
        for (let x = -f; x < 24 + f; x++) {
          const wave = (x + t * 2 + 60) % 5 < 2 ? 1 : 0;
          p.r(x, 20 + t * 6, 1, 5 + wave, (x + 60) % 5 === 0 ? '#8a0a1e' : '#c8142e');
          p.p(x, 23 + t * 6 + wave, '#1e1420');
        }
      }
    },
    front: (p) => {
      neckline(p, sweetheart(5));
      for (let x = 0; x < 24; x++)
        p.r(x, 5 + ((x + 1) % 4 < 2 ? 0 : 1), 1, 3, x % 4 ? '#e83a50' : '#1e1420');
      flower(p, 4, 14, '#ffffff', '#c8142e');
    },
    back: (p) => neckline(p, vneck(12, 8)),
  }),
  outfit('heroine', 'Superheldin', 'Superheroine', {
    skirt: 4,
    wrap: 3,
    limb: { sleeve: '#2a5ad0', hand: '#e0263a', legs: SKIN },
    base: (p) => {
      p.r(0, 0, 24, 18, '#2a5ad0');
      flared(p, 18, 32, 3, '#e0263a');
      p.r(0, 16, 24, 3, GOLD);
    },
    front: (p) => {
      neckline(p, round(2, 5));
      p.spr(
        6,
        4,
        [
          'yyyyyyyyyyyy',
          'yrrrryyrrrry',
          '.yrrrrrrrry.',
          '..yrrrrrry..',
          '...yrrrry...',
          '....yrry....',
          '.....yy.....',
        ],
        { y: GOLD, r: '#e0263a' },
      );
      p.r(10, 16, 4, 3, '#fff2a8');
    },
  }),
  outfit('knitdress', 'Kuscheliges Strickkleid', 'Cosy knit dress', {
    skirt: 6,
    wrap: 1,
    limb: { sleeve: '#d8a878', hand: SKIN, legs: '#4a3a4a' },
    base: (p) => {
      flared(p, 0, 34, 1, '#d8a878', { folds: 0 });
      for (let y = 5; y < 31; y++)
        for (const x of [4, 11, 18]) {
          p.p(x + [0, 1, 2, 1][y % 4], y, '#f0cca0');
          p.p(x + 2 - [0, 1, 2, 1][y % 4], y, '#b8855a');
        }
      for (let x = -1; x < 25; x += 2) p.r(x, 31, 1, 3, '#b8855a');
      // the big roll neck
      p.r(4, 0, 16, 4, '#e8bc90');
      p.r(4, 3, 16, 1, '#b8855a');
    },
  }),
  outfit('glamsequins', 'Pailletten-Abendkleid', 'Red carpet sequins', {
    skirt: 14,
    wrap: 3,
    n: 4,
    limb: BARE,
    meta: { tier: 'legendary', frameMs: 160 },
    base: (p, f) => {
      const glit = (x: number, y: number) => {
        const v = Math.floor(noise(x, y) * 8);
        if (v === f) return '#fff8d8';
        return v === (f + 2) % 4 ? '#c88a1a' : ramp(['#f0b830', '#e8a828'], noise(y, x));
      };
      for (let y = 0; y < 42; y++) {
        const w = y > 30 ? Math.round((y - 30) * 0.28) : 0;
        for (let x = -w; x < 24 + w; x++) p.p(x, y, glit(x, y));
      }
    },
    front: (p, f) => {
      neckline(p, vneck(9, 6));
      // the slit
      for (let y = 26; y < 42; y++) p.r(17, y, Math.min(4, 1 + Math.floor((y - 26) / 4)), 1, SKIN);
      sparkle(p, [3, 19, 8, 13][f], [12, 18, 24, 34][f]);
    },
    back: (p) => neckline(p, vneck(15, 8)),
  }),
  outfit('goddess', 'Griechische Göttin', 'Greek goddess', {
    skirt: 15,
    wrap: 2,
    limb: BARE,
    base: (p) => {
      flared(p, 0, 43, 2, '#f8f4ec', { folds: 4, curve: 2 });
      p.r(0, 13, 24, 2, GOLD);
      p.r(0, 16, 24, 1, GOLD);
      for (let x = -2; x < 26; x += 4) {
        p.r(x, 40, 2, 1, GOLD);
        p.r(x + 2, 41, 2, 1, GOLD);
      }
    },
    front: (p) => {
      // one bare shoulder
      for (let x = 8; x < 24; x++) p.r(x, 0, 1, Math.round((x - 8) * 0.45), SKIN);
      p.r(4, 0, 4, 3, GOLD);
    },
    back: (p) => {
      for (let x = 0; x < 16; x++) p.r(x, 0, 1, Math.round((15 - x) * 0.45), SKIN);
      p.r(16, 0, 4, 3, GOLD);
    },
  }),
  outfit('iceskater', 'Eiskunstlauf-Kleid', 'Figure skating dress', {
    skirt: 2,
    wrap: 4,
    limb: { sleeve: '#a8d8ff', hand: SKIN, legs: SKIN },
    base: (p) => {
      for (let y = 0; y < 20; y++)
        p.r(0, y, 24, 1, ramp(['#e8f6ff', '#b8e0ff', '#7ab8f8', '#4a86e0'], y / 20));
      for (let y = 18; y < 30; y++) {
        const f = Math.round((y - 18) * 0.36);
        for (let x = -f; x < 24 + f; x++)
          if (y < 27 + ((x + 60) % 5 < 3 ? 3 : 0))
            p.p(x, y, (x + y + 60) % 4 ? '#4a86e0' : '#7ab8f8');
      }
      for (let i = 0; i < 16; i++)
        p.p(Math.floor(noise(i, 3) * 24), 3 + Math.floor(noise(i, 8) * 15), '#ffffff');
    },
    front: (p) => neckline(p, vneck(6, 6)),
    back: (p) => neckline(p, round(12, 7)),
  }),
];

/** A tile for the legs. */
const tile = (rows: string[], pal: Record<string, string>) =>
  frames(1, rows[0].length, rows.length, (p) => p.spr(0, 0, rows, pal))[0];

export const PANTS: ItemArt[] = [
  pants('plaidskirt', 'Karierter Faltenrock', 'Pleated plaid skirt', {
    skirt: 7,
    wrap: 3,
    limb: { legs: SKIN },
    base: (p) => {
      flared(
        p,
        0,
        15,
        3,
        (x, y) => ((x + 60) % 6 === 0 ? '#ffe9a0' : y % 5 === 3 ? '#1e1a28' : '#c8283a'),
        { folds: 3 },
      );
      p.r(0, 0, 24, 2, '#8a1424');
    },
  }),
  pants('tulle', 'Regenbogen-Tüllrock', 'Rainbow tulle skirt', {
    skirt: 6,
    wrap: 7,
    limb: { legs: SKIN },
    base: (p) => {
      const c = ['#ff6a7a', '#ffb03a', '#ffe14a', '#6fdc6a', '#5ab8ff', '#b48cff'];
      for (let y = 0; y < 14; y++) {
        const f = Math.round(7 * Math.sqrt(y / 13));
        for (let x = -f; x < 24 + f; x++) {
          const b = ramp(c, y / 14);
          if (y < 12 || (x + 60) % 3) p.p(x, y, (x * 5 + y * 3 + 90) % 7 === 0 ? tint(b, 0.5) : b);
        }
      }
      p.r(0, 0, 24, 1, '#ffffff');
    },
  }),
  pants('denimmini', 'Jeans-Minirock', 'Denim mini skirt', {
    skirt: 5,
    wrap: 1,
    limb: { legs: SKIN },
    base: (p) => {
      flared(p, 0, 12, 1, '#4a76c0', { folds: 0 });
      p.r(0, 0, 24, 2, '#365a98');
      for (let x = -1; x < 25; x++) p.p(x, 12, x % 3 ? '#c8daf8' : null);
    },
    front: (p) => {
      p.r(12, 2, 1, 10, '#365a98');
      p.r(11, 0, 2, 2, GOLD);
      p.r(2, 3, 5, 1, GOLD);
      p.r(17, 3, 5, 1, GOLD);
    },
    back: (p) => {
      p.r(3, 4, 6, 6, '#5a8ad8');
      p.r(15, 4, 6, 6, '#5a8ad8');
    },
  }),
  pants('pencil', 'Bleistiftrock mit Laufmasche', 'Pencil skirt with laddered tights', {
    skirt: 11,
    limb: { legs: '#4a3a48' },
    pattern: tile(['...s....', '...s....', '........', '...s....', '........', '........'], {
      s: '#c8a8b8',
    }),
    base: (p) => {
      p.r(0, 0, 24, 19, '#3a3a4e');
      p.r(0, 0, 24, 2, '#24242f');
      p.r(3, 3, 1, 14, '#4e4e66');
    },
    back: (p) => {
      p.r(12, 2, 1, 6, '#24242f');
      p.r(11, 14, 2, 5, null);
    },
  }),
  pants('maxiskirt', 'Boho-Maxirock', 'Boho maxi skirt', {
    skirt: 15,
    wrap: 4,
    limb: { legs: SKIN },
    base: (p) => {
      flared(p, 0, 23, 4, (x, y) => (y < 8 ? '#c8542a' : y < 15 ? '#d8782a' : '#a83a3a'), {
        folds: 5,
      });
      for (let x = -4; x < 28; x++)
        for (const y of [8, 15]) if (p.get(x, y)) p.p(x, y, (x + 60) % 2 ? '#ffe9a0' : '#3a8a8a');
      for (let x = 2; x < 24; x += 6) flower(p, x, 12, '#ffe9a0', '#a83a3a');
      p.r(0, 0, 24, 1, '#7a2a1a');
    },
  }),
  pants('leoleggings', 'Leo-Leggings', 'Leopard leggings', {
    limb: { legs: '#e0a850' },
    pattern: tile(
      [
        '.kk...k.',
        'kb.k....',
        'k..k..kk',
        '.kk..k.b',
        '.....kbk',
        'k.....k.',
        '.k.kk...',
        '..k..k..',
      ],
      { k: '#4a2a14', b: '#b87a30' },
    ),
    base: (p) => {
      p.r(0, 2, 24, 6, '#e0a850');
      for (let y = 3; y < 8; y++)
        for (let x = 0; x < 24; x++) if (noise(x, y) < 0.24) p.p(x, y, '#4a2a14');
      p.r(0, 0, 24, 2, '#2a1a14');
    },
  }),
  pants('yoga', 'Yogahose', 'Yoga pants', {
    limb: { legs: '#5a3a7a', stripe: '#ff8ac0' },
    base: (p) => {
      p.r(0, 0, 24, 8, '#5a3a7a');
      p.r(0, 0, 24, 3, '#7a54a0');
      p.r(0, 3, 24, 1, '#ff8ac0');
    },
    front: (p) => p.spr(10, 4, ['w.w.w', '.www.', '..w..'], { w: '#ffc4e0' }),
  }),
  pants('stripedtights', 'Ringelstrümpfe mit Rüschenrock', 'Striped tights and ruffle skirt', {
    skirt: 4,
    wrap: 4,
    limb: { legs: '#ffffff' },
    pattern: tile(['vv', 'vv', 'vv', '..', '..', '..'], { v: '#8a3ad0' }),
    base: (p) => {
      for (let t = 0; t < 3; t++)
        for (let x = -t * 2; x < 24 + t * 2; x++)
          p.r(
            x,
            t * 4,
            1,
            3 + ((x + 60) % 4 < 2 ? 1 : 0),
            (x + 60) % 4 === 0 ? '#181420' : t % 2 ? '#4a3e60' : '#2a2236',
          );
      p.r(0, 0, 24, 1, '#8a3ad0');
    },
  }),
  pants('hula', 'Hula-Bastrock', 'Hula skirt', {
    skirt: 12,
    wrap: 4,
    limb: { legs: SKIN },
    base: (p) => {
      for (let y = 1; y < 20; y++) {
        const f = Math.round(y * 0.2);
        for (let x = -f; x < 24 + f; x++)
          if (y < 16 + Math.floor(noise(x, 1) * 4))
            p.p(x, y, ['#e8c86a', '#c8a03a', '#a8c84a', '#e8c86a'][(x + 60) % 4]);
      }
      p.r(0, 0, 24, 2, '#4a8a2a');
      for (let x = 2; x < 24; x += 5) flower(p, x, 2, x % 2 ? '#ff5a7a' : '#ffffff');
    },
  }),
  pants('disco', 'Disco-Glitzerrock', 'Disco glitter skirt', {
    skirt: 6,
    wrap: 2,
    n: 3,
    meta: { tier: 'rare', frameMs: 180 },
    limb: { legs: SKIN },
    base: (p, f) => {
      const glit = (x: number, y: number) =>
        Math.floor(noise(x >> 1, y >> 1) * 9) === f * 3
          ? '#ffffff'
          : ['#ff6ae0', '#c86aff', '#8a9aff'][((((x >> 1) + (y >> 1) + f) % 3) + 3) % 3];
      flared(p, 0, 14, 2, glit, { folds: 0 });
      p.r(0, 0, 24, 1, '#5a2a8a');
    },
  }),
];
