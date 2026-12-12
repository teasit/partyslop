/**
 * The JSON of an item file – what a human can set without touching code (docs/shares/shop-items.md,
 * file layout in shared/items.ts). Every key is optional; unknown keys and bad values are skipped
 * with a warning:
 *
 *   {
 *     "name": { "de": "Goldene Krone", "en": "Golden crown" },   or just "Goldene Krone"
 *     "price": 50,                    gold (0 = free for everybody; default: by tier)
 *     "tier": "epic",                 rare | epic | legendary – border colour and price
 *     "unlock": "quiz:streak",        not for sale: the reward for this achievement
 *     "nsfw": true,                   18+ (like the ab18/ folder)
 *     "order": 120,                   position in the shop (lower first)
 *     "frames": 4, "frameMs": 150     animated: 4 pictures side by side, 150 ms each
 *     "bevel": true,                  light top and dark bottom edges (the built-in look)
 *     "back": false,                  not visible from behind (no "<name>.back.png" needed)
 *     "sink": 6,                      hat, hair: rows that overlap the head (negative: floats)
 *     "y": 12,                        glasses, cape, pants: top row relative to head / torso
 *     "dx": 1,                        boots: moves the left boot (the toe sticks out)
 *     "arms": "#223344", "legs": "#334455",   outfit: colour of sleeves / trousers
 *     "noArms": true, "wrap": 2       outfit: draws the arms itself, 2 pixels wider each side
 *     "pants": { "legs": "#3a5aa8", "shorts": 9, "stripe": "#ffffff", "skin": "#f2c79b" }
 *     "arm": { "place": "gadget", "grip": [7, 9], "over": true, "sleeve": "#…", "hand": "#…",
 *              "sides": "one", "hold": "high", "puff": 2, "stretch": 10, "muscle": 1.35 }
 *     "patternBevel": true            arms, pants: edges on the tiles of "<name>.pattern.png"
 *   }
 *
 * No DOM and no files in here: the server reads the files (server/items.ts).
 */
import {
  TIERS,
  type ArmSpec,
  type ItemAnchors,
  type ItemPrices,
  type PantsSpec,
  type Slot,
  type Tier,
} from './items.ts';

/** What an item's JSON may set. */
export interface ItemFileMeta {
  name?: string;
  price?: number;
  tier?: Tier;
  unlock?: { achievement: string } | null;
  nsfw?: boolean;
  order?: number;
  /** false: not visible from behind */
  back?: false;
  anchors: ItemAnchors;
}

const EVERY: (keyof ItemAnchors)[] = ['frames', 'frameMs', 'bevel'];
/** Which placement keys make sense for which slot. */
export const ANCHOR_KEYS: Record<Slot, (keyof ItemAnchors)[]> = {
  hat: ['sink', ...EVERY],
  hair: ['sink', ...EVERY],
  glasses: ['y', ...EVERY],
  outfit: ['arms', 'legs', 'noArms', 'wrap', ...EVERY],
  pants: ['y', 'pants', 'patternBevel', ...EVERY],
  arms: ['arm', 'patternBevel', ...EVERY],
  cape: ['y', ...EVERY],
  boots: ['dx', ...EVERY],
};

const COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const ACHIEVEMENT = /^[\w-]+:[\w-]+$/;
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Checks the keys of a nested object ("pants", "arm"); returns the valid ones. */
function nested<T>(
  key: string,
  raw: unknown,
  rules: Record<string, [check: (v: unknown) => boolean, hint: string]>,
  problems: string[],
): T | null {
  if (!isObj(raw)) {
    problems.push(`${key}: an object { … }`);
    return null;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const rule = rules[k];
    if (!rule) problems.push(`${key}.${k}: unknown`);
    else if (rule[0](v)) out[k] = v;
    else problems.push(`${key}.${k}: ${rule[1]}`);
  }
  return out as T;
}
const colorRule: [(v: unknown) => boolean, string] = [
  (v) => typeof v === 'string' && COLOR.test(v),
  'a colour like "#223344"',
];
const intRule = (min: number, max: number): [(v: unknown) => boolean, string] => [
  (v) => isInt(v, min, max),
  `a whole number from ${min} to ${max}`,
];
const oneOfRule = (list: string[]): [(v: unknown) => boolean, string] => [
  (v) => list.includes(v as string),
  `one of ${list.join(', ')}`,
];
const PANTS_RULES = {
  legs: colorRule,
  shorts: intRule(0, 30),
  stripe: colorRule,
  skin: colorRule,
};
const ARM_RULES = {
  place: oneOfRule(['wrist', 'hand', 'upper', 'gadget']),
  sides: oneOfRule(['both', 'one']),
  sleeve: colorRule,
  hand: colorRule,
  puff: intRule(-4, 8),
  grip: [
    (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => isInt(n, 0, 99)),
    'two whole numbers [x, y]',
  ] as [(v: unknown) => boolean, string],
  over: [(v: unknown) => typeof v === 'boolean', 'true or false'] as [
    (v: unknown) => boolean,
    string,
  ],
  hold: oneOfRule(['low', 'high']),
  stretch: intRule(0, 30),
  muscle: [(v: unknown) => typeof v === 'number' && v > 0 && v <= 4, 'a number from 0 to 4'] as [
    (v: unknown) => boolean,
    string,
  ],
};

