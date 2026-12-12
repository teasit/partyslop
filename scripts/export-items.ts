// Writes built-in shop items as files – PNG + JSON, the format of own items (content/shop/, see
// docs/shares/shop-items.md) – as templates to start from in any pixel editor.
//
//   node scripts/export-items.ts                       every hat, hair, glasses, cape, boots, outfit
//   node scripts/export-items.ts hat-propeller cape     some items, or whole slots
//   node scripts/export-items.ts --out my-items --color '#3ee0d0'
//
// Writes <out>/<slot folder>/<id>.png (+ .back.png, + .json with name, price/reward, placement).
// 'C'/'D'/'E' pixels (the player's colour) get --color (default pink); outfits are drawn for the
// normal body build (24 pixels wide); animated items: the first frame. Copy a folder's files to
// content/shop/<slot folder>/, rename them, edit them – and restart the server.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  BUILTIN_ITEMS,
  SLOT_FOLDERS,
  ITEM_PRICE,
  type Item,
  type PixelArt,
  type Slot,
} from '../shared/items.ts';
import { ANCHOR_KEYS, artRgba } from '../shared/itemfiles.ts';

/** Slots whose look is the picture (arm skins and pants are mostly colours and patterns). */
const EXPORTABLE: Slot[] = ['hat', 'hair', 'glasses', 'cape', 'boots', 'outfit'];
/** The torso width of the normal body build. */
const NORMAL_TORSO = 24;

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(name);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const out = path.resolve(opt('--out', 'item-templates'));
const color = opt('--color', '#ff4f9a');
const wanted = new Set(args);

const pick = (it: Item) =>
  EXPORTABLE.includes(it.slot) && (!wanted.size || wanted.has(it.id) || wanted.has(it.slot));

/** An outfit generator → fixed rows for the normal build. */
const flatArt = (art: PixelArt): PixelArt =>
  art.torso ? { ...art, rows: art.torso(NORMAL_TORSO), torso: undefined } : art;

async function png(art: PixelArt, file: string) {
  const { width, height, data } = artRgba(flatArt(art), color);
  await sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 4 } })
    .png()
    .toFile(file);
}

let n = 0;
for (const it of BUILTIN_ITEMS.filter(pick)) {
  if (!it.art) continue;
  const dir = path.join(out, SLOT_FOLDERS[it.slot]);
  fs.mkdirSync(dir, { recursive: true });
  await png(it.art, path.join(dir, `${it.id}.png`));
  if (it.back) await png(it.back, path.join(dir, `${it.id}.back.png`));
  const meta: Record<string, unknown> = { name: it.name };
  if (it.unlock?.achievement) meta.unlock = it.unlock.achievement;
  else if (it.tier) meta.tier = it.tier;
  else if (it.price !== ITEM_PRICE) meta.price = it.price;
  if (it.nsfw) meta.nsfw = true;
  for (const k of ANCHOR_KEYS[it.slot]) if (it[k] != null) meta[k] = it[k];
  fs.writeFileSync(path.join(dir, `${it.id}.json`), `${JSON.stringify(meta, null, 2)}\n`);
  n++;
}
console.log(`${n} item(s) → ${path.relative(process.cwd(), out) || '.'}/`);
