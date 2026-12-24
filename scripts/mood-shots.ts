// Pictures of the 3D kit's moods and effects from the gallery (/preview.html?models=…&mood=…).
// Needs a browser with WebGL – in Docker:
//
//   scripts/browser.sh scripts/mood-shots.ts                    every mood → shots/moods/<mood>.png, and
//                                                               all of them on shots/moods/sheet.png
//   scripts/browser.sh scripts/mood-shots.ts sunset,storm --query 'models=island&scene=bay'
//   scripts/browser.sh scripts/mood-shots.ts sunset --fx portal,splash     effects, a moment after they began
//   scripts/browser.sh scripts/mood-shots.ts --docs             → docs/dev/models/mood-<mood>.webp
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { MOOD_NAMES } from '../shared/scenery/moods.ts';
import { startServer } from '../test/helpers.ts';
import { findChromium } from './chromium.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? null : args.splice(i, 2)[1];
};
const docs = args.includes('--docs') && args.splice(args.indexOf('--docs'), 1).length > 0;
const query = option('--query') ?? 'models=basics';
const fx = option('--fx')?.split(',') ?? null;
const [W, H] = (option('--size') ?? '1280x720').split('x').map(Number);
const moods = args[0]?.split(',') ?? MOOD_NAMES;
const OUT = docs ? 'docs/dev/models' : 'shots/moods';
mkdirSync(OUT, { recursive: true });

/** seconds after its start that show an effect best */
const AT: Record<string, number> = {
  explode: 0.25,
  puff: 0.3,
  splash: 0.35,
  sparkle: 0.3,
  muzzle: 0.03,
  beam: 0.08,
  electric: 0.12,
  freeze: 0.25,
  heal: 0.6,
  portal: 1,
  trail: 1.6,
};

const srv = await startServer();
const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = 0;
const shots: Buffer[] = [];
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  for (const mood of moods)
    for (const e of fx ?? ['']) {
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (x) => errors.push(x.message));
      page.on('console', (m) => {
        if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 1500));
      });
      const t0 = Date.now();
      await page.goto(
        `${srv.P}/preview.html?${query}&mood=${mood}&bare${e ? `&fx=${e}&at=${AT[e] ?? 0.6}` : '&still'}`,
      );
      await page.waitForSelector('html[data-preview]', { timeout: 20_000 });
      const own = await page.evaluate<string[]>(`window.__previewErrors`);
      if (e) await page.waitForTimeout((AT[e] ?? 0.6) * 1000 + 600);
      const shot = await page.screenshot();
      const name = `mood-${mood}${e && `-${e}`}`;
      if (docs) await sharp(shot).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`);
      else await sharp(shot).toFile(`${OUT}/${name.slice(5)}.png`);
      shots.push(await sharp(shot).resize(640, 360).toBuffer());
      const bad = [...errors, ...own].filter((x) => !/GPU stall|favicon|WebSocket/.test(x));
      failed += bad.length;
      console.log(name, `${Date.now() - t0} ms`, bad.length ? bad : '');
      await page.close();
    }
  if (!docs && shots.length > 1) {
    const cols = shots.length > 4 ? 3 : 2;
    await sharp({
      create: {
        width: cols * 640,
        height: Math.ceil(shots.length / cols) * 360,
        channels: 3,
        background: '#140c1c',
      },
    })
      .composite(
        shots.map((input, i) => ({
          input,
          left: (i % cols) * 640,
          top: Math.floor(i / cols) * 360,
        })),
      )
      .png()
      .toFile(`${OUT}/sheet.png`);
  }
} finally {
  await browser.close();
  await srv.stop();
}
process.exitCode = failed ? 1 : 0;
