/**
 * The JSON of an item file – what a human can set without touching code (docs/shares/shop-items.md,
 * file layout in shared/items.ts). Every key is optional; unknown keys and bad values are skipped
 * with a warning. Format 2 ("version": 2):
 *
 *   {
 *     "version": 2,
 *     "name": { "de": "Goldene Krone", "en": "Golden crown" },   or just "Goldene Krone"
 *     "price": 50,                    gold (0 = free for everybody; default: by tier)
 *     "tier": "epic",                 rare | epic | legendary – border colour and price
 *     "unlock": "quiz:streak",        not for sale: the reward for this achievement
 *     "nsfw": true,                   18+ (like the ab18/ folder)
 *     "gender": "female",             male | female – the shop's ♂ / ♀ filter (default: everybody)
 *     "order": 120,                   position in the shop (lower first)
 *     "frames": 4, "frameMs": 150     animated: 4 pictures side by side, 150 ms each
 *     "bevel": true,                  light top and dark bottom edges (the built-in look)
 *     "views": { "back": false },     not visible from behind / the side / above
 *     "attach": "grip",               the anchor the item hangs on (shared/items.ts)
 *     "pivot": [3, 12],               the pixel of the picture on the anchor
 *     "offset": [0, 4],               moves the picture (art pixels, y down)
 *     "viewOffset": { "side": [1, 0] }  … in one view only
 *     "fit": "mouth",                 glasses: lines up with the mouth of a selfie, not the eyes
 *     "sides": "one",                 forearm / hand / upperArm: one arm only
 *     "depth": "front",               grip: drawn over the hand
 *     "rest": "high",                 grip: the holding hand raised ("cheers!")
 *     "hidesArms": true, "wrap": 2    outfits that draw the arms themselves
 *     "skirt": 8,                     outfits, pants: 8 rows hang over the legs
 *     "limb": { "sleeve": "#…", "hand": "#…", "radius": 2, "stretch": 10, "muscle": 1.35,
 *               "legs": "#3a5aa8", "shorts": 9, "stripe": "#ffffff", "skin": "#f2c79b" }
 *     "patternBevel": true            arms, pants: edges on the tiles of "<name>.pattern.png"
 *   }
 *
 * Format 1 (no "version") is still read and translated (v1ToV2): "sink", "y", "dx", "back": false,
 * outfit "arms" / "legs" / "noArms", "pants": { … } and "arm": { "place", "grip", "over", "hold",
 * "sides", "sleeve", "hand", "puff", "stretch", "muscle" } – custom items keep working unchanged.
 *
 * No DOM and no files in here: the server reads the files (server/items.ts).
 */
import {
  ATTACHES,
  GENDERS,
  SLOT_DEFAULTS,
  TIERS,
  VIEWS,
  type Attach,
  type Gender,
  type ItemAnchors,
  type ItemPrices,
  type LimbSpec,
  type Slot,
  type Tier,
  type View,
} from './items.ts';

/** What an item's JSON may set. */
export interface ItemFileMeta {
  name?: string;
  price?: number;
  tier?: Tier;
  unlock?: { achievement: string } | null;
  nsfw?: boolean;
  gender?: Gender;
  order?: number;
  /** views the item can't be seen in */
  hidden?: Partial<Record<Exclude<View, 'front'>, true>>;
  anchors: ItemAnchors;
}

const COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const ACHIEVEMENT = /^[\w-]+:[\w-]+$/;
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isColor = (v: unknown): v is string => typeof v === 'string' && COLOR.test(v);
const isPair = (v: unknown, min: number, max: number): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => isInt(n, min, max));

type Rule = [check: (v: unknown) => boolean, hint: string];
const colorRule: Rule = [isColor, 'a colour like "#223344"'];
const intRule = (min: number, max: number): Rule => [
  (v) => isInt(v, min, max),
  `a whole number from ${min} to ${max}`,
];
const oneOfRule = (list: readonly string[]): Rule => [
  (v) => list.includes(v as string),
  `one of ${list.join(', ')}`,
];
const boolRule: Rule = [(v) => typeof v === 'boolean', 'true or false'];
const pairRule = (min: number, max: number): Rule => [
  (v) => isPair(v, min, max),
  `two whole numbers [x, y] from ${min} to ${max}`,
];
const numRule = (max: number): Rule => [
  (v) => typeof v === 'number' && v > 0 && v <= max,
  `a number from 0 to ${max}`,
];

