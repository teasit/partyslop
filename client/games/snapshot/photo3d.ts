/**
 * The pictures of Schnappschuss Spektakel: what the camera of a player saw, rendered with the same
 * 3D garden the phones show (an offscreen Stage3D, 448×252, copied into a 2D canvas).
 *
 * The camera stands at the photographer's eye, looks along their yaw, and its field of view is the
 * one of the rules, so somebody in the middle of the picture really was in the middle of the frame.
 */
import type { Look as AvatarLook } from '/js/common/pixel.js';
import { Stage3D } from '/js/common/3d/index.js';
import { FOV_V, type Maze, type PhotoInfo } from '/shared/games/snapshot.js';
import { Garden3D, gardenStage } from './world3d.js';

export const PW = 448;
export const PH = 252;

export interface PhotoKit {
  maze: Maze;
  avatars: { pid: string; look: AvatarLook }[];
}

/** One offscreen camera; photos are rendered one after the other. */
export class PhotoCam {
  stage = new Stage3D(gardenStage({ width: PW, height: PH }));
  garden!: Garden3D;
  ready: Promise<void>;
  queue: Promise<unknown> = Promise.resolve();
  pids: string[];

  constructor(kit: PhotoKit) {
    this.pids = kit.avatars.map((a) => a.pid);
    this.ready = this.stage.ready.then(() => {
      if (this.stage.destroyed) return;
      this.garden = new Garden3D(kit.maze, this.stage);
      for (const a of kit.avatars) this.garden.addPlayer(a.pid, a.look);
      // not when the first photo comes in
      this.garden.warm(() => this.stage.app.render());
    });
  }

  /** Draws the photo into `out` (a new canvas when not given); it appears as soon as it is rendered. */
  render(p: PhotoInfo, out?: HTMLCanvasElement): HTMLCanvasElement {
    const cv = out || document.createElement('canvas');
    cv.width = PW;
    cv.height = PH;
    const job = this.queue
      .then(() => this.ready)
      .then(() => {
        if (this.stage.destroyed) return;
        const g = this.garden;
        g.firstPerson(p.x, p.y, p.yaw, FOV_V);
        g.look();
        for (const pid of this.pids) {
          const r = p.scene.find((s) => s[0] === pid);
          const [, x, y, yaw] = r ?? ['', 0, 0, 0];
          g.setPlayer(pid, r && g.sees(x, y) ? { x, y, yaw, moving: false } : null);
        }
        this.stage.capture(cv);
      });
    this.queue = job.catch(() => {});
    return cv;
  }

  destroy() {
    this.stage.destroy();
  }
}
