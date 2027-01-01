import { h } from './dom.js';
import { EMOJI_FONT, emojiFontLoading } from './emoji-font.js';
import { FACE_EMOTIONS, type Pose, type View } from '/shared/items.js';
import { EMOTE_SCALE, type Emote } from '/shared/protocol.js';
import { splitIcons, uiIconFor, type UiIcon } from '/shared/ui-icons.js';
import { bodyAt, isClip, type Clip } from '/shared/avatar/rig.js';
import { imgUrl } from './assets.js';
import { loadedImg, loadImg, outline, shade, type Img, type Look } from '../avatar/core.js';
import { drawHead, faceFor, headOf, type HeadKind } from '../avatar/head.js';
import { AVATAR_W, AVATAR_H, HEAD_Y, K, OX } from '../avatar/paint.js';
import { AvatarSprite, animateSprite } from '../avatar/sprite.js';

/**
 * The pixel avatars of the app (lobby, phone, results, games): elements that paint a player's
 * avatar and repaint when the player changes their look or sends an emote. The painting itself is
 * in ../avatar/ (rig, views, items); games that animate avatars use AvatarSprite directly.
 */
export {
  bevel,
  hexToRgb,
  itemCatalog,
  loadImg,
  outline,
  shade,
  type CatalogItem,
  type Look,
} from '../avatar/core.js';
export { drawHead, faceFor, selfieFor, type HeadKind } from '../avatar/head.js';
export { AVATAR_W, AVATAR_H, HEAD_Y, paintAvatar, toCanvas } from '../avatar/paint.js';
export { AvatarSprite, avatarsLoading, animateSprite, onFrameDrop } from '../avatar/sprite.js';

/** An avatar or face element that repaints itself (see refreshPlayer and reactAvatars). */
export type LiveEl = HTMLElement & {
  ppSetPlayer?: (p: Look) => void;
  ppPose?: (p: Pose | null) => void;
  /** changes the resting pose (shown again once an emote reaction is over) */
  ppBase?: (p: Pose) => void;
  /** the sprite behind an avatar element (avatarEl) */
  ppSprite?: AvatarSprite;
};

export type { Pose };

/**
 * A length of `n` pixels as the screens are designed (1920×1080): on the TV pages `--tv-px` grows with
 * the screen (css/host.css), so it takes the same part of the picture on a 4K TV. Everywhere else
 * it is `n` CSS pixels.
 */
export const tvUnit = (n: number) => `calc(${n} * var(--tv-px, 1px))`;

/** CSS pixels per tvUnit() now: for sizes that are worked out from the window's size. */
export function tvUnitPx(): number {
  const probe = h('div', { style: { position: 'absolute', width: tvUnit(100) } });
  document.body.append(probe);
  const w = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return w || 1;
}

/** Every emotion pose and idle. */
export const POSE_NAMES: Pose[] = ['idle', ...FACE_EMOTIONS, 'disappointed'];
export { FACE_EMOTIONS };

export interface AvatarOptions {
  pose?: Pose;
  /** CSS pixels per logical pixel (on a big TV: tvUnit()) */
  scale?: number;
  /** show the name (and title) */
  name?: boolean;
  cls?: string;
  /** extra resolution for photo heads */
  hd?: number;
  head?: HeadKind;
  gear?: boolean;
  /** acts out emote emotions */
  react?: boolean;
  /** which way the avatar is seen: front (default), back, side (facing right), top */
  view?: View;
  /** @deprecated the old name of `view` */
  facing?: View;
  /** side view facing left */
  mirror?: boolean;
  /** a motion instead of standing in the pose (walk, run …; loops on its own) */
  clip?: Clip;
  /** idle breathing (default: on) */
  idle?: boolean;
}

