/// <reference lib="dom" />
// A contact sheet of pixel avatars wearing shop items – for checking item art quickly.
// Needs a built client and Chromium, like scripts/shoot.ts (run it in the same Playwright image):
//
//   node scripts/avatars.ts outfit-malle pants-bulge+boots-clogs     one row per look ('+' combines items)
//   node scripts/avatars.ts --poses idle,happy --back arms-balloon
//   node scripts/avatars.ts --gender female --views    a character, in all four views
//   node scripts/avatars.ts --all hat                                 every item of a slot (or --all)
//   node scripts/avatars.ts --all hat --views front,side --cols 4     … as a grid, only these views
//
// Writes shots/avatars.png (--out file). Each row: one look in every pose (× back side).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { ROOT, startServer } from '../test/helpers.ts';

const args = process.argv.slice(2);
let poses = ['idle', 'happy', 'angry'];
let back = false;
/** these views of every look (--views alone: all four) */
let views: string[] = [];
/** looks side by side */
let cols = 1;
/** the character of the looks: male | female */
let gender = '';
/** every item (of a slot) as its own row */
let all = '';
let out = path.join(ROOT, 'shots/avatars.png');
let scale = 4;
const looks: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--poses') poses = args[++i].split(',');
  else if (a === '--all') all = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : '*';
  else if (a === '--back') back = true;
  else if (a === '--views')
    views = /^(front|side|back|top)\b/.test(args[i + 1] ?? '')
      ? args[++i].split(',')
      : ['front', 'side', 'back', 'top'];
  else if (a === '--cols') cols = Number(args[++i]);
  else if (a === '--gender') gender = args[++i];
  else if (a === '--out') out = path.resolve(args[++i]);
  else if (a === '--scale') scale = Number(args[++i]);
  else looks.push(a);
}
if (!looks.length) looks.push('');

const srv = await startServer();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // the preview index page carries the avatar painter (window.__previewPixel)
  await page.goto(`${srv.P}/preview.html`);
  await page.waitForFunction(() => !!(window as { __previewPixel?: unknown }).__previewPixel);
  await page.evaluate(
    async ({ looks, poses, back, views, gender, scale, all, cols }) => {
      const { avatarEl, itemCatalog } = (window as unknown as { __previewPixel: any })
        .__previewPixel;
      const catalog: Map<string, { id: string; slot: string }> = await itemCatalog();
      if (all)
        looks = [...catalog.values()]
          .filter((it) => all === '*' || it.slot === all)
          .map((it) => it.id);
      document.body.innerHTML = '';
      document.body.style.cssText =
        'background:#2a2440;margin:0;padding:8px;font:14px sans-serif;color:#fff';
      if (cols > 1)
        document.body.style.cssText += `;display:grid;grid-template-columns:repeat(${cols},max-content);gap:4px 18px`;
      for (const look of looks) {
        const equip: Record<string, string> = {};
        for (const id of look.split('+').filter(Boolean)) {
          const it = catalog.get(id);
          if (!it) throw new Error(`unknown item ${id}`);
          equip[it.slot] = id;
        }
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:10px;align-items:flex-end;margin-bottom:6px';
        const label = document.createElement('div');
        label.textContent = look || '(nothing)';
        label.style.cssText = `flex:none;width:${cols > 1 ? 74 : 170}px;word-break:break-all`;
        row.append(label);
        for (const facing of views.length ? views : back ? ['front', 'back'] : ['front']) {
          for (const pose of poses)
            row.append(
              avatarEl(
                { id: 'x', name: 'x', color: '#3a8aff', equip, gender: gender || undefined },
                { pose, scale, facing, react: false },
              ),
            );
        }
        document.body.append(row);
      }
    },
    { looks, poses, back, views, gender, scale, all, cols },
  );
  await page.waitForTimeout(1500);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, fullPage: true });
  console.log(out);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await srv.stop();
}
