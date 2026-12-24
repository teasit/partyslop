/**
 * A player's equipped items as the painter needs them for one view: the item's anchors (slot
 * defaults merged in) and its picture(s) – the view's own picture (<name>.back/.side/.top.png),
 * else one made from the front picture (the mirrored front from behind; fallbackPicture: turned to
 * the side, a silhouette from above).
 */
import { SLOTS, type ItemAnchors, type Slot, type View } from '/shared/items.js';
import { withDefaults } from '/shared/itemfiles.js';
import { sideOf, topOf, type Pixels } from '/shared/avatar/views.js';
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

/** Which frame of an animated item shows at a time. */
export const frameIndex = (g: GearPiece, now: number): number =>
  g.frames?.length ? Math.floor(now / (g.item.frameMs || 200)) % g.frames.length : 0;

/** The picture of a piece right now (animated items flip through their frames). */
export const frameOf = (g: GearPiece | undefined, now = Date.now()): Img | null => {
  if (!g?.frames?.length) return g?.img ?? null;
  return g.frames[frameIndex(g, now)];
};

// ----------------------------------------------------------------- fallbacks

function pixelsOf(img: Img): Pixels {
  const ctx = canvas2d(img.width, img.height);
  ctx.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, d: ctx.getImageData(0, 0, img.width, img.height).data };
}
/**
 * A picture of an item for a view it has no picture for, made from its front picture and – if it
 * has one – its back picture (shared/avatar/views.ts). null: not visible in that view.
 */
export function fallbackPicture(
  img: Img,
  slot: Slot,
  view: 'side' | 'top',
  back?: Img | null,
): Img | null {
  const front = pixelsOf(img);
  const made =
    view === 'top' ? topOf(slot, front) : sideOf(slot, front, back ? pixelsOf(back) : undefined);
  if (!made) return null;
  const ctx = canvas2d(made.w, made.h);
  const data = ctx.createImageData(made.w, made.h);
  data.data.set(made.d);
  ctx.putImageData(data, 0, 0);
  return ctx.canvas;
}

// -------------------------------------------------------------------- gear

const fallbackCache = new WeakMap<Img, Map<string, Img | null>>();
function cachedFallback(img: Img, slot: Slot, view: 'side' | 'top', back?: Img | null): Img | null {
  let m = fallbackCache.get(img);
  if (!m) fallbackCache.set(img, (m = new Map()));
  const key = `${slot}|${view}`;
  if (!m.has(key)) m.set(key, fallbackPicture(img, slot, view, back));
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
      // from the side without an own picture: made from the front and the back
      const behind = view === 'side' && !own && it.back;
      const [frames, pattern, backs] = await Promise.all([
        src ? itemPicture(src, color, { frames: it.frames, bevel: it.bevel, mirror }) : null,
        it.pattern ? itemPicture(it.pattern, color, { bevel: it.patternBevel }) : null,
        behind ? itemPicture(behind, color, { frames: it.frames, bevel: it.bevel }) : null,
      ]);
      // arm skins without a picture (only colours / patterns) still count
      if (src && !frames) return;
      let pics: Img[] | null = frames;
      const fallback = !own && (view === 'side' || view === 'top') && !!frames;
      if (fallback) {
        pics = frames!
          .map((f, i) => cachedFallback(f, slot, view as 'side' | 'top', backs?.[i]))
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
