import { test } from 'node:test';
import { getTrack } from '../shared/games/kart/tracks.ts';
import {
  Kart,
  placeKart,
  step,
  DT,
  EV_TAKEOFF,
  EV_LAND,
  speedOf,
} from '../shared/games/kart/physics.ts';
import { Driver } from '../shared/games/kart/driver.ts';

test('sim neon', () => {
  const t = getTrack('neon');
  // where is the bridge? samples with uy < 0.999
  let a = -1,
    b = -1;
  for (let i = 0; i < t.n; i++) if (t.py[i] > 0.3) (a < 0 && (a = i), (b = i));
  console.log(
    'bridge',
    a * 0.5,
    b * 0.5,
    'maxY',
    t.maxY,
    'lens',
    t.lens.map((x) => x.toFixed(1)).join(','),
  );
  for (let i = a - 40; i < b + 40; i += 4)
    console.log(
      (i * 0.5).toFixed(1),
      'y',
      t.py[i].toFixed(2),
      'ty',
      t.ty[i].toFixed(3),
      'kn',
      t.kn[i].toFixed(4),
      'kg',
      t.kg[i].toFixed(4),
    );
  for (const v0 of [0, 27.5, 28, 28.5, 29, 29.5, 30, 31, 33, 36]) {
    const k = new Kart();
    const d = new Driver({ skill: 1, line: 0, drifts: false });
    placeKart(k, v0 ? a * 0.5 - 30 : 1, 0);
    if (v0) k.vx = v0;
    let tt = 0,
      takeoff = 0,
      minLoad = 9,
      vmax = 0;
    const out: string[] = [];
    for (let i = 0; i < (v0 ? 4 : 40) / DT; i++) {
      step(t, k, d.drive(t, k, DT));
      if (v0) k.vx = Math.max(k.vx, v0);
      tt += DT;
      if (!k.air && k.s > a * 0.5 - 5 && k.s < b * 0.5 + 5) {
        minLoad = Math.min(minLoad, k.load);
        vmax = Math.max(vmax, speedOf(k));
      }
      if (k.ev & EV_TAKEOFF) {
        takeoff = tt;
        out.push(`takeoff s=${k.lastS.toFixed(1)} v=${speedOf(k).toFixed(1)}`);
      }
      if (k.ev & EV_LAND)
        out.push(
          `  land s=${k.s.toFixed(1)} air=${(tt - takeoff).toFixed(3)} hit=${k.hit.toFixed(2)}`,
        );
      k.ev = 0;
    }
    console.log(
      `v0=${v0} minLoad=${minLoad.toFixed(2)} vmax=${vmax.toFixed(1)}\n` + out.join('\n'),
    );
  }
});
