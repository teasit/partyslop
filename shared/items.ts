/**
 * Accessories for the pixel avatars – the types and rules shared by the phone (shop), the TV
 * (rendering) and the server (catalog, validation). No DOM in here.
 *
 * Every item – built-in or custom – is a picture plus an optional JSON (docs/shares/shop-items.md):
 *
 *   content/shop/<slot folder>/<id>.png        built-in items (shipped with the app)
 *   <CONTENT_DIR>/shop/<slot folder>/<name>.png custom items (scaled down to SLOT_MAX)
 *
 *   <name>.png          the picture; `frames` pictures side by side when animated
 *   <name>.back.png     seen from behind (else: the mirrored front; glasses: hidden)
 *   <name>.pattern.png  arm skins and trousers: tiled over the arms / legs
 *   <name>.json         name, price, tier, reward, placement (shared/itemfiles.ts)
 *
 * Pure magenta pixels are painted in the player's colour: #ff00ff the colour itself, #800080 a
 * darker and #ff80ff a lighter shade of it (PLAYER_MARKS).
 *
 * Art pixels are half a layout pixel ("16 bit"). Anchors (art pixels; the head is 40×40, the torso
 * 24×28):
 *   hat      centred above the head, `sink` rows overlap the head (negative: floats above it)
 *   hair     like hats, drawn over the head and under glasses and hats
 *   glasses  centred on the head, top row at head + `y`
 *   cape     centred behind the torso, top row at torso + `y`
 *   outfit   centred over the torso; `arms` / `legs` recolor arms (sleeves) and legs (trousers);
 *            `noArms` hides the arms – the outfit draws them itself and is `wrap` pixels wider on
 *            each side (straitjacket)
 *   pants    see PantsSpec; the picture sits over the torso from row `y` (waistband)
 *   arms     see ArmSpec
 *   boots    one boot per foot (drawn for the left foot, mirrored for the right one); `dx` moves
 *            the left boot relative to the foot so the toe can stick out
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
export const isFaceEmotion = oneOf(FACE_EMOTIONS);
export const isEmotion = oneOf(EMOTE_EMOTIONS);

/**
 * Pixels of these colours (any opacity) are painted in the player's colour: C the colour itself,
 * D a darker (−35 %) and E a lighter (+30 %) shade of it.
 */
export const PLAYER_MARKS = { C: '#ff00ff', D: '#800080', E: '#ff80ff' } as const;

/**
 * Trousers (slot `pants`): the legs in `legs`; `shorts` = only the top n rows of the legs are
 * covered (the rest is bare skin); `stripe`: a stripe down the outside of each leg. The item's
 * picture (optional) is drawn over the bottom of the torso from torso row `y` on – the waistband,
 * and whatever sits in front (it may reach below the torso, between the legs). A pattern picture
 * is tiled over the trousers (plaid, galaxy print …).
 */
export interface PantsSpec {
  legs: string;
  shorts?: number;
  stripe?: string;
  /** colour of the bare legs below shorts (default: the skin of the hands) */
  skin?: string;
}

/**
 * Arm skins (slot `arms`). `sleeve` / `hand` recolor arms and hands, `puff` makes the arms wider
 * (negative: thinner) on each side; a pattern picture is tiled over arms and hands (tattoos …).
 * The item's picture (if any) is placed by `place`:
 *   wrist   at the wrist of the hands (`sides`: 'both' or 'one' – one hand only, like a watch)
 *   hand    centred on the hands, replacing them (gloves)
 *   upper   on the upper arms (water wings, balloon muscles)
 *   gadget  held in one hand: that arm is fixed (it holds the thing in every pose), only the other
 *           arm acts out the poses. `grip` = the art pixel that sits in the middle of the hand;
 *           `over`: the art is drawn over the hand (else the hand holds it from the front).
 */
export interface ArmSpec {
  place?: 'wrist' | 'hand' | 'upper' | 'gadget';
  sides?: 'both' | 'one';
  sleeve?: string;
  hand?: string;
  puff?: number;
  grip?: [number, number];
  over?: boolean;
  /** gadgets: held in front of the belly (low, default) or raised (high – "cheers!") */
  hold?: 'low' | 'high';
  /** longer arms: the forearm grows by n art pixels towards the hand, the hand moves along */
  stretch?: number;
  /**
   * Muscle arms: drawn as a tube along the arm (shoulder → hand) with big shoulders, biceps and
   * forearms, `muscle` times the normal size (1 ≈ shoulders twice as wide as an arm). `upper` art
   * sits on the biceps then (tattoos).
   */
  muscle?: number;
}

/** Where an item sits on the avatar and how it is drawn (see the anchors above). */
export interface ItemAnchors {
  sink?: number;
  y?: number;
  dx?: number | null;
  arms?: string;
  legs?: string;
  noArms?: boolean;
  wrap?: number;
  pants?: PantsSpec;
  arm?: ArmSpec;
  /** animated items: the picture holds this many frames side by side … */
  frames?: number;
  /** … and the avatar flips through them every frameMs */
  frameMs?: number;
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
  /** arm skins, trousers: the picture tiled over the arms / legs */
  pattern?: string;
  /** shipped with the app (content/shop/), else a custom item */
  builtin?: boolean;
  price: number;
  unlock: UnlockRule | null;
  tier?: Tier;
  /** adult item (18+): hidden in SFW lobbies and taken off when its wearer joins one */
  nsfw?: boolean;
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
export const SLOT_DEFAULTS: Record<Slot, ItemAnchors> = {
  hat: { sink: 4 },
  hair: { sink: 12 },
  glasses: { y: 14 },
  outfit: {},
  pants: { y: 20 },
  arms: { arm: { place: 'wrist' } },
  cape: { y: -2 },
  boots: { dx: null },
};

/** Which way an avatar looks: at the viewer, or away from it (seen from behind). */
export const FACINGS = ['front', 'back'] as const;
export type Facing = (typeof FACINGS)[number];

/** Custom item ids look like "c-<slot>-<name>"; built-in ids are their file names ("hat-party"). */
export const customItemId = (slot: Slot, name: string) => `c-${slot}-${name}`;
export const isCustomItem = (id: unknown): id is string =>
  typeof id === 'string' && /^c-(hat|hair|glasses|outfit|pants|arms|cape|boots)-[\w-]+$/.test(id);
/** A possible item id (built-in or custom) from untrusted input. */
export const isItemId = (id: unknown): id is string =>
  typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
