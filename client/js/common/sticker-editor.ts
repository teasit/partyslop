import { closeOnBack } from './back.js';
import { h, clear, append } from './dom.js';
import { t } from './i18n.js';
import { EMOJI_FONT } from './emoji-font.js';
import { emojiImg } from './pixel.js';
import { useCss } from './ui.js';

/**
 * The sticker editor (think WhatsApp stickers), shared by profile selfies and custom emotes:
 * a square frame; the picture under it can be moved, zoomed and turned; cut out with an oval or a
 * lasso, rubbed out and brought back with a brush, or a green / blue screen keyed out (no AI, a
 * colour key on every frame); on top: drawings, text and emoji stickers; a white sticker outline. Animated pictures (GIF, animated WebP) keep playing – every frame gets
 * the same edit. A live preview shows the pixelated result at its real size.
 *
 * Everything is described in frame units (0…F); the cut-out mask lives in picture space, so it
 * moves with the picture. The project can be stored and opened again later.
 */

/** frame units */
const F = 1000;
/** the stage shows this much (of F) around the frame */
const M = 0.14;
/** longest side of the working picture: stills, animations (all frames are kept in memory) */
const MAX_SRC = 1024;
const MAX_SRC_ANIM = 384;
const MAX_FRAMES = 150;
/** resolution of the cut-out mask (picture space) and of the drawing layer (frame space) */
const MASK_RES = 512;
const DRAW_RES = 512;
const UNDO = 30;
const COLORS = [
  '#ffffff',
  '#0d0820',
  '#ff4057',
  '#ff9a3c',
  '#ffd23f',
  '#6fdc4a',
  '#3ee0d0',
  '#4a8cff',
  '#b36bff',
  '#ff4f9a',
];
const STICKERS = [
  '😂',
  '🤣',
  '😍',
  '😎',
  '🤔',
  '😮',
  '😱',
  '😡',
  '😢',
  '🙄',
  '🥳',
  '😴',
  '🤯',
  '🥺',
  '😈',
  '🤡',
  '❤️',
  '💔',
  '🔥',
  '✨',
  '⭐',
  '💯',
  '💥',
  '💦',
  '💤',
  '❓',
  '❗',
  '👍',
  '👎',
  '👏',
  '🙌',
  '💪',
  '🎉',
  '🎈',
  '👑',
  '🕶️',
  '🎩',
  '💀',
  '👻',
  '💩',
  '🐐',
  '🍕',
  '🍺',
  '🎮',
  '🏆',
  '🌈',
  '☀️',
  '⚡',
];

export interface StickerItem {
  kind: 'text' | 'emoji';
  text: string;
  color: string;
  /** centre and font size in frame units, rotation in radians */
  x: number;
  y: number;
  size: number;
  rot: number;
}

/** The greenscreen: a background colour taken out of every frame. Sliders 0…100. */
export interface ChromaKey {
  /** the colour to remove (RGB) */
  color: [number, number, number];
  /** how far from it a colour still goes */
  tol: number;
  /** the soft edge beyond that */
  soft: number;
  /** how much of the colour's cast is taken off what stays (green fringe on hair) */
  spill: number;
}

export interface StickerProject {
  v: 1;
  /** the picture: centre and width in frame units, rotation in radians */
  img: { x: number; y: number; w: number; rot: number };
  /** PNG data URL, picture space (alpha = what stays); null: everything */
  mask: string | null;
  /** PNG data URL of the drawing layer (frame space) */
  draw: string | null;
  items: StickerItem[];
  outline: boolean;
  /** animated picture as a still (its first frame) */
  still: boolean;
  /** greenscreen (missing in older projects) */
  key?: ChromaKey | null;
  /** animations: the first and last frame kept (missing: all) */
  cut?: [number, number] | null;
}

export interface StickerOptions {
  /** the picture */
  source: Blob;
  title: string;
  /** pixels of the result (square) */
  outSize: number;
  /** pixels of the live preview (the size in the game) */
  previewSize: number;
  /** keep animations (else: the first frame) */
  animated?: boolean;
  /** a stored project (edit again) */
  project?: StickerProject | null;
  /** the tool to start with (selfies: the oval) */
  tool?: Tool;
  /** cut the result down to what is left (selfies: the face fills the avatar) */
  trim?: boolean;
}

export interface StickerResult {
  /** PNG; animated: the frames below each other (outSize × outSize·frames) */
  blob: Blob;
  frames: number;
  /** ms per frame */
  delays: number[];
  project: StickerProject;
  /** false: nothing was touched (the picture can be used as it is) */
  changed: boolean;
}

type Tool = 'move' | 'oval' | 'lasso' | 'erase' | 'restore' | 'key' | 'draw' | 'text' | 'emoji';
type Pt = { x: number; y: number };
type Src = HTMLCanvasElement | ImageBitmap;

interface Frames {
  list: Src[];
  delays: number[];
  W: number;
  H: number;
}

const canvas = (w: number, hh: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(hh));
  return c;
};

/** Downscales a frame to the working size (a canvas – ImageBitmaps of video frames can't be kept). */
function shrink(src: CanvasImageSource, w: number, hh: number, max: number): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(w, hh));
  const c = canvas(w * k, hh * k);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/**
 * The pixels of a decoded frame, copied to memory before the frame is closed. Drawing the frame
 * straight onto a canvas and closing it right after lets Chrome hand the frame's (GPU) buffer to
 * the next frame before the drawing is done – parts of a later frame end up in this one: streaks
 * and lines where the picture moves. copyTo() is finished when it returns.
 */
async function framePixels(image: VideoFrame): Promise<HTMLCanvasElement> {
  const w = image.displayWidth;
  const hh = image.displayHeight;
  const c = canvas(w, hh);
  const ctx = c.getContext('2d')!;
  try {
    const rect = image.visibleRect ?? undefined;
    const data = new Uint8ClampedArray(w * hh * 4);
    if (!rect || rect.width !== w || rect.height !== hh) throw new Error('scaled frame');
    await image.copyTo(data, { rect, format: 'RGBA', layout: [{ offset: 0, stride: w * 4 }] });
    ctx.putImageData(new ImageData(data, w, hh), 0, 0);
  } catch {
    // older browsers (no format conversion): a bitmap of the frame, made before it is closed
    const bmp = await createImageBitmap(image);
    ctx.drawImage(bmp, 0, 0, w, hh);
    bmp.close();
  }
  return c;
}

