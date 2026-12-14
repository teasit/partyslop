// Schnappklipp – a clip that holds a camera on a backpack strap. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Compact camera seen from the front, top left at (x, y), 22 × 15. */
function camera(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 3, y, 7, 3, 'D');
    l.rect(x, y + 2, 22, 13, 'D');
    l.rect(x, y + 13, 22, 2, 'd');
    l.rect(x + 16, y + 4, 3, 2, 'c');
  });
  k.layer((l) => {
    l.disk(x + 11, y + 9, 5, 'm', 'M');
    l.disk(x + 11, y + 9, 3, 'b', 'B');
    l.put(x + 10, y + 7, 'w');
  });
}

/** Strap piece with the clip: grey plate, two screws, orange release. */
function clip(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 12, 18, 'm');
    l.rect(x + 9, y, 3, 18, 'M');
    l.rect(x + 2, y + 6, 8, 6, 'M');
    l.put(x + 2, y + 2, 'd');
    l.put(x + 8, y + 2, 'd');
    l.put(x + 2, y + 15, 'd');
    l.put(x + 8, y + 15, 'd');
    l.rect(x + 11, y + 7, 3, 4, 'o');
    l.rect(x + 13, y + 7, 1, 4, 'O');
  });
}

/** Small camera for the hiker, top left at (x, y), 12 × 9. */
function smallCamera(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 1, 12, 8, 'D');
    l.rect(x + 2, y, 3, 1, 'D');
    l.disk(x + 6, y + 5, 2.6, 'm');
    l.disk(x + 6, y + 5, 1.5, 'b');
    l.put(x + 9, y + 2, 'c');
  });
}

const sprites: Sprites = {
  /** The product: strap with the clip, camera snapped in below. */
  clip: (kit) => {
    const k = kit(34, 52);
    k.layer((l) => {
      l.rect(11, 0, 12, 52, 'g');
      l.rect(19, 0, 4, 52, 'G');
      for (let y = 2; y < 52; y += 4) l.put(13, y, 'G');
    });
    clip(k, 11, 12);
    k.layer((l) => l.rect(14, 29, 6, 3, 'M'));
    camera(k, 6, 31);
    return k.g;
  },

  /** The problem: a camera swinging on a neck strap, motion marks. */
  neck: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      l.disk(22, 8, 6, 's', 'S');
      l.rect(17, 2, 10, 3, 'N');
      l.rect(12, 15, 20, 31, 'r');
      l.rect(28, 15, 4, 31, 'R');
    });
    k.layer((l) => {
      for (let j = 0; j < 14; j++) {
        l.put(16 + Math.round(j * 0.15), 15 + j, 'D');
        l.put(28 - Math.round(j * 0.15), 15 + j, 'D');
      }
    });
    camera(k, 11, 29);
    k.paste(4, 28, ['.c', 'c.', 'c.', '.c']);
    k.paste(37, 28, ['c.', '.c', '.c', 'c.']);
    return k.g;
  },

  /** A hiker with backpack, camera clipped at the chest, mountains behind. */
  hiker: (kit) => {
    const k = kit(60, 50);
    k.layer((l) => {
      for (let j = 0; j < 22; j++) l.rect(44 - j, 25 + j, 1 + 2 * j, 1, j < 5 ? 'w' : 'm');
      for (let j = 5; j < 22; j++) l.rect(45, 25 + j, j, 1, 'M');
    });
    k.layer((l) => {
      l.rect(31, 18, 8, 18, 'n');
      l.rect(36, 18, 3, 18, 'N');
    });
    k.layer((l) => {
      l.disk(28, 12, 5, 's', 'S');
      l.rect(24, 6, 9, 3, 'N');
      l.rect(22, 18, 12, 18, 'b');
      l.rect(30, 18, 4, 18, 'B');
      l.rect(23, 36, 4, 11, 'd');
      l.rect(29, 36, 4, 11, 'd');
      l.rect(25, 18, 3, 18, 'g');
    });
    smallCamera(k, 21, 24);
    k.paste(6, 4, ['.^.', '^*^', '.^.']);
    return k.g;
  },
};

export default sprites;
