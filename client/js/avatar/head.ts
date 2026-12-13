/**
 * The avatar's head in the four views: the pixel face per emotion (front), the back of the head,
 * a pixel profile (side, facing right) and the top of the head – or a selfie in front, side and
 * back views, a robot head (bots) or the mystery head ("Wer bin ich?").
 */
import type { Pose, View } from '/shared/items.js';
import { HEAD, HEAD_DEPTH } from '/shared/avatar/rig.js';
import { bevel, shade, type Img, type Look, type Rect } from './core.js';

// 8x11 question mark for the mystery head (logical pixels)
const QMARK = [
  '..XXXX..',
  '.XXXXXX.',
  'XX....XX',
  'XX....XX',
  '.....XX.',
  '....XX..',
  '...XX...',
  '...XX...',
  '........',
  '...XX...',
  '...XX...',
];

/**
 * Pixel faces per emotion, drawn on the head's 40×40 art grid.
 * f(x, y, w, h, color) fills art pixels.
 */
type FaceArt = (f: Rect, ink: string, cheek: string, mouth: string, white: string) => void;
/** an eye with a glint */
const eye = (f: Rect, x: number, y: number, w: number, hh: number, ink: string, white: string) => {
  f(x, y, w, hh, ink);
  f(x + 1, y + 1, 2, 2, white);
};
const FACES: Record<Pose, FaceArt> = {
  idle(f, ink, cheek, mouth, white) {
    eye(f, 12, 15, 5, 7, ink, white);
    eye(f, 23, 15, 5, 7, ink, white);
    f(17, 27, 6, 2, ink);
    f(16, 26, 1, 1, ink);
    f(23, 26, 1, 1, ink);
    f(6, 24, 5, 2, cheek);
    f(29, 24, 5, 2, cheek);
  },
  happy(f, ink, cheek) {
    // ^ ^ eyes and a smile
    for (const x of [11, 23]) {
      f(x, 19, 2, 2, ink);
      f(x + 1, 17, 2, 2, ink);
      f(x + 3, 16, 1, 1, ink);
      f(x + 3, 15, 2, 1, ink);
      f(x + 4, 16, 2, 2, ink);
      f(x + 5, 18, 2, 2, ink);
    }
    f(14, 26, 2, 2, ink);
    f(15, 28, 10, 2, ink);
    f(24, 26, 2, 2, ink);
    f(16, 30, 8, 1, ink);
    f(6, 23, 5, 3, cheek);
    f(29, 23, 5, 3, cheek);
  },
  laughing(f, ink, cheek, mouth) {
    // > < eyes, wide open mouth
    f(11, 15, 2, 2, ink);
    f(13, 17, 2, 2, ink);
    f(11, 19, 2, 2, ink);
    f(27, 15, 2, 2, ink);
    f(25, 17, 2, 2, ink);
    f(27, 19, 2, 2, ink);
    f(14, 24, 12, 9, ink);
    f(15, 25, 10, 2, '#ffffff');
    f(16, 29, 8, 4, mouth);
    f(6, 22, 5, 3, cheek);
    f(29, 22, 5, 3, cheek);
  },
  proud(f, ink, cheek) {
    // half closed eyes, smirk
    f(11, 18, 6, 3, ink);
    f(23, 18, 6, 3, ink);
    f(10, 16, 8, 1, ink);
    f(22, 16, 8, 1, ink);
    f(18, 28, 8, 2, ink);
    f(26, 26, 2, 2, ink);
    f(6, 24, 5, 2, cheek);
    f(29, 24, 5, 2, cheek);
  },
  thinking(f, ink, cheek, mouth, white) {
    // eyes looking up, one brow raised, small mouth to the side
    f(13, 13, 4, 5, ink);
    f(25, 13, 4, 5, ink);
    f(14, 13, 2, 1, white);
    f(26, 13, 2, 1, white);
    f(22, 9, 7, 2, ink);
    f(11, 11, 6, 2, ink);
    f(21, 28, 6, 2, ink);
  },
  surprised(f, ink, cheek, mouth, white) {
    f(11, 13, 6, 8, ink);
    f(23, 13, 6, 8, ink);
    f(12, 14, 2, 2, white);
    f(24, 14, 2, 2, white);
    f(17, 25, 6, 7, ink);
    f(18, 26, 4, 5, mouth);
  },
  angry(f, ink, cheek, mouth, white) {
    // slanted brows, frown, red cheeks
    f(10, 11, 3, 2, ink);
    f(13, 13, 3, 2, ink);
    f(27, 11, 3, 2, ink);
    f(24, 13, 3, 2, ink);
    f(12, 16, 4, 5, ink);
    f(24, 16, 4, 5, ink);
    f(13, 17, 1, 1, white);
    f(25, 17, 1, 1, white);
    f(16, 28, 8, 2, ink);
    f(14, 30, 2, 2, ink);
    f(24, 30, 2, 2, ink);
    f(5, 23, 5, 3, '#ff4057');
    f(30, 23, 5, 3, '#ff4057');
  },
  disappointed(f, ink) {
    f(12, 18, 4, 3, ink);
    f(24, 18, 4, 3, ink);
    f(11, 16, 6, 1, ink);
    f(23, 16, 6, 1, ink);
    f(16, 28, 8, 2, ink);
  },
  sad(f, ink, cheek, mouth, white) {
    f(10, 13, 3, 2, ink);
    f(13, 11, 3, 2, ink);
    f(27, 13, 3, 2, ink);
    f(24, 11, 3, 2, ink);
    eye(f, 12, 16, 4, 6, ink, white);
    eye(f, 24, 16, 4, 6, ink, white);
    f(16, 28, 8, 2, ink);
    f(14, 30, 2, 2, ink);
    f(24, 30, 2, 2, ink);
  },
};