/**
 * The settings of an item from its JSON (already parsed). `lang`: the server's language, for
 * `name: { de, en, … }`. Returns the valid settings and what was skipped.
 */
export function itemFileMeta(
  raw: unknown,
  slot: Slot,
  lang: string,
): { meta: ItemFileMeta; problems: string[] } {
  const problems: string[] = [];
  const meta: ItemFileMeta = { anchors: {} };
  if (!isObj(raw)) return { meta, problems: ['not a JSON object'] };
  const o = raw;
  const int = (k: string, min: number, max: number) => {
    const v = o[k];
    if (isInt(v, min, max)) return v;
    problems.push(`${k}: a whole number from ${min} to ${max}`);
    return undefined;
  };
  const bool = (k: string) => {
    if (typeof o[k] === 'boolean') return o[k] as boolean;
    problems.push(`${k}: true or false`);
    return undefined;
  };
  const slotOnly = (k: string) => {
    if (ANCHOR_KEYS[slot].includes(k as keyof ItemAnchors)) return true;
    problems.push(`${k}: not used for ${slot} items`);
    return false;
  };
  for (const k of Object.keys(o)) {
    switch (k) {
      case 'name': {
        const v = o.name;
        const name = isObj(v) ? (v[lang] ?? v.en ?? Object.values(v)[0]) : v;
        if (typeof name === 'string' && name.trim()) meta.name = name.trim().slice(0, 60);
        else problems.push('name: a text, or { "de": "…", "en": "…" }');
        break;
      }
      case 'price': {
        const v = int('price', 0, 100_000);
        if (v !== undefined) meta.price = v;
        break;
      }
      case 'order': {
        const v = int('order', 0, 1_000_000);
        if (v !== undefined) meta.order = v;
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
      case 'nsfw': {
        const v = bool('nsfw');
        if (v !== undefined) meta.nsfw = v;
        break;
      }
      case 'back':
        if (o.back === false) meta.back = false;
        else problems.push('back: false (a picture from behind is "<name>.back.png")');
        break;
      case 'sink':
      case 'y':
      case 'dx':
      case 'wrap': {
        if (!slotOnly(k)) break;
        const v = k === 'wrap' ? int(k, 0, 8) : int(k, -60, 60);
        if (v !== undefined) meta.anchors[k] = v;
        break;
      }
      case 'frames':
      case 'frameMs': {
        const v = k === 'frames' ? int(k, 1, 32) : int(k, 20, 10_000);
        if (v !== undefined) meta.anchors[k] = v;
        break;
      }
      case 'arms':
      case 'legs':
        if (!slotOnly(k)) break;
        if (typeof o[k] === 'string' && COLOR.test(o[k])) meta.anchors[k] = o[k];
        else problems.push(`${k}: a colour like "#223344"`);
        break;
      case 'noArms':
      case 'bevel':
      case 'patternBevel': {
        if (!slotOnly(k)) break;
        const v = bool(k);
        if (v !== undefined) meta.anchors[k] = v;
        break;
      }
      case 'pants': {
        if (!slotOnly(k)) break;
        const v = nested<PantsSpec>('pants', o.pants, PANTS_RULES, problems);
        if (v && !v.legs) problems.push('pants.legs: the colour of the trousers is needed');
        else if (v) meta.anchors.pants = v;
        break;
      }
      case 'arm': {
        if (!slotOnly(k)) break;
        const v = nested<ArmSpec>('arm', o.arm, ARM_RULES, problems);
        if (v) meta.anchors.arm = v;
        break;
      }
      default:
        problems.push(`${k}: unknown`);
    }
  }
  return { meta, problems };
}

/** What an item costs: free as a reward, its own price, else the price of its tier. */
export function itemPrice(
  meta: { price?: number; tier?: Tier; unlock?: { achievement?: string } | null },
  prices: ItemPrices,
): number {
  if (meta.unlock) return 0;
  return meta.price ?? prices[meta.tier ?? 'normal'];
}
