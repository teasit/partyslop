// What the browsers get (scripts/build-web.ts): code the oldest supported ones understand, and pages
// that don't load what they don't need.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as esbuild from 'esbuild';
import { ASSETS, buildOptions, ROOT, TARGET } from '../scripts/build-web.ts';

const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

test('the build has no syntax newer than its oldest browser, the vendor files neither', async () => {
  assert.ok(TARGET.includes('chrome94'), 'the TVs of 2023 (docs/dev/old-tvs.md)');
  const files = walk(ASSETS).filter((f) => /\.m?js$/.test(f));
  assert.ok(files.some((f) => /pixi-/.test(f)) && files.some((f) => /pixijs-3d/.test(f)));
  for (const f of files) {
    const code = fs.readFileSync(f, 'utf8');
    const as = async (target: string | string[]) =>
      (await esbuild.transform(code, { format: 'esm', target, logLevel: 'silent' })).code;
    // esbuild finds nothing to rewrite for these browsers
    assert.equal(
      (await as('chrome94')) === (await as('esnext')),
      true,
      `${path.relative(ASSETS, f)} has syntax Chromium 94 doesn't know`,
    );
  }
});

test('the pages load the list of songs, not their notes, and no renderer', async () => {
  const { js } = buildOptions(true);
  const r = await esbuild.build({ ...js, absWorkingDir: ROOT, write: false, logLevel: 'silent' });
  const outs = r.metafile!.outputs;
  for (const page of ['host', 'player']) {
    const main = Object.keys(outs).find((k) => outs[k].entryPoint === `client/js/${page}/main.ts`)!;
    const seen = new Set<string>();
    const vendor: string[] = [];
    const visit = (out: string) => {
      if (seen.has(out)) return;
      seen.add(out);
      for (const i of outs[out].imports)
        if (i.kind === 'import-statement') {
          if (i.external) vendor.push(i.path);
          else visit(i.path);
        }
    };
    visit(main);
    const sources = [...seen].flatMap((o) => Object.keys(outs[o].inputs));
    assert.deepEqual(vendor, [], `${page}: PixiJS only comes with a game`);
    assert.deepEqual(
      sources.filter((s) => /\/music-(mars|puzzle|ages)\.ts$|\/jsqr\/|^client\/games\//.test(s)),
      [],
      page,
    );
  }
  // the list is what the engine knows of the real songs
  const { SONGS, PLAYLISTS, trackSteps } = await import('../client/js/common/audio/songs.ts');
  const stub = await esbuild.build({
    ...js,
    entryPoints: undefined,
    stdin: {
      contents: `export { SONGS, PLAYLISTS, trackSteps } from '/js/common/audio/songs.js';`,
      resolveDir: ROOT,
    },
    splitting: false,
    sourcemap: false,
    write: false,
  });
  const list = await import(
    `data:text/javascript;base64,${Buffer.from(stub.outputFiles![0].contents).toString('base64')}`
  );
  assert.deepEqual(list.PLAYLISTS, PLAYLISTS);
  assert.deepEqual(Object.keys(list.SONGS), Object.keys(SONGS));
  for (const track of Object.keys(SONGS))
    assert.equal(
      list.trackSteps({ song: list.SONGS[track], list: null, track, name: track }),
      trackSteps({ song: SONGS[track], list: null, track, name: track }),
      track,
    );
});
