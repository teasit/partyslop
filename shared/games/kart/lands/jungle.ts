import { airship } from '../../../models/packs/battlefield.ts';
import type { Planner } from '../planner.ts';

/** Dschungeltempel */
export function jungle(p: Planner) {
  const b = p.t.box;
  const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  p.put(airship, mid, 0, { scale: 2.6, y: p.ground + 34, orbit: { r: 70, speed: 0.07 } });
}
