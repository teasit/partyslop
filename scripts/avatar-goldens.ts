/// <reference lib="dom" />
// Every built-in item on a plain avatar, in poses and views, as one PNG each – the references of
// test/avatar-golden.test.ts and a quick way to compare two versions of the painter.
// Needs a built client and Chromium, like scripts/shoot.ts:
//
//   node scripts/avatar-goldens.ts                         writes test/fixtures/avatars/*.png
//   node scripts/avatar-goldens.ts --out /tmp/a            somewhere else
//   node scripts/avatar-goldens.ts --compare /tmp/a        compares with another folder instead
//                                                          (prints the files that differ)
//
// File names: <item or "plain">--<view>--<clip>.png
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { ROOT, startServer } from '../test/helpers.ts';
import { goldenCases, type GoldenCase } from '../test/avatar-cases.ts';

const args = process.argv.slice(2);
let out = path.join(ROOT, 'test/fixtures/avatars');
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
          { id: 'g', name: 'g', color: '#3a8aff', equip: c.equip },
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

if (import.meta.main) {
  const items = fs
    .readdirSync(path.join(ROOT, 'content/shop'), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.json'));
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
  const list = items.map((f) => ({
    id: path.basename(f, '.json'),
    slot: slotOf[f.split(path.sep)[0]],
  }));
  const shots = await renderGoldens(goldenCases(list));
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
  } else {
    fs.mkdirSync(out, { recursive: true });
    for (const [f, png] of shots) fs.writeFileSync(path.join(out, f), png);
    console.log(`${shots.size} pictures in ${out}`);
  }
}
