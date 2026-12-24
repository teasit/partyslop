/**
 * A whole world around a 3D game from one name: sky, ground, water and weather of a mood.
 *
 *   const stage = new Stage3D({ parent, scale: 'auto', ...moodStage('sunset') });
 *   await stage.ready;
 *   const env = new Environment(stage, 'sunset', { seed: 3 });
 *   const kit = new ModelKit(stage.view.root);
 *   kit.scenery(palms.map((p) => ({ ...p, model: palm, y: env.height(p.x, p.z) })));
 *
 * Every part can be left out or replaced (`ground: false` and a ground of your own). The parts
 * alone: Sky3D, Water, Weather, landGround, islandGround, NeonGrid.
 */
import { MOODS, type Mood, type MoodName, type WeatherKind } from '/shared/scenery/moods.js';
import { craters, dunes, hills, level, type HeightFn } from '/shared/scenery/terrain.js';
import type { Path } from '/shared/scenery/paint.js';
import { NeonGrid, islandGround, landGround, type Ground } from './ground.js';
import type { Camera3D } from './pixi3d.js';
import { Sky3D } from './sky3d.js';
import type { Stage3D } from './stage.js';
import { Water } from './water.js';
import { Weather } from './weather.js';

const SHAPES = { hills, dunes, craters, level: () => level };

export interface EnvironmentOptions {
  seed?: number;
  /** the radius around the middle that stays level: where the game is played (m) */
  flat?: number;
  /** an island's size from shore to shore (m) */
  size?: number;
  paths?: Path[];
  /** no ground, or one of your own (its height tells the water where the shore is) */
  ground?: false | HeightFn;
  water?: false;
  /** no weather, or another one; how strong */
  weather?: false | { kind: WeatherKind; amount?: number }[];
  /** turns the sky (degrees); give moodStage the same */
  turn?: number;
}

/** The heights of a mood's ground, without a picture: for a server, or before the stage is there. */
export function moodGround(mood: Mood, o: EnvironmentOptions = {}): HeightFn {
  const g = mood.ground;
  if (g.kind !== 'land') return level;
  return SHAPES[g.shape]({
    seed: o.seed ?? 1,
    height: g.height,
    scale: g.scale,
    flat: o.flat ?? 11,
  });
}

export class Environment {
  mood: Mood;
  sky: Sky3D;
  ground: Ground | null = null;
  water: Water | null = null;
  weather: Weather[] = [];
  /** the ground anywhere (m) */
  height: HeightFn = level;
  private stage: Stage3D;

  constructor(stage: Stage3D, name: MoodName | Mood, o: EnvironmentOptions = {}) {
    const m = (this.mood = typeof name === 'string' ? MOODS[name] : name);
    const seed = o.seed ?? 1;
    this.stage = stage;
    const { view } = stage;
    this.sky = new Sky3D(view, m, { turn: o.turn });
    const g = m.ground;
    if (o.ground !== false && !o.ground) {
      this.ground =
        g.kind === 'neon'
          ? new NeonGrid(g)
          : g.kind === 'land'
            ? landGround({ tile: g.tile, tint: g.tint, seed, height: moodGround(m, o) })
            : islandGround({
                look: g.look,
                size: o.size ?? g.size ?? 34,
                height: g.height,
                flat: o.flat,
                paths: o.paths,
                seed,
              });
      view.root.addChild(this.ground.mesh);
      this.height = this.ground.height;
    } else if (o.ground) this.height = o.ground;
    if (m.water && o.water !== false)
      this.water = new Water(view.root, m.water, o.ground === false ? {} : { ground: this.height });
    for (const w of o.weather === false ? [] : (o.weather ?? m.weather ?? []))
      this.weather.push(new Weather(view, w.kind, { amount: w.amount, ground: this.height }));
    stage.onFrame((dt) => this.update(dt));
  }

  /**
   * Called by the stage every frame. Offscreen stages (photos, a split screen) call it themselves:
   * `update(dt)` once per frame, `follow(camera)` before each view.
   */
  update(dt: number) {
    if (this.stage.destroyed) return;
    const flash = this.sky.update(dt);
    // lightning lights up everything
    this.stage.view.exposure = 1 + flash * 0.9;
    this.water?.update(dt);
    if (this.ground instanceof NeonGrid) this.ground.update(dt);
    for (const w of this.weather) w.update(dt);
  }

  /** The sky goes along with this camera. */
  follow(cam: Camera3D) {
    this.sky.update(0, cam);
  }

  destroy() {
    this.sky.destroy();
    this.water?.destroy();
    this.ground?.mesh.destroy({ geometry: true, material: true });
    for (const w of this.weather) w.destroy();
  }
}
