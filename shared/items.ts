/**
 * Accessories for the pixel avatars – the types and rules shared by the phone (shop), the TV
 * (rendering) and the server (catalog, validation). No DOM in here.
 *
 * Every item – built-in or custom – is a picture plus an optional JSON (docs/shares/shop-items.md):
 *
 *   content/shop/<slot folder>/<id>.png        built-in items (shipped with the app)
 *   <CONTENT_DIR>/shop/<slot folder>/<name>.png custom items (scaled down to SLOT_MAX)
 *
 *   <name>.png          the picture seen from the front; `frames` pictures side by side when animated
 *   <name>.back.png     seen from behind (else: the mirrored front; glasses: hidden)
 *   <name>.side.png     seen from the side, facing right (else: made from the front and the
 *                       back, see shared/avatar/views.ts)
 *   <name>.top.png      seen from above, the face down (else: made from the front)
 *   <name>.pattern.png  arm skins and trousers: tiled over the arms / legs
 *   <name>.json         name, price, tier, reward, placement (shared/itemfiles.ts)
 *
 * Pure magenta pixels are painted in the player's colour: #ff00ff the colour itself, #800080 a
 * darker and #ff80ff a lighter shade of it (PLAYER_MARKS).
 *
 * Art pixels are half a layout pixel ("16 bit"). The avatar is a rig (shared/avatar/rig.ts): a
 * 40×40 head, a 24×28 torso, arms and legs as tubes between joints. An item hangs on one of its
 * anchors (`attach`, ItemAnchors) – its `pivot` pixel sits on the anchor, moved by `offset`:
 *
 *   head      the top centre of the head; pivot: bottom centre (hats, hair – hair is drawn over the
 *             head and under glasses and hats)
 *   face      the top centre of the head; pivot: top centre (glasses)
 *   chest     the top centre of the torso; pivot: top centre (outfits)
 *   back      the same, but hanging behind the body (capes)
 *   hip       the same, drawn over the outfit (the waistband of trousers)
 *   upperArm  the middle of each upper arm (water wings, tattoos)
 *   forearm   each wrist (watches, bracelets); `sides: 'one'` only one arm
 *   hand      each hand, replacing it (gloves)
 *   grip      held in one hand: that arm holds it in every pose (`rest`: low in front of the belly
 *             or raised high), the other arm acts out the poses; pivot = the pixel in the middle
 *             of the hand; `depth: 'front'` drawn over the hand
 *   foot      each foot (drawn for the right foot, mirrored for the left one); pivot: bottom left
 *             of an 8 pixel wide leg, centred by default
 */
export const SLOTS = [
  'hat',
  'hair',
  'glasses',
  'outfit',
  'pants',
  'arms',
  'cape',
  'boots',
] as const;
export type Slot = (typeof SLOTS)[number];
/** How far a profile moves its glasses up (negative) or down (positive), in art pixels. */
export const GLASSES_Y_MAX = 8;
/** A valid glasses offset from untrusted input, or null. */
export const glassesYOf = (x: unknown): number | null =>
  Number.isInteger(x) && Math.abs(x as number) <= GLASSES_Y_MAX ? (x as number) : null;
/**
 * The character a player picked: decides the default face and hairdo of the avatar and which items
 * the shop shows first. Unset: the neutral face, no hair. Items made for one of them carry the same
 * key; everything else is for everybody. It only sorts the shop – anybody may wear any item.
 */
export const GENDERS = ['male', 'female'] as const;
export type Gender = (typeof GENDERS)[number];
/** Head skins instead of the pixel face (robot: the default look of bots). */
export const SKINS = ['robot'] as const;
export type Skin = (typeof SKINS)[number];
/** Emotions a player can upload an own selfie for (idle = the normal profile picture). */
export const FACE_EMOTIONS = [
  'happy',
  'laughing',
  'proud',
  'thinking',
  'surprised',
  'angry',
  'sad',
] as const;
export type FaceEmotion = (typeof FACE_EMOTIONS)[number];
/** Extra selfies for the other views of the avatar: the side (stored facing right) and the back. */
export const SELFIE_VIEWS = ['side', 'back'] as const;
export type SelfieView = (typeof SELFIE_VIEWS)[number];
export const isSelfieView = (x: unknown): x is SelfieView => SELFIE_VIEWS.includes(x as SelfieView);
/** A point on a selfie, in art pixels of the head (0 … 40, quarter steps). */
export type FitPoint = [number, number];
/**
 * Where the eyes (left and right in the picture; from the side: the one that shows) and the mouth
 * are on a selfie: glasses, hair and hats line up with them (shared/avatar/fit.ts).
 */
