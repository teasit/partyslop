// Checks Tretstart products and draws a contact sheet of their art for a visual review.
//
//   node scripts/tretstart-check.ts                    all products: errors + tier overview
//   node scripts/tretstart-check.ts ouya zano          only these, plus <os tmp>/tretstart-<id>.png
//   node scripts/tretstart-check.ts --lang de --sheet  contact sheets for all products
//
// Exits with 1 if a product has errors or two products share a name.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { loadProducts } from '../server/games/tretstart/products.ts';

const args = process.argv.slice(2);
const li = args.indexOf('--lang');
const lang = li >= 0 ? args.splice(li, 2)[1] : 'de';
const si = args.indexOf('--sheet');
const sheetAll = si >= 0 && !!args.splice(si, 1);
const ART = path.resolve(import.meta.dirname, '../public/games/tretstart/art');

const all = loadProducts(lang);
const pick = args.length ? all.filter((p) => args.includes(p.id)) : all;
for (const id of args)
  if (!all.some((p) => p.id === id))
    console.log(`✗ ${id}: no content/${lang}/tretstart/${id}.json`);

let bad = 0;
for (const p of pick) {
  const ok = !p.errors.length;
  if (!ok) bad++;
  console.log(
    `${ok ? '✓' : '✗'} ${p.id.padEnd(16)} ×${String(p.tier?.multiplier).padEnd(4)} ${p.slides?.length ?? 0} slides  ${p.errors.join('; ')}`,
  );
}

const names = new Map<string, string[]>();
for (const p of all)
  names.set(p.name?.toLowerCase(), [...(names.get(p.name?.toLowerCase()) ?? []), p.id]);
for (const [n, ids] of names)
  if (ids.length > 1) (bad++, console.log(`✗ name "${n}" used by ${ids.join(', ')}`));

const tiers = new Map<number, number>();
for (const p of all) tiers.set(p.tier?.multiplier, (tiers.get(p.tier?.multiplier) ?? 0) + 1);
console.log(
  `\n${all.length} products · tiers: ${[...tiers]
    .sort((a, b) => a[0] - b[0])
    .map(([m, n]) => `×${m}: ${n}`)
    .join(', ')}`,
);
const origins = new Map<string, number>();
for (const p of all) origins.set(p.origin, (origins.get(p.origin) ?? 0) + 1);
console.log(`origins: ${[...origins].map(([o, n]) => `${o}: ${n}`).join(', ')}`);

// contact sheet: every PNG the product uses, ×6, with the file name order of first use
if (args.length || sheetAll)
  for (const p of pick) {
    const used = [
      ...new Set([
        ...p.slides.flatMap((s: any) => [
          ...(s.art ?? []),
          ...(s.steps ?? []).map((x: any) => x.art),
        ]),
        p.reveal?.art,
      ]),
    ].filter(Boolean) as string[];
    const files = used
      .map((a) =>
        a.startsWith('common/') ? path.join(ART, `${a}.png`) : path.join(ART, p.id, `${a}.png`),
      )
      .filter((f) => fs.existsSync(f));
    if (!files.length) continue;
    const S = 6;
    let x = 8;
    let h = 0;
    const comps = [];
    for (const f of files) {
      const m = await sharp(f).metadata();
      comps.push({
        input: await sharp(f)
          .resize(m.width! * S, m.height! * S, { kernel: 'nearest' })
          .toBuffer(),
        left: x,
        top: 8,
      });
      x += m.width! * S + 16;
      h = Math.max(h, m.height! * S);
    }
    const out = path.join(os.tmpdir(), `tretstart-${p.id}.png`);
    await sharp({ create: { width: x, height: h + 16, channels: 4, background: '#f4f0ff' } })
      .composite(comps)
      .png()
      .toFile(out);
    console.log(`sheet: ${out} (${used.join(', ')})`);
  }

process.exit(bad ? 1 : 0);
