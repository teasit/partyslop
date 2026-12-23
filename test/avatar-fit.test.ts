// 🕶️ Glasses, hair and hats on a selfie (shared/avatar/fit.ts): they follow the marked eyes and mouth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemFit, type Matrix } from '../shared/avatar/fit.ts';
import { faceFitOf, type FaceFit, type FitPoint } from '../shared/items.ts';

const at = ([a, b, c, d, e, f]: Matrix, [x, y]: FitPoint): FitPoint => [
  a * x + c * y + e,
  b * x + d * y + f,
];
const near = (p: FitPoint, q: FitPoint, what: string) =>
  assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01, `${what}: ${p} is not ${q}`);
const face = (l: FitPoint, r: FitPoint, mouth: FitPoint = [20, 28]): FaceFit => ({
  eyes: [l, r],
  mouth,
});

test('fit: eyes where the items expect them leave everything in place', () => {
  const fit = face([12, 18.5], [28, 18.5]);
  for (const to of ['eyes', 'mouth'] as const)
    near(at(itemFit(fit, to, 'front')!, [5, 7]), [5, 7], to);
});

test('fit: glasses sit between the eyes, tilted and scaled with them', () => {
  const m = itemFit(face([14, 21], [24, 18]), 'eyes', 'front')!;
  near(at(m, [20, 18.5]), [19, 19.5], 'the bridge');
  const [l, r] = [at(m, [12, 18.5]), at(m, [28, 18.5])];
  assert.ok(Math.abs((r[1] - l[1]) / (r[0] - l[0]) + 0.3) < 0.001, 'as steep as the eyes');
  assert.ok(r[0] - l[0] < 16, 'smaller: the eyes are closer together than the lenses');
  assert.ok(r[0] - l[0] > 10, '… but not tiny');
});

test('fit: a moustache follows the mouth, not the eyes', () => {
  const m = itemFit(face([15, 14], [25, 14], [21, 24]), 'mouth', 'front')!;
  near(at(m, [20, 28]), [21, 24], 'the mouth');
});

test('fit: hair and hats hang on the crown and are as wide as the head', () => {
  const low = face([15, 25], [25, 25]);
  for (const to of ['hair', 'hat'] as const) {
    const m = itemFit(low, to, 'front', [4, 34])!;
    near(at(m, [20, 0]), [19, 0], `${to}: no bald spot above it, over the middle of the head`);
    assert.equal(m[0], 0.85, 'narrower, within limits');
  }
  const high = itemFit(face([15, 10], [25, 10]), 'hair', 'front')!;
  near(at(high, [20, 0]), [20, -2], 'eyes high up: the fringe makes room');
});

test('fit: from the side the one eye only moves the glasses', () => {
  const side: FaceFit = { eyes: [[30, 21]], mouth: [32, 30] };
  const m = itemFit(side, 'eyes', 'side')!;
  assert.deepEqual(
    m.slice(0, 4).map((v) => v + 0),
    [1, 0, 0, 1],
    'neither scaled nor tilted',
  );
  near(at(m, [31, 18.5]), [28, 21], 'on the eye (the photo is cut off by 2 on the left)');
  assert.equal(itemFit(side, 'hair', 'side'), null);
});

test('fit: only faces that make sense are accepted', () => {
  const ok = face([14, 18], [26, 18]);
  assert.deepEqual(faceFitOf(ok, 'idle'), ok);
  assert.equal(faceFitOf(ok, 'side'), null, 'the side has one eye');
  assert.deepEqual(faceFitOf({ eyes: [[30, 18]], mouth: [32, 28] }, 'side'), {
    eyes: [[30, 18]],
    mouth: [32, 28],
  });
  for (const bad of [
    null,
    'x',
    {},
    { eyes: 'ab', mouth: [1, 2] },
    face([26, 18], [14, 18]),
    face([14, 5], [20, 30]),
    face([14, 18], [41, 18]),
    face([14, 18], [NaN, 18]),
    { ...ok, mouth: ['1', 2] },
    { ...ok, mouth: undefined },
  ])
    assert.equal(faceFitOf(bad, 'idle'), null, JSON.stringify(bad));
});
