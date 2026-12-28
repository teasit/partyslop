// The model packs (shared/models/packs/): what every model must keep, so that a game can take any of
// them – names, size, budget, the same on every screen – and the sprites baked from them.
// (packs are found by their files) test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPacks } from '../scripts/model-packs.ts';
import {
  bakeFrames,
  bakeSprite,
  boundsOf,
  buildModel,
  poseAt,
  stillOf,
  C,
  Sculpt,
  type V3,
} from '../shared/models/index.ts';
import { crate, flag } from '../shared/models/packs/basics.ts';

const packs = await loadPacks();
const models = packs.flatMap((p) => p.models.map((m) => ({ pack: p.id, m })));

/** triangles of one model, moving parts and all: a phone draws dozens of them */
const MAX_TRIANGLES = 2500;

test('models: ids are kebab-case and unique over all packs, tags are there', () => {
  const seen = new Map<string, string>();
  for (const { pack, m } of models) {
    assert.match(m.id, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    assert.ok(!seen.has(m.id), `${m.id} is in ${seen.get(m.id)} and ${pack}`);
    seen.set(m.id, pack);
    assert.ok(m.tags.length, `${m.id}: no tags`);
  }
});

test('models: every pack exports each model by its name', async () => {
  for (const p of packs) {
    const mod = (await import(`../shared/models/packs/${p.id}.ts`)) as Record<string, unknown>;
    for (const m of p.models) {
      const name = m.id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
      assert.equal(mod[name], m, `${p.id}: export const ${name}`);
    }
  }
});

test('models: every variant builds, within the budget, on the ground, the same each time', () => {
  for (const { m } of models)
    for (let variant = 0; variant < (m.variants ?? 1); variant++) {
      const at = `${m.id} #${variant}`;
      const b = buildModel(m, { variant });
      const all = [b.solid, b.glow, ...b.parts.flatMap((p) => [p.solid, p.glow])];
      const tris = all.reduce((n, q) => n + q.idx.length / 3, 0);
      assert.ok(tris > 0 && tris <= MAX_TRIANGLES, `${at}: ${tris} triangles`);
      for (const q of all)
        assert.ok([...q.pos, ...q.nor, ...q.col].every(Number.isFinite), `${at}: NaN`);
      const { solid, glow } = stillOf(m, { variant });
      const { min, max } = boundsOf(solid, glow);
      if (!m.free) assert.ok(min[1] > -0.6 && min[1] < 0.3, `${at}: starts at y = ${min[1]}`);
      if (m.solid) {
        const half = 'r' in m.solid ? [m.solid.r, m.solid.r] : [m.solid.w / 2, m.solid.d / 2];
        assert.ok(
          half[0] <= max[0] - min[0] && half[1] <= max[2] - min[2],
          `${at}: solid is bigger than the model`,
        );
      }
      assert.deepEqual(buildModel(m, { variant }).solid.pos, b.solid.pos, `${at}: not repeatable`);
    }
});

test('models: scenes only place models with finite positions', () => {
  for (const p of packs)
    for (const s of p.scenes ?? [])
      for (const i of s.items) assert.ok(i.model && Number.isFinite(i.x + i.z), `${p.id}/${s.id}`);
});

test('sculpt: transforms nest, mirrored shapes keep their front outside, glow has its own mesh', () => {
  const s = new Sculpt();
  s.at(1, 0, 0, () =>
    s.turn(Math.PI / 2, () => assert.deepEqual(s.where([0, 0, 1]).map(Math.round), [2, 0, 0])),
  );
  s.mirror(() => s.at(2, 0, 0, () => s.block(1, 1, 1, C.red)));
  // seen from its middle, every face of a block looks away
  for (let i = 0; i < s.count; i++) {
    const [x, y, z] = s.pos.slice(i * 3, i * 3 + 3);
    const d =
      (x - Math.sign(x) * 2) * s.nor[i * 3] + (y - 0.5) * s.nor[i * 3 + 1] + z * s.nor[i * 3 + 2];
    assert.ok(d > 0, `corner ${i} looks inwards`);
  }
  const n = s.count;
  s.glow(() => s.ball(1, C.cyan));
  assert.equal(s.count, n);
  assert.ok(s.lit.count > 0);
});

test('bake: a sprite in the field view has the ground 1:1 and heights by half', () => {
  const s = bakeSprite(crate, { view: 'field', scale: 32 });
  // 1 m wide, 1 m deep + 0.5 m high; an outline and a spare pixel around it
  assert.ok(Math.abs(s.w - 34) <= 2 && Math.abs(s.h - 50) <= 2, `${s.w} × ${s.h}`);
  assert.equal(s.data.length, s.w * s.h * 4);
  const middle = (Math.floor(s.ay) * s.w + Math.floor(s.ax)) * 4;
  assert.equal(s.data[middle + 3], 255);
  assert.equal(s.data[3], 0, 'the corner is empty');
});

test('bake: frames of a moving model share size and foot point, and differ', () => {
  const f = bakeFrames(flag, { view: 'side' }, [0, 0.4, 0.8]);
  assert.equal(new Set(f.map((s) => `${s.w}|${s.h}|${s.ax}|${s.ay}`)).size, 1);
  assert.notDeepEqual(f[0].data, f[1].data);
});

test('poses: motions add up and come round', () => {
  const p = poseAt(
    [
      { kind: 'spin', speed: 1 },
      { kind: 'bob', height: 0.5, period: 4 },
      { kind: 'blink', period: 2, on: 0.25 },
    ],
    1,
  );
  assert.equal(p.ry, 1);
  assert.equal(p.y, 0.5);
  assert.equal(p.visible, false);
  const q = poseAt([{ kind: 'slide', to: [2, 0, 0], period: 3 }], 1.5);
  assert.ok(Math.abs(q.x - 2) < 1e-9);
});

test('poses: an orbit goes along with what spins on the same axis', () => {
  const near = (a: number[], b: number[]) =>
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));
  // where a corner of the spinning part is that starts at the orbit's first place
  const starts = { x: [0, 2, 0], y: [0, 0, 2], z: [2, 0, 0] };
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = poseAt([{ kind: 'orbit', axis, r: 2, speed: 0.7 }], 1);
    const corner = new Sculpt();
    const turned = { x: 'tilt', y: 'turn', z: 'roll' }[axis];
    corner.put({ [turned]: 0.7 }, () => near([o.x, o.y, o.z], corner.where(starts[axis] as V3)));
    near([o.rx, o.ry, o.rz], [0, 0, 0]);
  }
});