/** All frames of an animated picture (WebCodecs), else the picture itself. */
async function decode(blob: Blob, animated: boolean): Promise<Frames> {
  if (animated && typeof ImageDecoder !== 'undefined' && /gif|webp|png|avif/i.test(blob.type)) {
    try {
      const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
      await dec.tracks.ready;
      const n = Math.min(dec.tracks.selectedTrack?.frameCount ?? 1, MAX_FRAMES);
      if (n > 1) {
        const list: Src[] = [];
        const delays: number[] = [];
        for (let i = 0; i < n; i++) {
          const { image } = await dec.decode({ frameIndex: i });
          const pixels = await framePixels(image);
          list.push(shrink(pixels, pixels.width, pixels.height, MAX_SRC_ANIM));
          delays.push(Math.max(20, Math.round((image.duration ?? 100_000) / 1000)));
          image.close();
        }
        dec.close();
        return { list, delays, W: list[0].width, H: list[0].height };
      }
      dec.close();
    } catch {
      /* not decodable this way – as a still */
    }
  }
  let bmp: ImageBitmap | HTMLImageElement;
  try {
    // applies the EXIF orientation of photos
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(blob);
    bmp = new Image();
    await new Promise((res, rej) => {
      (bmp as HTMLImageElement).onload = res;
      (bmp as HTMLImageElement).onerror = rej;
      (bmp as HTMLImageElement).src = url;
    });
  }
  const c = shrink(bmp, bmp.width, bmp.height, MAX_SRC);
  if ('close' in bmp) bmp.close();
  return { list: [c], delays: [100], W: c.width, H: c.height };
}

const GREEN: ChromaKey['color'] = [0, 190, 70];
const BLUE: ChromaKey['color'] = [20, 70, 230];
const KEY_DEFAULTS = { tol: 35, soft: 25, spill: 60 };

/** Cb / Cr of a colour (YCbCr without the brightness): a screen in sun and shade is one colour. */
const chroma = (r: number, g: number, b: number): [number, number] => [
  -0.168736 * r - 0.331264 * g + 0.5 * b,
  0.5 * r - 0.418688 * g - 0.081312 * b,
];

/**
 * Keys a colour out of a frame: alpha by the distance from the key colour – in chroma for a
 * coloured screen (the shading of the cloth doesn't matter), in RGB for a grey/white/black
 * background (there chroma can't tell it from grey parts of the subject). Spill: what stays near
 * the key colour loses its cast (the key's strongest channel is pulled down to the others).
 */
export function chromaKey(
  src: CanvasImageSource & { width: number; height: number },
  k: ChromaKey,
) {
  const c = canvas(src.width, src.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const [kr, kg, kb] = k.color;
  const [kcb, kcr] = chroma(kr, kg, kb);
  const grey = Math.hypot(kcb, kcr) < 40;
  const tol = k.tol * 1.2;
  const soft = 1 + k.soft * 0.8;
  const spill = k.spill / 100;
  // the key's strongest channel (green screen: green)
  const dom = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0;
  const reach = tol + soft + 60;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const dist = grey
      ? Math.hypot(r - kr, g - kg, b - kb) * 0.6
      : Math.hypot(
          -0.168736 * r - 0.331264 * g + 0.5 * b - kcb,
          0.5 * r - 0.418688 * g - 0.081312 * b - kcr,
        );
    if (dist < tol + soft)
      d[i + 3] = dist <= tol ? 0 : Math.round(d[i + 3] * ((dist - tol) / soft));
    if (spill && !grey && dist < reach && d[i + 3]) {
      const v = d[i + dom];
      const lim = Math.max(d[i + ((dom + 1) % 3)], d[i + ((dom + 2) % 3)]);
      if (v > lim) {
        const w = dist <= tol + soft ? 1 : 1 - (dist - tol - soft) / (reach - tol - soft);
        d[i + dom] = Math.round(v - (v - lim) * spill * w);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The colour of the border of a picture (median per channel) – usually the screen. */
function borderColor(src: HTMLCanvasElement): ChromaKey['color'] {
  const ctx = src.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: hh } = src;
  const px: number[][] = [[], [], []];
  const take = (x: number, y: number, cw: number, ch: number) => {
    const d = ctx.getImageData(x, y, cw, ch).data;
    for (let i = 0; i < d.length; i += 16)
      if (d[i + 3] > 200) for (let c = 0; c < 3; c++) px[c].push(d[i + c]);
  };
  const b = Math.max(1, Math.round(Math.min(w, hh) * 0.03));
  take(0, 0, w, b);
  take(0, hh - b, w, b);
  take(0, 0, b, hh);
  take(w - b, 0, b, hh);
  if (!px[0].length) return GREEN;
  const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  return [median(px[0]), median(px[1]), median(px[2])];
}

function loadInto(url: string | null, c: HTMLCanvasElement): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      res(true);
    };
    img.onerror = () => res(false);
    img.src = url;
  });
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'),
  );

