// Drawing parts several Tretstart sprites share. Palette: scripts/game-icons.ts.
import type { Kit } from '../tretstart-art.ts';

/** A pizza seen from above: crust, sauce, cheese, salami. */
export function pizza(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'n', 'N');
    l.disk(cx, cy, r - 2, 'r');
    l.disk(cx, cy, r - 3, 'y', 'Y');
    for (const [dx, dy] of [
      [-0.4, -0.3],
      [0.35, -0.35],
      [0, 0.35],
      [-0.45, 0.3],
      [0.45, 0.25],
    ])
      l.disk(cx + dx * r, cy + dy * r, Math.max(1.2, r / 6), 'R');
  });
}

/** A little person, top left at (x, y), 10 × 18: head, shirt `shirt`, legs. */
export function person(k: Kit, x: number, y: number, shirt: string, shade: string) {
  k.layer((l) => {
    l.disk(x + 5, y + 3.5, 3.5, 's', 'S');
    l.rect(x + 3, y, 5, 2, 'N');
    l.rect(x + 1, y + 7, 8, 7, shirt);
    l.rect(x + 7, y + 7, 2, 7, shade);
    l.rect(x + 2, y + 14, 2, 4, 'd');
    l.rect(x + 6, y + 14, 2, 4, 'd');
  });
}

/** A coin, centre (cx, cy). */
export function coin(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'y', 'Y');
    l.rect(Math.floor(cx) - 0, Math.floor(cy - r / 2), 1, Math.ceil(r), 'Y');
  });
}

/** Rising bars on a base line, `heights` from left to right. */
export function bars(k: Kit, x: number, base: number, heights: number[], w = 5) {
  heights.forEach((h, i) =>
    k.layer((l) => {
      l.rect(x + i * (w + 2), base - h, w, h, i === heights.length - 1 ? 'g' : 'c');
      l.rect(x + i * (w + 2) + w - 1, base - h, 1, h, i === heights.length - 1 ? 'G' : 'C');
    }),
  );
}
