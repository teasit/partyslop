// 🪟 The grid of a split screen (client/js/common/3d/viewgrid.ts): on the page and on the canvas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitGrid, viewGrid, ViewTurns } from '../client/js/common/3d/viewgrid.ts';

test('split screen: the grid with the biggest cells', () => {
  assert.deepEqual(fitGrid(1, 1600, 900), { cols: 1, rows: 1, w: 1600, h: 900 });
  assert.equal(fitGrid(2, 1600, 900).cols, 1);
  assert.equal(fitGrid(4, 1600, 900).cols, 2);
  assert.equal(fitGrid(8, 1450, 1050, 16 / 9, 8).cols, 3);
});

test('split screen: every cell lies exactly over its part of the canvas', () => {
  for (const n of [1, 2, 3, 5, 8, 12])
    for (const [w, h] of [
      [640, 360],
      [400, 225],
      [320, 180],
      [256, 144],
    ])
      for (const [W, H] of [
        [1451, 1045],
        [960, 700],
        [3000, 2080],
        [500, 900],
      ]) {
        const g = viewGrid(n, w, h, W, H, 8);
        const at = `${n} views of ${w}×${h} in ${W}×${H}`;
        assert.ok(g.cols * g.rows >= n, at);
        assert.ok(g.width <= W + 1e-6 && g.height <= H + 1e-6, `${at}: fits`);
        assert.ok(Number.isInteger(g.gap) && g.gap >= 1, `${at}: a gap of whole pixels`);
        // canvas pixels → page: the start of the last column and row
        const kx = g.width / (g.cols * w + (g.cols - 1) * g.gap);
        const ky = g.height / (g.rows * h + (g.rows - 1) * g.gap);
        const c = g.cols - 1,
          r = g.rows - 1;
        assert.ok(Math.abs(c * (w + g.gap) * kx - c * (g.w + g.gapX)) < 1e-6, at);
        assert.ok(Math.abs(r * (h + g.gap) * ky - r * (g.h + g.gapY)) < 1e-6, at);
        // the pixels of a view stay square
        assert.ok(Math.abs(kx / ky - 1) < 0.01, at);
      }
});

test('split screen: a box without a size yet is no error', () => {
  const g = viewGrid(4, 400, 225, 0, 0, 8);
  assert.equal(g.w, 0);
  assert.equal(g.width, 0);
});

test('split screen: a slow device draws as many views per frame as it manages', () => {
  // a graphics chip that takes `cost` ms per view, and never less than a frame of the screen
  const run = (count: number, cost: number, most = count) => {
    const turns = new ViewTurns(count);
    let views = turns.now;
    for (let i = 0; i < 600; i++) views = turns.frame(Math.max(16.7, views * cost), most);
    return views;
  };
  assert.equal(run(8, 2), 8, 'all of them');
  assert.equal(run(8, 2, 4), 4, 'half of them at most');
  assert.ok(run(8, 15) * 15 <= 36, 'the page stays smooth');
  assert.equal(run(8, 100), 1, 'always one');
  assert.equal(run(1, 3), 1);
});
