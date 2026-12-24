// The side-view kit (shared/backdrops/): backdrops that repeat without a seam, ground that can be
// repainted piece by piece, fluids that loop, platform pieces that fit together – and the browser's
// side of it (client/js/common/backdrop.ts) drawing the same picture as the shared code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as esbuild from 'esbuild';
import {
  BACKDROPS,
  FIND_IDS,
  FLUIDS,
  FLUID_FRAMES,
  FLUID_OVER,
  FLUID_TILE,
  PIECES,
  STYLES,
  TERRAINS,
  buildBackdrop,
  find,
  fluidStrip,
  layerShift,
  motesAt,
  paintFluid,
  paintTerrain,
  piece,
  pieceTiles,
  renderBackdrop,
  type BackdropOptions,
  type BackdropTheme,
  type Fluid,
  type Layer,
  type PieceId,
  type StyleId,
} from '../shared/backdrops/index.ts';
import { Raster } from '../shared/backdrops/paint.ts';

const same = (a: Raster, b: Raster, what: string) => {
  assert.deepEqual([a.w, a.h], [b.w, b.h], `${what}: size`);
  assert.ok(Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer)), `${what}: pixels`);
};
const themes = Object.values(BACKDROPS);
// smaller than a real field: the same painters, less to wait for
const SMALL = { w: 320, h: 180, tile: 320 };

/** how different two columns of a picture are: mean difference per channel */
function step(r: Raster, x0: number, x1: number): number {
  let sum = 0;
  for (let y = 0; y < r.h; y++)
    for (let c = 0; c < 4; c++)
      sum += Math.abs(r.data[(y * r.w + x0) * 4 + c] - r.data[(y * r.w + x1) * 4 + c]);
  return sum / r.h / 4;
}

test('backdrops: every theme names ground, fluid and platforms that exist', () => {
  assert.ok(themes.length >= 25);
  for (const t of themes) {
    assert.match(t.id, /^[a-z]+$/);
    assert.equal(BACKDROPS[t.id], t);
    assert.ok(t.title && t.tags.length, t.id);
    assert.ok(TERRAINS[t.terrain], `${t.id}: terrain ${t.terrain}`);
    assert.ok(FLUIDS[t.fluid], `${t.id}: fluid ${t.fluid}`);
    assert.ok(STYLES[t.platforms as StyleId], `${t.id}: platforms ${t.platforms}`);
    const ids = t.layers.map((l) => l.id);
    assert.equal(new Set(ids).size, ids.length, `${t.id}: layer ids`);
    // far → near
    const scrolls = t.layers.map((l) => l.scroll);
    assert.ok(scrolls[0] === 0 && Math.max(...scrolls) <= 1.5, `${t.id}: scroll`);
  }
});

test('backdrops: layers have the right size, cover the view and join left and right', () => {
  for (const t of themes) {
    const bd = buildBackdrop(t, SMALL);
    for (const l of bd.layers) {
      for (const f of l.frames) {
        assert.equal(f.w, SMALL.tile, `${t.id}/${l.id}: width`);
        assert.ok(l.y >= 0 && l.y + f.h <= SMALL.h, `${t.id}/${l.id}: height`);
        // the seam is no harder an edge than the hardest ones inside the picture
        const inside: number[] = [];
        for (let x = 1; x < f.w; x++) inside.push(step(f, x - 1, x));
        const seam = step(f, f.w - 1, 0);
        assert.ok(seam <= Math.max(...inside) + 1, `${t.id}/${l.id}: seam ${seam}`);
      }
    }
    const pic = renderBackdrop(bd, { x: 77, t: 2 });
    assert.deepEqual([pic.w, pic.h], [SMALL.w, SMALL.h]);
    for (let i = 3; i < pic.data.length; i += 4)
      if (pic.data[i] !== 255) assert.fail(`${t.id}: a hole at ${(i - 3) / 4}`);
  }
});

