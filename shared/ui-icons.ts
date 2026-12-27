/**
 * UI icons: pixel-art replacements for the emoji the interface uses (buttons, headings, badges,
 * achievements, settings, toasts). Drawn in scripts/ui-icons/*.ts, compiled to
 * public/img/icons/<name>.svg by `node scripts/ui-icons.ts`.
 *
 * Code keeps writing emoji (`emojiImg('🎤')`, `icon: '🏆'` in a game's achievements) – the client
 * swaps every emoji listed here for its icon. Emoji that are *content* stay emoji: emotes players
 * spam, memory card faces, emoji in player names and content files without an icon here.
 */
export const UI_ICONS = {
  // ---------------------------------------------------------------- interface
  gear: ['⚙'],
  tv: ['📺'],
  phone: ['📱'],
  'phone-off': ['📵'],
  signal: ['📶'],
  warning: ['⚠'],
  mic: ['🎤'],
  'studio-mic': ['🎙'],
  speaker: ['🔊'],
  mute: ['🔇'],
  note: ['🎵'],
  notes: ['🎶'],
  play: ['▶'],
  pause: ['⏸'],
  skip: ['⏭'],
  back: ['⏮'],
  'fast-forward': ['⏩'],
  home: ['🏠'],
  stopwatch: ['⏱'],
  repeat: ['🔁'],
  shuffle: ['🔀'],
  undo: ['↩'],
  trash: ['🗑'],
  bucket: ['🪣'],
  plus: ['➕'],
  new: ['🆕'],
  // the lobby switch: nobody new may join
  lock: ['🔒'],
  adult: ['🔞'],
  teddy: ['🧸'],
  // kids lobbies (the third state of the 🔞 / 🧸 switch) and VIPs the admin marked as a kid
  child: ['🧒'],
  clipboard: ['📋'],
  // the VIP remote's invite button (an upright envelope, not the slanted 📨)
  mail: ['✉', '📨'],
  // the VIP remote's QR-code button: three finder squares and a corner of modules
  qr: ['🔳'],
  megaphone: ['📣'],
  robot: ['🤖'],
  kick: ['🦶'],
  globe: ['🌍'],
  party: ['🎉'],
  coffee: ['☕'],
  sleep: ['💤'],
  popcorn: ['🍿'],
  eyes: ['👀'],
  user: ['👤'],
  users: ['👥'],
  // the character of a profile and the shop's filter (for everybody: ❓)
  male: ['♂'],
  female: ['♀'],
  star: ['⭐'],
  'star-glow': ['🌟'],
  gamepad: ['🎮'],
  // no TV-remote emoji exists: used by name via iconImg('remote')
  remote: [],
  // no emoji either: the start page's link to the code, via iconImg('github')
  github: [],
  joystick: ['🕹'],
  clapper: ['🎬'],
  camera: ['📷'],
  'camera-flash': ['📸'],
  folder: ['📁'],
  floppy: ['💾'],
  books: ['📚'],
  plug: ['🔌'],
  'dot-on': ['🟢'],
  'dot-off': ['⚪'],
  flag: ['🚩'],
  bug: ['🐞'],
  memo: ['📝'],
  octopus: ['🐙'],
  picture: ['🖼'],
  crayon: ['🖍'],
  gift: ['🎁'],
  trophy: ['🏆'],
  skull: ['💀'],
  sparkles: ['✨'],
  forbidden: ['🚫'],
  bulb: ['💡'],
  finish: ['🏁'],
  bowling: ['🎳'],
  shield: ['🛡'],
  shush: ['🤫'],
  siren: ['🚨'],
  target: ['🎯'],
  crown: ['👑'],
  'money-wings': ['💸'],
  speechless: ['😶'],
  dice: ['🎲'],
  writing: ['✍'],
  fire: ['🔥'],
  tomato: ['🍅'],
  radio: ['📻'],
  salad: ['🥗'],
  scissors: ['✂'],
  magnifier: ['🔍', '🔎'],
  coin: ['🪙'],
  ghost: ['👻'],
  boom: ['💥'],
  question: ['❓'],
  rocket: ['🚀'],
  rainbow: ['🌈'],
  barrel: ['🛢'],
  afterburner: ['☄'],
  satellite: ['🛰'],
  bomb: ['💣'],
  // ---------------------------------------------------------------- wardrobe slots, arcade
  'top-hat': ['🎩'],
  haircut: ['💇'],
  sunglasses: ['🕶'],
  shirt: ['👕'],
  pants: ['👖'],
  arm: ['💪'],
  cape: ['🦸'],
  boot: ['👢'],
  basketball: ['🏀'],
  frog: ['🐸'],
  chicken: ['🐔'],
  bat: ['🦇'],
  duck: ['🦆'],
  // ---------------------------------------------------------------- achievements, game items, modes
  balloon: ['🎈'],
  medal: ['🥇'],
  owl: ['🦉'],
  chain: ['⛓'],
  bricks: ['🧱'],
  dove: ['🕊'],
  ladder: ['🪜'],
  bubbles: ['🫧'],
  liar: ['🤥'],
  halo: ['😇'],
  sheep: ['🐑'],
  turkey: ['🦃'],
  wand: ['🪄'],
  broom: ['🧹'],
  hole: ['🕳'],
  'test-tube': ['🧪'],
  palette: ['🎨'],
  eagle: ['🦅'],
  swirl: ['🌀'],
  runner: ['🏃'],
  shark: ['🦈'],
  compass: ['🧭'],
  'upside-down': ['🙃'],
  scroll: ['📜'],
  letters: ['🔤'],
  clap: ['👏'],
  hearts: ['💞'],
  swords: ['⚔'],
  scales: ['⚖'],
  gem: ['💎'],
  leg: ['🦵'],
  cool: ['😎'],
  'money-bag': ['💰'],
  facepalm: ['🤦'],
  pinch: ['🤏'],
  zap: ['⚡'],
  cart: ['🛒'],
  twins: ['👯'],
  brain: ['🧠'],
  'see-no-evil': ['🙈'],
  pen: ['✒', '🖋'],
  chef: ['👨‍🍳'],
  newspaper: ['🗞'],
  family: ['👨‍👩‍👧'],
  telescope: ['🔭'],
  'dotted-face': ['🫥'],
  calendar: ['📅'],
  disc: ['💿'],
  ruler: ['📏'],
  'zipper-mouth': ['🤐'],
  speaking: ['🗣'],
  soap: ['🧼'],
  'crystal-ball': ['🔮'],
  clover: ['🍀'],
  pager: ['📟'],
  dagger: ['🗡'],
  mushroom: ['🍄'],
  banana: ['🍌'],
  trap: ['🪤'],
  clown: ['🤡'],
  detective: ['🕵'],
  map: ['🗺'],
  cards: ['🃏'],
  tag: ['🏷'],
  numbers: ['🔢'],
  chick: ['🐥'],
  // ---------------------------------------------------------------- flags (scripts/ui-icons/flags.ts)
  'flag-de': ['🇩🇪'],
  'flag-at': ['🇦🇹'],
  'flag-ch': ['🇨🇭'],
  'flag-gb': ['🇬🇧'],
  'flag-fr': ['🇫🇷'],
  'flag-es': ['🇪🇸'],
  'flag-it': ['🇮🇹'],
  'flag-nl': ['🇳🇱'],
  'flag-pt': ['🇵🇹'],
  'flag-pl': ['🇵🇱'],
  'flag-se': ['🇸🇪'],
  'flag-dk': ['🇩🇰'],
  'flag-no': ['🇳🇴'],
  'flag-fi': ['🇫🇮'],
  'flag-cz': ['🇨🇿'],
  'flag-tr': ['🇹🇷'],
} as const satisfies Record<string, readonly string[]>;

