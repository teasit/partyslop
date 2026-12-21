// 🎵 The pre-rendered music in a real browser (headless Chromium): the files of `npm run music`
// (public/music/) play in <audio> elements – they move on, loop, follow the intensity and pause
// when muted – and the sound effects still play live. Skipped without Chromium or without the
// rendered music (CI renders it, see .github/workflows/music.yml). Nobody listens here: what is
// checked is what the elements do.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import * as esbuild from 'esbuild';
import { hostCookie, ROOT, sleep } from './helpers.ts';
import { skip as noBrowser, useBrowser } from './browser-kit.ts';
import { buildOptions } from '../scripts/build-web.ts';

const MANIFEST = path.join(ROOT, 'public/music/manifest.json');
const skip = noBrowser || (fs.existsSync(MANIFEST) ? false : 'no rendered music (npm run music)');
const b = useBrowser();

interface Render {
  variant: string;
  bpm: number;
  loopStart: number;
  loopEnd: number;
  duration: number;
}
const manifest = () =>
  JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as {
    bpmAt: number[];
    tracks: Record<string, { bpm: number[]; renders: Render[] }>;
  };

/** Every AudioContext the page makes, and its sample rate. */
const COUNT_CONTEXTS = `{ const A = window.AudioContext; window.AudioContext = class extends A {
  constructor(o) { super(o); (window.__contexts ??= []).push({ asked: o?.sampleRate ?? null, rate: this.sampleRate }); } }; }`;

