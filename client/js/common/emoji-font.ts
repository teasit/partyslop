/**
 * Emoji are drawn with the font of the device – and a bare Linux box behind the TV (Raspberry Pi OS
 * Lite) has none: emotes and category icons were empty boxes there. Such a device gets ours, Noto
 * Color Emoji (2 MB, npm `@fontsource/noto-color-emoji`), before the page draws anything. A device
 * that has its own never loads it.
 */
const FAMILY = 'PartyEmoji';
/**
 * The same font for running text (pixel.css), only for what is an emoji by itself: ✔ ▶ ♠ ⚙ … in a
 * text stay signs in the colour of the text.
 */
const TEXT_FAMILY = 'PartyEmojiText';
const TEXT_RANGE =
  'U+1F000-1FAFF, U+200D, U+FE0F, U+231A-231B, U+23E9-23EC, U+23F0, U+23F3, U+25FD-25FE, ' +
  'U+2614-2615, U+2648-2653, U+267F, U+2693, U+26A1, U+26AA-26AB, U+26BD-26BE, U+26C4-26C5, ' +
  'U+26CE, U+26D4, U+26EA, U+26F2-26F3, U+26F5, U+26FA, U+26FD, U+2705, U+270A-270B, U+2728, ' +
  'U+274C, U+274E, U+2753-2755, U+2757, U+2795-2797, U+27B0, U+27BF, U+2B1B-2B1C, U+2B50, U+2B55';
const FONT_URL = '/fonts/noto-color-emoji-emoji-400-normal.woff2';
/** the page starts without the emoji rather than wait longer than this for them */
const MAX_WAIT = 10_000;

/** For a canvas `font`: the device's own emoji first, then ours. */
export const EMOJI_FONT = `"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla","${FAMILY}",sans-serif`;

/** Old and new: a system that was not updated for years has the first, but not the second. */
const PROBES = ['💩', '🪩'];

/** Does it draw this emoji in colour? (White text: a missing one is a white box or a white outline.) */
function hasEmoji(emoji: string): boolean {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `18px ${EMOJI_FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  ctx.fillText(emoji, 0, 2);
  const { data } = ctx.getImageData(0, 0, 24, 24);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = data.subarray(i, i + 4);
    if (a > 200 && Math.max(r, g, b) - Math.min(r, g, b) > 40) return true;
  }
  return false;
}

let loading = false;
/** Our font is still on its way: what is drawn now may lack its emoji (so don't keep it). */
export const emojiFontLoading = () => loading;

/** Loads our emoji font if the device needs it. Await it before the first emoji is drawn; never fails. */
export async function loadEmojiFont(): Promise<void> {
  if (PROBES.every(hasEmoji)) return;
  // the format of the font (COLRv1): a browser without it would draw nothing
  if (!CSS.supports('font-tech(color-COLRv1)')) return;
  loading = true;
  const loaded = addFonts().then(
    () => void (loading = false),
    (e) => console.warn('emoji font', e),
  );
  await Promise.race([loaded, new Promise((r) => setTimeout(r, MAX_WAIT))]);
}

async function addFonts() {
  const r = await fetch(FONT_URL);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const file = await r.arrayBuffer();
  const fonts = [
    new FontFace(FAMILY, file),
    new FontFace(TEXT_FAMILY, file, { unicodeRange: TEXT_RANGE }),
  ];
  for (const f of await Promise.all(fonts.map((f) => f.load()))) document.fonts.add(f);
}
