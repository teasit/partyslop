import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  SLOTS,
  SLOT_FOLDERS,
  SLOT_MAX,
  customItemId,
  type Item,
  type Slot,
} from '../shared/items.ts';
import { itemFileMeta } from '../shared/itemfiles.ts';

/**
 * The item catalog: built-in items (content/shop/, shipped with the app) and custom ones
 * (<CONTENT_DIR>/shop/) – both pictures + JSON in the same layout (shared/items.ts,
 * shared/itemfiles.ts). prepareItems() puts the pictures into <cache>/items/ – built-in ones as
 * they are, custom ones trimmed and scaled down to the slot's size – and returns the catalog
 * (served as /media/items.json, see Media).
 */
export const BUILTIN_SHOP = path.resolve(import.meta.dirname, '..', 'content', 'shop');

/** An item of the catalog: the price only when its JSON sets one (else by tier, see Shop). */
export type ItemDef = Omit<Item, 'price'> & { price?: number };

const IMG_EXT = /\.(png|jpe?g|webp|gif|avif|tiff?)$/i;
const SAFE_ID = /^[\w-]{1,80}$/;
/** an item's files: <name>.png, <name>.back.png, .side.png, .top.png, .pattern.png, <name>.json */
interface Files {
  name: string;
  picture?: string;
  back?: string;
  side?: string;
  top?: string;
  pattern?: string;
  json?: string;
  /** in a sub folder "ab18" / "nsfw" */
  adult: boolean;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (IMG_EXT.test(e.name) || e.name.endsWith('.json')) out.push(p);
  }
  return out.sort();
}

/** The files of a slot folder, grouped by item (names compared without case). */
function collect(dir: string): Files[] {
  const byName = new Map<string, Files>();
  for (const file of walk(dir)) {
    const base = path.basename(file).replace(/\.[^.]+$/, '');
    const view = /\.(back|side|top|pattern)$/i.exec(base)?.[1].toLowerCase() as
      'back' | 'side' | 'top' | 'pattern' | undefined;
    const kind = /\.json$/i.test(file) ? 'json' : (view ?? 'picture');
    const name = view && kind !== 'json' ? base.replace(/\.[^.]+$/, '') : base;
    const key = name.toLowerCase();
    let f = byName.get(key);
    if (!f) byName.set(key, (f = { name, adult: false }));
    if (f[kind]) continue;
    f[kind] = file;
    if (kind === 'picture' || kind === 'json') {
      f.name = name;
      f.adult ||= path
        .relative(dir, path.dirname(file))
        .split(path.sep)
        .some((d) => /^(ab ?18|nsfw|18\+?)$/i.test(d));
    }
  }
  return [...byName.values()];
}

function slug(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'img'
  );
}

const version = (file: string) =>
  crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);

/**
 * A custom picture made to fit the slot: trimmed (single pictures) and scaled down, pixel-sharp.
 * A skirt may be taller by the rows that hang over the legs.
 */
async function fitPicture(src: string, dest: string, slot: Slot, { frames = 1, skirt = 0 }) {
  const mw = SLOT_MAX[slot][0];
  const mh = SLOT_MAX[slot][1] + skirt;
  const img = sharp(src, { animated: false, limitInputPixels: 20e6 });
  if (frames <= 1) {
    await img
      .trim({ threshold: 0 })
      .resize(mw, mh, { fit: 'inside', kernel: 'nearest', withoutEnlargement: true })
      .png()
      .toFile(dest);
    return;
  }
  // a strip of frames: every frame scaled alike (no trimming – it would shift them)
  const { width = 1, height = 1 } = await img.metadata();
  const fw = Math.max(1, Math.floor(width / frames));
  const f = Math.min(1, mw / fw, mh / height);
  const w = Math.max(1, Math.floor(fw * f));
  const h = Math.max(1, Math.round(height * f));
  await img
    .resize(w * frames, h, { fit: 'fill', kernel: 'nearest' })
    .png()
    .toFile(dest);
}

/**
 * Reads built-in and custom items, writes their pictures to `dest` and returns the catalog
 * (sorted for the shop). Problems with single items are logged; the item is left out or the bad
 * setting skipped.
 */
