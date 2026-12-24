// 🧍 Items from the side and from above, made from their front and back pictures
// (shared/avatar/views.ts): what is in front must end up in front, not on the flank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  bodySide,
  getPx,
  headSide,
  mirrorPx,
  pixels,
  putPx,
  sideOf,
  topOf,
  type Pixels,
  type RGBA,
} from '../shared/avatar/views.ts';
import { SLOTS, SLOT_FOLDERS } from '../shared/items.ts';
import { ROOT } from '../scripts/build-web.ts';

const SHIRT: RGBA = [200, 60, 60, 255];
const BACK: RGBA = [60, 60, 200, 255];
const PRINT: RGBA = [255, 255, 0, 255];
const fill = (w: number, h: number, c: RGBA): Pixels => {
  const p = pixels(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) putPx(p, x, y, c);
  return p;
};
const columns = (p: Pixels, c: RGBA) =>
  Array.from({ length: p.w }, (_, x) => x).filter((x) =>
    Array.from({ length: p.h }, (_, y) => getPx(p, x, y)).some((q) => q.join() === c.join()),
  );

test('views: clothes from the side – the front on the right, the back on the left', () => {
  const s = bodySide(fill(24, 28, SHIRT), fill(24, 28, BACK));
  assert.deepEqual([s.w, s.h], [14, 28]);
  assert.deepEqual(columns(s, BACK), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(columns(s, SHIRT), [7, 8, 9, 10, 11, 12, 13]);
});

test('views: a print in the middle of the chest is not on the flank', () => {
  const front = fill(24, 28, SHIRT);
  for (let x = 8; x < 16; x++) putPx(front, x, 10, PRINT);
  assert.deepEqual(columns(bodySide(front, fill(24, 28, SHIRT)), PRINT), []);
  // one that reaches around does show, at the front edge
  for (let x = 5; x < 19; x++) putPx(front, x, 10, PRINT);
  assert.deepEqual(columns(bodySide(front, fill(24, 28, SHIRT)), PRINT), [12, 13]);
});

test('views: a skirt is as much wider than the body from the side as from the front', () => {
  const front = pixels(32, 2);
  for (let x = 4; x < 28; x++) putPx(front, x, 0, SHIRT);
  for (let x = 0; x < 32; x++) putPx(front, x, 1, SHIRT);
  const s = bodySide(front, front);
  const width = (y: number) =>
    Array.from({ length: s.w }, (_, x) => getPx(s, x, y)[3]).filter(Boolean).length;
  assert.deepEqual([s.w, width(0), width(1)], [22, 14, 22]);
});

test('views: long hair falls behind the ear, the face stays free', () => {
  const front = pixels(40, 40);
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) if (y < 8 || x < 5 || x >= 35) putPx(front, x, y, SHIRT);
  const s = headSide(front, fill(40, 40, BACK));
  assert.equal(s.w, 36);
  const row = (y: number) => Array.from({ length: 36 }, (_, x) => getPx(s, x, y)[3] > 0);
  assert.ok(row(2).every(Boolean), 'the crown goes all the way');
  assert.ok(row(25).slice(0, 18).every(Boolean), 'the back of the head is covered');
  assert.ok(!row(25).slice(24).some(Boolean), 'the face is free');
});

test('views: shoes point to where the avatar looks', () => {
  const boot = pixels(12, 4);
  putPx(boot, 0, 3, PRINT); // the toe, drawn on the left
  assert.deepEqual(columns(sideOf('boots', boot)!, PRINT), [11]);
});

test('views: every slot has a side; the back picture defaults to the mirrored front', () => {
  const p = fill(24, 12, SHIRT);
  putPx(p, 1, 5, PRINT);
  for (const slot of SLOTS) {
    assert.ok(sideOf(slot, p), slot);
    assert.deepEqual(sideOf(slot, p), sideOf(slot, p, mirrorPx(p)), slot);
  }
  assert.equal(topOf('pants', p), null);
});

test('views: the side pictures of the built-in items split evenly into their frames', async () => {
  for (const dir of Object.values(SLOT_FOLDERS)) {
    const at = path.join(ROOT, 'content/shop', dir);
    for (const f of fs.readdirSync(at).filter((n) => n.endsWith('.side.png'))) {
      const meta = JSON.parse(
        fs.readFileSync(path.join(at, f.replace('.side.png', '.json')), 'utf8'),
      );
      const { width = 0 } = await sharp(path.join(at, f)).metadata();
      assert.equal(width % (meta.frames || 1), 0, f);
    }
  }
});

test('views: below the collar a cape has the same outline in front as behind, turned around', async () => {
  const at = path.join(ROOT, 'content/shop', SLOT_FOLDERS.cape);
  const outline = async (file: string, mirror = false) => {
    const { data, info } = await sharp(path.join(at, file))
      .flop(mirror)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // a collar may stand out behind
    return Array.from({ length: info.height }, (_, y) => y)
      .slice(3)
      .map((y) =>
        Array.from({ length: info.width }, (_, x) =>
          data[(y * info.width + x) * 4 + 3] > 127 ? '#' : '.',
        ).join(''),
      );
  };
  const still = (id: string) =>
    !JSON.parse(fs.readFileSync(path.join(at, `${id}.json`), 'utf8')).frames;
  const ids = fs
    .readdirSync(at)
    .filter((f) => f.endsWith('.back.png'))
    .map((f) => f.replace('.back.png', ''))
    .filter(still);
  assert.ok(ids.length > 10);
  for (const id of ids)
    assert.deepEqual(await outline(`${id}.png`), await outline(`${id}.back.png`, true), id);
});
