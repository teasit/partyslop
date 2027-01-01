// The TV's stylesheets in pixels of a 1920×1080 screen (scripts/tv-px.ts): what has a size in
// pixels takes the same part of the picture on a 4K TV.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PHONE_CSS, tvPixels } from '../scripts/tv-px.ts';
import { ROOT } from '../scripts/build-web.ts';

const same = (css: string) => assert.equal(tvPixels(css), css);

test('pixels become --tv-px, everywhere in a value', () => {
  assert.equal(tvPixels('.a { width: 10px }'), '.a { width: calc(10 * var(--tv-px)) }');
  assert.equal(
    tvPixels('.a { margin: -2.5px 1vw 0px; --gap: min(2vw, 8px); }'),
    '.a { margin: calc(-2.5 * var(--tv-px)) 1vw 0px; --gap: min(2vw, calc(8 * var(--tv-px))); }',
  );
  assert.equal(
    tvPixels('@media (min-width: 9px) { .a:hover { top: 1px } }'),
    '@media (min-width: 9px) { .a:hover { top: calc(1 * var(--tv-px)) } }',
  );
});

test('what is no length on the page stays: strings, comments, urls, @property, --tv-px itself', () => {
  same('/* 3px; */ .a { content: "3px; }"; background: url(/img/a-3px.png) }');
  same('@property --b { syntax: "<length>"; inherits: false; initial-value: 4px }');
  same(':root { --tv-px: max(1px, calc(100vw / 1920)) }');
});

test('a declaration old browsers drop stays one they drop', () => {
  same('.a { height: calc(100dvh - 4px) }');
  same('.a { width: min(5cqw, 4px) }');
  // a custom property is never dropped
  assert.equal(
    tvPixels('.a { --w: min(5cqw, 4px) }'),
    '.a { --w: min(5cqw, calc(4 * var(--tv-px))) }',
  );
});

test('on a phone (--tv-px: 1px) every stylesheet says what it said', () => {
  const files = ['public/css', 'public/games'].flatMap((d) =>
    fs
      .readdirSync(path.join(ROOT, d), { recursive: true })
      .map((f) => path.join(ROOT, d, String(f)))
      .filter((f) => f.endsWith('.css')),
  );
  assert.ok(files.length > 40);
  for (const f of files.filter((x) => !PHONE_CSS.test(x))) {
    const css = fs.readFileSync(f, 'utf8');
    const back = tvPixels(css).replace(/calc\((-?[\d.]+) \* var\(--tv-px\)\)/g, '$1px');
    assert.equal(back, css, path.relative(ROOT, f));
  }
});