export type UiIcon = keyof typeof UI_ICONS;

/** Emoji without variation selectors / skin tones, so '⚠️' and '⚠' find the same icon. */
export const bareEmoji = (e: string) => e.replace(/[︎️\u{1F3FB}-\u{1F3FF}]/gu, '');

const BY_EMOJI = new Map<string, UiIcon>(
  (Object.entries(UI_ICONS) as [UiIcon, readonly string[]][]).flatMap(([name, list]) =>
    list.map((e) => [bareEmoji(e), name] as const),
  ),
);

/** The UI icon for an emoji, or null if it has none (it is then shown as an emoji). */
export const uiIconFor = (emoji: string): UiIcon | null =>
  BY_EMOJI.get(bareEmoji(String(emoji).trim())) ?? null;

/** The flag emoji of a country ('de' → 🇩🇪); with a `flag-<country>` icon it shows as pixel art. */
export const flagEmoji = (country: string) =>
  String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/** Splits text into plain parts and emoji that have an icon (for icons inside running text). */
export function splitIcons(text: string): (string | { icon: UiIcon; emoji: string })[] {
  const out: (string | { icon: UiIcon; emoji: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(
    /\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[︎️]?(?:‍\p{Extended_Pictographic}[︎️]?)*/gu,
  )) {
    const icon = uiIconFor(m[0]);
    if (!icon) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ icon, emoji: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
