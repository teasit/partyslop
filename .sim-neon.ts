import { getTrack } from './shared/games/kart/tracks.ts';
import {
  Kart,
  placeKart,
  step,
  DT,
  EV_TAKEOFF,
  EV_LAND,
  speedOf,
} from './shared/games/kart/physics.ts';
import { Driver } from './shared/games/kart/driver.ts';
const id = process.argv[2] ?? 'neon';
const t = getTrack(id);
const k = new Kart();
placeKart(k, 1, 0);
const d = new Driver({ skill: 1, line: 0, drifts: false });
let tt = 0,
  takeoff = 0;
for (let i = 0; i < 90 / DT; i++) {
  step(t, k, d.drive(t, k, DT));
  tt += DT;
  if (k.ev & EV_TAKEOFF) {
    takeoff = tt;
    console.log(
      'takeoff',
      tt.toFixed(2),
      's',
      k.lastS.toFixed(1),
      'v',
      speedOf(k).toFixed(1),
      'boost',
      k.boostT.toFixed(2),
    );
  }
  if (k.ev & EV_LAND)
    console.log(
      '  land s',
      k.s.toFixed(1),
      'air',
      (tt - takeoff).toFixed(3),
      'hit',
      k.hit.toFixed(2),
    );
  k.ev = 0;
}