test('backdrops: the same seed paints the same picture, another one another', () => {
  for (const id of ['meadow', 'citynight', 'reef']) {
    const pic = (seed: number) =>
      renderBackdrop(buildBackdrop(BACKDROPS[id], { ...SMALL, seed }), { x: 40, t: 3.3 });
    same(pic(1), pic(1), id);
    assert.ok(!Buffer.from(pic(1).data).equals(Buffer.from(pic(2).data)), id);
  }
});

test('backdrops: any size, and a layer comes round after its width', () => {
  for (const [w, h] of [
    [480, 270],
    [200, 360],
  ]) {
    const bd = buildBackdrop(BACKDROPS.tropics, { w, h });
    const pic = renderBackdrop(bd);
    assert.deepEqual([pic.w, pic.h], [w, h]);
    assert.equal(bd.layers[0].w, 640); // at least so wide, or it repeats too soon
  }
  const l = { ...buildBackdrop(BACKDROPS.meadow, SMALL).layers[0], scroll: 1, drift: 0 };
  assert.equal(layerShift(l, 5, 0), 5);
  assert.equal(layerShift(l, l.w + 5, 0), 5);
  assert.equal(layerShift(l, -5, 0), l.w - 5);
});

test('motes: a function of the time, inside the view, more of them in a bigger one', () => {
  for (const t of themes) {
    if (!t.motes) continue;
    const a = motesAt(t.motes, 640, 360, 4.2, 100);
    assert.deepEqual(a, motesAt(t.motes, 640, 360, 4.2, 100));
    for (const m of a)
      assert.ok(m.x > -20 && m.x < 660 && m.y > -20 && m.y < 380 && m.a > 0 && m.a <= 1, t.id);
  }
});

// a hill with a hole in it
const [W, H] = [220, 120];
const hill = (hole = true) => {
  const mask = new Uint8Array(W * H);
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const out = hole && Math.hypot(x - 120, y - 70) < 16;
      mask[y * W + x] = y > 30 + Math.sin(x / 20) * 8 && !out ? 1 : 0;
    }
  return mask;
};

test('terrain: paints the solid part, all of it, and only a fringe above it', () => {
  const mask = hill();
  for (const m of Object.values(TERRAINS)) {
    const r = paintTerrain(mask, W, H, m, 7);
    same(r, paintTerrain(mask, W, H, m, 7), m.id);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const a = r.data[(y * W + x) * 4 + 3];
        if (mask[y * W + x]) assert.equal(a, 255, `${m.id}: hole at ${x},${y}`);
        else if (a) {
          let below = false;
          for (let d = 1; d <= 4; d++) below ||= y + d < H && mask[(y + d) * W + x] !== 0;
          assert.ok(below, `${m.id}: paint in the air at ${x},${y}`);
        }
      }
  }
});

test('terrain: a crater repainted alone looks like a new picture', () => {
  for (const id of ['grass', 'street', 'cake', 'basalt']) {
    const m = TERRAINS[id];
    const out = paintTerrain(hill(false), W, H, m, 3);
    const mask = hill();
    paintTerrain(mask, W, H, m, 3, { out, area: { x: 103, y: 53, w: 34, h: 34 } });
    same(out, paintTerrain(mask, W, H, m, 3), id);
  }
});

test('terrain: pieces of a world fit together (`at`)', () => {
  const m = TERRAINS.grass;
  const full = new Uint8Array(200 * 160).fill(1);
  const a = paintTerrain(full, 200, 160, m, 3);
  const b = paintTerrain(new Uint8Array(120 * 160).fill(1), 120, 160, m, 3, { at: [80, 0] });
  for (let y = 0; y < 160; y++)
    for (let x = 0; x < 120; x++) assert.equal(b.get(x, y), a.get(x + 80, y), `${x},${y}`);
});

