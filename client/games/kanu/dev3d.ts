/**
 * Dev scenes of the river for scripts/scene3d.ts: a fixed course, four boats with simple figures
 * and named camera poses. Not used by the game.
 */
import { Stage3D } from '/js/common/3d/index.js';
import { buildCourse, laneX, type BoatInfo } from '/shared/games/kanu.js';
import { BoatCam, RiverWorld, riverStage, type Eye } from './scene.js';

const COLORS = ['#ff4057', '#4a8cff', '#6fdc4a', '#ffd23f'];
const CREWS = [1, 3, 8, 2];

/** pose: the boat to follow and how far down the course it is */
const POSES: Record<string, { boat: number; y: number; h?: number }> = {
  start: { boat: 0, y: -2 },
  'mid-crew8': { boat: 2, y: 60 },
  'gate-solo': { boat: 0, y: 128, h: 0.1 },
  'gate-crew3': { boat: 1, y: 125 },
};

export async function setup(parent: HTMLElement) {
  const course = buildCourse(42, 140, 4);
  const stage = new Stage3D(riverStage({ parent, scale: 1 }));
  await stage.ready;
  const world = new RiverWorld(course, [stage.view]);
  const cam = new BoatCam();
  const boats = COLORS.map((color, i) => {
    const crew = Array.from({ length: CREWS[i] }, (_, k) => `t${i}p${k}`);
    const info: BoatInfo = { team: i, name: `Team ${i + 1}`, color, lane: i, crew };
    const av = new Map(crew.map((pid, k) => [pid, { id: pid, color: COLORS[(i + k) % 4] }]));
    const viz = world.addBoat(info, av);
    stage.tags.add(`b${i}`, info.name, { color: parseInt(color.slice(1), 16) });
    return viz;
  });
  return {
    stage,
    poses: Object.keys(POSES),
    pose(name: string) {
      const p = POSES[name];
      cam.init = false;
      let eye: Eye = { x: 0, z: 0, h: 0 };
      // twice: the camera first, then the figures facing it
      for (let pass = 0; pass < 2; pass++) {
        boats.forEach((b, i) => {
          const y = p.y + (i === p.boat ? 0 : (i - p.boat) * 4);
          const pose = { x: laneX(course, i, y), y, h: i === p.boat ? (p.h ?? 0) : 0, v: 3 };
          b.set(pose, [eye], 0.016, 1);
          b.seats.forEach((s, k) => b.setLean(s.pid, k % 2 ? 1 : -1));
          if (i === p.boat) eye = cam.update(stage.view, pose, b.info.crew.length, 0.016);
        });
      }
      boats.forEach((b, i) => {
        if (i === p.boat) return stage.tags.place(`b${i}`, null);
        stage.tags.place(`b${i}`, b.tagPoint(), 10);
      });
      boats[p.boat].seats.forEach((s, k) => boats[p.boat].stroke(s.pid, k % 2 ? 1 : -1));
      world.update(0.016, [eye]);
      return { eye };
    },
  };
}
