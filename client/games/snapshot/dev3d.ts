/**
 * Dev scenes of the 3D maze for scripts/scene3d.ts: a fixed maze, three figures, named camera poses.
 * Not used by the game.
 */
import { firstPerson, Stage3D } from '/js/common/3d/index.js';
import { Garden3D, gardenStage } from './world3d.js';
import { buildMaze, openYaw, FOV_V } from '/shared/games/snapshot.js';

const maze = buildMaze(5, 'medium');
const { fountain: f, props, spawns } = maze;

type Pose = { mode: 'chase' | 'first' | 'above'; x: number; y: number; yaw: number };
export const POSES: Record<string, Pose> = {
  square: { mode: 'chase', x: f.x - 2.8, y: f.y - 2, yaw: 35 },
  'square-first': { mode: 'first', x: f.x + 2.8, y: f.y + 2, yaw: 215 },
  start: { mode: 'chase', ...spawns[0], yaw: openYaw(maze, spawns[0].x, spawns[0].y) },
  'start-2': { mode: 'chase', ...spawns[1], yaw: openYaw(maze, spawns[1].x, spawns[1].y) },
  above: { mode: 'above', x: maze.w / 2, y: maze.h / 2, yaw: -90 },
  ...Object.fromEntries(
    props.map((p): [string, Pose] => {
      const rad = (p.yaw * Math.PI) / 180;
      const at = { x: p.x + Math.cos(rad) * 3, y: p.y + Math.sin(rad) * 3 };
      return [p.kind, { mode: 'first', ...at, yaw: p.yaw + 180 }];
    }),
  ),
};

export async function setup(parent: HTMLElement) {
  const stage = new Stage3D(gardenStage({ parent, scale: 1 }));
  await stage.ready;
  const garden = new Garden3D(maze, stage);
  const chase = garden.chaseCam();
  ['#ff4f9a', '#3ef2ff', '#ffd23f'].forEach((c, i) => {
    garden.addPlayer(`p${i}`, { id: `p${i}`, color: c });
    if (i) stage.tags.add(`p${i}`, ['', 'Chip', 'Bit'][i], { color: parseInt(c.slice(1), 16) });
  });
  return {
    stage,
    poses: Object.keys(POSES),
    pose(name: string) {
      const p = POSES[name];
      const rad = (p.yaw * Math.PI) / 180;
      const cam = stage.view.camera;
      chase.reset();
      if (p.mode === 'chase') chase.update(cam, p.x, p.y, p.yaw, 0);
      else if (p.mode === 'first') garden.firstPerson(p.x, p.y, p.yaw, FOV_V);
      else firstPerson(cam, p.x, 38, p.y + 30, p.yaw, -52, 50);
      garden.look();
      garden.setPlayer(
        'p0',
        p.mode === 'chase' ? { x: p.x, y: p.y, yaw: p.yaw, moving: false } : null,
      );
      [0, 0.3].forEach((off, i) => {
        const d = 5 + i * 3;
        const [x, y] = [p.x + Math.cos(rad + off) * d, p.y + Math.sin(rad + off) * d];
        const seen = p.mode === 'above' || garden.sees(x, y);
        garden.setPlayer(
          `p${i + 1}`,
          seen ? { x, y, yaw: p.yaw + 180 - i * 120, moving: false } : null,
        );
        stage.tags.place(`p${i + 1}`, seen ? { x, y: 2.2, z: y } : null, d);
      });
      garden.env.update(0.016);
      garden.update(0.016);
      const { x, y, z } = cam.position;
      return { cam: [x, y, z].map((v) => Math.round(v * 10) / 10) };
    },
  };
}
