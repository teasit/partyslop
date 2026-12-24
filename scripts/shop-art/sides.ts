// What the side pictures of the built-in items need beyond shared/avatar/views.ts: ears and horns
// (one of them, not two halves), peaks, knots, straps, bellies. scripts/item-views.ts calls these
// with the generated picture; they draw on it or return another one.
//
// The avatar looks to the right. x = 0 is the middle of the head (−18 … 18, the face at 18) or of
// the body (−7 … 7). Hats and clothes may be of any width, they are centred; glasses end 2 pixels
// in front of the face, a wider picture goes further back.
import { Pic, noise, tint, type Color } from './kit.ts';

export interface SideSource {
  front: Pic;
  back: Pic;
  /** of an animated item */
  frame: number;
}
type Touch = (p: Pic, src: SideSource) => Pic | void;

/** An empty picture, x = 0 in its middle. */
const blank = (w: number, h: number) => new Pic(w, h).origin(w / 2, 0);

/** Copies columns x0 … x0 + w of a picture into another one, squeezed to `to` columns. */
function copy(
  p: Pic,
  src: Pic,
  [x0, y0, w, h]: [number, number, number, number],
  x: number,
  y: number,
  to = w,
  flip = false,
) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < to; i++) {
      const c = src.get(x0 + Math.floor(((i + 0.5) * w) / to), y0 + j);
      if (c) p.p(x + (flip ? to - 1 - i : i), y + j, c);
    }
}
/** The front picture, only squeezed: things that look the same from everywhere. */
const flat: Touch = (p, { front }) => {
  const o = new Pic(p.w, p.h);
  copy(o, front, [0, 0, front.w, front.h], 0, 0, p.w);
  return o;
};
/** A tapering horn or ear from (x, y) up by h, leaning forward by `lean` at the tip. */
function horn(
  p: Pic,
  x: number,
  y: number,
  h: number,
  w: number,
  lean: number,
  c: string,
  light: string,
) {
  for (let i = 0; i < h; i++) {
    const t = i / (h - 1);
    const half = Math.max(1, (w / 2) * (1 - t * 0.75));
    const cx = x + lean * t * t;
    const x0 = Math.round(cx - half);
    const n = Math.round(half * 2);
    p.r(x0, y - i, n, 1, t < 0.35 ? tint(c, -0.2) : c);
    p.r(x0, y - i, Math.max(1, Math.round(n / 3)), 1, light);
  }
}
/** A dome: the front picture's columns x0 … x1 without what sticks out of it. */
const dome = (p: Pic, front: Pic, x0: number, x1: number, y1: number) => {
  const w = Math.round(((x1 - x0) * 0.9) / 2) * 2;
  copy(p, front, [x0, 0, x1 - x0, y1], -w / 2, 0, w);
};

/** The brim of a cowboy hat dips in front and behind and is rolled up at the near side. */
const cowboy =
  (at: { main: [number, number]; band: string; head: number; hem?: string }): Touch =>
  (p, { front }) => {
    const o = blank(p.w, p.h);
    const main = front.get(...at.main)!;
    const y0 = at.head - 5;
    for (let x = -11; x <= 11; x++) {
      // the crown is higher in front, with a dent along the top
      const top = 1 + Math.round((11 - x) * 0.1) + (Math.abs(x) > 9 ? 2 : Math.abs(x) > 7 ? 1 : 0);
      o.r(x, top, 1, y0 + 4 - top, main);
      if (Math.abs(x) < 6) o.p(x, top + 1, tint(main, -0.35));
    }
    o.r(5, 4, 2, 5, tint(main, 0.2));
    o.r(-11, y0 - 1, 23, 3, at.band);
    const half = p.w / 2 - 1;
    for (let x = -half; x <= half; x++) {
      const t = Math.abs(x) / half;
      const up = Math.round(y0 + 2 + 3.4 * t * t);
      const low = Math.round(at.head + 1 + 2.4 * t * t);
      o.r(x, up, 1, low - up + 1, main);
      o.p(x, up, tint(main, 0.2));
      o.p(x, low, at.hem ? (x & 1 ? at.hem : null) : tint(main, -0.3));
    }
    return o;
  };