/** Per row from the top: how many art pixels the head's corners are rounded off. */
const HEAD_ROUND = [6, 4, 3, 2, 1, 1];

/**
 * Draws the 40×40 (art pixels) rounded head onto a new canvas (k = canvas pixels per logical
 * pixel, i.e. k/2 per art pixel).
 * head: 'face' (selfie or pixel face for the emotion) | 'mystery' (question mark) | 'robot'
 * (metal head, the emotion glows on its visor; a selfie still wins).
 * k > 2 pixelates a photo on a 10*k grid (used for the "Wer bin ich?" faces).
 */
export type HeadKind = 'face' | 'mystery' | 'robot';

/** The head a player gets: their skin replaces the pixel face (callers asking for 'mystery' keep it). */
export const headOf = (player: Look | null | undefined, head: HeadKind): HeadKind =>
  head === 'face' && player?.skin === 'robot' ? 'robot' : head;

const ROBOT = { metal: '#c3cad6', dark: '#7a8496', frame: '#4a5262', screen: '#141a26' };

/** The robot head (40×40 art pixels): rivets, side bolts and a visor that shows the emotion in the player colour. */
function drawRobotHead(f: Rect, color: string, emotion: Pose, back: boolean) {
  const glow = shade(color, 0.35);
  f(0, 0, 40, 40, ROBOT.metal);
  for (const [x, y] of [
    [4, 3],
    [34, 3],
    [4, 36],
    [34, 36],
  ])
    f(x, y, 2, 2, ROBOT.dark);
  // side bolts with a status light
  f(0, 15, 2, 10, ROBOT.frame);
  f(38, 15, 2, 10, ROBOT.frame);
  f(0, 19, 2, 2, glow);
  f(38, 19, 2, 2, glow);
  if (back) {
    // the service hatch with vents
    f(9, 8, 22, 22, ROBOT.dark);
    f(10, 9, 20, 20, ROBOT.metal);
    for (let i = 0; i < 4; i++) f(13, 12 + i * 4, 14, 2, ROBOT.frame);
    return;
  }
  // the forehead light and the visor
  f(17, 2, 6, 4, ROBOT.frame);
  f(18, 3, 4, 2, glow);
  f(4, 8, 32, 27, ROBOT.frame);
  f(5, 9, 30, 25, ROBOT.screen);
  (FACES[emotion] || FACES.idle)(f, glow, shade(glow, -0.5), shade(glow, -0.3), ROBOT.screen);
}