export async function prepareItems({
  customDir,
  dest,
  lang,
  builtinDir = BUILTIN_SHOP,
  log = console.warn,
}: {
  customDir: string | null;
  dest: string;
  lang: string;
  builtinDir?: string;
  log?: (msg: string) => void;
}): Promise<ItemDef[]> {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const items: ItemDef[] = [];
  const ids = new Set<string>();
  const sources: [string, boolean][] = [[builtinDir, true]];
  if (customDir && path.resolve(customDir) !== path.resolve(builtinDir))
    sources.push([customDir, false]);
  for (const [root, builtin] of sources)
    for (const slot of SLOTS)
      for (const f of collect(path.join(root, SLOT_FOLDERS[slot]))) {
        const label = `${builtin ? 'content/shop' : 'shop'}/${SLOT_FOLDERS[slot]}/${f.name}`;
        const id = builtin ? f.name : customItemId(slot, slug(f.name).toLowerCase());
        if (!SAFE_ID.test(id)) {
          log(`[items] ${label}: the file name may only use letters, digits, - and _`);
          continue;
        }
        if (ids.has(id)) continue;
        // arm skins may be colours and a pattern only – everything else needs a picture
        if (!f.picture && !(slot === 'arms' && f.json)) continue;
        let raw: unknown = {};
        if (f.json)
          try {
            raw = JSON.parse(fs.readFileSync(f.json, 'utf8'));
          } catch (e) {
            log(`[items] ${label}.json: not valid JSON (${(e as Error).message})`);
          }
        const { meta, problems } = itemFileMeta(raw, slot, lang);
        if (problems.length) log(`[items] ${label}.json: ${problems.join('; ')}`);
        const out = (suffix: string) => path.join(dest, `${id}${suffix}.png`);
        const url = (suffix: string) => `/media/items/${id}${suffix}.png?v=${version(out(suffix))}`;
        const pictures: Partial<Pick<Item, 'url' | 'back' | 'side' | 'top' | 'pattern'>> = {};
        try {
          for (const [src, suffix, key] of [
            [f.picture, '', 'url'],
            [f.back, '--back', 'back'],
            [f.side, '--side', 'side'],
            [f.top, '--top', 'top'],
            [f.pattern, '--pattern', 'pattern'],
          ] as const) {
            if (!src) continue;
            if (builtin && /\.png$/i.test(src)) fs.copyFileSync(src, out(suffix));
            else if (key === 'pattern')
              await sharp(src, { animated: false, limitInputPixels: 20e6 })
                .resize(32, 32, { fit: 'inside', kernel: 'nearest', withoutEnlargement: true })
                .png()
                .toFile(out(suffix));
            else await fitPicture(src, out(suffix), slot, meta.anchors);
            pictures[key] = url(suffix);
          }
        } catch (e) {
          log(`[items] ${label}: picture skipped (${(e as Error).message})`);
          continue;
        }
        // not visible from behind: on request, and glasses without a picture of their own
        if (!pictures.back && (meta.hidden?.back || slot === 'glasses')) pictures.back = false;
        if (!pictures.side && meta.hidden?.side) pictures.side = false;
        if (!pictures.top && meta.hidden?.top) pictures.top = false;
        ids.add(id);
        items.push({
          ...meta.anchors,
          id,
          slot,
          name: meta.name ?? f.name.replace(/[_-]+/g, ' '),
          ...pictures,
          ...(builtin ? { builtin: true } : {}),
          ...(meta.price !== undefined ? { price: meta.price } : {}),
          unlock: meta.unlock ?? null,
          ...(meta.tier ? { tier: meta.tier } : {}),
          ...((meta.nsfw ?? f.adult) ? { nsfw: true } : {}),
          ...(meta.gender ? { gender: meta.gender } : {}),
          ...(meta.order !== undefined ? { order: meta.order } : {}),
        });
      }
  // the shop order: by "order", then built-in before custom, then by name
  const rank = (it: ItemDef) => it.order ?? Infinity;
  items.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Number(!!b.builtin) - Number(!!a.builtin) ||
      a.name.localeCompare(b.name),
  );
  return items;
}
