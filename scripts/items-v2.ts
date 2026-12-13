// Rewrites item JSONs from format 1 to format 2 (shared/itemfiles.ts, docs/shares/shop-items.md).
// The server reads both, so this is only needed to tidy up a folder of items:
//
//   node scripts/items-v2.ts                     the built-in items (content/shop/)
//   node scripts/items-v2.ts /path/to/shop       a custom shop folder
//   node scripts/items-v2.ts --check             only list the files that are still format 1
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SLOTS, SLOT_FOLDERS, type Slot } from '../shared/items.ts';
import { itemFileMeta } from '../shared/itemfiles.ts';

const args = process.argv.slice(2);
const check = args.includes('--check');
const root = path.resolve(
  args.find((a) => !a.startsWith('--')) ?? path.join(import.meta.dirname, '..', 'content', 'shop'),
);

/** The keys every format shares, in the order they are written. */
const KEEP = ['name', 'price', 'tier', 'unlock', 'nsfw', 'order', 'frames', 'frameMs', 'bevel'];
const LAST = ['patternBevel'];

let changed = 0;
let old = 0;
for (const slot of SLOTS as readonly Slot[]) {
  const dir = path.join(root, SLOT_FOLDERS[slot]);
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir, { recursive: true }).map(String)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(dir, file);
    const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (raw.version === 2) continue;
    old++;
    if (check) {
      console.log(path.relative(root, full));
      continue;
    }
    const { meta, problems } = itemFileMeta(raw, slot, 'de');
    if (problems.length) console.warn(`${path.relative(root, full)}: ${problems.join('; ')}`);
    const a = meta.anchors;
    // a pivot axis left open (boots: "dx" moved the boot, its height is the picture's)
    if (a.pivot && a.pivot[1] === null) {
      const png = full.replace(/\.json$/, '.png');
      const { height = 0 } = fs.existsSync(png) ? await sharp(png).metadata() : {};
      a.pivot = [a.pivot[0], height];
    }
    const out: Record<string, unknown> = { version: 2 };
    for (const k of KEEP) if (raw[k] !== undefined) out[k] = raw[k];
    if (meta.hidden)
      out.views = Object.fromEntries(Object.keys(meta.hidden).map((v) => [v, false]));
    for (const k of [
      'attach',
      'pivot',
      'offset',
      'viewOffset',
      'sides',
      'depth',
      'rest',
      'hidesArms',
      'wrap',
      'limb',
    ] as const)
      if (a[k] !== undefined) out[k] = a[k];
    for (const k of LAST) if (raw[k] !== undefined) out[k] = raw[k];
    fs.writeFileSync(full, JSON.stringify(out, null, 2) + '\n');
    changed++;
  }
}
console.log(check ? `${old} files in format 1` : `${changed} files rewritten`);