/** Returns an element with the full-body pixel avatar. */
export function avatarEl(
  player: Look | null | undefined,
  {
    pose = 'idle',
    scale = 4,
    name = false,
    cls = '',
    hd = 1,
    head = 'face',
    gear = true,
    react = true,
    facing,
    view = facing ?? 'front',
    mirror = false,
    clip,
    idle = true,
  }: AvatarOptions = {},
): LiveEl {
  const sprite = new AvatarSprite(player, { k: Math.max(K, hd), head, gear });
  const canvas = sprite.canvas;
  canvas.className = 'px';
  canvas.style.width = tvUnit(AVATAR_W * scale);
  canvas.style.height = tvUnit(AVATAR_H * scale);
  let current = pose;
  const draw = (p: Pose) => {
    current = p;
    sprite.set({
      view,
      mirror,
      pose: p,
      clip: clip && clip !== p && p === pose ? clip : null,
      breathe: idle && p === 'idle',
      t: Date.now() / 1000,
    });
    animateSprite(sprite, sprite.moving || !!clip);
  };
  draw(pose);
  const el: LiveEl = h(
    `div.avatar.pose-${pose}${cls ? `.${cls}` : ''}`,
    { style: { '--s': tvUnit(scale) } },
    h('div.avatar-body', canvas),
  );
  el.ppSprite = sprite;
  if (pose === 'sad' && view === 'front') {
    const [hx, hy] = bodyAt({ clip: 'sad' }).head;
    for (const [dx, delay] of [
      [5, 0],
      [14, 0.5],
    ]) {
      el.append(
        h('div.tear', {
          style: {
            left: tvUnit(((hx - 20) / 2 + OX + dx) * scale),
            top: tvUnit(((hy - 20) / 2 + HEAD_Y + 12) * scale),
            animationDelay: `${delay}s`,
          },
        }),
      );
    }
  }
  if (name) {
    el.append(h('div.avatar-name', player?.name || '?'));
    // always present (empty without a title) so avatars line up at the same height
    el.append(h('div.avatar-title', player?.title?.text || ''));
  }
  // live updates when the player changes their look (gear, selfies …), see refreshPlayer
  if (player?.id && head !== 'mystery') {
    el.dataset.look = player.id;
    el.ppSetPlayer = (p) => {
      player = { ...player, ...p };
      sprite.setLook(player);
      draw(current);
      const nameEl = el.querySelector('.avatar-name');
      if (nameEl) {
        nameEl.textContent = player?.name || '?';
        const titleEl = el.querySelector('.avatar-title');
        if (titleEl) titleEl.textContent = player?.title?.text || '';
      }
    };
  }
  // emote reactions (see reactAvatars): only real players, and only if the caller allows it
  if (player?.id && react && head !== 'mystery') {
    el.dataset.pid = player.id;
    el.ppPose = (p) => {
      el.classList.remove(`pose-${current}`);
      if (clip) {
        // a moving avatar keeps moving, the upper body acts out the emote
        current = p || pose;
        sprite.set({ emote: p && p !== 'idle' ? p : null });
      } else draw(p || pose);
      el.classList.add(`pose-${current}`);
    };
  }
  return el;
}

/** heads painted before (score lists and buzzers make new elements all the time) */
const facePictures = new Map<string, HTMLCanvasElement>();
const FACE_PX = 22 * K;

/** A team's emblem: three heads side by side on a tile in the team's colour (one art pixel = K). */
function paintEmblem(ctx: CanvasRenderingContext2D, color: string) {
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x * K, y * K, w * K, h * K);
  };
  // the tile with its corners cut
  rect(2, 1, 18, 20, color);
  rect(1, 2, 20, 18, color);
  rect(2, 18, 18, 2, shade(color, -0.25));
  const person = (x: number, y: number, c: string) => {
    rect(x + 1, y, 4, 1, c);
    rect(x, y + 1, 6, 4, c);
    rect(x + 1, y + 5, 4, 1, c);
    rect(x, y + 7, 6, 1, c);
    rect(x - 1, y + 8, 8, 3, c);
  };
  const back = shade(color, -0.45);
  person(3, 5, back);
  person(13, 5, back);
  person(8, 7, '#ffffff');
}

