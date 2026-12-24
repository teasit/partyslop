/**
 * The arena on the phone, under the pad (/js/ui/phoneview.js): the TV's stage, moved by a camera
 * that keeps the own bomber in the middle of the screen.
 */
import type { PlayerApi } from '/js/common/api.js';
import { FollowCam } from '/js/common/follow-cam.js';
import { AvatarSprite } from '/js/common/pixel.js';
import { F_ALIVE, F_GHOST, type BlastPlayerView, type BlastTypes } from '/shared/games/blast.js';
import { BlastStage, type Bomber } from './scene.js';
import { T, themeOf } from './sprites.js';

type Api = PlayerApi<BlastTypes>;
type PlayView = Extract<BlastPlayerView, { screen: 'play' }>;

/** about so many tiles fit into the height of the phone */
const ROWS = 9;
/** out without a ghost: the camera stays this long (s), then follows somebody still in it */
const STAY_S = 1.5;

/** The stage of one arena, moved so that `me` is in the middle of `box`. */
export class PhoneStage extends BlastStage {
  private box: HTMLElement;
  private cam: HTMLElement;
  private me: string;
  /** the middle of the picture (tiles) */
  private follow = new FollowCam();
  /** CSS pixels per tile */
  private tile = 0;
  private outAt = -1;
  private watched: Bomber | undefined;
  private resized: ResizeObserver;

  constructor(
    box: HTMLElement,
    cam: HTMLElement,
    me: string,
    world: ConstructorParameters<typeof BlastStage>[1],
  ) {
    super(cam, world);
    this.box = box;
    this.cam = cam;
    this.me = me;
    this.resized = new ResizeObserver(() => this.fit());
    this.resized.observe(box);
    this.fit();
  }

  /** The size of a tile: a whole number of screen pixels per art pixel, so the art stays even. */
  private fit() {
    const dpr = devicePixelRatio || 1;
    this.tile = (Math.max(1, Math.round((this.box.clientHeight / ROWS / T) * dpr)) * T) / dpr;
    this.cam.style.width = `${this.w * this.tile}px`;
    this.cam.style.height = `${this.h * this.tile}px`;
    this.place();
  }

  /** Who the camera follows: me (also as a ghost), once I'm out somebody who is still in it. */
  private target(): Bomber | undefined {
    const own = this.bomber(this.me);
    if (own && own.flags & (F_ALIVE | F_GHOST)) {
      this.outAt = -1;
      return own;
    }
    if (this.outAt < 0) this.outAt = this.clock;
    if (this.clock - this.outAt < STAY_S) return own;
    if (!this.watched || !(this.watched.flags & F_ALIVE))
      this.watched = this.bombers.find((b) => b.flags & F_ALIVE) ?? this.watched;
    return this.watched ?? own;
  }

  override frame(dt: number) {
    super.frame(dt);
    const b = this.target();
    this.follow.update(dt, b && b.cur[0] > -5 ? b.at : null);
    this.place();
  }

  private place() {
    const [x, y] = this.follow.at ?? [(this.w - 1) / 2, (this.h - 1) / 2];
    const dpr = devicePixelRatio || 1;
    const px = (size: number, tiles: number) =>
      Math.round((size / 2 - (tiles + 0.5) * this.tile) * dpr) / dpr;
    this.cam.style.transform = `translate(${px(this.box.clientWidth, x)}px, ${px(this.box.clientHeight, y)}px)`;
  }

  override destroy() {
    this.resized.disconnect();
    super.destroy();
  }
}

/** The stage for the pad's PhoneField. `tiles`: the arena as it is now. */
export function phoneStage(box: HTMLElement, x: PlayView, api: Api, tiles: string): PhoneStage {
  const cam = document.createElement('div');
  cam.className = 'bl-cam';
  box.append(cam);
  return new PhoneStage(box, cam, x.me, {
    serverNow: api.serverNow,
    w: x.w,
    h: x.h,
    tiles,
    feats: x.feats,
    theme: themeOf(x.map, x.arenas > 1 ? x.arena : 0),
    looks: x.order.map((pid) => {
      const p = api.player(pid);
      return { pid, color: p.color || '#ff4f9a', avatar: new AvatarSprite(p) };
    }),
  });
}