/** The size of the head picture in a view (art pixels): front / back 40×40, side 38×40 (with the nose), top 30×26. */
export function headSize(view: View): [number, number] {
  if (view === 'side') return [HEAD_DEPTH + 2, HEAD];
  if (view === 'top') return [30, 26];
  return [HEAD, HEAD];
}

/** Profile faces (side view, facing right; the head is 36 wide, the nose sticks out to 38). */
const PROFILE: Record<Pose, FaceArt> = {
  idle(f, ink, cheek, mouth, white) {
    f(27, 15, 4, 7, ink);
    f(28, 16, 2, 2, white);
    f(30, 27, 4, 2, ink);
    f(25, 24, 4, 2, cheek);
  },
  happy(f, ink, cheek) {
    f(26, 18, 2, 2, ink);
    f(27, 16, 3, 2, ink);
    f(30, 18, 2, 2, ink);
    f(29, 26, 6, 2, ink);
    f(28, 25, 1, 1, ink);
    f(30, 28, 4, 1, ink);
    f(24, 23, 4, 3, cheek);
  },
  laughing(f, ink, cheek, mouth) {
    f(27, 15, 3, 2, ink);
    f(29, 17, 2, 2, ink);
    f(27, 19, 3, 2, ink);
    f(29, 24, 7, 8, ink);
    f(30, 25, 6, 2, '#ffffff');
    f(31, 28, 5, 3, mouth);
    f(24, 22, 4, 3, cheek);
  },
  proud(f, ink, cheek) {
    f(26, 18, 5, 3, ink);
    f(25, 16, 7, 1, ink);
    f(30, 27, 5, 2, ink);
    f(25, 24, 4, 2, cheek);
  },
  thinking(f, ink, cheek, mouth, white) {
    f(28, 13, 3, 5, ink);
    f(28, 13, 2, 1, white);
    f(26, 10, 6, 2, ink);
    f(31, 28, 3, 2, ink);
  },
  surprised(f, ink, cheek, mouth, white) {
    f(26, 13, 5, 8, ink);
    f(27, 14, 2, 2, white);
    f(31, 25, 4, 7, ink);
    f(32, 26, 3, 5, mouth);
  },
  angry(f, ink, cheek, mouth, white) {
    f(25, 11, 3, 2, ink);
    f(28, 13, 4, 2, ink);
    f(27, 16, 4, 5, ink);
    f(28, 17, 1, 1, white);
    f(30, 28, 5, 2, ink);
    f(29, 30, 2, 2, ink);
    f(24, 23, 5, 3, '#ff4057');
  },
  disappointed(f, ink) {
    f(27, 18, 4, 3, ink);
    f(26, 16, 6, 1, ink);
    f(30, 28, 5, 2, ink);
  },
  sad(f, ink, cheek, mouth, white) {
    f(27, 11, 3, 2, ink);
    f(25, 13, 3, 2, ink);
    f(27, 16, 4, 6, ink);
    f(28, 17, 2, 2, white);
    f(30, 28, 5, 2, ink);
    f(29, 30, 2, 2, ink);
  },
};

/** Rounds the corners of a w×h head picture (art pixels, s canvas pixels each). */
function roundCorners(
  ctx: CanvasRenderingContext2D,
  w: number,
  hh: number,
  s: number,
  round = HEAD_ROUND,
) {
  round.forEach((n, y) => {
    for (const yy of [y, hh - 1 - y]) {
      ctx.clearRect(0, Math.round(yy * s), Math.round(n * s), Math.max(1, Math.round(s)));
      ctx.clearRect(
        Math.round((w - n) * s),
        Math.round(yy * s),
        Math.round(n * s),
        Math.max(1, Math.round(s)),
      );
    }
  });
}

