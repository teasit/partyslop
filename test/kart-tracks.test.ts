// Vollgas: tunnels, hills and tracks without a ground (shared/games/kart/track.ts, terrain.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decorOf } from '../shared/games/kart/decor.ts';
import { DT, EV_FALL, Kart, NO_INPUT, step } from '../shared/games/kart/physics.ts';
import { terrainOf } from '../shared/games/kart/terrain.ts';
import { CUT, F_GAP, F_LOOP, newFrame, Track, WALL_H } from '../shared/games/kart/track.ts';
import { getTrack, TRACK_IDS } from '../shared/games/kart/tracks.ts';

const all = TRACK_IDS.map(getTrack);

test('kart tracks: the hills never lie on a road, and what stands on them touches them', () => {
  for (const t of all.filter((x) => x.def.theme.relief === 'hills')) {
    const { at } = terrainOf(t);
    const f = newFrame();
    const roads = [[0, t.L], ...t.cuts.map((c) => [CUT * (c.i + 1), CUT * (c.i + 1) + c.len])];
    for (const [a, b] of roads)
      for (let s = a; s < b; s += 1.5) {
        if (t.flagsAt(s) & (F_GAP | F_LOOP)) continue;
        for (const k of [-1, -0.5, 0, 0.5, 1]) {
          const p = t.toWorld(s, k * t.wallAt(s), 0, f);
          const over = p.y - at(p.x, p.z);
          assert.ok(over > 0, `${t.id}: the ground is ${-over} m over the road at ${s} (${k})`);
        }
      }
    for (const p of decorOf(t).still)
      if (p.y !== undefined && p.model.solid)
        assert.ok(p.y < at(p.x, p.z) + 1.5, `${t.id}: ${p.model.id} at ${p.x}, ${p.z} floats`);
  }
});

test('kart tracks: a tunnel is a piece of the lap, and nobody flies out of it', () => {
  for (const t of all)
    for (const x of t.tunnels) {
      assert.ok(x.s0 > 0 && x.s1 - x.s0 > 20 && x.s1 < t.L, `${t.id}: ${x.s0} … ${x.s1}`);
      const mid = (x.s0 + x.s1) / 2;
      assert.equal(t.tunnelAt(mid), x);
      assert.equal(t.wallHeightAt(mid), Infinity);
      assert.equal(t.wallHeightAt(x.s1 + 1), WALL_H);
      for (let s = x.s0; s < x.s1; s += 2)
        assert.ok(!(t.flagsAt(s) & F_LOOP), `${t.id}: no loop in a tunnel`);
    }
});

test('kart tracks: whoever flies off a high road is soon back on it', () => {
  for (const t of all.filter((x) => (x.def.theme.relief ?? 'flat') !== 'flat'))
    for (let s = 20; s < t.L; s += 60) {
      if (t.flagsAt(s) & F_LOOP || t.tunnelAt(s)) continue;
      const k = new Kart();
      const f = t.frame(s, newFrame());
      const d = t.wall + 2;
      Object.assign(k, { air: true, s, lastS: s, d });
      k.p = [f.x + f.bx * d, f.y + 1.5, f.z + f.bz * d];
      k.v = [f.tx * 12 + f.bx * 8, 1, f.tz * 12 + f.bz * 8];
      k.f = [f.tx, f.ty, f.tz];
      let time = 0,
        fell = false;
      for (; time < 3 && !fell; time += DT) {
        step(t, k, NO_INPUT);
        fell = (k.ev & EV_FALL) !== 0;
      }
      assert.ok(fell, `${t.id}: from ${s} m it falls for ever`);
    }
});

test('kart tracks: a height lost depends on the ground under the road', () => {
  const flat = getTrack('sonnenring');
  assert.ok(Math.abs(flat.lostBelow(200, false) - (flat.minY - 0.4)) < 1e-9);
  const high = new Track({
    ...flat.def,
    theme: { ...flat.def.theme, relief: 'none' },
  });
  const top = [...Array(high.n).keys()].reduce((a, i) => (high.py[i] > high.py[a] ? i : a), 0);
  assert.ok(high.lostBelow(top / 2, false) > high.maxY - 9.5);
});
