/**
 * A player's equipped items as the painter needs them for one view: the item's anchors (slot
 * defaults merged in) and its picture(s) – the view's own picture (<name>.back/.side/.top.png),
 * else one made from the front picture (fallbackPicture: the mirrored front from behind, a
 * squeezed or cut front from the side, a silhouette from above).
 */
import { SLOTS, type ItemAnchors, type Slot, type View } from '/shared/items.js';
import { withDefaults } from '/shared/itemfiles.js';
import {
  canvas2d,
  itemCatalog,
  itemPicture,
  type CatalogItem,
  type Img,
  type Look,
} from './core.js';

/** An equipped item and its picture (null: arm skins of colours only); animated: all frames. */
export type GearPiece = {
  item: ItemAnchors & Partial<CatalogItem>;
  img: Img | null;
  frames?: Img[];
  /** tiled over arms / trousers */
  pattern?: Img | null;
  /** the picture was made from the front one (no own picture for this view) */
  fallback?: boolean;
};
export type Gear = Partial<Record<Slot, GearPiece>>;

/** The picture of a piece right now (animated items flip through their frames). */
export const frameOf = (g: GearPiece | undefined, now = Date.now()): Img | null => {
  if (!g?.frames?.length) return g?.img ?? null;
  return g.frames[Math.floor(now / (g.item.frameMs || 200)) % g.frames.length];
};

// ----------------------------------------------------------------- fallbacks

