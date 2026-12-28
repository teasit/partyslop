/**
 * The TV of Drahtseilakt: every walker from behind, side by side (MultiView of the 3D kit – one
 * scene, one canvas). Every tick is moved on to now with the game's own rule (Predictor), so the TV
 * shows the lean the players steer against, not the one of 100 ms ago.
 */
import { MultiView } from '/js/common/3d/index.js';
import { Predictor } from '/js/common/predict.js';
import type { Look } from '/js/common/pixel.js';
import {
  makeCourse,
  stepWalker,
  unpackWalker,
  type Course,
  type Trouble,
  type Walker,
  type WalkerRow,
} from '/shared/games/rope.js';
import { Cam, City, cityStage } from './scene.js';

/** The pixels of one view: fewer for more players. */
function viewSize(n: number): { width: number; height: number } {
  if (n <= 2) return { width: 640, height: 360 };
  if (n <= 4) return { width: 512, height: 288 };
  return { width: 400, height: 225 };
}

interface Shown {
  s: Walker;
  /** seconds since the round began */
  t: number;
}

export class RopeTv {
  mv: MultiView;
  course: Course;
  /** everybody as they are right now (also for the overlays of the page) */
  shown: Walker[] = [];
  private city: City | null = null;
  private pre: Predictor<Shown>;
  private troubles: Trouble[] = [];
  private cams: Cam[];
  private last = 0;

  constructor(o: {
    length: number;
    seed: number;
    looks: { look: Look; color: number }[];
    rows: WalkerRow[];
    serverNow: () => number;
  }) {
    const n = o.looks.length;
    this.course = makeCourse(o.length);
    this.cams = o.looks.map(() => new Cam());
    this.pre = new Predictor<Shown>(o.serverNow, {
      advance: (x, dt, i) => this.ahead(x, dt, i),
      pos: ({ s }) => [s.a, s.d],
      // back on a roof after a fall: a jump
      snap: 1.5,
    });
    this.push(0, o.rows, o.serverNow());
    this.mv = new MultiView({ ...cityStage(viewSize(n)), back: 0x0e0820 }, n, 'rope-tv');
    this.mv.ready.then(() => {
      const { stage } = this.mv;
      if (stage.destroyed) return;
      const city = (this.city = new City(stage, this.course, o.looks, o.seed));
      this.mv.start({
        frame: (dt) => this.frame(city, dt),
        view: (i, dt) => city.look(i, this.cams, dt),
      });
    });
  }

  /** `dt` seconds later, if nobody moves the pole. Before the start signal nobody walks. */
  private ahead({ s, t }: Shown, dt: number, lane: number): Shown {
    if (!t) return { s, t };
    const next = stepWalker(s, dt, t, this.course, this.troubles, lane);
    // whether somebody falls is for the server to say
    if (next.fell && !s.fell) return { s: { ...s, a: next.a, w: 0 }, t: t + dt };
    return { s: next, t: t + dt };
  }

  push(t: number, rows: WalkerRow[], stamp: number) {
    this.last = t;
    rows.forEach((r, i) => {
      const s = unpackWalker(r);
      const before = this.pre.last(i)?.s;
      const back = !!before?.fell && !s.fell;
      this.pre.set(i, { s, t }, stamp, { jump: back });
      if (back) this.city?.appear(i);
    });
  }

  trouble(x: Trouble) {
    this.troubles = [...this.troubles.filter((o) => o.at + o.dur > this.last - 1), x];
  }

  cheer(i: number) {
    this.city?.cheer(i);
  }

  private frame(city: City, dt: number) {
    let t = this.last;
    this.shown = this.cams.map((_, i) => {
      const p = this.pre.get(i)!;
      t = p.s.t;
      return { ...p.s.s, a: p.x, d: p.y };
    });
    city.update(dt, this.shown, this.troubles, t);
  }

  destroy() {
    this.mv.destroy();
  }
}