/** A strap around the back of the head, as high as it is in the back picture. */
const strapped: Touch = (p, { back }) => {
  const o = new Pic(37, p.h);
  for (let y = 0; y < p.h; y++) {
    const c = back.get(1, y);
    if (c) o.r(1, y, 22, 1, c);
  }
  // without the thin temple of the generated picture
  copy(o, p, [p.w - 14, 0, 14, p.h], 23, 0);
  return o;
};
const noTemple =
  (lens: number): Touch =>
  (p) =>
    p.r(0, 0, p.w - lens, p.h, null);

export const SIDES: Record<string, Touch> = {
  // ---------------------------------------------------------------- hats
  'hat-cowboy': cowboy({ main: [21, 7], band: '#5a3410', head: 14 }),
  'hat-pinkcowgirl': cowboy({ main: [17, 7], band: '#ffffff', head: 13, hem: '#ffffff' }),
  'hat-viking': (p, { front }) => {
    const o = blank(p.w, p.h);
    dome(o, front, 7, 49, 21);
    o.r(-23, 0, 4, 16, null);
    o.r(18, 0, 5, 16, null);
    o.ell(0, 14, 5.5, 4, '#5a5a74');
    horn(o, 0, 14, 15, 10, 9, '#4a3c30', '#4a3c30');
    horn(o, 0, 14, 14, 7, 8, '#e0cc98', '#fff4d8');
    return o;
  },
  'hat-devil': (p, { front }) => {
    const o = blank(p.w, p.h);
    horn(o, 1, 13, 14, 8, 5, front.get(3, 5)!, front.get(1, 2)!);
    return o;
  },
  'hat-catears': (p, { front }) => {
    const o = blank(p.w, p.h);
    const c = front.get(8, 2)!;
    const pink = front.get(9, 5)!;
    // the head band runs down to the ear, the ear opens to the front
    o.r(-1, 8, 3, 6, c);
    for (let y = 0; y < 10; y++) {
      const half = Math.round(y * 0.55);
      o.r(-half, y, half * 2 + 1, 1, c);
      if (y > 3) o.r(1, y, Math.max(1, half - 1), 1, pink);
    }
    return o;
  },
  'hat-bunnyears': (p) => {
    const o = blank(p.w, p.h);
    const [white, pink, band] = ['#f8f2f6', '#ff9ac0', '#d8ccd6'];
    // the far one is bent over to the front
    o.r(3, 7, 5, 9, '#d8ccd6');
    o.ell(8, 6.5, 6, 3.5, '#d8ccd6');
    o.ell(12, 9, 2.5, 3, '#d8ccd6');
    o.ell(-1, 8, 4, 8.5, white);
    o.ell(1, 9, 1.6, 6.5, pink);
    o.r(-2, 15, 4, 6, band);
    return o;
  },
  'hat-bigbow': (p, { front }) => {
    const o = blank(p.w, p.h);
    const main = front.get(8, 6)!;
    // one looks into the near loop
    o.ell(0, 9.5, 8, 7, front.get(3, 6)!);
    o.ell(0.5, 9.8, 6, 5.2, main);
    o.ell(1, 10.2, 3.4, 3.2, tint(main, -0.4));
    o.r(-2, 15, 5, 3, tint(main, -0.3));
    return o;
  },
  'hat-beerhelmet': (p, { front }) => {
    const o = blank(p.w, p.h);
    dome(o, front, 8, 46, 24);
    copy(o, front, [0, 8, 8, 13], -4, 8);
    // the straw: down the cheek to the mouth
    const path = [
      [0, 21],
      [1, 31],
      [5, 38],
      [11, 42],
      [18, 43],
    ];
    let n = 0;
    for (let i = 1; i < path.length; i++) {
      const [[ax, ay], [bx, by]] = [path[i - 1], path[i]];
      const len = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let j = 0; j < len; j++, n++)
        o.p(
          ax + ((bx - ax) * j) / len,
          ay + ((by - ay) * j) / len,
          n % 6 < 3 ? '#ffffff' : '#ff4a5a',
        );
    }
    return o;
  },
  'hat-fastfood': (p, { front }) => {
    const o = blank(56, p.h);
    const red = front.get(30, 5)!;
    const dark = front.get(8, 13)!;
    for (let y = 1; y < 15; y++) {
      const half = Math.round(20 * Math.sqrt(1 - ((14.5 - y) / 14.5) ** 2));
      for (let x = -half; x < half; x++)
        o.p(x, y, y > 11 ? dark : x > -10 && x < 6 && y < 8 && x + y > 0 ? '#ff5a50' : red);
      // the badge on the forehead
      if (y > 4 && y < 11) o.r(half - 3, y, 3, 1, '#ffc42a');
    }
    o.r(14, 12, 13, 2, red);
    o.r(14, 14, 14, 1, '#ffc42a');
    o.r(15, 15, 12, 1, dark);
    return o;
  },
  'hat-snapback': (p) => {
    const o = blank(60, p.h);
    copy(o, p, [0, 0, p.w, 14], -p.w / 2, 0);
    o.r(-17, 14, 35, 2, '#22202e');
    // worn backwards: the peak points to the back
    o.r(-30, 13, 16, 2, '#7aff3a');
    o.r(-30, 15, 15, 1, '#4ac81a');
    return o;
  },
  'hat-santa': (p, { front }) => {
    const o = new Pic(p.w, p.h);
    copy(o, front, [0, 0, front.w, front.h], 0, 0, p.w, true);
    return o;
  },
  'hat-tiara': (p, { front }) => {
    // over the forehead, open behind
    const o = blank(p.w, p.h);
    copy(o, front, [2, 0, 17, front.h], 1, 0, 16);
    return o;
  },
  'hat-flapper': (p, { front }) => {
    const o = blank(p.w, p.h);
    copy(o, front, [32, 0, 9, 19], -9, 0);
    copy(o, front, [2, 18, 20, 8], 0, 18, 18);
    copy(o, front, [2, 18, 20, 8], -18, 18, 18, true);
    // the band is level, only its ends run down to the ear
    o.r(-18, 21, 36, 5, null);
    o.r(-18, 19, 36, 3, '#1e1a28');
    for (let x = -16; x < 18; x += 3) o.p(x, 20, '#ffd23f');
    return o;
  },
  'hat-hennin': () => {
    // the cone leans back, the veil hangs from its tip
    const o = blank(56, 42);
    for (let i = 0; i <= 44; i++) {
      const t = i / 44;
      const half = 13 * (1 - t) + 1;
      const c = t < 0.09 ? '#ffd23f' : Math.floor(t * 9) % 2 ? '#e88ad8' : '#b45ad8';
      // slices across the axis from (0, 19) to (−19, 3)
      for (let s = -half; s <= half; s += 0.4) o.p(-19 * t + s * 0.64, 19 - 16 * t - s * 0.6, c);
    }
    for (let y = 4; y < 42; y++) {
      const x = -20 - Math.round(3 * Math.sin(y / 9));
      o.r(x - 2, y, 2 + Math.floor(y / 12), 1, y % 5 ? '#fff6ff' : '#e8d0f0');
    }
    return o;
  },
  'hat-rosie': (p, { front }) => {
    const o = blank(p.w, p.h);
    copy(o, p, [0, 9, p.w, p.h - 9], -p.w / 2, 9);
    // the knot over the forehead
    copy(o, front, [11, 1, 22, 9], 3, 2, 14);
    return o;
  },
  'hat-unicorn': (p, { front }) => {
    // on the forehead, pointing ahead
    const o = blank(44, p.h);
    for (let y = 0; y < front.h; y++)
      copy(o, front, [0, y, front.w, 1], 3 + Math.round((front.h - y) * 0.3), y, 14);
    return o;
  },
  'hat-halo': flat,
  'hat-siren': flat,
  'hat-disco': flat,
  'hat-cake': flat,
  'hat-crown': flat,
  'hat-flowercrown': flat,
  'hat-butterflies': flat,
  'hat-pearlband': flat,
  'hat-fascinator': flat,

  // ---------------------------------------------------------------- hair
  'hair-mohawk': (p, { front }) => {
    const o = blank(52, p.h);
    const tone = (a: number, b: number): Color =>
      a % 4 === 0 ? '#8a1060' : (a + Math.floor(b / 3)) % 4 === 1 ? '#ff5ac0' : '#c8288a';
    // around the back of the head
    for (let y = 9; y < 19; y++)
      for (let x = -24; x < -13; x++)
        if (Math.hypot(x + 14, y - 19) < 10 + ((x + y + 40) % 5 > 2 ? 1 : 0))
          o.p(x, y, tone(x - y + 60, y));
    // from the forehead over the top …
    for (let x = -17; x < 15; x++) {
      const spike = [0, 2, 5, 3, 1][(x + 20) % 5];
      const top = 7 - spike + (x > 11 ? x - 11 : 0);
      const skin = 17 + Math.max(0, Math.abs(x) - 14);
      o.r(x, top, 1, skin - top, tone(x + 20, 0));
      for (let y = top; y < skin; y++) o.p(x, y, y < top + 2 ? '#ff5ac0' : tone(x + 20, y));
    }
    // … down to the neck
    for (let y = 17; y < 36; y++) {
      const out = 5 - Math.round((y - 17) / 6) + (y % 4 === 0 ? 2 : 0);
      for (let i = 0; i < out + 1; i++) o.p(-18 - i, y, tone(y, i));
    }
    const stubble = front.get(7, 17) ?? '#4a4a5a';
    for (let y = 19; y < 27; y++)
      for (let x = -15; x < 8; x++) if (noise(x, y) > 0.86) o.p(x, y, stubble);
    return o;
  },

  'hair-combover': (p, { front }) => {
    const o = blank(p.w, p.h);
    copy(o, p, [0, 18, p.w, p.h - 18], -p.w / 2, 18);
    // the few long strands from above the near ear over the bald head
    const dark = front.get(5, 14)!;
    for (let y = 1; y < 19; y++) {
      const half = 9 - Math.round(y / 3);
      for (let x = -half; x < half; x += 3) o.p(x - 2, y, dark);
    }
    return o;
  },
  'hair-pigtails': (p, { front }) => {
    p.origin(p.w / 2, 0);
    p.r(-27, 0, 8, p.h, null);
    // one bow, one pigtail
    p.r(-8, 17, 17, 7, front.get(25, 5)!);
    copy(p, front, [0, 17, 12, 7], -6, 17);
  },

  // ------------------------------------------------------------- glasses
  'pants-flamingo': (p) => {
    // the neck rises in front, the head looks ahead
    const x = p.w - 7;
    p.r(x, 4, 4, 14, '#ff7ab8');
    p.r(x, 4, 1, 14, '#ffb0d4');
    p.ell(x + 1, 4, 4, 3.6, '#ff7ab8');
    p.r(x + 2, 3, 2, 2, '#1e1a28');
    p.r(x + 5, 4, 2, 2, '#fff0f4');
    p.r(x + 5, 6, 2, 2, '#1e1a28');
  },
  'glasses-hearteyes': noTemple(9),
  'glasses-cryptoeyes': noTemple(9),
  'glasses-beergoggles': noTemple(9),
  'glasses-monocle': (p, { front }) => {
    const gold = front.get(18, 3) ?? '#ffd23f';
    p.r(0, 0, p.w, p.h, null);
    // at the far eye: only its rim is in sight, the chain goes around the cheek
    p.r(19, 2, 2, 8, gold);
    p.r(20, 1, 2, 10, tint(gold, 0.35));
    p.r(21, 3, 1, 6, '#dff4ff');
  },
  'glasses-laser': (p, { frame }) => {
    // out of the eye, straight ahead (`viewOffset` in the JSON: 14 wider to the front)
    const o = new Pic(p.w + 14, p.h);
    o.r(16, 3, 21, 3, '#ff2a2a');
    for (let x = 16; x < o.w; x++) if ((x + frame * 3) % 9 < 7) o.p(x, 4, '#fff0e8');
    o.ell(15, 4.5, 3.4, 3.4, '#ff2a2a');
    o.ell(15, 4.5, 1.6, 1.6, '#fff0e8');
    return o;
  },
  'glasses-robot': (p, { front, back }) => {
    const o = new Pic(37, p.h);
    for (let y = 0; y < p.h; y++) {
      const c = back.get(1, y);
      if (c) o.r(1, y, 16, 1, c);
    }
    const [gold, dark] = ['#d8a42e', '#a87818'];
    // the sheet metal box around the face
    o.r(15, 1, 14, 34, dark);
    o.r(16, 2, 12, 32, tint(gold, -0.12));
    o.r(16, 2, 12, 1, '#ffe08a');
    for (const y of [5, 31]) for (const x of [18, 25]) o.p(x, y, '#6a4a10');
    copy(o, front, [0, 0, 20, front.h], 28, 0, 9);
    return o;
  },
  'glasses-nightvision': strapped,
  'glasses-sleepmask': strapped,
  'glasses-groucho': (p) => {
    p.r(0, 0, 11, p.h, null);
    p.r(0, 6, 11, 1, '#2a2a2a');
    p.p(0, 7, '#2a2a2a');
  },
  'glasses-mustache': noTemple(11),
  'glasses-googly': noTemple(12),
  'glasses-censor': (p) => p.r(6, 0, p.w - 6, p.h, '#05050a'),

  // ------------------------------------------------------------- clothes
  'outfit-beerbelly': (p, { front }) => {
    const o = blank(26, p.h);
    copy(o, p, [0, 0, p.w, p.h], -7, 0);
    const [shirt, skin] = [front.get(3, 6)!, front.get(3, 24)!];
    // the shirt gives up halfway down the belly
    for (let y = 8; y < 28; y++) {
      const out = Math.round(6 * Math.sin(((y - 7) / 22) * Math.PI) ** 0.8);
      o.r(3, y, 4 + out, 1, y < 18 ? shirt : skin);
      if (y === 18) o.r(3, y, 4 + out, 1, tint(shirt, -0.35));
      if (y > 25) o.r(4, y, 3 + out, 1, tint(skin, -0.14));
    }
    o.p(11, 21, tint(skin, -0.4));
    o.p(12, 21, tint(skin, -0.4));
    return o;
  },
  'outfit-astronaut': (p) => {
    const o = blank(28, p.h);
    copy(o, p, [0, 0, p.w, p.h], -7, 0);
    o.r(-7, 4, 5, 18, '#f0f0f8');
    // the life support backpack
    o.r(-13, 3, 6, 20, '#c4c4d4');
    o.r(-12, 4, 5, 18, '#e4e4f0');
    for (let y = 7; y < 19; y += 3) o.r(-12, y, 4, 1, '#3a3a50');
    o.r(-10, 1, 2, 2, '#ff4a5a');
    return o;
  },
  'outfit-tie': (p) => {
    const o = blank(18, p.h);
    copy(o, p, [0, 0, p.w, p.h], -7, 0);
    o.r(6, 0, 1, 2, '#ffffff');
    for (let y = 1; y < 21; y++) o.r(7, y, y > 9 ? 2 : 1, 1, y % 4 === 3 ? '#ffd23f' : '#d8202e');
    return o;
  },

  // --------------------------------------------------------------- capes
  'cape-bat': (_p, { back }) => {
    // the near wing, folded back
    const o = new Pic(18, back.h);
    copy(o, back, [34, 0, 28, back.h], 0, 0, 18, true);
    return o;
  },
};