export interface FaceFit {
  eyes: [FitPoint] | [FitPoint, FitPoint];
  mouth: FitPoint;
}
/** The selfies with a face to line up: the normal one, the emotions' and the one from the side. */
export type FitFace = 'idle' | FaceEmotion | 'side';
export const isFitFace = (x: unknown): x is FitFace =>
  x === 'idle' || x === 'side' || FACE_EMOTIONS.includes(x as FaceEmotion);
/** A valid fit of a selfie from untrusted input, or null. */
export function faceFitOf(x: unknown, face: FitFace): FaceFit | null {
  if (!x || typeof x !== 'object') return null;
  const { eyes, mouth } = x as { eyes?: unknown; mouth?: unknown };
  const point = (p: unknown): FitPoint | null =>
    Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && v >= 0 && v <= 40)
      ? [Math.round(p[0] * 4) / 4, Math.round(p[1] * 4) / 4]
      : null;
  const m = point(mouth);
  if (!m || !Array.isArray(eyes) || eyes.length !== (face === 'side' ? 1 : 2)) return null;
  const a = point(eyes[0]);
  if (!a) return null;
  if (face === 'side') return { eyes: [a], mouth: m };
  const b = point(eyes[1]);
  // next to each other, the head tilted by 45° at most
  if (!b || b[0] - a[0] < 3 || Math.abs(b[1] - a[1]) > b[0] - a[0]) return null;
  return { eyes: [a, b], mouth: m };
}
/** Emotions an emote can trigger on the sender's avatar (every pose except idle). */
export const EMOTE_EMOTIONS = [...FACE_EMOTIONS, 'disappointed'] as const;
export type Emotion = (typeof EMOTE_EMOTIONS)[number];
/** Every avatar pose: the emotions plus the neutral one. */
export type Pose = Emotion | 'idle';

/** Type guards for untrusted strings (request bodies, URLs, websocket messages). */
const oneOf =
  <T extends string>(list: readonly T[]) =>
  (x: unknown): x is T =>
    list.includes(x as T);
export const isSlot = oneOf(SLOTS);
export const isGender = oneOf(GENDERS);
export const isFaceEmotion = oneOf(FACE_EMOTIONS);
export const isEmotion = oneOf(EMOTE_EMOTIONS);

/**
 * Pixels of these colours (any opacity) are painted in the player's colour: C the colour itself,
 * D a darker (−35 %) and E a lighter (+30 %) shade of it.
 */
export const PLAYER_MARKS = { C: '#ff00ff', D: '#800080', E: '#ff80ff' } as const;

/** The anchors an item can hang on (see the top of this file). */
export const ATTACHES = [
  'head',
  'face',
  'chest',
  'back',
  'hip',
  'upperArm',
  'forearm',
  'hand',
  'grip',
  'foot',
] as const;
export type Attach = (typeof ATTACHES)[number];

/** The four ways an avatar can be seen: at the viewer, from behind, from the side, from above. */
export const VIEWS = ['front', 'back', 'side', 'top'] as const;
export type View = (typeof VIEWS)[number];
/** @deprecated the old name of View (only front and back existed) */
export type Facing = View;

/**
 * How an item recolours and reshapes the limbs (outfits, trousers, arm skins). Arm items: `sleeve`
 * / `hand` colour the arms and hands, `radius` makes the arms thicker (negative: thinner),
 * `stretch` longer, `muscle` muscle arms (big shoulders, biceps and forearms, n times the normal
 * size). Trousers / outfits: `legs` colours the legs, `shorts` = only the top n rows are covered
 * (the rest is bare `skin`), `stripe` a stripe down the outside of each leg. The colours of
 * PLAYER_MARKS stand for the player's colour and its shades here too (#ff80ff: bare skin).
 */
export interface LimbSpec {
  sleeve?: string;
  hand?: string;
  radius?: number;
  stretch?: number;
  muscle?: number;
  legs?: string;
  shorts?: number;
  stripe?: string;
  skin?: string;
}

