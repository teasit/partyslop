/// <reference lib="dom" />
// Every built-in item on a plain avatar, in poses and views, as one PNG each – the references of
// test/avatar-golden.test.ts and a quick way to compare two versions of the painter.
// Needs a built client and Chromium, like scripts/shoot.ts:
//
//   node scripts/avatar-goldens.ts                 updates test/fixtures/avatar-goldens.json (a hash
//                                                  of the pixels per picture, see the test)
//   node scripts/avatar-goldens.ts --out /tmp/a    writes the pictures as PNGs instead
//   node scripts/avatar-goldens.ts --compare /tmp/a  compares with such a folder (prints the files
//                                                  that differ)
//
// File names: <item, "plain", "male" or "female">--<view>--<clip>.png
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { ROOT, startServer } from '../test/helpers.ts';
import { goldenCases, type GoldenCase } from '../test/avatar-cases.ts';

const args = process.argv.slice(2);
let out = '';
let compare = '';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = path.resolve(args[++i]);
  else if (args[i] === '--compare') compare = path.resolve(args[++i]);
}

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean) as string[];

/** Renders the cases in a browser: file name → PNG bytes. */
export async function renderGoldens(cases: GoldenCase[]): Promise<Map<string, Buffer>> {
  const srv = await startServer();
  const executablePath = CANDIDATES.find((p) => fs.existsSync(p));
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${srv.P}/preview.html?still`);
    await page.waitForFunction(() => !!(window as { __previewPixel?: unknown }).__previewPixel);
    const shots: [string, string][] = await page.evaluate(async (cases) => {
      const { avatarEl, avatarsLoading } = (window as unknown as { __previewPixel: any })
        .__previewPixel;
      const els = cases.map((c) => {
        const el = avatarEl(
          { id: 'g', name: 'g', color: '#3a8aff', gender: c.gender, equip: c.equip },
          {
            pose: c.clip,
            facing: c.view,
            view: c.view,
            clip: c.clip,
            scale: 1,
            react: false,
            idle: false,
          },
        );
        document.body.append(el);
        return el;
      });
      // pictures load asynchronously
      for (let i = 0; i < 200 && (avatarsLoading?.() ?? 0) > 0; i++)
        await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 300));
      return cases.map((c, i) => [
        c.file,
        (els[i].querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png'),
      ]);
    }, cases);
    if (errors.length) throw new Error(errors.join('\n'));
    return new Map(
      shots.map(([f, url]) => [f, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')]),
    );
  } finally {
    await browser.close();
    await srv.stop();
  }
}

export const MANIFEST = path.join(ROOT, 'test/fixtures/avatar-goldens.json');

/** The built-in items as golden cases need them. */
export function builtinItems(): { id: string; slot: string }[] {
  const slotOf: Record<string, string> = {
    hut: 'hat',
    frisur: 'hair',
    brille: 'glasses',
    kleidung: 'outfit',
    hose: 'pants',
    arme: 'arms',
    umhang: 'cape',
    schuhe: 'boots',
  };
  return fs
    .readdirSync(path.join(ROOT, 'content/shop'), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ id: path.basename(f, '.json'), slot: slotOf[f.split(path.sep)[0]] }));
}

/** A hash of a picture's pixels (not of the PNG bytes: encoders differ between browsers). */
export async function pixelHash(png: Buffer): Promise<string> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return crypto
    .createHash('sha1')
    .update(`${info.width}x${info.height}`)
    .update(data)
    .digest('hex')
    .slice(0, 16);
}

if (import.meta.main) {
  const shots = await renderGoldens(goldenCases(builtinItems()));
  if (compare) {
    let diff = 0;
    for (const [f, png] of shots) {
      const other = path.join(compare, f);
      if (!fs.existsSync(other) || !fs.readFileSync(other).equals(png)) {
        console.log(f);
        diff++;
      }
    }
    console.log(`${diff} of ${shots.size} differ`);
  } else if (out) {
    fs.mkdirSync(out, { recursive: true });
    for (const [f, png] of shots) fs.writeFileSync(path.join(out, f), png);
    console.log(`${shots.size} pictures in ${out}`);
  } else {
    const hashes: Record<string, string> = {};
    for (const [f, png] of [...shots].sort(([a], [b]) => a.localeCompare(b)))
      hashes[f] = await pixelHash(png);
    fs.writeFileSync(MANIFEST, JSON.stringify(hashes, null, 2) + '\n');
    console.log(`${shots.size} hashes in ${path.relative(ROOT, MANIFEST)}`);
  }
}