/** Checks the keys of a nested object; returns the valid ones. */
function nested<T>(
  key: string,
  raw: unknown,
  rules: Record<string, Rule>,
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

const LIMB_RULES: Record<keyof LimbSpec, Rule> = {
  sleeve: colorRule,
  hand: colorRule,
  radius: intRule(-4, 8),
  stretch: intRule(0, 30),
  muscle: numRule(4),
  legs: colorRule,
  shorts: intRule(0, 30),
  stripe: colorRule,
  skin: colorRule,
};
const VIEW_OFFSET_RULES = Object.fromEntries(VIEWS.map((v) => [v, pairRule(-60, 60)])) as Record<
  View,
  Rule
>;
const HIDDEN_VIEWS = ['back', 'side', 'top'] as const;
const VIEWS_RULES = Object.fromEntries(
  HIDDEN_VIEWS.map((v) => [v, [(x: unknown) => x === false, 'false (not visible)']]),
) as Record<string, Rule>;

// ------------------------------------------------------------------ format 1

const PANTS_V1: Record<string, Rule> = {
  legs: colorRule,
  shorts: intRule(0, 30),
  stripe: colorRule,
  skin: colorRule,
};
const ARM_V1: Record<string, Rule> = {
  place: oneOfRule(['wrist', 'hand', 'upper', 'gadget']),
  sides: oneOfRule(['both', 'one']),
  sleeve: colorRule,
  hand: colorRule,
  puff: intRule(-4, 8),
  grip: pairRule(0, 99),
  over: boolRule,
  hold: oneOfRule(['low', 'high']),
  stretch: intRule(0, 30),
  muscle: numRule(4),
};
/** Which format 1 keys make sense for which slot. */
const V1_KEYS: Record<Slot, string[]> = {
  hat: ['sink'],
  hair: ['sink'],
  glasses: ['y'],
  outfit: ['arms', 'legs', 'noArms', 'wrap'],
  pants: ['y', 'pants'],
  arms: ['arm'],
  cape: ['y'],
  boots: ['dx'],
};
const V1_ONLY = new Set(['sink', 'y', 'dx', 'arms', 'legs', 'noArms', 'pants', 'arm', 'back']);

/**
 * Format 1 keys → format 2 (only the placement; the rest of the JSON is the same in both).
 * Returns what to merge into the item's anchors and the views it is hidden in.
 */
export function v1ToV2(
  o: Record<string, unknown>,
  slot: Slot,
  problems: string[],
): { anchors: ItemAnchors; hidden: ItemFileMeta['hidden'] } {
  const a: ItemAnchors = {};
  const hidden: ItemFileMeta['hidden'] = {};
  const limb: LimbSpec = {};
  const slotOnly = (k: string) => {
    if (V1_KEYS[slot].includes(k)) return true;
    problems.push(`${k}: not used for ${slot} items`);
    return false;
  };
  for (const k of Object.keys(o)) {
    if (!V1_ONLY.has(k)) continue;
    const v = o[k];
    switch (k) {
      case 'back':
        if (v === false) hidden.back = true;
        else problems.push('back: false (a picture from behind is "<name>.back.png")');
        break;
      case 'sink':
      case 'y':
        if (!slotOnly(k)) break;
        if (isInt(v, -60, 60)) a.offset = [0, v];
        else problems.push(`${k}: a whole number from -60 to 60`);
        break;
      case 'dx':
        if (!slotOnly(k)) break;
        // the left edge of the boot relative to the leg (default: centred) – a pivot from the left
        if (isInt(v, -60, 60)) a.pivot = [-v, null];
        else problems.push(`${k}: a whole number from -60 to 60`);
        break;
      case 'arms':
      case 'legs':
        if (!slotOnly(k)) break;
        if (isColor(v)) limb[k === 'arms' ? 'sleeve' : 'legs'] = v;
        else problems.push(`${k}: a colour like "#223344"`);
        break;
      case 'noArms':
        if (!slotOnly(k)) break;
        if (typeof v === 'boolean') a.hidesArms = v;
        else problems.push(`${k}: true or false`);
        break;
      case 'pants': {
        if (!slotOnly(k)) break;
        const p = nested<LimbSpec>('pants', v, PANTS_V1, problems);
        if (p && !p.legs) problems.push('pants.legs: the colour of the trousers is needed');
        else if (p) Object.assign(limb, p);
        break;
      }
      case 'arm': {
        if (!slotOnly(k)) break;
        const arm = nested<Record<string, unknown>>('arm', v, ARM_V1, problems);
        if (!arm) break;
        const place = (arm.place as string) || 'wrist';
        a.attach = ({ wrist: 'forearm', hand: 'hand', upper: 'upperArm', gadget: 'grip' } as const)[
          place as 'wrist'
        ];
        if (arm.grip) a.pivot = arm.grip as [number, number];
        if (arm.over) a.depth = 'front';
        if (arm.hold) a.rest = arm.hold as 'low' | 'high';
        if (arm.sides) a.sides = arm.sides as 'both' | 'one';
        if (arm.sleeve) limb.sleeve = arm.sleeve as string;
        if (arm.hand) limb.hand = arm.hand as string;
        if (arm.puff !== undefined) limb.radius = arm.puff as number;
        if (arm.stretch !== undefined) limb.stretch = arm.stretch as number;
        if (arm.muscle !== undefined) limb.muscle = arm.muscle as number;
        break;
      }
    }
  }
  if (Object.keys(limb).length) a.limb = limb;
  if (o.wrap !== undefined && slotOnly('wrap')) {
    if (isInt(o.wrap, 0, 8)) a.wrap = o.wrap;
    else problems.push('wrap: a whole number from 0 to 8');
  }
  return { anchors: a, hidden };
}

// ------------------------------------------------------------------ format 2

const V2_RULES: Record<string, Rule> = {
  attach: oneOfRule(ATTACHES),
  pivot: pairRule(-60, 99),
  offset: pairRule(-60, 60),
  fit: oneOfRule(['mouth']),
  sides: oneOfRule(['both', 'one']),
  depth: oneOfRule(['front', 'behind']),
  rest: oneOfRule(['low', 'high']),
  hidesArms: boolRule,
  wrap: intRule(0, 8),
  skirt: intRule(1, 20),
  frames: intRule(1, 32),
  frameMs: intRule(20, 10_000),
  bevel: boolRule,
  patternBevel: boolRule,
};

/**
 * The settings of an item from its JSON (already parsed). `lang`: the server's language, for
 * `name: { de, en, … }`. Returns the valid settings (always format 2) and what was skipped.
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
  const v2 = o.version === 2;
  if (o.version !== undefined && !v2) problems.push('version: 2 (or leave it out for format 1)');
  const anchors: ItemAnchors = {};
  const int = (k: string, min: number, max: number) => {
    const v = o[k];
    if (isInt(v, min, max)) return v;
    problems.push(`${k}: a whole number from ${min} to ${max}`);
    return undefined;
  };
  for (const k of Object.keys(o)) {
    const v = o[k];
    switch (k) {
      case 'version':
        break;
      case 'name': {
        const name = isObj(v) ? (v[lang] ?? v.en ?? Object.values(v)[0]) : v;
        if (typeof name === 'string' && name.trim()) meta.name = name.trim().slice(0, 60);
        else problems.push('name: a text, or { "de": "…", "en": "…" }');
        break;
      }
      case 'price': {
        const n = int('price', 0, 100_000);
        if (n !== undefined) meta.price = n;
        break;
      }
      case 'order': {
        const n = int('order', 0, 1_000_000);
        if (n !== undefined) meta.order = n;
        break;
      }
      case 'tier':
        if (TIERS.includes(v as Tier)) meta.tier = v as Tier;
        else problems.push(`tier: one of ${TIERS.join(', ')}`);
        break;
      case 'unlock':
        if (v === null) meta.unlock = null;
        else if (typeof v === 'string' && ACHIEVEMENT.test(v)) meta.unlock = { achievement: v };
        else problems.push('unlock: "<game>:<achievement>", e.g. "quiz:streak"');
        break;
      case 'nsfw':
        if (typeof v === 'boolean') meta.nsfw = v;
        else problems.push('nsfw: true or false');
        break;
      case 'gender':
        if (GENDERS.includes(v as Gender)) meta.gender = v as Gender;
        else problems.push(`gender: one of ${GENDERS.join(', ')} (leave it out for everybody)`);
        break;
      case 'views': {
        const views = nested<Record<string, false>>('views', v, VIEWS_RULES, problems);
        if (views)
          for (const view of HIDDEN_VIEWS)
            if (views[view] === false) (meta.hidden ??= {})[view] = true;
        break;
      }
      case 'limb': {
        const limb = nested<LimbSpec>('limb', v, LIMB_RULES, problems);
        if (limb && Object.keys(limb).length) anchors.limb = limb;
        break;
      }
      case 'viewOffset': {
        const vo = nested<ItemAnchors['viewOffset']>('viewOffset', v, VIEW_OFFSET_RULES, problems);
        if (vo && Object.keys(vo).length) anchors.viewOffset = vo;
        break;
      }
      default: {
        const rule = V2_RULES[k];
        if (rule) {
          // the keys both formats share, and the ones of format 2
          const shared = ['frames', 'frameMs', 'bevel', 'patternBevel', 'wrap'].includes(k);
          if (!v2 && !shared) problems.push(`${k}: a format 2 key ("version": 2)`);
          else if (k === 'wrap' && !v2) {
            // format 1: checked with the other outfit keys (v1ToV2)
          } else if (rule[0](v)) (anchors as Record<string, unknown>)[k] = v;
          else problems.push(`${k}: ${rule[1]}`);
        } else if (V1_ONLY.has(k) || k === 'wrap') {
          if (v2) problems.push(`${k}: a format 1 key – see docs/shares/shop-items.md`);
        } else problems.push(`${k}: unknown`);
      }
    }
  }
  if (!v2) {
    const old = v1ToV2(o, slot, problems);
    Object.assign(anchors, old.anchors);
    if (old.hidden && Object.keys(old.hidden).length)
      meta.hidden = { ...meta.hidden, ...old.hidden };
  }
  meta.anchors = anchors;
  return { meta, problems };
}

/** The anchors of an item: the slot's defaults, then the item's own settings. */
export function withDefaults(slot: Slot, a: ItemAnchors): ItemAnchors {
  const d = SLOT_DEFAULTS[slot];
  return { ...d, ...a, attach: (a.attach ?? d.attach) as Attach };
}

/** What an item costs: free as a reward, its own price, else the price of its tier. */
export function itemPrice(
  meta: { price?: number; tier?: Tier; unlock?: { achievement?: string } | null },
  prices: ItemPrices,
): number {
  if (meta.unlock) return 0;
  return meta.price ?? prices[meta.tier ?? 'normal'];
}