/** Opens the editor; resolves with the result, or null when cancelled. */
export async function stickerEditor(opts: StickerOptions): Promise<StickerResult | null> {
  useCss('/css/sticker.css');
  const fr = await decode(opts.source, !!opts.animated);
  const { W, H } = fr;
  const anim = fr.list.length > 1;
  // the pixel font for text stickers
  try {
    await document.fonts.load('32px PressStart');
  } catch {
    /* falls back to monospace */
  }

  // ----------------------------------------------------------------- state
  const fit = (): StickerProject['img'] => ({
    x: F / 2,
    y: F / 2,
    w: W >= H ? F : (F * W) / H,
    rot: 0,
  });
  const st = {
    img: fit(),
    items: [] as StickerItem[],
    outline: false,
    still: !opts.animated,
    key: null as ChromaKey | null,
    /** animations: first and last frame kept (null: all) */
    cut: null as [number, number] | null,
  };
  const mk = Math.min(1, MASK_RES / Math.max(W, H));
  let mask: HTMLCanvasElement | null = null;
  const drawC = canvas(DRAW_RES, DRAW_RES);
  let drawn = false;
  const p = opts.project;
  if (p?.v === 1) {
    st.img = { ...p.img };
    st.items = (p.items || []).map((x) => ({ ...x }));
    st.outline = !!p.outline;
    st.still = !opts.animated || !!p.still;
    st.key = p.key ? { ...p.key, color: [...p.key.color] as ChromaKey['color'] } : null;
    const last = fr.list.length - 1;
    if (Array.isArray(p.cut) && anim) {
      const a = Math.max(0, Math.min(last, Math.round(Number(p.cut[0]) || 0)));
      const b = Math.max(a, Math.min(last, Math.round(Number(p.cut[1]) || last)));
      st.cut = a === 0 && b === last ? null : [a, b];
    }
    if (p.mask) {
      mask = canvas(W * mk, H * mk);
      if (!(await loadInto(p.mask, mask))) mask = null;
    }
    drawn = await loadInto(p.draw, drawC);
  }

  let tool: Tool = opts.tool ?? 'move';
  let selected: StickerItem | null = null;
  const oval = { x: F / 2, y: F * 0.48, rx: F * 0.36, ry: F * 0.45 };
  let lasso: Pt[] = [];
  let brush = 60;
  let pen = { color: COLORS[2], size: 14 };
  let textColor = COLORS[0];
  let hover: Pt | null = null;

  // ----------------------------------------------------------------- undo
  type Snap = {
    st: string;
    mask: HTMLCanvasElement | null;
    draw: HTMLCanvasElement;
    drawn: boolean;
  };
  const undo: Snap[] = [];
  let edits = 0;
  const clone = (c: HTMLCanvasElement) => {
    const d = canvas(c.width, c.height);
    d.getContext('2d')!.drawImage(c, 0, 0);
    return d;
  };
  function snapshot() {
    edits++;
    undo.push({ st: JSON.stringify(st), mask: mask && clone(mask), draw: clone(drawC), drawn });
    if (undo.length > UNDO) undo.shift();
    undoBtn.disabled = false;
  }
  function doUndo() {
    const s = undo.pop();
    if (!s) return;
    Object.assign(st, JSON.parse(s.st));
    mask = s.mask;
    const ctx = drawC.getContext('2d')!;
    ctx.clearRect(0, 0, DRAW_RES, DRAW_RES);
    ctx.drawImage(s.draw, 0, 0);
    drawn = s.drawn;
    selected = null;
    undoBtn.disabled = !undo.length;
    syncControls();
    dirty();
  }

  // ----------------------------------------------------------------- geometry
  /** picture space → frame units */
  const imgMatrix = () =>
    new DOMMatrix()
      .translate(st.img.x, st.img.y)
      .rotate((st.img.rot * 180) / Math.PI)
      .scale(st.img.w / W)
      .translate(-W / 2, -H / 2);

  /** mask space (MASK_RES) → frame units */
  const maskMatrix = () => imgMatrix().scale(1 / mk);

  function ensureMask(): HTMLCanvasElement {
    if (!mask) {
      mask = canvas(W * mk, H * mk);
      const ctx = mask.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, mask.width, mask.height);
    }
    return mask;
  }

  /** Paints on the mask in frame units: keep only inside a path, rub out, or bring back. */
  function onMask(fn: (ctx: CanvasRenderingContext2D) => void, op: GlobalCompositeOperation) {
    const ctx = ensureMask().getContext('2d')!;
    ctx.save();
    ctx.setTransform(maskMatrix().inverse());
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    fn(ctx);
    ctx.restore();
  }

  const measure = canvas(4, 4).getContext('2d')!;
  const itemFont = (it: StickerItem, px: number) =>
    it.kind === 'emoji' ? `${px}px ${EMOJI_FONT}` : `${px}px PressStart, monospace`;
  /** half width / height of an item (frame units) */
  function itemHalf(it: StickerItem): Pt {
    measure.font = itemFont(it, 100);
    const w = (measure.measureText(it.text).width / 100) * it.size;
    return { x: w / 2 + it.size * 0.15, y: it.size * 0.6 };
  }
  function hitItem(pt: Pt): StickerItem | null {
    for (let i = st.items.length - 1; i >= 0; i--) {
      const it = st.items[i];
      const c = Math.cos(-it.rot);
      const s = Math.sin(-it.rot);
      const dx = pt.x - it.x;
      const dy = pt.y - it.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      const half = itemHalf(it);
      if (Math.abs(lx) <= half.x && Math.abs(ly) <= half.y) return it;
    }
    return null;
  }

  // ----------------------------------------------------------------- rendering
  const scratch = new Map<string, HTMLCanvasElement>();
  function sc(name: string, w: number, hh = w) {
    let c = scratch.get(name);
    if (!c || c.width !== w || c.height !== hh) scratch.set(name, (c = canvas(w, hh)));
    const ctx = c.getContext('2d')!;
    // a reused canvas keeps its context state (the outline leaves 'source-in' behind)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, c.width, c.height);
    return c;
  }

  /** The picture (cut out) in a canvas of w×hh pixels, with `m` mapping frame units to pixels. */
  function pictureLayer(name: string, w: number, hh: number, m: DOMMatrix, src: Src) {
    const c = sc(name, w, hh);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(m.multiply(imgMatrix()));
    ctx.drawImage(src, 0, 0, W, H);
    if (mask) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    return c;
  }

  function drawItem(ctx: CanvasRenderingContext2D, it: StickerItem, k: number) {
    ctx.save();
    ctx.translate(it.x * k, it.y * k);
    ctx.rotate(it.rot);
    const px = it.size * k;
    ctx.font = itemFont(it, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (it.kind === 'text') {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, px * 0.28);
      ctx.strokeStyle = it.color === '#0d0820' ? '#ffffff' : '#0d0820';
      ctx.strokeText(it.text, 0, 0);
      ctx.fillStyle = it.color;
    }
    ctx.fillText(it.text, 0, px * (it.kind === 'emoji' ? 0.06 : 0));
    ctx.restore();
  }

  /** The finished frame: picture, drawing, stickers, outline – size×size pixels. */
  function compose(size: number, src: Src, name = 'out'): HTMLCanvasElement {
    const k = size / F;
    const pic = pictureLayer(`${name}-pic`, size, size, new DOMMatrix().scale(k), src);
    const c = sc(`${name}-all`, size);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pic, 0, 0);
    if (drawn) ctx.drawImage(drawC, 0, 0, size, size);
    for (const it of st.items) drawItem(ctx, it, k);
    if (!st.outline) return c;
    // the sticker border: the shape in white, drawn around it
    const white = sc(`${name}-white`, size);
    const wctx = white.getContext('2d')!;
    wctx.drawImage(c, 0, 0);
    wctx.globalCompositeOperation = 'source-in';
    wctx.fillStyle = '#ffffff';
    wctx.fillRect(0, 0, size, size);
    const out = sc(`${name}-outline`, size);
    const octx = out.getContext('2d')!;
    const r = Math.max(1, size * 0.03);
    for (let a = 0; a < 16; a++)
      octx.drawImage(white, Math.cos((a / 8) * Math.PI) * r, Math.sin((a / 8) * Math.PI) * r);
    octx.drawImage(c, 0, 0);
    return out;
  }

  // ----------------------------------------------------------------- DOM
  const stageCv = h('canvas.sticker-canvas');
  const stageWrap = h('div.sticker-stage', stageCv);
  // shown at least 64 px, never shrunk (a 128 px preview keeps all its pixels)
  const previewCss = `${Math.max(64, opts.previewSize)}px`;
  const preview = h('canvas.sticker-preview', {
    width: opts.previewSize,
    height: opts.previewSize,
    style: { width: previewCss, height: previewCss },
  });
  const optsRow = h('div.sticker-options');
  const toolBtns = new Map<Tool, HTMLButtonElement>();
  const TOOLS: [Tool, string][] = [
    ['move', '✋'],
    ['oval', '⭕'],
    ['lasso', '✂️'],
    ['erase', '🧽'],
    ['restore', '🩹'],
    ['key', '🟩'],
    ['draw', '✏️'],
    ['text', '🔤'],
    ['emoji', '😀'],
  ];
  const toolbar = h(
    'div.sticker-tools',
    TOOLS.map(([id, icon]) => {
      const b = h(
        'button.btn.ghost.small.sticker-tool',
        { title: t(`sticker.tools.${id}`), onclick: () => setTool(id) },
        emojiImg(icon, 20),
        h('span', t(`sticker.tools.${id}`)),
      );
      toolBtns.set(id, b);
      return b;
    }),
  );
  const undoBtn = h(
    'button.btn.small.ghost',
    { title: t('sticker.undo'), disabled: true, onclick: doUndo },
    '↶ ',
    t('sticker.undo'),
  );
  const outlineBtn = h('button.btn.ghost.small', {
    onclick: () => {
      snapshot();
      st.outline = !st.outline;
      syncControls();
      dirty();
    },
  });
  const animBtn = anim
    ? h('button.btn.ghost.small', {
        onclick: () => {
          snapshot();
          st.still = !st.still;
          syncControls();
          dirty();
        },
      })
    : null;
  /** animations: start and end of the GIF (two sliders; dragging one shows that frame) */
  const cutBox = h('div.sticker-cut');
  /** a frame shown instead of the animation while a cut slider is dragged */
  let scrub: number | null = null;
  const cutRange = (): [number, number] => st.cut ?? [0, fr.list.length - 1];
  const secs = (from: number, to: number) =>
    (fr.delays.slice(from, to).reduce((a, b) => a + b, 0) / 1000).toFixed(2);
  function renderCut() {
    clear(cutBox);
    cutBox.classList.toggle('hidden', !anim || st.still);
    if (!anim || st.still) return;
    const last = fr.list.length - 1;
    const info = h('span.muted');
    const allBtn = h(
      'button.btn.small.ghost',
      {
        onclick: () => {
          snapshot();
          st.cut = null;
          renderCut();
          dirty();
        },
      },
      t('sticker.cutAll'),
    );
    const sliders: HTMLInputElement[] = [];
    // the sliders stay while one is dragged: only their values and the text change
    const sync = () => {
      const [a, b] = cutRange();
      sliders[0].value = String(a);
      sliders[1].value = String(b);
      info.textContent = t('sticker.cutInfo', {
        from: secs(0, a),
        to: secs(0, b + 1),
        length: secs(a, b + 1),
      });
      allBtn.classList.toggle('hidden', !st.cut);
    };
    const range = (which: 0 | 1) => {
      const s = h('input.sticker-slider', {
        type: 'range',
        min: '0',
        max: String(last),
        step: '1',
      });
      let snapped = false;
      s.addEventListener('input', () => {
        if (!snapped) {
          snapshot();
          snapped = true;
        }
        const r = cutRange();
        const v = Number(s.value);
        // the other end moves along: at least one frame stays
        r[which] = v;
        if (which === 0 && r[1] < v) r[1] = v;
        if (which === 1 && r[0] > v) r[0] = v;
        st.cut = r[0] === 0 && r[1] === last ? null : [r[0], r[1]];
        scrub = v;
        sync();
        dirty();
      });
      const release = () => {
        snapped = false;
        scrub = null;
        t0 = performance.now();
        dirty();
      };
      s.addEventListener('change', release);
      s.addEventListener('pointerup', release);
      sliders.push(s);
      return s;
    };
    cutBox.append(
      h('b', emojiImg('✂️', 14), ` ${t('sticker.cutTitle')}`),
      h('label.sticker-field', h('span', t('sticker.cutStart')), range(0)),
      h('label.sticker-field', h('span', t('sticker.cutEnd')), range(1)),
      h('div.row.wrap.sticker-cut-info', info, allBtn),
    );
    sync();
  }
  const doneBtn = h('button.btn.green', { onclick: finish }, t('sticker.done'));
  const overlay = h(
    'div.sticker',
    { tabindex: '-1' },
    h(
      'div.sticker-top',
      h('h3', opts.title),
      h('div.sticker-preview-box', preview, h('span.muted', `${opts.previewSize}px`)),
    ),
    h(
      'div.sticker-body',
      stageWrap,
      h(
        'div.sticker-side',
        toolbar,
        optsRow,
        cutBox,
        h(
          'div.row.wrap.sticker-global',
          outlineBtn,
          animBtn,
          undoBtn,
          h(
            'button.btn.small.ghost',
            {
              onclick: () => {
                snapshot();
                st.img = fit();
                st.items = [];
                st.outline = false;
                st.key = null;
                st.cut = null;
                mask = null;
                drawC.getContext('2d')!.clearRect(0, 0, DRAW_RES, DRAW_RES);
                drawn = false;
                selected = null;
                syncControls();
                dirty();
              },
            },
            t('sticker.reset'),
          ),
        ),
      ),
    ),
    h(
      'div.row.sticker-actions',
      h('button.btn.ghost', { onclick: () => done(null) }, t('common.cancel')),
      h('div.grow'),
      doneBtn,
    ),
  );
  document.body.append(overlay);
  closeOnBack(overlay, () => done(null));
  overlay.focus();

  function slider(
    label: string,
    min: number,
    max: number,
    get: () => number,
    set: (v: number) => void,
    step = 1,
  ) {
    const s = h('input.sticker-slider', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(get()),
    });
    let snapped = false;
    s.addEventListener('pointerdown', () => {
      snapped = false;
    });
    s.addEventListener('input', () => {
      if (!snapped) {
        snapshot();
        snapped = true;
      }
      set(Number(s.value));
      dirty();
    });
    s.addEventListener('change', () => {
      snapped = false;
    });
    return h('label.sticker-field', h('span', label), s);
  }

  function swatches(get: () => string, set: (c: string) => void) {
    const row = h('div.sticker-swatches');
    const draw = () => {
      clear(row);
      for (const c of COLORS)
        row.append(
          h(`button.sticker-swatch${get() === c ? '.on' : ''}`, {
            style: { background: c },
            title: c,
            onclick: () => {
              set(c);
              draw();
            },
          }),
        );
    };
    draw();
    return row;
  }

  function addItem(it: StickerItem) {
    snapshot();
    st.items.push(it);
    selected = it;
    setTool('move');
  }

  /** The options of the current tool (and of the selected sticker). */
  function renderOptions() {
    const el = clear(optsRow);
    el.append(h('div.sticker-hint', t(`sticker.hints.${tool}`)));
    if (tool === 'move') {
      if (selected) {
        const it = selected;
        append(el, [
          h('b', t(it.kind === 'text' ? 'sticker.textItem' : 'sticker.emojiItem')),
          slider(
            t('sticker.size'),
            20,
            600,
            () => it.size,
            (v) => (it.size = v),
          ),
          slider(
            t('sticker.rotate'),
            -180,
            180,
            () => Math.round((it.rot * 180) / Math.PI),
            (v) => (it.rot = (v * Math.PI) / 180),
          ),
          it.kind === 'text'
            ? swatches(
                () => it.color,
                (c) => {
                  snapshot();
                  it.color = c;
                  dirty();
                },
              )
            : null,
          h(
            'div.row.wrap',
            h(
              'button.btn.small.ghost',
              {
                onclick: () => {
                  snapshot();
                  st.items = st.items.filter((x) => x !== it);
                  st.items.push(it);
                  dirty();
                },
              },
              t('sticker.toFront'),
            ),
            h(
              'button.btn.small.red',
              {
                onclick: () => {
                  snapshot();
                  st.items = st.items.filter((x) => x !== it);
                  selected = null;
                  renderOptions();
                  dirty();
                },
              },
              t('sticker.removeItem'),
            ),
          ),
        ]);
        return;
      }
      el.append(
        slider(
          t('sticker.zoom'),
          5,
          400,
          () => Math.round((st.img.w / fit().w) * 100),
          (v) => (st.img.w = (fit().w * v) / 100),
        ),
        slider(
          t('sticker.rotate'),
          -180,
          180,
          () => Math.round((st.img.rot * 180) / Math.PI),
          (v) => (st.img.rot = (v * Math.PI) / 180),
        ),
        h(
          'div.row.wrap',
          h('button.btn.small.ghost', { onclick: () => turn(-90) }, '⟲ 90°'),
          h('button.btn.small.ghost', { onclick: () => turn(90) }, '⟳ 90°'),
          h('button.btn.small.ghost', { onclick: () => place('contain') }, t('sticker.fit')),
          h('button.btn.small.ghost', { onclick: () => place('cover') }, t('sticker.fill')),
        ),
      );
    } else if (tool === 'oval') {
      el.append(
        slider(
          t('sticker.size'),
          60,
          700,
          () => Math.round(oval.rx),
          (v) => {
            const k = oval.ry / oval.rx;
            oval.rx = v;
            oval.ry = v * k;
          },
        ),
        slider(
          t('sticker.shape'),
          60,
          180,
          () => Math.round((oval.ry / oval.rx) * 100),
          (v) => (oval.ry = (oval.rx * v) / 100),
        ),
        h(
          'button.btn.small.yellow',
          { onclick: () => applyOval() },
          emojiImg('✂️', 14),
          ` ${t('sticker.cut')}`,
        ),
      );
    } else if (tool === 'erase' || tool === 'restore') {
      el.append(
        slider(
          t('sticker.brush'),
          6,
          250,
          () => brush,
          (v) => (brush = v),
        ),
      );
      if (tool === 'restore')
        el.append(
          h(
            'button.btn.small.ghost',
            {
              onclick: () => {
                snapshot();
                mask = null;
                dirty();
              },
            },
            t('sticker.restoreAll'),
          ),
        );
    } else if (tool === 'key') {
      const k = st.key;
      const preset = (color: ChromaKey['color'], label: string) =>
        h(
          'button.btn.small.ghost.sticker-key-preset',
          { onclick: () => setKey({ ...KEY_DEFAULTS, ...k, color }) },
          h('span.sticker-key-swatch', { style: { background: `rgb(${color.join(',')})` } }),
          ` ${label}`,
        );
      if (!k) {
        el.append(
          h(
            'button.btn.small.yellow',
            {
              onclick: () =>
                setKey({ ...KEY_DEFAULTS, color: borderColor(fr.list[0] as HTMLCanvasElement) }),
            },
            emojiImg('🟩', 14),
            ` ${t('sticker.keyOn')}`,
          ),
          h(
            'div.row.wrap',
            preset(GREEN, t('sticker.keyGreen')),
            preset(BLUE, t('sticker.keyBlue')),
          ),
        );
        return;
      }
      el.append(
        h(
          'div.row.wrap.sticker-key-color',
          h('span', t('sticker.keyColor')),
          h('span.sticker-key-swatch.big', { style: { background: `rgb(${k.color.join(',')})` } }),
          h(
            'button.btn.small.ghost',
            {
              onclick: () => setKey({ ...k, color: borderColor(fr.list[0] as HTMLCanvasElement) }),
            },
            t('sticker.keyAuto'),
          ),
          preset(GREEN, t('sticker.keyGreen')),
          preset(BLUE, t('sticker.keyBlue')),
        ),
        slider(
          t('sticker.keyTolerance'),
          0,
          100,
          () => k.tol,
          (v) => (k.tol = v),
        ),
        slider(
          t('sticker.keySoftness'),
          0,
          100,
          () => k.soft,
          (v) => (k.soft = v),
        ),
        slider(
          t('sticker.keySpill'),
          0,
          100,
          () => k.spill,
          (v) => (k.spill = v),
        ),
        h('button.btn.small.ghost', { onclick: () => setKey(null) }, t('sticker.keyOff')),
      );
    } else if (tool === 'draw') {
      el.append(
        swatches(
          () => pen.color,
          (c) => (pen = { ...pen, color: c }),
        ),
        slider(
          t('sticker.brush'),
          3,
          80,
          () => pen.size,
          (v) => (pen = { ...pen, size: v }),
        ),
        h(
          'button.btn.small.ghost',
          {
            onclick: () => {
              snapshot();
              drawC.getContext('2d')!.clearRect(0, 0, DRAW_RES, DRAW_RES);
              drawn = false;
              dirty();
            },
          },
          t('sticker.clearDrawing'),
        ),
      );
    } else if (tool === 'text') {
      const input = h('input.input.sticker-text', {
        maxlength: '30',
        placeholder: t('sticker.textPlaceholder'),
        autocomplete: 'off',
      });
      const add = () => {
        const text = input.value.trim();
        if (!text) return input.focus();
        addItem({ kind: 'text', text, color: textColor, x: F / 2, y: F * 0.82, size: 110, rot: 0 });
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') add();
      });
      el.append(
        input,
        swatches(
          () => textColor,
          (c) => (textColor = c),
        ),
        h('button.btn.small.yellow', { onclick: add }, t('sticker.addText')),
      );
      setTimeout(() => input.focus(), 0);
    } else if (tool === 'emoji') {
      const own = h('input.input.sticker-text', {
        maxlength: '16',
        placeholder: t('sticker.emojiPlaceholder'),
        autocomplete: 'off',
      });
      const addEmoji = (e: string) =>
        addItem({
          kind: 'emoji',
          text: e,
          color: '#fff',
          x: F * 0.75,
          y: F * 0.25,
          size: 260,
          rot: 0,
        });
      own.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && own.value.trim()) addEmoji(own.value.trim());
      });
      el.append(
        h(
          'div.sticker-emojis',
          STICKERS.map((e) =>
            h('button.sticker-emoji', { title: e, onclick: () => addEmoji(e) }, emojiImg(e, 24)),
          ),
        ),
        h(
          'div.row',
          own,
          h(
            'button.btn.ghost.icon.small',
            { onclick: () => own.value.trim() && addEmoji(own.value.trim()) },
            '+',
          ),
        ),
      );
    }
  }

  function syncControls() {
    for (const [id, b] of toolBtns) b.classList.toggle('selected', id === tool);
    outlineBtn.classList.toggle('selected', st.outline);
    clear(outlineBtn).append(emojiImg('🔲', 14), ` ${t('sticker.outline')}`);
    if (animBtn) {
      animBtn.classList.toggle('selected', !st.still);
      clear(animBtn).append(emojiImg('🎞️', 14), ` ${t('sticker.animated')}`);
    }
    renderCut();
    renderOptions();
  }

  function setTool(id: Tool) {
    tool = id;
    stageCv.classList.toggle('picking', id === 'key');
    if (id !== 'move') selected = null;
    lasso = [];
    syncControls();
    dirty();
  }

  function turn(deg: number) {
    snapshot();
    st.img.rot += (deg * Math.PI) / 180;
    renderOptions();
    dirty();
  }

  /** The picture fitted into the frame (contain) or filling it (cover). */
  function place(how: 'contain' | 'cover') {
    snapshot();
    const turned = Math.abs(Math.sin(st.img.rot)) > 0.7;
    const [w, hh] = turned ? [H, W] : [W, H];
    const k = how === 'contain' ? Math.min(F / w, F / hh) : Math.max(F / w, F / hh);
    st.img = { ...st.img, x: F / 2, y: F / 2, w: W * k };
    renderOptions();
    dirty();
  }

  function applyOval() {
    snapshot();
    onMask((ctx) => {
      ctx.beginPath();
      ctx.ellipse(oval.x, oval.y, oval.rx, oval.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }, 'destination-in');
    setTool('move');
  }

  // ----------------------------------------------------------------- stage drawing
  let view = { size: 300, k: 0.3, dpr: 1 };
  function layout() {
    const r = stageWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const size = Math.max(160, Math.floor(Math.min(r.width, r.height)));
    stageCv.style.width = `${size}px`;
    stageCv.style.height = `${size}px`;
    stageCv.width = Math.round(size * dpr);
    stageCv.height = Math.round(size * dpr);
    view = { size, k: (size * dpr) / (F * (1 + 2 * M)), dpr };
    dirty();
  }
  /** frame units → stage canvas pixels */
  const stageMatrix = () => new DOMMatrix().scale(view.k).translate(M * F, M * F);

  let frameIdx = 0;
  /** the frames with the greenscreen taken out – each made when first needed, for the current key */
  let keyed: HTMLCanvasElement[] = [];
  let keyedFor = '';
  function frameSrc(i: number): Src {
    if (!st.key) return fr.list[i];
    const sig = JSON.stringify(st.key);
    if (sig !== keyedFor) {
      keyedFor = sig;
      keyed = [];
    }
    return (keyed[i] ??= chromaKey(fr.list[i], st.key));
  }
  function currentSrc(): Src {
    return frameSrc(st.still || !anim ? 0 : frameIdx);
  }

  /** The original pixels around a point of the picture (5×5 average) – the colour to key. */
  function pickColor(pt: Pt): ChromaKey['color'] | null {
    const q = imgMatrix().inverse().transformPoint(new DOMPoint(pt.x, pt.y));
    if (q.x < 0 || q.y < 0 || q.x >= W || q.y >= H) return null;
    const c = canvas(5, 5);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(
      fr.list[st.still || !anim ? 0 : frameIdx],
      -Math.round(q.x) + 2,
      -Math.round(q.y) + 2,
    );
    const d = ctx.getImageData(0, 0, 5, 5).data;
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 3] > 0) {
        for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        n++;
      }
    return n ? (sum.map((v) => Math.round(v / n)) as ChromaKey['color']) : null;
  }

  function setKey(k: ChromaKey | null) {
    snapshot();
    st.key = k;
    renderOptions();
    dirty();
  }

  function drawStage() {
    const ctx = stageCv.getContext('2d')!;
    const w = stageCv.width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, w);
    const src = currentSrc();
    const sm = stageMatrix();
    // the picture beyond the frame: faint (it helps placing it)
    const ghost = pictureLayer('ghost', w, w, sm, src);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(ghost, 0, 0);
    ctx.globalAlpha = 1;
    // inside the frame: the finished sticker
    const fpx = Math.round(F * view.k);
    const off = M * F * view.k;
    ctx.drawImage(compose(fpx, src, 'stage'), off, off);
    ctx.setTransform(sm);
    const lw = 2 / view.k;
    ctx.lineWidth = lw * view.dpr;
    ctx.setLineDash([10 / view.k, 6 / view.k]);
    ctx.strokeStyle = '#ffd23f';
    ctx.strokeRect(0, 0, F, F);
    ctx.setLineDash([]);
    if (tool === 'oval') {
      // darken what the cut will remove
      ctx.fillStyle = 'rgba(13,8,32,.55)';
      ctx.beginPath();
      ctx.rect(-M * F, -M * F, F * (1 + 2 * M), F * (1 + 2 * M));
      ctx.ellipse(oval.x, oval.y, oval.rx, oval.ry, 0, 0, Math.PI * 2);
      ctx.fill('evenodd');
      ctx.beginPath();
      ctx.ellipse(oval.x, oval.y, oval.rx, oval.ry, 0, 0, Math.PI * 2);
      ctx.setLineDash([12 / view.k, 8 / view.k]);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3 / view.k;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (tool === 'lasso' && lasso.length > 1) {
      ctx.beginPath();
      ctx.moveTo(lasso[0].x, lasso[0].y);
      for (const q of lasso) ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3 / view.k;
      ctx.setLineDash([8 / view.k, 6 / view.k]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hover && (tool === 'erase' || tool === 'restore' || tool === 'draw')) {
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, (tool === 'draw' ? pen.size : brush) / 2, 0, Math.PI * 2);
      ctx.strokeStyle = tool === 'erase' ? '#ff4057' : tool === 'restore' ? '#6fdc4a' : pen.color;
      ctx.lineWidth = 2 / view.k;
      ctx.stroke();
    }
    if (selected && tool === 'move') {
      const half = itemHalf(selected);
      ctx.save();
      ctx.translate(selected.x, selected.y);
      ctx.rotate(selected.rot);
      ctx.strokeStyle = '#3ee0d0';
      ctx.lineWidth = 2 / view.k;
      ctx.setLineDash([6 / view.k, 4 / view.k]);
      ctx.strokeRect(-half.x, -half.y, half.x * 2, half.y * 2);
      ctx.restore();
    }
  }

  function drawPreview() {
    const n = opts.previewSize;
    const ctx = preview.getContext('2d')!;
    ctx.clearRect(0, 0, n, n);
    ctx.drawImage(compose(n, currentSrc(), 'preview'), 0, 0);
  }

  let needs = true;
  const dirty = () => {
    needs = true;
  };
  let raf = 0;
  let t0 = performance.now();
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (anim && !st.still) {
      // only the part between the cut points plays (while a cut slider moves: its frame)
      const [a, b] = cutRange();
      let i = a;
      if (scrub !== null) i = scrub;
      else {
        const delays = fr.delays.slice(a, b + 1);
        let ms = (now - t0) % delays.reduce((x, y) => x + y, 0);
        let k = 0;
        while (ms >= delays[k]) ms -= delays[k++];
        i = a + k;
      }
      if (i !== frameIdx) {
        frameIdx = i;
        needs = true;
      }
    }
    if (!needs) return;
    needs = false;
    drawStage();
    drawPreview();
  }

  // ----------------------------------------------------------------- input
  const toFrame = (e: { clientX: number; clientY: number }): Pt => {
    const r = stageCv.getBoundingClientRect();
    const k = r.width / (F * (1 + 2 * M));
    return { x: (e.clientX - r.left) / k - M * F, y: (e.clientY - r.top) / k - M * F };
  };
  const pointers = new Map<number, Pt>();
  type Grab =
    | { kind: 'img' | 'item' | 'oval'; start: Pt; at: { x: number; y: number } }
    | {
        kind: 'pinch';
        d: number;
        a: number;
        mid: Pt;
        size: number;
        rot: number;
        x: number;
        y: number;
      }
    | { kind: 'paint'; last: Pt }
    | { kind: 'lasso' };
  let grab: Grab | null = null;

  /** what move / pinch / wheel change: the selected sticker, the oval, or the picture */
  const target = () =>
    tool === 'oval'
      ? {
          get: () => ({ x: oval.x, y: oval.y, size: oval.rx, rot: 0 }),
          set: (v: { x: number; y: number; size: number; rot: number }) => {
            const k = oval.ry / oval.rx;
            Object.assign(oval, {
              x: v.x,
              y: v.y,
              rx: Math.max(30, v.size),
              ry: Math.max(30, v.size) * k,
            });
          },
        }
      : selected
        ? {
            get: () => ({
              x: selected!.x,
              y: selected!.y,
              size: selected!.size,
              rot: selected!.rot,
            }),
            set: (v: { x: number; y: number; size: number; rot: number }) =>
              Object.assign(selected!, { x: v.x, y: v.y, size: Math.max(10, v.size), rot: v.rot }),
          }
        : {
            get: () => ({ x: st.img.x, y: st.img.y, size: st.img.w, rot: st.img.rot }),
            set: (v: { x: number; y: number; size: number; rot: number }) =>
              Object.assign(st.img, { x: v.x, y: v.y, w: Math.max(20, v.size), rot: v.rot }),
          };

  function paint(from: Pt, to: Pt) {
    if (tool === 'draw') {
      const ctx = drawC.getContext('2d')!;
      ctx.save();
      ctx.scale(DRAW_RES / F, DRAW_RES / F);
      ctx.strokeStyle = pen.color;
      ctx.lineWidth = pen.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x + 0.01, to.y);
      ctx.stroke();
      ctx.restore();
      drawn = true;
    } else
      onMask(
        (ctx) => {
          ctx.lineWidth = brush;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x + 0.01, to.y);
          ctx.stroke();
        },
        tool === 'erase' ? 'destination-out' : 'source-over',
      );
    dirty();
  }

  stageCv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stageCv.setPointerCapture(e.pointerId);
    const pt = toFrame(e);
    // middle mouse button: moves the picture, whatever tool is chosen
    if (e.pointerType === 'mouse' && e.button === 1) {
      pointers.set(e.pointerId, pt);
      snapshot();
      grab = { kind: 'img', start: pt, at: { x: st.img.x, y: st.img.y } };
      lasso = [];
      dirty();
      return;
    }
    pointers.set(e.pointerId, pt);
    if (pointers.size === 2) {
      // two fingers: zoom and turn (picture, sticker or oval)
      const [a, b] = [...pointers.values()];
      const v = target().get();
      grab = {
        kind: 'pinch',
        d: Math.hypot(a.x - b.x, a.y - b.y),
        a: Math.atan2(b.y - a.y, b.x - a.x),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        ...v,
      };
      lasso = [];
      return;
    }
    if (pointers.size > 2) return;
    if (tool === 'key') {
      // tap: this colour is the screen
      const color = pickColor(pt);
      if (color) setKey({ ...KEY_DEFAULTS, ...st.key, color });
      return;
    }
    if (tool === 'lasso') {
      snapshot();
      lasso = [pt];
      grab = { kind: 'lasso' };
    } else if (tool === 'erase' || tool === 'restore' || tool === 'draw') {
      snapshot();
      grab = { kind: 'paint', last: pt };
      paint(pt, pt);
    } else if (tool === 'oval') {
      grab = { kind: 'oval', start: pt, at: { x: oval.x, y: oval.y } };
    } else {
      // move, text, emoji: a sticker under the finger, else the picture
      const it = hitItem(pt);
      if (tool !== 'move') setTool('move');
      if (it !== selected) {
        selected = it;
        renderOptions();
      }
      snapshot();
      grab = it
        ? { kind: 'item', start: pt, at: { x: it.x, y: it.y } }
        : { kind: 'img', start: pt, at: { x: st.img.x, y: st.img.y } };
    }
    dirty();
  });

  stageCv.addEventListener('pointermove', (e) => {
    const pt = toFrame(e);
    hover = pt;
    if (!pointers.has(e.pointerId)) {
      if (tool === 'erase' || tool === 'restore' || tool === 'draw') dirty();
      return;
    }
    pointers.set(e.pointerId, pt);
    if (!grab) return;
    if (grab.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      target().set({
        x: grab.x + mid.x - grab.mid.x,
        y: grab.y + mid.y - grab.mid.y,
        size: grab.size * (d / Math.max(1, grab.d)),
        rot: grab.rot + (tool === 'oval' ? 0 : ang - grab.a),
      });
    } else if (grab.kind === 'img') {
      st.img.x = grab.at.x + pt.x - grab.start.x;
      st.img.y = grab.at.y + pt.y - grab.start.y;
    } else if (grab.kind === 'item' && selected) {
      selected.x = grab.at.x + pt.x - grab.start.x;
      selected.y = grab.at.y + pt.y - grab.start.y;
    } else if (grab.kind === 'oval') {
      oval.x = grab.at.x + pt.x - grab.start.x;
      oval.y = grab.at.y + pt.y - grab.start.y;
    } else if (grab.kind === 'paint') {
      paint(grab.last, pt);
      grab.last = pt;
    } else if (grab.kind === 'lasso') {
      const last = lasso[lasso.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) > (3 * view.dpr) / view.k) lasso.push(pt);
    }
    dirty();
  });

  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (grab?.kind === 'lasso') {
      // cut: only what is inside the lasso stays
      if (lasso.length > 8)
        onMask((ctx) => {
          ctx.beginPath();
          ctx.moveTo(lasso[0].x, lasso[0].y);
          for (const q of lasso) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.fill();
        }, 'destination-in');
      else undo.pop();
      lasso = [];
    }
    if (pointers.size === 0) {
      grab = null;
      renderOptions();
    } else if (grab?.kind === 'pinch' && pointers.size < 2) grab = null;
    dirty();
  };
  // no autoscroll / paste on a middle click (it moves the picture)
  for (const type of ['mousedown', 'auxclick'] as const)
    stageCv.addEventListener(type, (e) => {
      if (e.button === 1) e.preventDefault();
    });
  stageCv.addEventListener('pointerup', up);
  stageCv.addEventListener('pointercancel', up);
  stageCv.addEventListener('pointerleave', () => {
    hover = null;
    dirty();
  });

  // mouse wheel: zoom (shift: turn) the picture, the selected sticker or the oval
  let wheelSnap = 0;
  stageCv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const now = Date.now();
      if (now - wheelSnap > 600) snapshot();
      wheelSnap = now;
      const tg = target();
      const v = tg.get();
      if (e.shiftKey || e.altKey) v.rot += (e.deltaY || e.deltaX) * 0.004;
      else v.size *= Math.exp(-e.deltaY * 0.0015);
      tg.set(v);
      renderOptions();
      dirty();
    },
    { passive: false },
  );

  overlay.addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement).tagName === 'INPUT';
    if (e.key === 'Escape') done(null);
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !typing) {
      e.preventDefault();
      doUndo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !typing) {
      snapshot();
      st.items = st.items.filter((x) => x !== selected);
      selected = null;
      renderOptions();
      dirty();
    }
  });

  const ro = new ResizeObserver(layout);
  ro.observe(stageWrap);
  syncControls();
  raf = requestAnimationFrame(loop);

  // ----------------------------------------------------------------- result
  let resolveFn: (r: StickerResult | null) => void = () => {};
  const result = new Promise<StickerResult | null>((r) => (resolveFn = r));

  function done(r: StickerResult | null) {
    cancelAnimationFrame(raf);
    ro.disconnect();
    overlay.remove();
    resolveFn(r);
  }

  /** Cuts the picture down to its content (a square around it). */
  function trimmed(c: HTMLCanvasElement, size: number): HTMLCanvasElement {
    const { data } = c.getContext('2d')!.getImageData(0, 0, size, size);
    let x0 = size;
    let y0 = size;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (data[(y * size + x) * 4 + 3] > 8) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (x1 < 0) return c;
    const side = Math.max(x1 - x0, y1 - y0) + 1;
    const out = canvas(size, size);
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      c,
      (x0 + x1 + 1) / 2 - side / 2,
      (y0 + y1 + 1) / 2 - side / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    return out;
  }

  async function finish() {
    // the oval was placed but not cut yet: Done cuts it
    if (tool === 'oval') applyOval();
    doneBtn.disabled = true;
    const size = opts.outSize;
    const animOut = anim && !st.still;
    const [from, to] = animOut ? cutRange() : [0, 0];
    const n = to - from + 1;
    const strip = canvas(size, size * n);
    const sctx = strip.getContext('2d')!;
    for (let i = 0; i < n; i++) {
      let c = compose(size, frameSrc(from + i));
      if (opts.trim && n === 1) c = trimmed(c, size);
      sctx.drawImage(c, 0, i * size);
    }
    const project: StickerProject = {
      v: 1,
      img: { ...st.img },
      mask: mask ? mask.toDataURL('image/png') : null,
      draw: drawn ? drawC.toDataURL('image/png') : null,
      items: st.items.map((x) => ({ ...x })),
      outline: st.outline,
      still: st.still,
      key: st.key,
      cut: st.cut,
    };
    try {
      done({
        blob: await toBlob(strip),
        frames: n,
        delays: animOut ? fr.delays.slice(from, to + 1) : [fr.delays[0] ?? 100],
        project,
        changed: edits > 0 || !!opts.project,
      });
    } catch {
      doneBtn.disabled = false;
    }
  }

  return result;
}