/** The most frequent opaque colour of a picture (ignoring the darkest outline-ish pixels). */
function mainColor(img: Img): string {
  const ctx = canvas2d(img.width, img.height);
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  const count = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128 || d[i] + d[i + 1] + d[i + 2] < 90) continue;
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    count.set(key, (count.get(key) || 0) + 1);
  }
  let best = 0x808080;
  let n = -1;
  for (const [k, c] of count)
    if (c > n) {
      n = c;
      best = k;
    }
  return `#${best.toString(16).padStart(6, '0')}`;
}
const darker = (hex: string, f = 0.75) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) =>
    Math.round(v * f)
      .toString(16)
      .padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`;
};
/** columns [x0, x0 + w) of a picture */
function crop(img: Img, x0: number, w: number): HTMLCanvasElement {
  const ctx = canvas2d(w, img.height);
  ctx.drawImage(img, x0, 0, w, img.height, 0, 0, w, img.height);
  return ctx.canvas;
}
/** the picture squeezed to a width (nearest neighbour) */
function squeeze(img: Img, w: number): HTMLCanvasElement {
  const ctx = canvas2d(w, img.height);
  ctx.drawImage(img, 0, 0, w, img.height);
  return ctx.canvas;
}
/** a rounded blob w×h in a colour with a lighter middle */
function blob(w: number, h: number, color: string, inner?: string): HTMLCanvasElement {
  const ctx = canvas2d(w, h);
  const r = Math.min(4, Math.floor(Math.min(w, h) / 3));
  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) {
    const e = y < r ? r - y : y >= h - r ? y - (h - r - 1) : 0;
    const cut = e ? Math.ceil(r - Math.sqrt(r * r - (r - e) * (r - e))) : 0;
    ctx.fillRect(cut, y, w - 2 * cut, 1);
  }
  if (inner) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = inner;
    ctx.fillRect(
      Math.round(w * 0.25),
      Math.round(h * 0.25),
      Math.round(w * 0.5),
      Math.round(h * 0.5),
    );
  }
  return ctx.canvas;
}

/**
 * A picture of an item for a view it has no picture for, made from its front picture. Returns
 * null when the item can't be seen in that view (trousers from above).
 */
export function fallbackPicture(img: Img, slot: Slot, view: 'side' | 'top'): Img | null {
  const w = img.width;
  const h = img.height;
  if (view === 'side')
    switch (slot) {
      case 'hat':
      case 'hair':
        // the head is 36 deep from the side, 40 wide from the front
        return squeeze(img, Math.max(1, Math.round((w * 36) / 40)));
      case 'glasses': {
        // one lens at the front, the temple to the ear
        const lens = Math.max(3, Math.round(w / 3));
        const ctx = canvas2d(lens + 12, h);
        ctx.drawImage(img, w - lens, 0, lens, h, 12, 0, lens, h);
        ctx.fillStyle = darker(mainColor(img), 0.6);
        ctx.fillRect(0, Math.min(h - 1, 1), 13, 1);
        return ctx.canvas;
      }
      case 'outfit':
      case 'pants': {
        const cw = Math.min(w, 14);
        return crop(img, Math.ceil(w / 2) - Math.ceil(cw / 2), cw);
      }
      case 'cape': {
        const cw = Math.min(w, 6);
        return crop(img, 0, cw);
      }
      default:
        return img;
    }
  switch (slot) {
    case 'hat': {
      const c = mainColor(img);
      // the head is 30 wide from above, 40 from the front
      const tw = Math.max(8, Math.round((w * 30) / 40));
      return blob(tw, Math.max(8, Math.round(Math.min(tw, 36) * 0.85)), c, darker(c, 0.85));
    }
    case 'hair': {
      const c = mainColor(img);
      return blob(32, 28, c, darker(c, 0.9));
    }
    case 'glasses': {
      const ctx = canvas2d(Math.min(w, 32), 2);
      ctx.fillStyle = darker(mainColor(img), 0.7);
      ctx.fillRect(0, 0, ctx.canvas.width, 2);
      return ctx.canvas;
    }
    case 'outfit':
      return blob(Math.max(w, 40), 14, mainColor(img));
    case 'cape':
      return blob(
        Math.max(12, Math.round(w * 0.8)),
        Math.max(6, Math.round(h / 3)),
        mainColor(img),
      );
    case 'boots': {
      const c = mainColor(img);
      return blob(8, 10, c, darker(c, 0.85));
    }
    case 'pants':
      return null;
    default:
      return img;
  }
}

// -------------------------------------------------------------------- gear

const fallbackCache = new WeakMap<Img, Map<string, Img | null>>();
function cachedFallback(img: Img, slot: Slot, view: 'side' | 'top'): Img | null {
  let m = fallbackCache.get(img);
  if (!m) fallbackCache.set(img, (m = new Map()));
  const key = `${slot}|${view}`;
  if (!m.has(key)) m.set(key, fallbackPicture(img, slot, view));
  return m.get(key)!;
}

/**
 * The pictures of a player's equipped items for a view: { slot: { item, img } } (from the
 * catalog, loaded once). Items that can't be seen in the view are left out.
 */
export async function gearOf(player: Look | null | undefined, view: View = 'front'): Promise<Gear> {
  const out: Gear = {};
  const equip = player?.equip;
  const slots = SLOTS.filter((s) => equip?.[s]);
  if (!slots.length) return out;
  const items = await itemCatalog();
  const color = player?.color || '#ff4f9a';
  await Promise.all(
    slots.map(async (slot) => {
      const it = items.get(equip![slot]!);
      if (!it || it.slot !== slot) return;
      const own = view === 'front' ? it.url : it[view];
      if (own === false) return;
      // from behind without an own picture: the mirrored front
      const mirror = view === 'back' && !own;
      const src = own || it.url;
      const [frames, pattern] = await Promise.all([
        src ? itemPicture(src, color, { frames: it.frames, bevel: it.bevel, mirror }) : null,
        it.pattern ? itemPicture(it.pattern, color, { bevel: it.patternBevel }) : null,
      ]);
      // arm skins without a picture (only colours / patterns) still count
      if (src && !frames) return;
      let pics: Img[] | null = frames;
      const fallback = !own && (view === 'side' || view === 'top') && !!frames;
      if (fallback) {
        pics = frames!
          .map((f) => cachedFallback(f, slot, view as 'side' | 'top'))
          .filter((x): x is Img => !!x);
        if (!pics.length) return;
      }
      out[slot] = {
        item: { ...withDefaults(slot, it), ...it, attach: withDefaults(slot, it).attach },
        img: pics?.[0] ?? null,
        frames: pics && pics.length > 1 ? pics : undefined,
        pattern: pattern?.[0] ?? null,
        fallback,
      };
    }),
  );
  return out;
}

export const hasGear = (player: Look | null | undefined) => {
  const equip = player?.equip;
  return !!equip && SLOTS.some((s) => equip[s]);
};
/** Does the player wear something animated? */
export const animatedGear = (gear: Gear) => SLOTS.some((s) => !!gear[s]?.frames);
