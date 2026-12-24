/**
 * The arena on the phone, under the pad: the TV's stage with a camera that keeps the own bomber in
 * the middle of the screen – so nobody needs a TV. Every player switches it on the phone (📱/📺 next
 * to ⚙); a lobby without a TV starts with it on.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { PlayerApi } from '/js/common/api.js';
import { isPc } from '/js/common/device.js';
import { AvatarSprite } from '/js/common/pixel.js';
import { F_ALIVE, F_GHOST, type BlastPlayerView, type BlastTypes } from '/shared/games/blast.js';
import { BlastStage, type Bomber } from './scene.js';
import { T, themeOf } from './sprites.js';

type Api = PlayerApi<BlastTypes>;
type PlayView = Extract<BlastPlayerView, { screen: 'play' }>;

/** about so many tiles fit into the height of the phone */
const ROWS = 9;
/** how fast the camera catches up with the bomber (1/s) */
const FOLLOW = 14;
/** out without a ghost: the camera stays this long (s), then follows somebody still in it */
const STAY_S = 1.5;

/** The stage of one arena, moved so that `me` is in the middle of `box`. */
export class PhoneStage extends BlastStage {
  private box: HTMLElement;
  private cam: HTMLElement;
  private me: string;
  /** the middle of the picture (tiles); null: no tick yet */
  private at: [number, number] | null = null;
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
    if (b && b.cur[0] > -5) {
      const [x, y] = b.at;
      const k = this.at ? 1 - Math.exp(-dt * FOLLOW) : 1;
      const [cx, cy] = this.at ?? [x, y];
      this.at = [cx + (x - cx) * k, cy + (y - cy) * k];
    }
    this.place();
  }

  private place() {
    const [x, y] = this.at ?? [(this.w - 1) / 2, (this.h - 1) / 2];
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

/**
 * Whether this phone shows the arena, and the switch for it. Remembered on the phone, with and
 * without a TV apart: without one it is on until the player turns it off, with one the other way
 * round. `can`: a PC never shows it, it has the TV picture.
 */
export function usePhoneView(api: Api): { can: boolean; on: boolean; set: (on: boolean) => void } {
  const [can] = useState(() => !isPc());
  const [tv] = useState(() => !!api.room()?.tv);
  const key = tv ? 'blast.view.tv' : 'blast.view';
  const [on, setOn] = useState(() => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(key);
    } catch {
      /* private mode */
    }
    // (a tablet can have the TV picture next to the pad: no need for a second one)
    return kept ? kept === 'on' : !tv && !document.body.classList.contains('tv-split');
  });
  return {
    can,
    on: can && on,
    set: (v) => {
      setOn(v);
      try {
        localStorage.setItem(key, v ? 'on' : 'off');
      } catch {
        /* private mode */
      }
    },
  };
}

/** The picture under the pad. `tiles`: the arena as it is now (the ticks go to `stage`). */
export function ArenaView({
  data: x,
  api,
  stage,
  tiles,
}: {
  data: PlayView;
  api: Api;
  stage: RefObject<PhoneStage | null>;
  tiles: () => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cam = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const s = new PhoneStage(box.current!, cam.current!, x.me, {
      serverNow: api.serverNow,
      w: x.w,
      h: x.h,
      tiles: tiles(),
      feats: x.feats,
      theme: themeOf(x.map, x.arenas > 1 ? x.arena : 0),
      looks: x.order.map((pid) => {
        const p = api.player(pid);
        return { pid, color: p.color || '#ff4f9a', avatar: new AvatarSprite(p) };
      }),
    });
    stage.current = s;
    return () => {
      stage.current = null;
      s.destroy();
    };
  }, []);
  return (
    <div class="bl-view" ref={box} aria-hidden="true">
      <div class="bl-cam" ref={cam} />
    </div>
  );
}