/** A head with its outline, as faceEl() shows it (shared: don't draw into it). */
function facePicture(
  player: Look | null | undefined,
  img: Img | null,
  src: string | null,
  pose: Pose,
  view: View,
): HTMLCanvasElement {
  const color = player?.color || '#ff4f9a';
  const head = headOf(player, 'face');
  const hair = !player?.equip?.hair;
  const key = [player?.emblem, color, img && src, head, pose, view, player?.gender, hair].join('|');
  let c = facePictures.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = FACE_PX;
  c.height = FACE_PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  if (player?.emblem) {
    paintEmblem(ctx, color);
    outline(ctx, FACE_PX, FACE_PX);
    facePictures.set(key, c);
    return c;
  }
  const headC = drawHead(color, img, K, head, pose, view, { gender: player?.gender, hair });
  ctx.drawImage(
    headC,
    Math.round((FACE_PX - headC.width) / 2),
    Math.round((FACE_PX - headC.height) / 2),
  );
  outline(ctx, FACE_PX, FACE_PX);
  if (facePictures.size >= 100) facePictures.delete(facePictures.keys().next().value!);
  facePictures.set(key, c);
  return c;
}

/** Just the pixelated head (for profile icons, lists); `size`: pixels (tvUnit()) or a CSS length. */
export function faceEl(
  player: Look | null | undefined,
  size: number | string = 40,
  cls = '',
  pose: Pose = 'idle',
  { react = true, view = 'front' as View } = {},
): HTMLCanvasElement & LiveEl {
  const canvas: HTMLCanvasElement & LiveEl = h(`canvas.px.face${cls ? `.${cls}` : ''}`);
  canvas.width = FACE_PX;
  canvas.height = FACE_PX;
  canvas.style.width = canvas.style.height = typeof size === 'number' ? tvUnit(size) : size;
  let current = pose;
  const paint = (img: Img | null, src: string | null, p: Pose) => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, FACE_PX, FACE_PX);
    ctx.drawImage(facePicture(player, img, src, p, view), 0, 0);
  };
  const draw = (p: Pose) => {
    current = p;
    const src =
      view === 'front' ? faceFor(player, p) : view === 'top' ? null : player?.views?.[view] || null;
    // the pixel face until the selfie is there
    const ready = src ? loadedImg(src) : null;
    paint(ready ?? null, src, p);
    if (src && ready === undefined)
      loadImg(src).then((img) => img && current === p && paint(img, src, p));
  };
  draw(pose);
  if (player?.id) {
    canvas.dataset.look = player.id;
    canvas.ppSetPlayer = (p) => {
      player = { ...player, ...p };
      draw(current);
    };
  }
  if (player?.id && react) {
    canvas.dataset.pid = player.id;
    canvas.ppPose = (p) => draw(p || pose);
  }
  canvas.ppBase = (p) => {
    if (p === pose) return;
    pose = p;
    if (!canvas.dataset.reacting) draw(p);
  };
  return canvas;
}

/** Everything that changes how a player looks. */
export const looksOf = (p: Look | null | undefined) =>
  JSON.stringify([
    p?.name,
    p?.avatar,
    p?.color,
    p?.faces,
    p?.views,
    p?.fits,
    p?.equip,
    p?.title,
    p?.glassesY,
    p?.gender,
  ]);

/**
 * An avatar a game paints on its own canvas (BustSprite): there is no element to find, so it
 * signs up here to get emote reactions and look changes like the avatar elements do.
 */
export interface CanvasAvatar {
  pid: string;
  /** act out an emotion (an emote): returns false while it is still busy with the last one */
  react?(pose: Pose): boolean;
  setPlayer?(p: Look): void;
}
const canvasAvatars = new Set<CanvasAvatar>();
/** Signs a canvas avatar up for reactions and look changes; call the returned function to stop. */
export function liveCanvasAvatar(a: CanvasAvatar): () => void {
  canvasAvatars.add(a);
  return () => canvasAvatars.delete(a);
}

/** Repaints every avatar and face of a player that is on screen (after a profile change). */
export function refreshPlayer(player: Look & { id: string }, root: ParentNode = document) {
  for (const el of root.querySelectorAll<LiveEl>(`[data-look="${CSS.escape(player.id)}"]`))
    el.ppSetPlayer?.(player);
  if (root === document)
    for (const a of canvasAvatars) if (a.pid === player.id) a.setPlayer?.(player);
}

/** Room update: repaints the players whose look changed since `prev` (Map id → player). */
export function refreshChangedPlayers(prev: Map<string, Look>, players: (Look & { id: string })[]) {
  for (const p of players) {
    const old = prev.get(p.id);
    if (old && looksOf(old) !== looksOf(p)) refreshPlayer(p);
  }
}

