import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Figure } from './figures.ts';

/** What the face needs of a figure. */
export type FaceItem = Pick<Figure, 'name' | 'image' | 'crop' | 'dir'>;

const SIZE = 96;

/**
 * Own faces for "Wer bin ich?": the picture next to a figure file (`bild:`), cropped to the head
 * and cached as a small PNG in <dataDir>/cache/faces, served at /media/faces/<id>.png. Resolves to
 * its URL, or null without a (readable) picture; never throws.
 */
export async function faceOf(fig: FaceItem, dataDir: string): Promise<string | null> {
  if (!fig.image) return null;
  try {
    const dir = path.resolve(fig.dir || '.');
    const src = path.resolve(dir, fig.image);
    if (!src.startsWith(dir + path.sep)) throw new Error('ungültiger Bildpfad');
    const buf = await fs.promises.readFile(src);
    const id = crypto
      .createHash('sha1')
      .update(buf)
      .update(JSON.stringify(fig.crop))
      .digest('hex')
      .slice(0, 16);
    const out = path.join(dataDir, 'cache', 'faces', `${id}.png`);
    if (!fs.existsSync(out)) {
      await fs.promises.mkdir(path.dirname(out), { recursive: true });
      await crop(buf, fig.crop, out);
    }
    return `/media/faces/${id}.png`;
  } catch (e) {
    console.warn(`[whoami] Kein Bild für ${fig.name}: ${(e as Error).message}`);
    return null;
  }
}

/**
 * Crops the head out of a portrait. Default: a square of 70 % of the width, horizontally
 * centred, starting a little below the top – fits most portraits. `c` = [cx, top, size]
 * as fractions of the image width/height overrides it.
 */
export async function crop(buf: Buffer, c: number[] | null, out: string) {
  const img = sharp(buf, { limitInputPixels: 80e6 }).rotate();
  const { width: w, height: h } = await img.metadata();
  if (!w || !h) throw new Error('kein Bild');
  let size: number;
  let left: number;
  let top: number;
  if (c) {
    size = Math.round(c[2] * w);
    left = Math.round(c[0] * w - size / 2);
    top = Math.round(c[1] * h);
  } else if (h >= w) {
    size = Math.round(w * 0.7);
    left = Math.round((w - size) / 2);
    top = Math.round(h * 0.06);
  } else {
    // landscape: square from the middle
    size = Math.round(h * 0.85);
    left = Math.round((w - size) / 2);
    top = Math.round(h * 0.04);
  }
  size = Math.max(8, Math.min(size, w, h));
  left = Math.max(0, Math.min(left, w - size));
  top = Math.max(0, Math.min(top, h - size));
  await img
    .extract({ left, top, width: size, height: size })
    .resize(SIZE, SIZE)
    .flatten({ background: '#d8d0f0' })
    .png()
    .toFile(out);
}
