/**
 * Dev scenes for scripts/scene3d.ts: the seas and every kind of ship going down, at chosen moments.
 * Not used by the game.
 */
import { sampleBattle } from './sample.js';
import { SeaScene } from './scene.js';
import { schedule, type Shot } from '/shared/games/ships.js';

const COLORS = ['#ff4f9a', '#4a8cff', '#6fdc4a', '#ffd23f'];

export async function setup(parent: HTMLElement) {
  let clock = 0;
  const { seas, fleets, size } = sampleBattle(
    COLORS.map((_, i) => `p${i}`),
    'large',
    { sunk: 0, shots: 20 },
  );
  const scene = new SeaScene({
    parent,
    captains: COLORS.map((color, i) => ({ pid: `p${i}`, color, look: { id: `p${i}`, color } })),
    seas,
    size,
    now: () => clock,
    key: 'ships-dev',
  });
  await scene.ready;
  scene.stage.setScale(1);
  let n = 0;
  /** the ship `len` of p1 goes down: the picture `t` seconds after its turn came */
  const sink = (len: number, t: number) => {
    const ship = fleets.p1.find((s) => s.len === len)!;
    const shots: Shot[] = [
      { by: 'p0', sea: 'p1', cell: ship.y * size + ship.x, hit: true, sunk: ship },
    ];
    clock = ++n * 100_000;
    scene.update(seas, { at: clock, shots });
    const at = clock + schedule(shots).sinks[0].at;
    clock = at - 1500;
    return at + t * 1000;
  };
  const poses: Record<string, () => number> = {
    all: () => (scene.update(seas, null), clock + 1500),
    one: () => (scene.look('p1'), clock + 2500),
    fly: () => {
      scene.look(null);
      clock = ++n * 100_000;
      const shots = [12, 47, 88].map((cell, i) => ({
        by: `p${i}`,
        sea: `p${3 - i}`,
        cell,
        hit: i === 1,
      }));
      scene.update(seas, { at: clock, shots });
      return clock + 2080;
    },
  };
  for (const len of [5, 4, 3, 2])
    for (const t of [1.1, 2.15, 3, 3.6]) poses[`sink${len}-${t}`] = () => sink(len, t);
  return {
    stage: scene.stage,
    poses: Object.keys(poses),
    async pose(name: string) {
      const end = poses[name]();
      // the clock runs with the pictures
      await new Promise<void>((ok) => {
        let on = true;
        scene.stage.onFrame((dt) => {
          if (!on) return;
          clock = Math.min(end, clock + dt * 1000);
          if (clock < end) return;
          on = false;
          ok();
        });
      });
      return name;
    },
  };
}