// ------------------------------------------------------------ emote reactions

/** How long an avatar acts out an emote's emotion. */
export const REACT_MS = 2600;

/**
 * Lets every visible avatar/face of a player act out an emotion for REACT_MS, then return to its
 * pose. While an avatar is still reacting it ignores further emotes – no queue: spamming 😂 then
 * 😡 only shows the laugh. Returns the number of avatars that reacted.
 */
export function reactAvatars(
  pid: string | null | undefined,
  emotion: string | null | undefined,
  root: ParentNode = document,
): number {
  if (
    !pid ||
    !emotion ||
    emotion === 'idle' ||
    !isClip(emotion) ||
    !POSE_NAMES.includes(emotion as Pose)
  )
    return 0;
  let n = 0;
  for (const el of root.querySelectorAll<LiveEl>(`[data-pid="${CSS.escape(pid)}"]`)) {
    const setPose = el.ppPose;
    if (!setPose || el.dataset.reacting || !el.isConnected || el.offsetParent === null) continue;
    el.dataset.reacting = emotion;
    el.classList.add('reacting');
    setPose(emotion as Pose);
    n++;
    setTimeout(() => {
      if (el.isConnected) setPose(null);
      delete el.dataset.reacting;
      el.classList.remove('reacting');
    }, REACT_MS);
  }
  if (root === document)
    for (const a of canvasAvatars) if (a.pid === pid && a.react?.(emotion as Pose)) n++;
  return n;
}

// ------------------------------------------------------------------ crown

const CROWN = [
  'o.....o.....o',
  'y.....y.....y',
  'yy...yyy...yy',
  'yyy.yyyyy.yyy',
  'yyyyyyyyyyyyy',
  'ydrdydbdydgdy',
  'yyyyyyyyyyyyy',
  'ddddddddddddd',
];
const CROWN_COLORS: Record<string, string> = {
  o: '#fff6b0',
  y: '#ffd23f',
  d: '#c8861a',
  r: '#ff3355',
  b: '#3ea0ff',
  g: '#45d06a',
};

/** A small piece of pixel art with a 1-pixel outline, `scale` CSS pixels per pixel. */
function artEl(
  rows: string[],
  colors: Record<string, string>,
  cls: string,
  scale: number,
): HTMLCanvasElement {
  const c = h(`canvas.px.${cls}`);
  const w = rows[0].length + 2;
  const hh = rows.length + 2;
  c.width = w;
  c.height = hh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = colors[ch];
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }),
  );
  outline(ctx, w, hh);
  c.style.width = tvUnit(w * scale);
  c.style.height = tvUnit(hh * scale);
  return c;
}

export function crownEl(scale = 6): HTMLCanvasElement {
  return artEl(CROWN, CROWN_COLORS, 'crown', scale);
}

// ------------------------------------------------------------------ clown hat

/** The loser's hat (e.g. the Dummkopf): a dotted cone with a pom-pom and a ruff. */
const CLOWN_HAT = [
  '......www......',
  '.....wwwww.....',
  '......www......',
  '.......r.......',
  '......rrr......',
  '......ryr......',
  '.....rryrr.....',
  '.....rrrrr.....',
  '....rbbrrrr....',
  '....rbbrrrr....',
  '...rrrrrrggr...',
  '...rrrrrrggr...',
  '..ryyrrrrrrrr..',
  '..ryyrrrrrrrr..',
  '.wwpwwpwwpwwpw.',
  'wpwwpwwpwwpwwpw',
];
const CLOWN_COLORS: Record<string, string> = {
  w: '#fbf8ff',
  r: '#e8323c',
  y: '#ffd23f',
  b: '#3ea0ff',
  g: '#45d06a',
  p: '#ff4f9a',
};
/** Height of the clown hat incl. outline (pixels). */
export const CLOWN_HAT_H = CLOWN_HAT.length + 2;

export function clownHatEl(scale = 6): HTMLCanvasElement {
  return artEl(CLOWN_HAT, CLOWN_COLORS, 'clown-hat', scale);
}