test('finds: every picture is painted in known colours', () => {
  const stones = [1, 2, 3] as const;
  for (const id of FIND_IDS) {
    const p = find(id, stones);
    assert.equal(p.px.length, p.w * p.h);
    assert.ok(p.w <= 40 && p.h <= 32, id);
    assert.ok(
      p.px.some((c) => c >= 0),
      id,
    );
  }
  for (const m of Object.values(TERRAINS))
    for (const id of m.finds) assert.ok(FIND_IDS.includes(id), `${m.id}: ${id}`);
});

test('fluids: a loop of strips that join left and right', () => {
  for (const f of Object.values(FLUIDS)) {
    const strips = fluidStrip(f, 40);
    assert.equal(strips.length, FLUID_FRAMES);
    for (const s of strips) assert.deepEqual([s.w, s.h], [FLUID_TILE, 40 + FLUID_OVER]);
    // painted into a wide mask it is the strip, over and over
    const [w, h] = [FLUID_TILE * 2 + 10, 50];
    const mask = new Uint8Array(w * h).fill(1, w * 10);
    const pool = paintFluid(mask, w, h, f, { frame: 5 });
    for (let y = 0; y < 40 + FLUID_OVER; y++)
      for (let x = 0; x < w; x++) {
        const i = ((y + 10 - FLUID_OVER) * w + x) * 4;
        const j = (y * FLUID_TILE + (x % FLUID_TILE)) * 4;
        for (let c = 0; c < 4; c++)
          if (pool.data[i + c] !== strips[5].data[j + c]) assert.fail(`${f.id} at ${x},${y}`);
      }
  }
});

test('platforms: pieces have their size, frames and a box inside the picture', () => {
  for (const style of Object.keys(STYLES) as StyleId[])
    for (const id of Object.keys(PIECES) as PieceId[]) {
      const info = PIECES[id];
      const p = piece(style, id);
      assert.deepEqual([p.w, p.h], [info.size[0] * 16, info.size[1] * 16], id);
      assert.equal(p.frames.length, info.frames);
      const { x, y, w, h } = p.box;
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= p.w && y + h <= p.h, id);
      const big = piece(style, id, { scale: 2 });
      assert.deepEqual([big.w, big.h, big.box.w], [p.w * 2, p.h * 2, w * 2]);
      assert.equal(big.frames[0].get(2 * x + 9, 2 * y + 9), p.frames[0].get(x + 4, y + 4));
    }
});

test('platforms: a long piece is its first tile, middle tiles and its last tile', () => {
  for (const style of Object.keys(STYLES) as StyleId[])
    for (const id of ['ledge', 'bridge', 'ladder', 'oneway', 'spikes', 'pillar'] as const) {
      const wide = PIECES[id].grows === 'x';
      const long = piece(style, id, wide ? { n: 5 } : { m: 5 }).frames[0];
      const t = pieceTiles(style, id);
      [t.first, t.mid, t.mid, t.mid, t.last].forEach((tile, i) => {
        for (let y = 0; y < 16; y++)
          for (let x = 0; x < 16; x++) {
            const at = wide ? [i * 16 + x, y] : [x, i * 16 + y];
            const [a, b] = [(y * 16 + x) * 4, (at[1] * long.w + at[0]) * 4];
            for (let c = 0; c < 4; c++)
              if (tile.data[a + c] !== long.data[b + c]) assert.fail(`${style} ${id} tile ${i}`);
          }
      });
    }
});

// ---- the browser's side, on a canvas made of a Raster ----

