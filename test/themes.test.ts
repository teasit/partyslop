// 🎨 The looks of the app (shared/themes.ts): readable, in step with the stylesheet, chosen by THEME.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  contrast,
  DEFAULT_THEME,
  READABLE,
  textPairs,
  themeCss,
  themeFrom,
  THEMES,
  themeVars,
} from '../shared/themes.ts';
import { ROOT, startServer, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer({ env: { THEME: 'nachtblau', THEME_PRIMARY: '#ffb03a' } });
});
after(() => srv.stop());

test('themes: text is readable on every surface', () => {
  for (const [id, theme] of Object.entries(THEMES))
    for (const [a, b] of textPairs(theme))
      assert.ok(contrast(a, b) >= READABLE, `${id}: ${a} on ${b} is ${contrast(a, b).toFixed(2)}`);
});

test('themes: the stylesheet and the static files hold the default one', () => {
  const read = (f: string) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  const root = read('css/pixel.css').match(/\n:root \{([^}]*)\}/)![1];
  for (const [k, v] of Object.entries(themeVars(THEMES[DEFAULT_THEME])))
    assert.ok(root.includes(`${k}: ${v};`), `${k}: ${v}`);
  for (const f of ['host.html', 'player.html', 'manifest.webmanifest'])
    assert.ok(read(f).includes(`"${THEMES[DEFAULT_THEME].bg}"`), f);
});

test('themes: THEME and colours of one’s own, what can’t be used is left out', () => {
  const warned: string[] = [];
  const from = (env: Record<string, string>) => {
    warned.length = 0;
    return themeFrom(env, (m) => warned.push(m));
  };
  assert.equal(from({}), THEMES[DEFAULT_THEME]);
  assert.equal(from({ THEME: ' Nachtblau ' }), THEMES.nachtblau);
  assert.deepEqual(warned, []);
  for (const THEME of ['rosa', 'constructor']) {
    assert.equal(from({ THEME }), THEMES[DEFAULT_THEME]);
    assert.equal(warned.length, 1);
  }

  const own = from({ THEME: 'kohle', THEME_BASE: '#3A1420', THEME_ACCENT: '#9fe870' });
  assert.deepEqual(warned, []);
  assert.equal(own.panel, '#3a1420');
  assert.equal(own.cyan, '#9fe870');
  assert.equal(own.yellow, THEMES.kohle.yellow);
  for (const [a, b] of textPairs(own)) assert.ok(contrast(a, b) >= READABLE, `${a} on ${b}`);

  // no colour (it would end up in the page's CSS), a light base, a dark button
  const unusable: Record<string, string>[] = [
    { THEME_BASE: 'red;}</style>' },
    { THEME_BASE: '#fdf3da' },
    { THEME_PRIMARY: '#402010' },
  ];
  for (const env of unusable) {
    assert.equal(from(env), THEMES[DEFAULT_THEME], JSON.stringify(env));
    assert.equal(warned.length, 1);
  }
});

test('themes: every page and the web app manifest get the chosen one', async () => {
  const theme = { ...THEMES.nachtblau, yellow: '#ffb03a' };
  for (const url of [`${srv.P}/`, `${srv.P}/tv/ABCDE`, `${srv.P}/preview.html`, `${srv.H}/`]) {
    const html = await (await fetch(url)).text();
    assert.ok(html.indexOf(themeCss(theme)) > html.lastIndexOf('rel="stylesheet"'), url);
  }
  assert.match(await (await fetch(`${srv.P}/`)).text(), /name="theme-color" content="#0b1424"/);
  const app = await (await fetch(`${srv.P}/manifest.webmanifest`)).json();
  assert.equal(app.background_color, theme.bg);
  assert.equal(app.theme_color, theme.bg);
});
