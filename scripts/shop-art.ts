// Draws the built-in shop items that are made in code (scripts/shop-art/*.ts – the items for
// women, and the funny ones for everybody in fun-*.ts): pictures and settings in
// content/shop/<slot folder>/. The side and top pictures an item doesn't bring along are made by
// scripts/item-views.ts afterwards.
//
//   node scripts/shop-art.ts                  writes the items that don't exist yet
//   node scripts/shop-art.ts hair-pixie …     draws only these again
//   node scripts/shop-art.ts --force          draws all of them again (overwrites touch-ups by hand)
//
// Look at the result with scripts/avatars.ts, then update the golden hashes of the avatars
// (scripts/avatar-goldens.ts).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './build-web.ts';
import { SLOT_FOLDERS, isSlot } from '../shared/items.ts';
import type { ItemArt, Pic } from './shop-art/kit.ts';
import { HAIR } from './shop-art/hair.ts';
import { FACES, HATS } from './shop-art/head.ts';
import { OUTFITS, PANTS } from './shop-art/clothes.ts';
import { ARMS, BOOTS, CAPES } from './shop-art/extras.ts';
import { FUN_FACES, FUN_HATS } from './shop-art/fun-head.ts';
import { FUN_HAIR } from './shop-art/fun-hair.ts';
import { FUN_OUTFITS, FUN_PANTS } from './shop-art/fun-clothes.ts';
import { FUN_ARMS, FUN_BOOTS, FUN_CAPES } from './shop-art/fun-extras.ts';

/** The places in the shop, after the items that were drawn by hand. */
const numbered = (first: number, items: ItemArt[], meta: Record<string, unknown> = {}) =>
  items.map((it, i) => ({ ...it, meta: { ...meta, order: first + i * 10, ...it.meta } }));
const FOR_WOMEN: ItemArt[] = [
  ...HAIR,
  ...HATS,
  ...FACES,
  ...OUTFITS,
  ...PANTS,
  ...ARMS,
  ...CAPES,
  ...BOOTS,
];
const FOR_ALL: ItemArt[] = [
  ...FUN_HATS,
  ...FUN_HAIR,
  ...FUN_FACES,
  ...FUN_OUTFITS,
  ...FUN_PANTS,
  ...FUN_ARMS,
  ...FUN_CAPES,
  ...FUN_BOOTS,
];
const ITEMS: ItemArt[] = [
  ...numbered(2000, FOR_WOMEN, { gender: 'female' }),
  ...numbered(4000, FOR_ALL),
];

/** The frames side by side as a PNG. */
async function save(file: string, pics: Pic[]) {
  const w = pics.reduce((s, p) => s + p.w, 0);
  const { h } = pics[0];
  const data = Buffer.alloc(w * h * 4);
  let x0 = 0;
  for (const p of pics) {
    p.d.forEach((c, i) => {
      if (!c) return;
      const n = parseInt(c.slice(1), 16);
      const at = Math.floor(i / p.w) * w + x0 + (i % p.w);
      data.set([n >> 16, (n >> 8) & 255, n & 255, 255], at * 4);
    });
    x0 += p.w;
  }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(file);
}

/** content/shop/<slot folder>/<id>, without an extension */
function fileOf(id: string): string {
  const slot = id.split('-')[0];
  if (!isSlot(slot)) throw new Error(`${id}: no slot`);
  return path.join(ROOT, 'content/shop', SLOT_FOLDERS[slot], id);
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = new Set(args.filter((a) => !a.startsWith('--')));
const ids = new Set(ITEMS.map((it) => it.id));
if (ids.size !== ITEMS.length) throw new Error('two items with the same id');
for (const id of only) if (!ids.has(id)) throw new Error(`unknown item ${id}`);

const written: string[] = [];
for (const it of ITEMS) {
  const file = fileOf(it.id);
  if (only.size ? !only.has(it.id) : !force && fs.existsSync(`${file}.json`)) continue;
  for (const v of ['', '.back', '.side', '.top', '.pattern'])
    fs.rmSync(`${file}${v}.png`, { force: true });
  if (it.front) await save(`${file}.png`, it.front);
  if (it.back) await save(`${file}.back.png`, it.back);
  if (it.side) await save(`${file}.side.png`, it.side);
  if (it.pattern) await save(`${file}.pattern.png`, [it.pattern]);
  const { tier, ...meta } = it.meta ?? {};
  const json = {
    version: 2,
    name: { de: it.de, en: it.en },
    ...(tier ? { tier } : {}),
    ...meta,
  };
  fs.writeFileSync(`${file}.json`, `${JSON.stringify(json, null, 2)}\n`);
  written.push(it.id);
}
console.log(`[shop-art] ${written.length} of ${ITEMS.length} items written`);
if (written.length) {
  const run = (...a: string[]) =>
    execFileSync(process.execPath, a, { cwd: ROOT, stdio: 'inherit' });
  run('scripts/item-views.ts', ...written);
  run(
    path.join(ROOT, 'node_modules/prettier/bin/prettier.cjs'),
    '--write',
    '--log-level=warn',
    '--no-editorconfig',
    ...written.map((id) => `${fileOf(id)}.json`),
  );
}
