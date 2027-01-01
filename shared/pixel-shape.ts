/**
 * Shapes in pixels for CSS `clip-path`: the round buttons and sticks. scripts/button-css.ts writes the
 * fixed ones of the .btn into pixel.css; a game pad draws its own in the browser, because its buttons
 * have all sizes (client/js/common/controller/disc.ts).
 */
export type Point = [number, number];
/** true: the pixel belongs to the shape */
export type Shape = (x: number, y: number) => boolean;

/** A disc, `size` pixels wide. */
export const disc =
  (size: number): Shape =>
  (x, y) => {
    const r = size / 2;
    const dy = Math.abs(y + 0.5 - r);
    const cut = dy < r ? Math.max(0, Math.round(r - Math.sqrt(r * r - dy * dy))) : r;
    return x >= cut && x < size - cut;
  };

/** The shape without its outermost pixels, which are the outline. */
export const inside =
  (s: Shape): Shape =>
  (x, y) =>
    s(x, y) && s(x - 1, y) && s(x + 1, y) && s(x, y - 1) && s(x, y + 1);

/** The corners of a shape whose rows have no gaps, clockwise. */
export function corners(s: Shape, w: number, h: number): Point[] {
  const left: Point[] = [];
  const right: Point[] = [];
  for (let y = 0; y < h; y++) {
    const xs = Array.from({ length: w }, (_, x) => x).filter((x) => s(x, y));
    if (!xs.length) continue;
    left.push([xs[0], y], [xs[0], y + 1]);
    right.push([xs.at(-1)! + 1, y], [xs.at(-1)! + 1, y + 1]);
  }
  const all = [...right, ...left.reverse()];
  return all.filter(([x, y], i) => {
    const [ax, ay] = all.at(i - 1)!;
    const [bx, by] = all[(i + 1) % all.length];
    return !(ax === x && ay === y) && !(ax === x && bx === x) && !(ay === y && by === y);
  });
}

export const percent = (n: number, of: number) => `${Math.round((n / of) * 1e5) / 1e3}%`;

/**
 * A disc of `size` pixels as clip paths in parts of the element: all of it, its outline (one pixel
 * wide) and the face in it.
 */
export function discPaths(size: number): { disc: string; ring: string; face: string } {
  const path = (s: Shape) => {
    const p = corners(s, size, size).map(([x, y]) => `${percent(x, size)} ${percent(y, size)}`);
    return [...p, p[0]];
  };
  const outer = path(disc(size));
  const inner = path(inside(disc(size)));
  return {
    disc: `polygon(${outer.join(', ')})`,
    ring: `polygon(evenodd, ${[...outer, ...inner].join(', ')})`,
    face: `polygon(${inner.join(', ')})`,
  };
}
