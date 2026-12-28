/**
 * Dev scenes of the city for scripts/scene3d.ts: four walkers and named camera poses. Not used by
 * the game.
 */
import { Stage3D } from '/js/common/3d/index.js';
import { makeCourse, newWalker, type Trouble, type Walker } from '/shared/games/rope.js';
import { Cam, City, cityStage } from './scene.js';

const COLORS = ['#ff4057', '#4a8cff', '#6fdc4a', '#ffd23f'];

const on = (d: number, more: Partial<Walker> = {}): Walker => ({
  ...newWalker(),
  d,
  v: 1.5,
  walk: true,
  ...more,
});
const gust: Trouble = { kind: 'gust', at: 0, dur: 2, power: 0.9 };
const shake: Trouble = { kind: 'shake', at: 0, dur: 3, power: 1 };

const POSES: Record<string, { s: Walker; air?: Trouble }> = {
  start: { s: newWalker() },
  rope: { s: on(6, { a: 0.35, pole: -0.6 }) },
  gust: { s: on(9, { a: 0.8, pole: -1 }), air: gust },
  shake: { s: on(31, { a: -0.3, pole: 0.5 }), air: shake },
  fall: { s: on(12, { a: 1, v: 0, fell: 1.1 }) },
  goal: { s: on(58, { a: 0.1 }) },
};

export async function setup(parent: HTMLElement) {
  const stage = new Stage3D(cityStage({ parent, scale: 1 }));
  await stage.ready;
  const course = makeCourse(18);
  const looks = COLORS.map((color, i) => ({
    look: { id: `p${i}`, color },
    color: parseInt(color.slice(1), 16),
  }));
  const city = new City(stage, course, looks, 3);
  return {
    stage,
    poses: Object.keys(POSES),
    pose(name: string) {
      const p = POSES[name];
      const walkers = looks.map((_, i) =>
        i === 1 ? p.s : on(Math.max(0.5, p.s.d + (i - 1) * 3), { a: (i - 1.5) * 0.3, pole: 0.2 }),
      );
      const cams = looks.map(() => new Cam());
      const { camera } = stage.view;
      // twice: the streaks and the avatars need a moment
      for (let k = 0; k < 20; k++) {
        city.update(0.05, walkers, p.air ? [p.air] : [], 0.7);
        city.look(1, cams, 0.1);
      }
      city.refresh();
      return { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    },
  };
}
