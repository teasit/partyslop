// The kit's small minds (shared/kit/brain.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import type { Grid } from '../shared/kit/grid.ts';
import {
  Cooldowns,
  Machine,
  Memory,
  Patrol,
  Reaction,
  Stuck,
  canSee,
  choose,
  shakyAim,
} from '../shared/kit/brain.ts';

test('brain: a guard patrols, chases, searches, goes back', () => {
  const log: string[] = [];
  const g = { sees: false };
  const m = new Machine<'patrol' | 'chase' | 'search', typeof g>(
    {
      patrol: { step: (c) => (c.sees ? 'chase' : null), leave: (_, to) => log.push(`off ${to}`) },
      chase: {
        enter: (_, from) => log.push(`chase after ${from}`),
        step: (c) => (c.sees ? null : 'search'),
      },
      search: { step: (c, ms) => (c.sees ? 'chase' : ms >= 1000 ? 'patrol' : null) },
    },
    'patrol',
  );
  assert.equal(m.step(g, 0), 'patrol');
  g.sees = true;
  assert.equal(m.step(g, 100), 'chase');
  g.sees = false;
  assert.equal(m.step(g, 200), 'search');
  assert.equal(m.step(g, 1100), 'search');
  assert.equal(m.step(g, 1200), 'patrol');
  assert.deepEqual(log, ['off chase', 'chase after patrol']);
  m.go('chase', g, 1300);
  assert.equal(m.since, 1300);
});

test('brain: cooldowns', () => {
  const c = new Cooldowns<'bite' | 'dash'>();
  assert.equal(c.use('bite', 0, 500), true);
  assert.equal(c.use('bite', 499, 500), false);
  assert.equal(c.left('bite', 100), 400);
  assert.equal(c.ready('dash', 0), true);
  assert.equal(c.use('bite', 500, 500), true);
});

test('brain: sees ahead, not behind (but hears), not through walls', () => {
  const g: Grid = { w: 9, h: 3, cells: new Uint8Array(27) };
  const me = { x: 4.5, y: 1.5, angle: 0 };
  const eyes = { range: 4, half: 0.6, near: 1 };
  assert.equal(canSee(g, me, { x: 7.5, y: 1.5 }, eyes), true);
  assert.equal(canSee(g, me, { x: 1.5, y: 1.5 }, eyes), false);
  assert.equal(canSee(g, me, { x: 3.7, y: 1.5 }, eyes), true, 'right behind it');
  assert.equal(canSee(g, me, { x: 8.9, y: 1.5 }, eyes), false, 'too far');
  (g.cells as Uint8Array)[9 + 6] = 1;
  assert.equal(canSee(g, me, { x: 7.5, y: 1.5 }, eyes), false);
  assert.equal(canSee(null, me, { x: 7.5, y: 1.5 }, eyes), true);
});

test('brain: remembers the last place, sticks to its victim, forgets', () => {
  const me = { x: 0, y: 0 };
  const m = new Memory(1000);
  const a = { id: 'a', x: 5, y: 0 },
    b = { id: 'b', x: 4, y: 0 };
  assert.equal(m.see(me, [a], 0).id, 'a');
  assert.equal(m.see(me, [a, b], 10).id, 'a', 'a little nearer is no reason');
  assert.equal(m.see(me, [a, { ...b, x: 1 }], 20).id, 'b');
  m.see(me, [], 500);
  assert.equal(m.sees, false);
  assert.deepEqual(m.at, { x: 1, y: 0 });
  assert.equal(m.see(me, [], 1020).at, null);
});

test('brain: patrols, round or back and forth, and waits', () => {
  const pts = [0, 5, 9].map((x) => ({ x, y: 0 }));
  const walk = (back: boolean) => {
    const p = new Patrol(pts, { back, wait: 100 });
    const me = { x: 0, y: 0 };
    const seen: number[] = [];
    let waited = 0;
    for (let now = 0; seen.length < 6; now += 50) {
      const g = p.goal(me, now);
      if (!g) waited++;
      else if (g.x !== me.x) {
        me.x = g.x;
        seen.push(g.x);
      }
    }
    assert.ok(waited >= 6);
    return seen;
  };
  assert.deepEqual(walk(false), [5, 9, 0, 5, 9, 0]);
  assert.deepEqual(walk(true), [5, 9, 5, 0, 5, 9]);
});

test('brain: chooses the best, but not for a hair', () => {
  assert.equal(choose({ flee: 1, fight: 2 }), 'fight');
  assert.equal(choose({ flee: 2.1, fight: 2 }, 'fight'), 'fight');
  assert.equal(choose({ flee: 2.5, fight: 2 }, 'fight'), 'flee');
  assert.equal(choose({ flee: 0, fight: -1 }), null);
});

test('brain: reacts late, aims like a thumb', () => {
  const r = new Reaction<number>(200);
  assert.equal(r.see(1, 0), null);
  assert.equal(r.see(2, 100), null);
  assert.equal(r.see(3, 200), 1);
  assert.equal(r.see(4, 310), 2);
  assert.equal(r.see(5, 1000), 4);
  const rnd = rng(1);
  const off = (skill: number) =>
    Math.max(...Array.from({ length: 300 }, () => Math.abs(shakyAim(0, skill, rnd))));
  assert.ok(off(1) <= 0.05);
  assert.ok(off(0) > 0.25 && off(0) <= 0.45);
});

test('brain: who gets nowhere is stuck for a while, who waits is not', () => {
  const s = new Stuck({ after: 1000, way: 0.4, help: 500 });
  const at = (x: number, now: number, wants = true) => s.see({ x, y: 0 }, now, wants);
  assert.equal(at(0, 0), false);
  assert.equal(at(0.1, 900), false);
  assert.equal(at(0.2, 1000), true, 'trembling is no way');
  assert.equal(at(0.2, 1499), true);
  assert.equal(at(0.2, 1500), false);
  assert.equal(at(0.2, 2000), true, 'still there: again');
  assert.equal(at(1, 2600), false);
  assert.equal(at(1, 3500, false), false);
  assert.equal(at(1, 4000), false);
});