/** A page of the server with the engine (Chip of audio.ts) bundled in, as `kit.Chip`. */
async function enginePage(page: Page) {
  const bundle = await esbuild.build({
    stdin: { contents: `export { Chip } from '/js/common/audio.js';`, resolveDir: ROOT },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'kit',
    plugins: buildOptions(false).js.plugins,
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(`window.chip = new kit.Chip(); chip.unlock();`);
}

/** What the music's elements do: file, position, rate, paused. */
type El = { file: string | null; t: number; rate: number; paused: boolean; state: string };
const elements = (page: Page) =>
  page.evaluate<El[]>(`chip.player.voices.map((v) => ({ file: v.file, t: v.el.currentTime,
    rate: v.el.playbackRate, paused: v.el.paused, state: v.state }))`);
const playing = async (page: Page) =>
  (await elements(page)).filter((e) => !e.paused && e.file && e.state !== 'cut');

/** Waits until fn (page code) is true. */
const until = (page: Page, fn: string, timeout = 10_000) =>
  page.waitForFunction(fn, null, { timeout, polling: 20 });

test(
  'browser: the music plays from the rendered files – it loops, moves on, follows the intensity and pauses when muted',
  { skip },
  async () => {
    const m = manifest();
    const { page, errors, close } = await b.open('/music/manifest.json', undefined, (p) =>
      Promise.all([
        p.addInitScript(COUNT_CONTEXTS),
        // (a JSON page has no icon of its own: the browser asks for /favicon.ico)
        p.route('**/favicon.ico', (r) => r.fulfill({ status: 204 })),
      ]),
    );
    try {
      await enginePage(page);
      // a track that loops until the round ends (the suspense playlist)
      await page.evaluate(`chip.setIntensity(0.3); chip.playMusic('countdown');`);
      await until(page, `chip.player.voices.some((v) => !v.el.paused && v.el.currentTime > 0.5)`);
      const track = await page.evaluate<string>(`chip.currentTrack`);
      const calm = m.tracks[track].renders.find((r) => r.variant === 'calm')!;
      let [el] = await playing(page);
      assert.match(
        el.file!,
        new RegExp(`^${track}\\.calm\\.\\w+\\.(webm|m4a)$`),
        'the calm render',
      );
      // the time goes on in the file
      const t0 = el.t;
      await sleep(1000);
      [el] = await playing(page);
      assert.ok(el.t - t0 > 0.7 && el.t - t0 < 1.5, `played ${el.t - t0} s in 1 s`);

      // the loop: jump close to loopEnd − loopStart, the player's clock follows the element
      const L = calm.loopEnd - calm.loopStart;
      await page.evaluate(
        `chip.player.voices.find((v) => !v.el.paused && v.file).el.currentTime = ${L - 1.5}`,
      );
      // when the second one starts, measured on the clock of the page: where the first one is at
      // loopEnd (its position extrapolated) and where the second one was at 0
      const loop = await page.evaluate<{
        seam: number;
        both: boolean;
        same: boolean;
      }>(`(async () => {
        const vs = chip.player.voices;
        const a = vs.find((v) => !v.el.paused && v.file);
        const el = a.el;
        const L = ${L};
        let atL = null, at0 = null, b = null, both = false;
        const until = performance.now() + 4000;
        while (performance.now() < until && at0 === null) {
          await new Promise((r) => setTimeout(r, 5));
          const now = performance.now() / 1000;
          if (!el.paused && el.currentTime < L) atL = now + (L - el.currentTime) / el.playbackRate;
          b ??= vs.find((v) => v.el !== el && !v.el.paused && v.file);
          if (!b) continue;
          both ||= !el.paused;
          if (b.el.currentTime > 0.05) at0 = now - b.el.currentTime / b.el.playbackRate;
        }
        return { seam: at0 - atL, both, same: b?.file === a.file };
      })()`);
      assert.ok(loop.same, 'the same file again');
      assert.ok(loop.both, 'the loop starts while the end rings out');
      // its step 0 sounds where the first one's music ends
      const ms = Math.round(loop.seam * 1000);
      console.log(`# loop seam: the second element starts ${ms} ms after loopEnd − loopStart`);
      assert.ok(Math.abs(loop.seam) < 0.1, `the loop starts ${ms} ms off`);
      // the first one stops after its tail
      await until(
        page,
        `chip.player.voices.filter((v) => !v.el.paused && v.file).length === 1`,
        (calm.duration - calm.loopEnd + 2) * 1000,
      );

      // the intensity: a faster playbackRate, no seek
      const rate = (await playing(page))[0].rate;
      await page.evaluate(`chip.setIntensity(0.5)`);
      await sleep(1500);
      const [faster] = await playing(page);
      assert.match(faster.file!, /\.calm\./, 'still the calm render');
      assert.ok(faster.rate > rate + 0.05, `${faster.rate} > ${rate}`);
      // the tense render from 0.6 on
      await page.evaluate(`chip.setIntensity(0.9)`);
      await until(
        page,
        `chip.player.voices.some((v) => !v.el.paused && /\\.tense\\./.test(v.file))`,
      );
      await sleep(600);
      const tense = await playing(page);
      assert.equal(tense.length, 1, 'crossfaded');
      assert.match(tense[0].file!, /\.tense\./);

      // muted: paused, not playing at volume 0; back on where it would be
      await page.evaluate(`chip.setMusicMuted(true)`);
      await sleep(200);
      assert.deepEqual(await playing(page), []);
      const before = tense[0].t;
      await sleep(1000);
      await page.evaluate(`chip.setMusicMuted(false)`);
      await until(page, `chip.player.voices.some((v) => !v.el.paused && v.file)`);
      const [back] = await playing(page);
      assert.ok(back.t > before + 1.2, `on from where it would be (${back.t} > ${before} + 1.2)`);

      // a playlist that moves on: the next track a breath after loopEnd
      await page.evaluate(`chip.setIntensity(0); chip.playMusic('thinking')`);
      await sleep(500);
      const from = await page.evaluate<string>(`chip.currentTrack`);
      const r = m.tracks[from].renders[0];
      await page.evaluate(
        `chip.player.voices.find((v) => v.state === 'playing' && !v.el.paused).el.currentTime = ${r.loopEnd - 1.5}`,
      );
      await until(page, `chip.currentTrack !== ${JSON.stringify(from)}`, 5000);
      assert.equal(await page.evaluate(`chip.trackEnded`), true, 'it ended by itself');
      await sleep(300);
      const after = await playing(page);
      const next = await page.evaluate<string>(`chip.currentTrack`);
      assert.equal(after.length, 1, 'the old one has rung out');
      assert.ok(after[0].file!.startsWith(`${next}.`) && after[0].t < 1, 'the next from its start');

      // a sound effect still plays, live: a signal behind the master
      const peak = await page.evaluate<number>(`(async () => {
        const a = chip.ctx.createAnalyser();
        a.fftSize = 2048;
        chip.master.connect(a);
        chip.ding();
        let peak = 0;
        const buf = new Float32Array(a.fftSize);
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 20));
          a.getFloatTimeDomainData(buf);
          for (const x of buf) peak = Math.max(peak, Math.abs(x));
        }
        return peak;
      })()`);
      assert.ok(peak > 0.01, `the ding: peak ${peak}`);

      // one context, at the device's own rate (not the old engine's 24 kHz)
      const contexts =
        await page.evaluate<{ asked: number | null; rate: number }[]>(`window.__contexts`);
      assert.equal(contexts.length, 1);
      assert.equal(contexts[0].asked, null, 'no sample rate asked for');
      assert.notEqual(contexts[0].rate, 24000);
      await page.evaluate(`chip.stopMusic()`);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test('browser: the TV plays the lobby music from a rendered file', { skip }, async () => {
  const { cookie } = await hostCookie(b.srv);
  const { page, errors, close } = await b.open('/tv/ABCDE', cookie, (p) =>
    p.addInitScript(`{ const ce = document.createElement.bind(document);
      document.createElement = (t, o) => { const e = ce(t, o);
        if (String(t).toLowerCase() === 'audio') (window.__audios ??= []).push(e); return e; }; }`),
  );
  try {
    // (the browser of the tests may play without a gesture: the TV starts by itself)
    await page.waitForFunction(
      `(window.__audios ?? []).some((a) => !a.paused && a.src.includes('/music/') && a.currentTime > 0.5)`,
      null,
      { timeout: 15_000, polling: 50 },
    );
    const src = await page.evaluate<string>(
      `window.__audios.find((a) => !a.paused && a.src.includes('/music/')).src`,
    );
    assert.match(new URL(src).pathname, /^\/music\/\w+\.[0-9a-f]+\.(webm|m4a)$/);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
