/** Dev scenes of Autoscooter for scripts/scene3d.ts: the TV's picture and a phone's. Not used by the game. */
import { MOODS_OF_PLAY, sampleRound } from './sample.js';
import { Round } from './round.js';
import { ScooterScene, type SceneView } from './scene.js';

const COLORS = [
  '#ff4f9a',
  '#3ef2ff',
  '#ffd23f',
  '#6fdc4a',
  '#ff9a3c',
  '#8a5cff',
  '#ff4057',
  '#4a8cff',
];

const POSES: Record<
  string,
  {
    view: SceneView;
    players: number;
    at: keyof typeof MOODS_OF_PLAY;
    over?: boolean;
    rear?: boolean;
  }
> = {
  tv: { view: 'top', players: 8, at: 'middle' },
  tvfew: { view: 'top', players: 3, at: 'middle' },
  tvring: { view: 'top', players: 8, at: 'ring' },
  tvlate: { view: 'top', players: 8, at: 'late' },
  phone: { view: 'chase', players: 8, at: 'middle' },
  phonerear: { view: 'chase', players: 8, at: 'middle', rear: true },
  phonering: { view: 'chase', players: 8, at: 'ring' },
  phonefew: { view: 'chase', players: 3, at: 'late' },
  out: { view: 'chase', players: 8, at: 'middle', over: true },
};

export async function setup(parent: HTMLElement) {
  let scene: ScooterScene | null = null;
  const api = {
    get stage() {
      return scene!.stage;
    },
    poses: Object.keys(POSES),
    async pose(name: string) {
      const p = POSES[name];
      scene?.destroy();
      const order = COLORS.slice(0, p.players).map((_, i) => `p${i}`);
      const view = sampleRound(order, Date.now(), p.at);
      const riders = order.map((pid, i) => ({
        pid,
        name: ['Tom', 'Ada', 'Bo', 'Chip', 'Bit', 'Kim', 'Mia', 'Lou'][i],
        color: COLORS[i],
        look: { id: pid, color: COLORS[i] },
      }));
      const s = (scene = new ScooterScene({ parent, view: p.view, r0: view.r0, riders, me: 'p0' }));
      const round = new Round(s, view, () => view.goAt + MOODS_OF_PLAY[p.at] * 1000, 'p0');
      await s.ready;
      const frame = (dt: number) => {
        round.frame(dt);
        if (p.view === 'top') s.top();
        else if (p.over || !round.mine) s.overview(dt);
        else s.follow(round.mine, dt, !!p.rear);
        s.tick(dt);
      };
      for (let i = 0; i < 30; i++) frame(1 / 60);
      s.hit(2, 1, 12, false);
      s.boost('p2', 3);
      for (let i = 0; i < 6; i++) frame(1 / 60);
      s.stage.app.render();
    },
  };
  await api.pose('tv');
  return api;
}
