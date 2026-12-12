/**
 * Items as files – what a human can edit without touching code (docs/shares/shop-items.md):
 *
 *   content/shop/hut/Goldene Krone.png        the picture (transparent background)
 *   content/shop/hut/Goldene Krone.back.png   optional: seen from behind
 *   content/shop/hut/Goldene Krone.json       optional: name, price, reward, placement
 *
 * The JSON (every key optional; unknown keys and bad values are skipped with a warning):
 *
 *   {
 *     "name": { "de": "Goldene Krone", "en": "Golden crown" },   or just "Goldene Krone"
 *     "price": 50,                    gold (0 = free for everybody)
 *     "tier": "epic",                 rare | epic | legendary – border colour and price
 *     "unlock": "quiz:streak",        not for sale: the reward for this achievement
 *     "nsfw": true,                   18+ (like the ab18/ folder)
 *     "sink": 6,                      hat, hair: rows that overlap the head (negative: floats)
 *     "y": 12,                        glasses, cape, pants: top row relative to head / torso
 *     "dx": 1,                        boots: moves the left boot (the toe sticks out)
 *     "arms": "#223344", "legs": "#334455",   outfit: colour of sleeves / trousers
 *     "noArms": true, "wrap": 2       outfit: draws the arms itself, 2 pixels wider each side
 *   }
 *
 * No DOM in here: the server reads the files, the export script (scripts/export-items.ts) writes
 * built-in items as such files – templates to start from.
 */
import {
  TIERS,
  TIER_PRICE,
  ITEM_PRICE,
  type ItemAnchors,
  type PixelArt,
  type Slot,
  type Tier,
} from './items.ts';

/** What a custom item's JSON may set. */
export interface ItemFileMeta {
  name?: string;
  price?: number;
  tier?: Tier;
  unlock?: { achievement: string } | null;
  nsfw?: boolean;
  anchors: ItemAnchors;
}

/** Which placement keys make sense for which slot. */
export const ANCHOR_KEYS: Record<Slot, (keyof ItemAnchors)[]> = {
  hat: ['sink'],
  hair: ['sink'],
  glasses: ['y'],
  outfit: ['arms', 'legs', 'noArms', 'wrap'],
  pants: ['y'],
  arms: [],
  cape: ['y'],
  boots: ['dx'],
};

const COLOR = /^#[0-9a-f]{6}$/i;
const ACHIEVEMENT = /^[\w-]+:[\w-]+$/;

/**
 * The settings of a custom item from its JSON (already parsed). `lang`: the server's language,
 * for `name: { de, en, … }`. Returns the valid settings and what was skipped.
 */