/** Where an item sits on the avatar and how it is drawn (item format 2, see the top of this file). */
export interface ItemAnchors {
  attach?: Attach;
  /** the pixel of the picture that sits on the anchor (default: depends on `attach`; null: that axis) */
  pivot?: [number, number | null];
  /** moves the picture (art pixels; y down) in every view … */
  offset?: [number, number];
  /** … and only in one view */
  viewOffset?: Partial<Record<View, [number, number]>>;
  /** glasses: on a selfie it lines up with the mouth (a moustache), not with the eyes */
  fit?: 'mouth';
  /** forearm, hand, upperArm: on both arms (default) or one */
  sides?: 'both' | 'one';
  /** grip: drawn over the hand (front) or held from the front (behind, default) */
  depth?: 'front' | 'behind';
  /** grip: where the holding hand rests when no game moves it */
  rest?: 'low' | 'high';
  /** outfits that draw the arms themselves (straitjacket) */
  hidesArms?: boolean;
  /** the picture is this many pixels wider than the torso on each side (straitjacket, skirts) */
  wrap?: number;
  limb?: LimbSpec;
  /** animated items: the picture holds this many frames side by side … */
  frames?: number;
  /** … and the avatar flips through them every frameMs */
  frameMs?: number;
  /** a skirt: this many rows hang below the torso, over the legs (outfits, trousers) */
  skirt?: number;
  /** light top and dark bottom edges added by the client (built-in items) */
  bevel?: boolean;
  /** the same for the pattern picture */
  patternBevel?: boolean;
}

/** A rule that has to be met before an item can be used. */
export interface UnlockRule {
  achievement?: string;
}

/** Rarity tiers, from common (none) up: a coloured border in the shop and a price of their own. */
export const TIERS = ['rare', 'epic', 'legendary'] as const;
export type Tier = (typeof TIERS)[number];
/** The price classes: common items and the tiers. */
export const PRICE_CLASSES = ['normal', ...TIERS] as const;
export type PriceClass = (typeof PRICE_CLASSES)[number];
export type ItemPrices = Record<PriceClass, number>;
/** What an item costs unless its JSON sets a price (changeable in the admin panel). One win ≈ one common item (see server/gold.ts). */
export const DEFAULT_PRICES: ItemPrices = { normal: 30, rare: 100, epic: 250, legendary: 500 };

/** An item of the catalog (/media/items.json): what the shop lists and the avatars draw. */
export interface Item extends ItemAnchors {
  id: string;
  slot: Slot;
  name: string;
  /** the picture (absent: arm skins of colours and patterns only) */
  url?: string;
  /** seen from behind: its own picture, or false (not visible from behind) */
  back?: string | false;
  /** seen from the side (facing right) / from above: its own picture, or false (not visible) */
  side?: string | false;
  top?: string | false;
  /** arm skins, trousers: the picture tiled over the arms / legs */
  pattern?: string;
  /** shipped with the app (content/shop/), else a custom item */
  builtin?: boolean;
  price: number;
  unlock: UnlockRule | null;
  tier?: Tier;
  /** adult item (18+): hidden in SFW lobbies and taken off when its wearer joins one */
  nsfw?: boolean;
  /** made for this character (the shop's ♂ / ♀ filters; absent: for everybody, the ? filter) */
  gender?: Gender;
  /** position in the shop (lower first; items without come last, by name) */
  order?: number;
}

/** Folder names of the slots (in content/shop/ and CONTENT_DIR/shop/) */
export const SLOT_FOLDERS: Record<Slot, string> = {
  hat: 'hut',
  hair: 'frisur',
  glasses: 'brille',
  outfit: 'kleidung',
  pants: 'hose',
  arms: 'arme',
  cape: 'umhang',
  boots: 'schuhe',
};
/** Max size (art pixels) of custom item pictures per slot (one frame) */
export const SLOT_MAX: Record<Slot, [number, number]> = {
  hat: [48, 20],
  hair: [56, 44],
  glasses: [36, 12],
  outfit: [36, 30],
  pants: [36, 16],
  arms: [12, 10],
  cape: [52, 48],
  boots: [18, 12],
};
/** Where the items of a slot hang unless their JSON says otherwise. */
export const SLOT_DEFAULTS: Record<Slot, ItemAnchors> = {
  hat: { attach: 'head', offset: [0, 4] },
  hair: { attach: 'head', offset: [0, 12] },
  glasses: { attach: 'face', offset: [0, 14] },
  outfit: { attach: 'chest' },
  pants: { attach: 'hip', offset: [0, 20] },
  arms: { attach: 'forearm' },
  cape: { attach: 'back', offset: [0, -2] },
  boots: { attach: 'foot' },
};

/** Custom item ids look like "c-<slot>-<name>"; built-in ids are their file names ("hat-party"). */
export const customItemId = (slot: Slot, name: string) => `c-${slot}-${name}`;
export const isCustomItem = (id: unknown): id is string =>
  typeof id === 'string' && /^c-(hat|hair|glasses|outfit|pants|arms|cape|boots)-[\w-]+$/.test(id);
/** A possible item id (built-in or custom) from untrusted input. */
export const isItemId = (id: unknown): id is string =>
  typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
