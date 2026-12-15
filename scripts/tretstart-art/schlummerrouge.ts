// Schlummerrouge – make-up you may fall asleep in; a colour-changing blush oil. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A face, centre (cx, cy), radius r, eyes closed if `asleep`, pink cheeks if `blush`. */
function face(k: Kit, cx: number, cy: number, r: number, asleep: boolean, blush: boolean) {
  k.layer((l) => {
    l.disk(cx, cy, r, 's', 'S');
    l.rect(Math.round(cx - r), Math.round(cy - r), Math.round(r * 2), Math.round(r * 0.7), 'N');
    l.disk(cx - r + 1, cy - 1, 2.5, 'N');
  });
  if (blush) {
    k.disk(cx - r * 0.5, cy + r * 0.35, r * 0.24, 'p');
    k.disk(cx + r * 0.5, cy + r * 0.35, r * 0.24, 'p');
  }
  const ey = Math.round(cy);
  for (const ex of [Math.round(cx - r * 0.45), Math.round(cx + r * 0.3)]) {
    if (asleep) k.rect(ex, ey, 3, 1, 'k');
    else k.rect(ex + 1, ey - 1, 1, 2, 'k');
  }
  k.rect(Math.round(cx - 1), Math.round(cy + r * 0.6), 3, 1, 'R');
}

const sprites: Sprites = {
  /** The blush oil: a small glass bottle with a dropper cap. */
  flakon: (kit) => {
    const k = kit(28, 46);
    k.layer((l) => {
      l.rect(11, 3, 6, 6, 'k');
      l.rect(9, 8, 10, 8, 'y');
      l.rect(16, 8, 3, 8, 'Y');
    });
    k.layer((l) => {
      l.rect(5, 16, 18, 26, 'l');
      l.rect(5, 24, 18, 18, 'p');
      l.rect(19, 24, 4, 18, 'P');
      l.rect(5, 39, 18, 3, 'P');
    });
    k.rect(8, 28, 9, 8, 'w');
    k.paste(10, 30, ['.p.p.', 'ppppp', '.ppp.', '..p..']);
    k.rect(7, 18, 2, 5, 'w');
    return k.g;
  },

  /** Asleep with make-up on: a face on a pillow, a moon. */
  kissen: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => l.disk(46, 9, 5, 'y', 'Y'));
    k.disk(48.5, 7.5, 4, '.');
    k.layer((l) => {
      l.rect(3, 20, 44, 16, 'w');
      l.rect(3, 32, 44, 4, 'm');
      l.rect(1, 22, 3, 12, 'w');
      l.rect(46, 22, 3, 12, 'm');
    });
    face(k, 22, 20, 10, true, true);
    return k.g;
  },

  /** One drop of oil. */
  tropfen: (kit) => {
    const k = kit(22, 30);
    k.layer((l) => {
      l.disk(11, 19, 7, 'p', 'P');
      for (let i = 0; i < 9; i++) {
        const w = Math.max(1, Math.round((14 * (i + 1)) / 10));
        l.rect(Math.round(11 - w / 2), 4 + i, w, 1, 'p');
      }
    });
    k.rect(8, 16, 2, 3, 'w');
    return k.g;
  },

  /** A cheek that turns rosy: an awake face with blush and sparkles. */
  wange: (kit) => {
    const k = kit(40, 38);
    face(k, 18, 20, 13, false, true);
    k.paste(31, 5, ['.^.', '^^^', '.^.']);
    k.paste(34, 14, ['*']);
    k.paste(3, 8, ['*']);
    return k.g;
  },
};

export default sprites;