/** A selfie cut to the head's shape (side / back views): drawn smooth, the corners rounded. */
function selfieHead(ctx: CanvasRenderingContext2D, img: Img, w: number, hh: number, s: number) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // the photo is square: cover the head's box
  const side = Math.max(w, hh);
  ctx.drawImage(img, ((w - side) / 2) * s, ((hh - side) / 2) * s, side * s, side * s);
  roundCorners(ctx, w, hh, s);
}

/**
 * Draws the head of a view onto a new canvas (k = canvas pixels per logical pixel, i.e. k/2 per
 * art pixel; see headSize). head: 'face' (selfie or pixel face for the emotion) | 'mystery'
 * (question mark) | 'robot' (metal head, the emotion glows on its visor; a selfie still wins).
 * k > 2 pixelates a photo on a 10*k grid (used for the "Wer bin ich?" faces). The selfie of the
 * view (front: the emotion's, side / back: Look.views) comes as `faceImg`.
 */
export function drawHead(
  color: string,
  faceImg: Img | null,
  k = 2,
  head: HeadKind = 'face',
  emotion: Pose = 'idle',
  view: View = 'front',
): HTMLCanvasElement {
  const [w, hh] = headSize(view);
  const c = document.createElement('canvas');
  c.width = Math.round((w * k) / 2);
  c.height = Math.round((hh * k) / 2);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const s = k / 2;
  const f: Rect = (x, y, ww, h2, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(
      Math.round(x * s),
      Math.round(y * s),
      Math.max(1, Math.round(ww * s)),
      Math.max(1, Math.round(h2 * s)),
    );
  };
  const skin = shade(color, 0.55);
  if (view === 'side' || view === 'top') {
    const robot = head === 'robot' && !faceImg;
    const base = robot ? ROBOT.metal : head === 'mystery' ? shade(color, -0.2) : skin;
    if (view === 'top') {
      f(0, 0, 30, 26, base);
      // the ears (or the robot's bolts) and a shine on the crown
      f(0, 10, 1, 6, robot ? ROBOT.frame : shade(color, 0.4));
      f(29, 10, 1, 6, robot ? ROBOT.frame : shade(color, 0.4));
      if (robot) f(13, 22, 4, 4, ROBOT.frame);
      else f(10, 6, 8, 4, shade(color, 0.68));
      roundCorners(ctx, 30, 26, s, [5, 3, 2, 1, 1]);
      bevel(ctx, c.width, c.height, Math.max(1, Math.round(s)), 0.32, 0.2);
      return c;
    }
    if (faceImg && head === 'face') {
      selfieHead(ctx, faceImg, HEAD_DEPTH, HEAD, s);
      return c;
    }
    f(0, 0, HEAD_DEPTH, HEAD, base);
    if (robot) {
      f(0, 15, 2, 10, ROBOT.frame);
      f(13, 15, 8, 10, ROBOT.frame);
      f(15, 18, 4, 4, shade(color, 0.35));
      // the visor on the front
      f(24, 8, 12, 27, ROBOT.frame);
      f(26, 9, 10, 25, ROBOT.screen);
      const glow = shade(color, 0.35);
      (PROFILE[emotion] || PROFILE.idle)(
        (x, y, ww, h2, col) => x + ww > 26 && f(Math.max(26, x), y, ww, h2, col),
        glow,
        shade(glow, -0.5),
        shade(glow, -0.3),
        ROBOT.screen,
      );
    } else if (head === 'mystery') {
      QMARK.forEach((row, y) =>
        [...row].forEach((ch, x) => ch === 'X' && f(10 + x * 2, 8 + y * 2, 2, 2, '#ffd23f')),
      );
    } else {
      // the ear, the neck shadow at the back, the nose, then the face
      f(12, 17, 6, 8, shade(color, 0.4));
      f(14, 19, 2, 4, shade(color, 0.3));
      f(0, 33, 14, 7, shade(color, 0.42));
      f(36, 21, 2, 5, skin);
      (PROFILE[emotion] || PROFILE.idle)(
        f,
        shade(color, -0.75),
        shade(color, 0.2),
        '#ff7aa8',
        '#ffffff',
      );
    }
    // round the head (not the nose)
    const nose = ctx.getImageData(Math.round(36 * s), 0, Math.max(1, Math.round(2 * s)), c.height);
    ctx.clearRect(Math.round(36 * s), 0, c.width, c.height);
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(HEAD_DEPTH * s);
    tmp.height = c.height;
    const tctx = tmp.getContext('2d')!;
    tctx.drawImage(c, 0, 0);
    roundCorners(tctx, HEAD_DEPTH, HEAD, s);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(tmp, 0, 0);
    ctx.putImageData(nose, Math.round(36 * s), 0);
    bevel(ctx, c.width, c.height, Math.max(1, Math.round(s)), 0.32, 0.2);
    return c;
  }
  // a custom face image is shown as-is (its own shape/transparency), without the square head
  const back = view === 'back';
  const custom = !back && !!faceImg && head !== 'mystery';
  const robot = head === 'robot' && !faceImg;
  if (robot) drawRobotHead(f, color, emotion, back);
  else if (back && faceImg && head === 'face') {
    selfieHead(ctx, faceImg, HEAD, HEAD, s);
    return c;
  } else if (back) {
    // the back of the head: no face – a little shade at the neck and the ears
    f(0, 0, 40, 40, skin);
    f(4, 33, 32, 7, shade(color, 0.42));
    f(0, 16, 2, 9, shade(color, 0.4));
    f(38, 16, 2, 9, shade(color, 0.4));
  } else {
    if (!custom) f(0, 0, 40, 40, skin);
    if (head === 'mystery') {
      f(0, 0, 40, 40, shade(color, -0.2));
      QMARK.forEach((row, y) =>
        [...row].forEach((ch, x) => ch === 'X' && f(12 + x * 2, 8 + y * 2, 2, 2, '#ffd23f')),
      );
    } else if (faceImg && k > 2) {
      // high-res head (mystery figure reveal): pixelate the photo to 10*k px, then scale up 2x
      const t = document.createElement('canvas');
      t.width = 10 * k;
      t.height = 10 * k;
      const tc = t.getContext('2d')!;
      tc.imageSmoothingEnabled = true;
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(faceImg, 0, 0, t.width, t.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(t, 0, 0, 20 * k, 20 * k);
    } else if (faceImg) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(faceImg, 0, 0, 20 * k, 20 * k);
    } else {
      // ears, a little nose shadow, then the face
      f(0, 18, 1, 6, shade(color, 0.35));
      f(39, 18, 1, 6, shade(color, 0.35));
      (FACES[emotion] || FACES.idle)(
        f,
        shade(color, -0.75),
        shade(color, 0.2),
        '#ff7aa8',
        '#ffffff',
      );
    }
  }
  if (custom) return c;
  roundCorners(ctx, 40, 40, s);
  if (!faceImg || head === 'mystery')
    bevel(ctx, c.width, c.height, Math.max(1, Math.round(s)), 0.32, 0.2);
  return c;
}

/** The selfie a view shows: front – the emotion's (faceFor), side / back – Look.views. */
export function selfieFor(player: Look | null | undefined, pose: Pose, view: View): string | null {
  if (view === 'side') return player?.views?.side || null;
  if (view === 'back') return player?.views?.back || null;
  if (view === 'top') return null;
  return faceFor(player, pose);
}

const FACE_OF_POSE: Partial<Record<Pose, string>> = { disappointed: 'sad' };
/** The selfie for a pose: the emotion's own picture, else the normal one (else null → pixel face). */
export function faceFor(player: Look | null | undefined, pose: Pose = 'idle'): string | null {
  const emo = (FACE_OF_POSE[pose] || pose) as keyof NonNullable<Look['faces']>;
  return (
    (emo !== ('idle' as string) && emo !== ('disappointed' as string)
      ? player?.faces?.[emo]
      : null) ||
    player?.avatar ||
    null
  );
}
