// 🌐 The stages of the kit in a real browser: what they upload, and what the end of one does to another.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

// the kit's own modules, as client/js/preview/main.ts hands them out (PixiJS has no types here)
type Kit = Record<'kit3d' | 'stage2d', any>;

/** A blank page of the preview with the kit's stages at hand. */
async function blank() {
  const { page, errors, close } = await b.open('/preview.html', undefined, (p) =>
    p.addInitScript(() => {
      const w = window as unknown as { uploads: number };
      w.uploads = 0;
      const P = WebGL2RenderingContext.prototype;
      for (const f of ['texImage2D', 'texSubImage2D'] as const) {
        const was = P[f] as (...a: unknown[]) => void;
        (P as unknown as Record<string, unknown>)[f] = function (this: unknown, ...a: unknown[]) {
          if (a.some((x) => x instanceof HTMLCanvasElement)) w.uploads++;
          return was.apply(this, a);
        };
      }
    }),
  );
  await page.waitForSelector('html[data-preview]', { timeout: 20_000 });
  return { page, errors, close };
}

test(
  'browser: a walking avatar is uploaded once per picture, not once per step',
  { skip },
  async () => {
    const { page, errors, close } = await blank();
    const seen = await page.evaluate(async () => {
      const w = window as unknown as { uploads: number };
      const { kit3d } = await (
        window as unknown as { __previewStages(): Promise<Kit> }
      ).__previewStages();
      const stage = new kit3d.Stage3D({ width: 320, height: 200 });
      await stage.ready;
      // two players who look the same share their pictures
      const looks = ['a', 'b'].map((id) => ({ id, name: id, color: '#3ef2ff' }));
      const figs = looks.map((l) => new kit3d.Billboard(l, 1.7));
      for (const f of figs) stage.view.root.addChild(f.node);
      stage.view.camera.position.set(0, 1.5, 6);
      stage.view.camera.lookAt({ x: 0, y: 1, z: 0 });
      const walk = (seconds: number) => {
        for (let i = 0; i < seconds * 30; i++) {
          figs.forEach((f, k) =>
            f.set({ x: k, y: 0, z: 0, yaw: 90, eye: { x: 0, z: 6 }, moving: true, dt: 1 / 30 }),
          );
          stage.app.render();
        }
        return w.uploads;
      };
      const first = walk(3);
      const later = walk(6);
      stage.destroy();
      return { first, later };
    });
    assert.ok(seen.first > 0, 'the pictures of a cycle are uploaded');
    assert.equal(seen.later, seen.first, 'the same steps again: nothing to upload');
    assert.deepEqual(errors, []);
    await close();
  },
);

test('browser: a stage goes on when another one on the page ends', { skip }, async () => {
  const { page, errors, close } = await blank();
  const alike = await page.evaluate(async () => {
    const { kit3d, stage2d } = await (
      window as unknown as { __previewStages(): Promise<Kit> }
    ).__previewStages();
    class Small extends stage2d.Stage2D {
      start() {}
      frame() {}
    }
    const box = document.createElement('div');
    document.body.append(box);
    const small = new (Small as any)(box, { width: 64, height: 64, cls: 'px' });
    const stage = new kit3d.Stage3D({ width: 64, height: 64 });
    await Promise.all([small.ready, stage.ready]);
    // a ball: a shape of the shared geometry atlas
    const balls = new kit3d.Bursts(stage.view.root);
    balls.add(0, 0, 0, 1, 9, [0xff4f9a, 0xff4f9a]);
    balls.update(3);
    stage.view.camera.position.set(0, 0, 4);
    stage.view.camera.lookAt({ x: 0, y: 0, z: 0 });
    const middle = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      stage.capture(c);
      return [...c.getContext('2d')!.getImageData(32, 32, 1, 1).data].join();
    };
    const before = middle();
    small.destroy();
    await small.ready;
    await new Promise((r) => setTimeout(r, 50));
    const after = middle();
    stage.destroy();
    return { before, after };
  });
  assert.notEqual(alike.before, '0,0,0,255', 'the ball is drawn');
  assert.equal(alike.after, alike.before);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: particles are drawn while there are some', { skip }, async () => {
  const { page, errors, close } = await blank();
  const shown = await page.evaluate(async () => {
    const { kit3d } = await (
      window as unknown as { __previewStages(): Promise<Kit> }
    ).__previewStages();
    const stage = new kit3d.Stage3D({ width: 64, height: 64 });
    await stage.ready;
    const sys = new kit3d.BurstParticles({ parent: stage.view.root, life: [0.2, 0.4] });
    sys.autoUpdate = false;
    // (one step is 1/60 s)
    const after = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) sys.update();
      return sys.visible as boolean;
    };
    const out = [after(0.5), after(1)];
    sys.spawn(3);
    sys.autoUpdate = false;
    out.push(after(0.3), after(0.2));
    sys.spawn(1, { life: 2 });
    sys.autoUpdate = false;
    out.push(after(1.5), after(1));
    out.push(sys.autoUpdate);
    stage.destroy();
    return out;
  });
  // new (its shader is built), empty; a burst, over; one that lives longer, over; no more steps
  assert.deepEqual(shown, [true, false, true, false, true, false, false]);
  assert.deepEqual(errors, []);
  await close();
});
