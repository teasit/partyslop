/**
 * The arena on the phone, under the pad (/js/ui/phoneview.js): the TV's stage, moved by a camera
 * that keeps the own bomber in the middle of the screen.
 *
 * The camera moves the whole arena (`.bl-cam`, a CSS transform): the painted ground is just shifted.
 * The stage's canvas is only as big as the screen; it is moved along inside the arena by whole art
 * pixels, and draws the part of the arena it lies on.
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
  /** the part of the arena the canvas shows: its corner and size (art pixels) */
  private view = { x: 0, y: 0, w: 0, h: 0 };
  /** the size of the box (CSS pixels): read when it changes, not in every frame */
  private size: [number, number] = [0, 0];
  /** where the arena is in the box (CSS pixels) */
  private at: [number, number] = [0, 0];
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
    this.size = [this.box.clientWidth, this.box.clientHeight];
    this.tile = (Math.max(1, Math.round((this.size[1] / ROWS / T) * dpr)) * T) / dpr;
    this.cam.style.width = `${this.w * this.tile}px`;
    this.cam.style.height = `${this.h * this.tile}px`;
    // the canvas: what fits on the screen, and one art pixel that is only partly on it
    const px = this.tile / T;
    const part = (size: number, tiles: number) => Math.min(tiles * T, Math.ceil(size / px) + 1);
    this.view.w = part(this.size[0], this.w);
    this.view.h = part(this.size[1], this.h);
    this.resize(this.view.w, this.view.h);
    this.cam.style.setProperty('--bl-view-w', `${this.view.w * px}px`);
    this.cam.style.setProperty('--bl-view-h', `${this.view.h * px}px`);
    this.place(true);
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

  private place(resized = false) {
    const [x, y] = this.follow.at ?? [(this.w - 1) / 2, (this.h - 1) / 2];
    const dpr = devicePixelRatio || 1;
    const middle = (size: number, tiles: number) =>
      Math.round((size / 2 - (tiles + 0.5) * this.tile) * dpr) / dpr;
    const left = middle(this.size[0], x);
    const top = middle(this.size[1], y);
    if (left === this.at[0] && top === this.at[1] && !resized) return;
    this.at = [left, top];
    this.cam.style.transform = `translate(${left}px, ${top}px)`;
    // the canvas goes to where the screen is (never over the edge of the arena)
    const px = this.tile / T;
    const v = this.view;
    const vx = Math.max(0, Math.min(this.w * T - v.w, Math.floor(-left / px)));
    const vy = Math.max(0, Math.min(this.h * T - v.h, Math.floor(-top / px)));
    if (vx === v.x && vy === v.y && !resized) return;
    v.x = vx;
    v.y = vy;
    this.cam.style.setProperty('--bl-view', `translate(${vx * px}px, ${vy * px}px)`);
    this.placeWorld();
  }

  override placeWorld() {
    const [dx, dy] = this.shaken;
    this.world.position.set(dx - this.view.x, dy - this.view.y);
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
