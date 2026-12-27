// test-impact: every-game (TEST_GAMES=snake limits the check to the clashes of those games)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The class names and @keyframes names a stylesheet defines (in its selectors, not its values). */
function defined(file: string) {
  const css = fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(['"])(?:\\.|(?!\1).)*\1/g, '""');
  const classes = new Set<string>();
  const keyframes = new Set<string>();
  // what stands before every "{": a selector list, an at-rule or a keyframe (from, 50%)
  for (const [, pre] of css.matchAll(/([^{};]*)\{/g)) {
    const p = pre.trim();
    const k = p.match(/^@(?:-webkit-)?keyframes\s+([\w-]+)/);
    if (k) keyframes.add(k[1]);
    else if (!p.startsWith('@') && !/^(from|to|[\d.]+%)/.test(p))
      for (const [, c] of p.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(c);
  }
  return { classes, keyframes };
}

function cssIn(dir: string) {
  const out = { classes: new Set<string>(), keyframes: new Set<string>() };
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.css'))) {
    const d = defined(path.join(dir, f));
    for (const c of d.classes) out.classes.add(c);
    for (const k of d.keyframes) out.keyframes.add(k);
  }
  return out;
}

test('game stylesheets: no two games define the same class or animation', () => {
  // A game's stylesheet stays in the page once loaded (useCss, client/js/common/ui.ts): a TV that
  // played Schnappschuss still has snapshot.css when Schlangengrube starts, so a class or
  // @keyframes name both define restyles the other game (a framed 3:2 stage over the snake pit).
  // Every game keeps to its own prefix (sg-, sn-, bf-, bl- …); single-word modifiers (.first,
  // .ok) only ever go with a game's class, the shared classes come from public/css/.
  const shared = cssIn(path.join(ROOT, 'public/css'));
  const games = fs
    .readdirSync(path.join(ROOT, 'public/games'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => {
      const id = e.name;
      const css = cssIn(path.join(ROOT, 'public/games', id));
      // the other games' stylesheets it builds on (Zeitstrahl: the Song Quiz layout, sq-*)
      const loads = new Set<string>();
      const src = path.join(ROOT, 'client/games', id);
      const files = fs.existsSync(src) ? fs.readdirSync(src, { recursive: true }) : [];
      for (const f of files.map(String).filter((x) => /\.tsx?$/.test(x)))
        for (const [, other] of fs
          .readFileSync(path.join(src, f), 'utf8')
          .matchAll(/useCss\(\s*['"`]\/games\/([\w-]+)\//g))
          if (other !== id) loads.add(other);
      const own = [...css.classes].filter((c) => c.includes('-') && !shared.classes.has(c));
      return { id, own: new Set(own), keyframes: css.keyframes, loads };
    });
  assert.ok(games.length >= 5, games.map((g) => g.id).join());

  const only = process.env.TEST_GAMES?.split(',').filter(Boolean);
  const clashes: string[] = [];
  for (const [i, a] of games.entries()) {
    if (!only || only.includes(a.id))
      for (const k of a.keyframes)
        if (shared.keyframes.has(k)) clashes.push(`${a.id} redefines the shared @keyframes ${k}`);
    for (const b of games.slice(i + 1)) {
      if (only && !only.includes(a.id) && !only.includes(b.id)) continue;
      if (a.loads.has(b.id) || b.loads.has(a.id)) continue;
      const classes = [...a.own].filter((c) => b.own.has(c));
      const frames = [...a.keyframes].filter((k) => b.keyframes.has(k));
      if (classes.length) clashes.push(`${a.id} + ${b.id}: .${classes.join(', .')}`);
      if (frames.length) clashes.push(`${a.id} + ${b.id}: @keyframes ${frames.join(', ')}`);
    }
  }
  assert.deepEqual(clashes, []);
});
