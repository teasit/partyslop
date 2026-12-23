/**
 * Dev scenes of Vollgas for scripts/scene3d.ts: the tracks with a few karts doing different things
 * and named camera poses. Not used by the game.
 */
import { KartScene } from './scene.js';
import { getTrack } from '/shared/games/kart/tracks.js';
import { Kart, placeKart } from '/shared/games/kart/physics.js';

const COLORS = ['#ff4f9a', '#3ef2ff', '#ffd23f', '#6fdc4a'];

interface Pose {
  track: string;
  s: number;
  d?: number;
  back?: number;
  high?: number;
  /** the camera from the side or the front: turned around the kart (rad) */
  around?: number;
  set?: (k: Kart) => void;
}

const drift = (lvl: number) => (k: Kart) => {
  k.drift = 1;
  k.driftLvl = lvl;
  k.vy = -8;
  k.r = 0.7;
};

const POSES: Record<string, Pose> = {
  kart: { track: 'sonnenring', s: 30, back: 3, high: 1.3 },
  side: { track: 'sonnenring', s: 30, back: 2.8, high: 0.9, around: 1.3 },
  front: { track: 'sonnenring', s: 30, back: 3, high: 1.1, around: 2.6 },
  drift: { track: 'sonnenring', s: 80, set: drift(2) },
  pad: { track: 'sonnenring', s: 216, set: (k) => (k.boostT = 1) },
  padnight: { track: 'neon', s: 246 },
  star: { track: 'sonnenring', s: 30, set: (k) => (k.starT = 3) },
  start: { track: 'neon', s: 715 },
  neon: { track: 'neon', s: 236 },
  bridge: { track: 'neon', s: 345 },
  loop: { track: 'looping', s: 205 },
};

export async function setup(parent: HTMLElement) {
  const scenes = new Map<string, KartScene>();
  const boxes = new Map<string, HTMLElement>();
  const drivers = COLORS.map((c, i) => ({
    pid: `p${i}`,
    name: ['Du', 'Chip', 'Bit', 'Pixel'][i],
    color: parseInt(c.slice(1), 16),
    look: { id: `p${i}`, color: c },
  }));
  for (const track of new Set(Object.values(POSES).map((p) => p.track))) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0';
    parent.append(box);
    const scene = new KartScene({
      parent: box,
      track: getTrack(track),
      drivers,
      me: 'p0',
      scale: 1,
    });
    await scene.ready;
    scenes.set(track, scene);
    boxes.set(track, box);
  }
  const out = {
    stage: scenes.get('sonnenring')!.stage,
    poses: Object.keys(POSES),
    pose(name: string) {
      const p = POSES[name];
      const scene = scenes.get(p.track)!;
      for (const [id, box] of boxes) box.style.display = id === p.track ? '' : 'none';
      out.stage = scene.stage;
      const t = scene.track;
      const karts = drivers.map((_, i) => {
        const k = new Kart();
        placeKart(k, t.wrap(p.s + i * 6), (p.d ?? 0) + (i ? ((i % 3) - 1) * 3 : 0));
        k.vx = 22;
        if (i === 0) p.set?.(k);
        return k;
      });
      scene.cam.init = false;
      // some frames: smoke and sparks need a moment
      for (let f = 0; f < 20; f++) {
        scene.tick(0.016);
        karts.forEach((k, i) => scene.setKart(`p${i}`, k, 0.016));
        scene.chase(karts[0], 0.016, { back: p.back, high: p.high, around: p.around });
      }
      scene.setBoxes({}, 0, 0.016);
      return { s: p.s };
    },
  };
  return out;
}
