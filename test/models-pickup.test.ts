// The helpers for things to collect (shared/models/parts/pickup.ts): any model floats around its
// middle and keeps what a game may choose; a power-up of a game's own is a model like the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundsOf, buildModel, stillOf, C } from '../shared/models/index.ts';
import { pickup, plump, powerUp, star } from '../shared/models/parts/pickup.ts';
import { Sculpt } from '../shared/models/sculpt.ts';
import { balloon, magicWand, sword } from '../shared/models/packs/pickups.ts';

test('pickup: a held model floats above the ground and turns around its middle', () => {
  const p = pickup(sword, { lean: 0 });
  const { solid, glow } = stillOf(p);
  const { min, max } = boundsOf(solid, glow);
  assert.ok(min[1] > 0.1, `starts at y = ${min[1]}`);
  for (const i of [0, 2]) assert.ok(Math.abs(min[i] + max[i]) < 1e-6, `not centred: axis ${i}`);
  assert.deepEqual(p.parts![0].motion, [
    { kind: 'bob', height: 0.05, period: 2 },
    { kind: 'spin', speed: 1.6 },
  ]);
});

test('pickup: tint, variants and the parts of the model come along', () => {
  const p = pickup(balloon);
  assert.equal(p.variants, balloon.variants);
  assert.equal(p.tint, balloon.tint);
  const colors = (tint: number) => buildModel(p, { tint }).parts[0].solid.col;
  assert.notDeepEqual(colors(C.blue), colors(C.green));
  // the wand's sparks are parts of their own
  const wand = stillOf(magicWand);
  assert.equal(stillOf(pickup(magicWand)).glow.idx.length, wand.glow.idx.length);
  // other motions are other models: ModelKit keeps geometry by id
  assert.notEqual(pickup(sword).id, pickup(sword, { spin: 0 }).id);
});

test('powerUp: a symbol of a game, the same from both sides', () => {
  const one = powerUp('power-test', { color: C.blue, symbol: ['##', '.o'] });
  const none = powerUp('power-none', { color: C.blue, symbol: [] });
  const tris = (m: typeof one, k: 'solid' | 'glow') => stillOf(m)[k].idx.length / 3;
  // two blocks on each side, 12 triangles each – all of them shine, so one can read it at night
  assert.equal(tris(one, 'glow') - tris(none, 'glow'), 2 * 2 * 12);
  assert.equal(tris(one, 'solid'), tris(none, 'solid'));
});

test('plump: closed, its faces look outwards, whichever way the outline runs', () => {
  for (const line of [star(5, 1, 0.5), star(5, 1, 0.5).reverse()]) {
    const s = new Sculpt({ ground: false });
    plump(s, line, 0.4, C.red);
    // the volume from the surface: negative if it is inside out
    let v = 0;
    for (let i = 0; i < s.idx.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => s.pos.slice(s.idx[i + k] * 3, s.idx[i + k] * 3 + 3));
      v +=
        a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    assert.ok(v > 0);
  }
});