class FakeContext {
  r = new Raster(1, 1);
  fillStyle = '';
  globalAlpha = 1;
  imageSmoothingEnabled = true;
  createImageData = (w: number, h: number) => new Raster(w, h);
  putImageData(img: Raster) {
    this.r = img;
  }
  save() {}
  restore() {}
  beginPath() {}
  rect() {}
  clip() {}
  fillRect(x: number, y: number, w: number, h: number) {
    const c = parseInt(this.fillStyle.slice(1), 16);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) this.r.blend(x + i, y + j, c, this.globalAlpha);
  }
  /** (img, dx, dy) or all nine */
  drawImage(img: { getContext(): FakeContext }, ...n: number[]) {
    const src = img.getContext().r;
    const [sx, sy, w, h, dx, dy] = n.length === 2 ? [0, 0, src.w, src.h, ...n] : n;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const p = ((sy + j) * src.w + sx + i) * 4;
        const a = src.data[p + 3];
        if (a === 255) this.r.px(dx + i, dy + j, src.get(sx + i, sy + j));
        else if (a) this.r.blend(dx + i, dy + j, src.get(sx + i, sy + j), a / 255);
      }
  }
}

/** what the test uses of client/js/common/backdrop.ts (its /shared/ imports have no types here) */
interface View {
  layers: { layer: Layer; frames: { height: number }[] }[];
  draw(c: FakeContext, f: { x: number; y: number; t: number; motes: boolean }): void;
}
interface ClientKit {
  Backdrop: {
    new (theme: BackdropTheme, o: BackdropOptions & { skip?: string[] }): View;
    load(theme: BackdropTheme, o: BackdropOptions): Promise<View>;
  };
  FluidStrip: new (
    f: Fluid,
    h: number,
  ) => { draw(c: FakeContext, x: number, y: number, w: number, t: number, scroll: number): void };
}

test('client: Backdrop and FluidStrip draw what the shared code paints', async () => {
  const root = path.join(import.meta.dirname, '..');
  const built = await esbuild.build({
    // (written as an import: that is how scripts/test-impact.ts knows that this test needs the file)
    stdin: { contents: `export * from '/js/common/backdrop.js'`, resolveDir: root },
    bundle: true,
    write: false,
    format: 'esm',
    plugins: [
      {
        name: 'shared',
        setup: (b) =>
          b.onResolve({ filter: /^\/(shared|js)\// }, (a) => ({
            path: path.join(root, a.path.replace(/^\/js/, 'client/js').replace(/\.js$/, '.ts')),
          })),
      },
    ],
  });
  const mod = (await import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`
  )) as ClientKit;

  const g = globalThis as unknown as { document?: unknown };
  const before = g.document;
  g.document = {
    createElement: () => {
      const ctx = new FakeContext();
      return { width: 0, height: 0, getContext: () => ctx, ...{ ctx } };
    },
  };
  try {
    const page = (w: number, h: number) => {
      const c = new FakeContext();
      c.r = new Raster(w, h);
      return c;
    };
    for (const id of ['meadow', 'citynight', 'tropics']) {
      const frame = { x: 123, y: 6, t: 2.4 };
      const c = page(SMALL.w, SMALL.h);
      const view = await mod.Backdrop.load(BACKDROPS[id], SMALL);
      // canvases know their size from their picture here
      for (const l of view.layers)
        l.frames.forEach((f, i) => assert.equal(f.height, l.layer.frames[i].h));
      view.draw(c, { ...frame, motes: false });
      same(c.r, renderBackdrop(buildBackdrop(BACKDROPS[id], SMALL), frame), id);
    }
    const bare = new mod.Backdrop(BACKDROPS.meadow, { ...SMALL, skip: ['sky'] });
    assert.ok(!bare.layers.some((l) => l.layer.id === 'sky'));

    const strip = new mod.FluidStrip(FLUIDS.sea, 30);
    const c = page(150, 40);
    strip.draw(c, 0, FLUID_OVER, 150, 0, 70);
    // the same by hand: the strip, 70 px further left, over and over
    const by = page(150, 40);
    const src = new FakeContext();
    src.r = fluidStrip(FLUIDS.sea, 30)[0];
    for (let x = -70; x < 150; x += FLUID_TILE) by.drawImage({ getContext: () => src }, x, 0);
    same(c.r, by.r, 'sea');
  } finally {
    g.document = before;
  }
});