/** Puts the clown hat on a full-body avatar (avatarEl) drawn at `scale`. */
export function wearClownHat(av: HTMLElement, scale: number): HTMLCanvasElement {
  const hat = clownHatEl(scale);
  // the ruff overlaps the top of the head by 4 pixels
  hat.style.top = tvUnit((HEAD_Y - CLOWN_HAT_H + 4) * scale);
  (av.querySelector('.avatar-body') || av).append(hat);
  return hat;
}

// ------------------------------------------------------------------ emoji

/** An icon's size: the attributes, and for css/host.css `--e` (it grows with the TV, like tvUnit()). */
export const sized = (size: number) => ({
  width: size,
  height: size,
  style: { '--e': String(size) },
});

const emojiCache = new Map<string, string>();
/** Renders an emoji into a tiny canvas so it looks like pixel art; returns a data URL. */
export function pixelEmoji(emoji: string, px = 18): string {
  const key = `${emoji}|${px}`;
  if (emojiCache.has(key)) return emojiCache.get(key)!;
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${px - 2}px ${EMOJI_FONT}`;
  ctx.fillText(emoji, px / 2, px / 2 + 1);
  // harden alpha so it looks crisp
  const img = ctx.getImageData(0, 0, px, px);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 100 ? 255 : 0;
  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL();
  if (!emojiFontLoading()) emojiCache.set(key, url);
  return url;
}

/** A UI icon's image: public/img/icons/<name>.svg (made by scripts/ui-icons.ts). */
export const uiIconUrl = (name: string) => imgUrl(`/img/icons/${name}.svg`);

/** An emoji of the interface: its pixel-art UI icon (shared/ui-icons.ts), or the pixelated emoji if it has none. */
export function emojiImg(emoji: string, size = 32, cls = ''): HTMLImageElement {
  const icon = uiIconFor(emoji);
  return h(`img.px.emoji${icon ? '.ui-icon' : ''}${cls ? `.${cls}` : ''}`, {
    src: icon ? uiIconUrl(icon) : pixelEmoji(emoji),
    alt: emoji,
    ...sized(size),
    draggable: 'false',
  });
}

/** A UI icon by name – for icons that have no emoji (shared/ui-icons.ts lists them with `[]`). */
export function iconImg(name: UiIcon, size = 32, cls = ''): HTMLImageElement {
  return h(`img.px.emoji.ui-icon${cls ? `.${cls}` : ''}`, {
    src: uiIconUrl(name),
    alt: '',
    ...sized(size),
    draggable: 'false',
  });
}

/** Always the emoji itself, never a UI icon – for content: emotes, memory cards. */
export function rawEmojiImg(emoji: string, size = 32, cls = ''): HTMLImageElement {
  return h(`img.px.emoji${cls ? `.${cls}` : ''}`, {
    src: pixelEmoji(emoji),
    alt: emoji,
    ...sized(size),
    draggable: 'false',
  });
}

/** Text with its UI-icon emoji as inline icons ("🏆 Final" → [icon, " Final"]); other emoji stay text. */
export function iconText(text: string): (string | HTMLImageElement)[] {
  return splitIcons(String(text)).map((p) =>
    typeof p === 'string' ? p : emojiImg(p.emoji, 16, 'inline'),
  );
}

/** A game's pixel-art icon: public/img/games/<id>.svg (made by scripts/game-icons.ts).
 *  `fallback`: an emoji to show instead if there is no icon file for this game. */
export function gameIcon(id: string, size = 32, fallback = '🎮'): HTMLImageElement {
  const img = h('img.px.emoji.game-icon', {
    src: imgUrl(`/img/games/${encodeURIComponent(id)}.svg`),
    alt: '',
    ...sized(size),
    draggable: 'false',
  }) as HTMLImageElement;
  img.onerror = () => {
    img.onerror = null;
    const icon = uiIconFor(fallback);
    img.src = icon ? uiIconUrl(icon) : pixelEmoji(fallback);
  };
  return img;
}

/** Emote: {type:'emoji', value} or {type:'img', url} */
/** An emote as an image. `tv`: at the resolution of its size – M and L have 2× / 4× the pixels of
 *  S, so every emote's pixels are equally big on the TV. Otherwise (emote bars) at S resolution;
 *  big pictures (they come with more pixels) are shrunk smoothly instead of losing pixels. */
export function emoteImg(
  emote: Emote | null | undefined,
  size = 32,
  cls = '',
  tv = false,
): HTMLElement {
  if (!emote) return h('span');
  const scale = EMOTE_SCALE[emote.size ?? 'S'];
  if (emote.type === 'img') {
    const shrunk = size * (globalThis.devicePixelRatio || 1) < 32 * scale * 0.9;
    return h(`img${shrunk ? '' : '.px'}.emoji${cls ? `.${cls}` : ''}`, {
      src: emote.url,
      alt: emote.name || '',
      ...sized(size),
      draggable: 'false',
    });
  }
  if (tv && scale > 1)
    return h(`img.px.emoji${cls ? `.${cls}` : ''}`, {
      src: pixelEmoji(emote.value || '', 18 * scale),
      alt: emote.value || '',
      ...sized(size),
      draggable: 'false',
    });
  return rawEmojiImg(emote.value || '', size, cls);
}

// ------------------------------------------------------------------ chips

/** Chip values in units, with their colors (main, stripe). */
const CHIP_DENOMS: { v: number; main: string; stripe: string }[] = [
  { v: 1, main: '#e8e4f0', stripe: '#3a7ae0' },
  { v: 5, main: '#e0303a', stripe: '#ffffff' },
  { v: 25, main: '#2aa84a', stripe: '#ffffff' },
  { v: 100, main: '#2a2634', stripe: '#ffd23f' },
  { v: 500, main: '#8a3fd0', stripe: '#ffe0ff' },
  { v: 2500, main: '#f0b820', stripe: '#7a3a10' },
  { v: 10000, main: '#ff7a2a', stripe: '#ffffff' },
  { v: 50000, main: '#2f6fe0', stripe: '#ffd23f' },
];
/** chip size in art pixels: top ellipse radii (seen from 45° above) and edge thickness */
const CHIP_RX = 8;
const CHIP_RY = 4.6;
const CHIP_TH = 3;
const MAX_PER_STACK = 8;
/** more piles are not drawn (the amount is printed next to them anyway) */
const MAX_PILES = 12;

/**
 * How many chips of each value show an amount (in units) – exactly. From the smallest value up,
 * every value gets up to a pile or two of chips before the rest goes to the next bigger one:
 * more money means more, and more colorful, piles.
 */
function chipCounts(units: number): number[] {
  const counts = CHIP_DENOMS.map(() => 0);
  const per = Math.max(3, Math.min(MAX_PER_STACK * 2, Math.round(2 * Math.sqrt(units))));
  let rest = units;
  for (let i = 0; i < CHIP_DENOMS.length - 1 && rest > 0; i++) {
    const d = CHIP_DENOMS[i].v;
    const r = CHIP_DENOMS[i + 1].v / d;
    // what the bigger chips can't show, plus whole groups of r while the pile allows it
    let c = (rest / d) % r;
    while (c + r <= per && (c + r) * d <= rest) c += r;
    counts[i] = c;
    rest -= c * d;
  }
  counts[CHIP_DENOMS.length - 1] = rest / CHIP_DENOMS[CHIP_DENOMS.length - 1].v;
  return counts;
}

/** Paints one chip with the centre of its top at (cx, cy). */
function paintChip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  main: string,
  stripe: string,
) {
  const px = (x: number, y: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, 1);
  };
  const side = shade(main, -0.3);
  const sideStripe = shade(stripe, -0.2);
  const inner = shade(main, 0.18);
  for (let y = Math.floor(cy - CHIP_RY - 1); y <= cy + CHIP_RY + CHIP_TH + 1; y++) {
    for (let x = Math.floor(cx - CHIP_RX - 1); x <= cx + CHIP_RX + 1; x++) {
      const nx = (x + 0.5 - cx) / CHIP_RX;
      const ny = (y + 0.5 - cy) / CHIP_RY;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d <= 1) {
        const a = Math.atan2(ny, nx);
        if (d > 0.88 && ny < -0.2) px(x, y, shade(main, 0.35));
        else if (d > 0.62) px(x, y, Math.floor(((a + Math.PI) / Math.PI) * 4) % 2 ? main : stripe);
        else if (d > 0.5) px(x, y, side);
        else px(x, y, inner);
        continue;
      }
      // the edge below the top: inside the ellipse moved down by 1…CHIP_TH
      let dy = 0;
      for (let k = 1; k <= CHIP_TH; k++)
        if (nx * nx + ((y + 0.5 - cy - k) / CHIP_RY) ** 2 <= 1) {
          dy = k;
          break;
        }
      if (!dy || y + 0.5 < cy) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, nx)));
      const isBottom = nx * nx + ((y + 1.5 - cy - CHIP_TH) / CHIP_RY) ** 2 > 1;
      px(
        x,
        y,
        isBottom ? shade(main, -0.55) : a % (Math.PI / 3) < Math.PI / 10 ? sideStripe : side,
      );
    }
  }
}

/** every chip once, on a canvas of CHIP_W × CHIP_H with its top's centre at (CHIP_X, CHIP_Y) */
const chipPictures: HTMLCanvasElement[] = [];
const CHIP_X = CHIP_RX + 2;
const CHIP_Y = 6.4;
const CHIP_W = 2 * CHIP_X;
const CHIP_H = 17;
function chipPicture(d: number): HTMLCanvasElement {
  let c = chipPictures[d];
  if (!c) {
    c = chipPictures[d] = document.createElement('canvas');
    c.width = CHIP_W;
    c.height = CHIP_H;
    const { main, stripe } = CHIP_DENOMS[d];
    paintChip(c.getContext('2d')!, CHIP_X, CHIP_Y, main, stripe);
  }
  return c;
}

/**
 * Poker chips seen from 45° above: an amount is broken down into chips of several values, stacked
 * in several piles (more money, more piles). `unit` = value of the smallest chip; `scale` = CSS px
 * per logical pixel (one art pixel is half of that).
 */
export function chipStack(amount: number, scale = 3, unit = 50): HTMLCanvasElement {
  const units = amount <= 0 ? 0 : Math.max(1, Math.round(amount / Math.max(1, unit)));
  const counts = chipCounts(units);
  const piles: number[][] = [];
  for (let i = CHIP_DENOMS.length - 1; i >= 0; i--) {
    for (let n = counts[i]; n > 0 && piles.length < MAX_PILES; n -= MAX_PER_STACK)
      piles.push(Array(Math.min(MAX_PER_STACK, n)).fill(i));
  }
  // piles in rows of up to 4, the back rows a bit higher and shifted (drawn first)
  const perRow =
    piles.length <= 4
      ? Math.max(1, piles.length)
      : piles.length <= 6
        ? 3
        : piles.length <= 10
          ? Math.ceil(piles.length / 2)
          : 6;
  const rows = Math.ceil(piles.length / perRow) || 1;
  const stepX = CHIP_RX * 2 + 2;
  const rowDy = 11;
  const w = perRow * stepX + (rows > 1 ? stepX / 2 : 0) + 4;
  const tallest = Math.max(1, ...piles.map((p) => p.length));
  const hh = Math.ceil(CHIP_RY * 2 + CHIP_TH + (tallest - 1) * CHIP_TH + (rows - 1) * rowDy + 4);
  const c = document.createElement('canvas');
  c.className = 'px chips';
  c.width = w;
  c.height = hh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  for (let row = rows - 1; row >= 0; row--) {
    const inRow = piles.slice(row * perRow, row * perRow + perRow);
    inRow.forEach((pile, col) => {
      const cx =
        2 +
        CHIP_RX +
        col * stepX +
        (row % 2 ? stepX / 2 : 0) +
        ((perRow - inRow.length) * stepX) / 2;
      const base = hh - 2 - CHIP_TH - CHIP_RY - (rows - 1 - row) * rowDy;
      pile.forEach((d, k) =>
        ctx.drawImage(
          chipPicture(d),
          Math.round(cx - CHIP_X),
          Math.round(base - k * CHIP_TH - CHIP_Y),
        ),
      );
    });
  }
  outline(ctx, w, hh);
  c.style.width = tvUnit((w * scale) / 2);
  c.style.height = tvUnit((hh * scale) / 2);
  return c;
}
