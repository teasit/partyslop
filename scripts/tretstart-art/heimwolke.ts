// Heimwolke – a small adapter that turns a USB drive at the router into a private cloud. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The adapter: white box with a cloud badge and a cable, top left at (x, y), 22 × 22. */
function adapter(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 22, 22, 'w');
    l.rect(x + 18, y, 4, 22, 'm');
    l.rect(x, y + 19, 22, 3, 'M');
  });
  k.layer((l) => {
    l.disk(x + 8, y + 10, 3.5, 'b');
    l.disk(x + 12, y + 8, 4.5, 'b');
    l.disk(x + 15, y + 11, 3, 'b');
    l.rect(x + 6, y + 11, 11, 3, 'b');
    l.rect(x + 8, y + 13, 8, 1, 'B');
  });
}

/** A USB hard drive, top left at (x, y), 18 × 24. */
function drive(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 18, 24, 'D');
    l.rect(x + 14, y, 4, 24, 'd');
    l.rect(x + 3, y + 18, 3, 2, 'g');
    l.rect(x + 3, y + 3, 10, 1, 'M');
  });
}

const sprites: Sprites = {
  /** The product: router with the adapter and a hard drive plugged in. */
  plug: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(4, 22, 22, 12, 'm');
      l.rect(4, 31, 22, 3, 'M');
      l.rect(7, 10, 2, 12, 'd');
      l.rect(21, 10, 2, 12, 'd');
      l.put(8, 26, 'g');
      l.put(11, 26, 'g');
      l.put(14, 26, 'y');
    });
    k.layer((l) => l.rect(26, 27, 6, 2, 'D'));
    drive(k, 35, 1);
    adapter(k, 29, 15);
    return k.g;
  },

  drive: (kit) => {
    const k = kit(24, 30);
    drive(k, 3, 3);
    return k.g;
  },

  /** The problem: phone, laptop and a cloud with a price tag, files scattered between them. */
  mess: (kit) => {
    const k = kit(64, 44);
    k.layer((l) => {
      l.rect(4, 18, 26, 16, 'D');
      l.rect(6, 20, 22, 12, 'b');
      l.rect(1, 34, 32, 4, 'm');
    });
    k.layer((l) => {
      l.rect(48, 20, 12, 20, 'D');
      l.rect(50, 23, 8, 13, 'c');
    });
    k.layer((l) => {
      l.disk(30, 10, 6, 'w', 'm');
      l.disk(37, 8, 7, 'w', 'm');
      l.disk(43, 11, 5, 'w', 'm');
      l.rect(26, 11, 20, 5, 'w');
      l.rect(26, 15, 20, 1, 'm');
    });
    k.layer((l) => {
      l.rect(42, 0, 12, 7, 'y');
      l.rect(42, 5, 12, 2, 'Y');
    });
    k.paste(44, 1, ['.w.w..w', 'www.ww.', '.w...ww', 'ww.ww..']);
    for (const [x, y] of [
      [36, 26],
      [40, 34],
      [12, 4],
    ])
      k.layer((l) => {
        l.rect(x, y, 6, 7, 'w');
        l.rect(x + 4, y, 2, 2, 'm');
      });
    return k.g;
  },

  /** All devices around the adapter: phone, laptop and TV. */
  devices: (kit) => {
    const k = kit(64, 44);
    adapter(k, 21, 3);
    k.layer((l) => {
      l.rect(2, 26, 11, 16, 'D');
      l.rect(4, 28, 7, 11, 'c');
    });
    k.layer((l) => {
      l.rect(19, 30, 22, 10, 'D');
      l.rect(21, 32, 18, 6, 'b');
      l.rect(16, 40, 28, 3, 'm');
    });
    k.layer((l) => {
      l.rect(48, 26, 14, 12, 'D');
      l.rect(50, 28, 10, 8, 'g');
      l.rect(53, 38, 4, 3, 'd');
    });
    for (const [x0, y0, x1, y1] of [
      [22, 22, 9, 26],
      [32, 25, 32, 29],
      [42, 22, 54, 26],
    ])
      for (let t = 0; t <= 1; t += 0.12) k.put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 'y');
    return k.g;
  },

  /** The reveal: the adapter with a crossed-out cloud and the light gone dark. */
  offline: (kit) => {
    const k = kit(52, 42);
    k.layer((l) => {
      l.disk(18, 14, 7, 'm', 'M');
      l.disk(27, 11, 9, 'm', 'M');
      l.disk(35, 15, 6, 'm', 'M');
      l.rect(13, 15, 25, 6, 'm');
      l.rect(13, 19, 25, 2, 'M');
    });
    k.layer((l) => {
      for (let i = 0; i < 28; i++) l.rect(11 + i, 1 + i * 0.75, 3, 2, 'r');
    });
    k.layer((l) => {
      l.rect(15, 26, 22, 13, 'M');
      l.rect(33, 26, 4, 13, 'd');
      l.put(19, 32, 'D');
      l.put(22, 32, 'D');
    });
    return k.g;
  },
};

export default sprites;
