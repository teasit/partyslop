// Klingelauge – a Wi-Fi video doorbell. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';
import { person } from './_parts.ts';

const sprites: Sprites = {
  /** The doorbell: tall dark body, camera eye on top, glowing ring button below. */
  bell: (kit) => {
    const k = kit(30, 48);
    k.layer((l) => {
      l.rect(7, 3, 16, 42, 'D');
      l.rect(19, 3, 4, 42, 'd');
      l.rect(8, 2, 14, 1, 'D');
      l.rect(8, 45, 14, 1, 'd');
    });
    k.layer((l) => {
      l.disk(15, 12, 5, 'd');
      l.disk(15, 12, 3, 'b', 'B');
      l.rect(13, 10, 2, 2, 'w');
    });
    k.layer((l) => {
      l.disk(15, 33, 7, 'c', 'C');
      l.disk(15, 33, 4.5, 'D');
      l.disk(15, 33, 3, 'm', 'M');
    });
    k.paste(10, 20, ['..........', 'mm.mm.mm..', '..........', 'mm.mm.mm..']);
    k.paste(24, 28, ['.^', '^.', '..', '^.', '.^']);
    k.paste(2, 28, ['^.', '.^', '..', '.^', '^.']);
    return k.g;
  },

  /** A closed front door with a parcel on the mat: who was there? */
  door: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(6, 3, 26, 40, 'n');
      l.rect(28, 3, 4, 40, 'N');
      l.rect(9, 7, 8, 13, 'N');
      l.rect(20, 7, 8, 13, 'N');
      l.rect(9, 24, 8, 14, 'N');
      l.rect(20, 24, 8, 14, 'N');
      l.disk(26, 23, 1.6, 'y');
    });
    k.layer((l) => {
      l.rect(24, 32, 14, 11, 'o');
      l.rect(34, 32, 4, 11, 'O');
      l.rect(30, 32, 2, 11, 'y');
    });
    return k.g;
  },

  /** A phone showing a visitor at the door, with a speech bubble. */
  phone: (kit) => {
    const k = kit(36, 44);
    k.layer((l) => {
      l.rect(4, 4, 20, 38, 'D');
      l.rect(6, 8, 16, 28, 'l');
      l.rect(12, 6, 4, 1, 'M');
      l.disk(14, 38.5, 1.4, 'M');
    });
    person(k, 9, 15, 'o', 'O');
    k.rect(6, 33, 16, 3, 'n');
    k.layer((l) => {
      l.rect(22, 2, 12, 8, 'w');
      l.rect(23, 10, 3, 2, 'w');
    });
    k.paste(24, 5, ['m.m.m.m']);
    return k.g;
  },
};

export default sprites;
