/**
 * Many small pictures on a few big ones ("atlas"): a graphics card draws sprites of one texture in
 * one go. Only the places are worked out here; /js/common/atlas.ts makes the PixiJS textures.
 */
export interface Packed {
  page: number;
  x: number;
  y: number;
}
export interface Pages {
  /** where each picture lies, in the order they were given */
  at: Packed[];
  /** how big the pages are */
  pages: { w: number; h: number }[];
}

/**
 * Shelves: the high ones first, side by side, `gap` px apart. A picture bigger than `size` gets a
 * page of its own.
 */
export function packShelves(
  sizes: readonly { w: number; h: number }[],
  size = 2048,
  gap = 1,
): Pages {
  const at: Packed[] = new Array(sizes.length);
  const pages: { w: number; h: number }[] = [];
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h || a - b);
  let page = -1;
  let [x, y, shelf] = [0, 0, 0];
  for (const i of order) {
    const { w, h } = sizes[i];
    if (w > size || h > size) {
      at[i] = { page: pages.push({ w, h }) - 1, x: 0, y: 0 };
      continue;
    }
    if (page >= 0 && x + w > size) {
      y += shelf + gap;
      x = shelf = 0;
    }
    if (page < 0 || y + h > size) {
      page = pages.push({ w: 0, h: 0 }) - 1;
      x = y = shelf = 0;
    }
    at[i] = { page, x, y };
    x += w + gap;
    shelf = Math.max(shelf, h);
    const p = pages[page];
    p.w = Math.max(p.w, x - gap);
    p.h = Math.max(p.h, y + h);
  }
  return { at, pages };
}