export function itemFileMeta(
  raw: unknown,
  slot: Slot,
  lang: string,
): { meta: ItemFileMeta; problems: string[] } {
  const problems: string[] = [];
  const meta: ItemFileMeta = { anchors: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { meta, problems: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  const int = (k: string, min: number, max: number) => {
    const v = o[k];
    if (Number.isInteger(v) && (v as number) >= min && (v as number) <= max) return v as number;
    problems.push(`${k}: a whole number from ${min} to ${max}`);
    return undefined;
  };
  for (const k of Object.keys(o)) {
    switch (k) {
      case 'name': {
        const v = o.name;
        const byLang =
          v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
        const name = byLang ? (byLang[lang] ?? byLang.en ?? Object.values(byLang)[0]) : v;
        if (typeof name === 'string' && name.trim()) meta.name = name.trim().slice(0, 60);
        else problems.push('name: a text, or { "de": "…", "en": "…" }');
        break;
      }
      case 'price': {
        const v = int('price', 0, 100_000);
        if (v !== undefined) meta.price = v;
        break;
      }
      case 'tier':
        if (TIERS.includes(o.tier as Tier)) meta.tier = o.tier as Tier;
        else problems.push(`tier: one of ${TIERS.join(', ')}`);
        break;
      case 'unlock':
        if (o.unlock === null) meta.unlock = null;
        else if (typeof o.unlock === 'string' && ACHIEVEMENT.test(o.unlock))
          meta.unlock = { achievement: o.unlock };
        else problems.push('unlock: "<game>:<achievement>", e.g. "quiz:streak"');
        break;
      case 'nsfw':
        if (typeof o.nsfw === 'boolean') meta.nsfw = o.nsfw;
        else problems.push('nsfw: true or false');
        break;
      case 'sink':
      case 'y':
      case 'dx':
      case 'wrap':
      case 'arms':
      case 'legs':
      case 'noArms': {
        if (!ANCHOR_KEYS[slot].includes(k)) {
          problems.push(`${k}: not used for ${slot} items`);
          break;
        }
        if (k === 'arms' || k === 'legs') {
          if (typeof o[k] === 'string' && COLOR.test(o[k] as string)) meta.anchors[k] = o[k];
          else problems.push(`${k}: a colour like "#223344"`);
        } else if (k === 'noArms') {
          if (typeof o.noArms === 'boolean') meta.anchors.noArms = o.noArms;
          else problems.push('noArms: true or false');
        } else {
          const v = int(k, k === 'wrap' ? 0 : -40, k === 'wrap' ? 8 : 40);
          if (v !== undefined) meta.anchors[k] = v;
        }
        break;
      }
      default:
        problems.push(`${k}: unknown`);
    }
  }
  return { meta, problems };
}

/** Price and lock of an item, by the same rules as the built-in ones (shared/items.ts). */
export function itemPrice(meta: Pick<ItemFileMeta, 'price' | 'tier' | 'unlock'>): number {
  if (meta.unlock) return 0;
  return meta.price ?? (meta.tier ? TIER_PRICE[meta.tier] : ITEM_PRICE);
}

// ------------------------------------------------------------------ pixel art → RGBA

type Rgb = [number, number, number];

function rgbOf(c: string): Rgb | null {
  let m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) return [...m[1]].map((x) => parseInt(x + x, 16)) as Rgb;
  m = c.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as Rgb;
  m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

/** Lighter (f > 0) or darker (f < 0), like shade() in client/js/common/pixel.ts. */
const shade = ([r, g, b]: Rgb, f: number): Rgb =>
  [r, g, b].map((c) => Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f))) as Rgb;

/**
 * Pixel art as RGBA pixels, as the client paints it (client/js/common/pixel.ts artCanvas): 'C',
 * 'D', 'E' in the given player colour, light top and dark bottom edges unless `flat`.
 */
export function artRgba(
  art: PixelArt,
  color = '#ff4f9a',
  frame = 0,
): { width: number; height: number; data: Uint8ClampedArray } {
  const rows = (frame && art.frames?.[frame - 1]) || art.rows || [];
  const width = Math.max(1, ...rows.map((r) => r.length));
  const height = Math.max(1, rows.length);
  const data = new Uint8ClampedArray(width * height * 4);
  const player = rgbOf(color) || [255, 79, 154];
  const own: Record<string, Rgb> = { C: player, D: shade(player, -0.35), E: shade(player, 0.3) };
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const v = art.colors[ch] ?? (ch in own ? ch : undefined);
      const rgb = v === undefined ? null : (own[v] ?? rgbOf(v));
      if (!rgb) return;
      data.set([...rgb, 255], (y * width + x) * 4);
    }),
  );
  if (!art.flat && !art.torso) bevel(data, width, height, 0.22, 0.25);
  return { width, height, data };
}

/** The edge light of client/js/common/pixel.ts bevel() (s = 1), on raw pixels. */
function bevel(d: Uint8ClampedArray, w: number, h: number, hi: number, lo: number) {
  const src = new Uint8ClampedArray(d);
  const a = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] < 128) continue;
      let f = 0;
      if (a(x, y - 1) < 128) f += hi;
      else if (a(x, y - 2) < 128) f += hi / 2.5;
      if (a(x, y + 1) < 128) f -= lo;
      else if (a(x, y + 2) < 128) f -= lo / 2.5;
      if (a(x - 1, y) < 128) f += hi / 2.5;
      if (a(x + 1, y) < 128) f -= lo / 2;
      if (!f) continue;
      for (let c = 0; c < 3; c++)
        d[i + c] = f > 0 ? src[i + c] + (255 - src[i + c]) * f : src[i + c] * (1 + f);
    }
}
