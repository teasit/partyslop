/**
 * The arena on the phone, under the pad (/js/ui/phoneview.js): the TV's stage with a camera that
 * keeps the own player in the middle. Arrows at the edge point to teammates outside the picture –
 * without a TV nobody would find somebody who is down.
 */
import { FollowCam } from '/js/common/follow-cam.js';
import { P_ALIVE, P_DOWN } from '/shared/games/horde.js';
import { HordeStage, SCALE, type ArenaDef } from './scene.js';
import { T } from './sprites.js';

/** so many tiles fit into the height of the phone */
const ROWS = 12;
/** the middle of a player is so far above the point they stand on (world units) */
const BODY = 19;
/** further than this is a jump, not a walk (world units) */
const JUMP = 4 * T;
/** the arrows keep this distance from the edges (world units), at the top from the HUD */
const EDGE = 16;
const HUD = 52;
/** the gun, ⇄ and the emotes: so high, and this share of the width, in the middle of the bottom */
const DOCK_H = 132;
const DOCK_W = 0.3;

/** The canvas: ROWS tiles high at zoom 1, as wide as the box (CSS scales it to the box). */
function sizeFor(box: HTMLElement): [number, number] {
  const h = ROWS * T * SCALE;
  const aspect = box.clientHeight ? box.clientWidth / box.clientHeight : 16 / 9;
  return [Math.round(h * Math.max(1, Math.min(2.6, aspect))), h];
}

export class PhoneStage extends HordeStage {
  private me: string;
  private follow = new FollowCam({ snap: JUMP });
  private resized: ResizeObserver;

  constructor(box: HTMLElement, me: string, arena: ArenaDef) {
    super(box, arena, sizeFor(box));
    this.me = me;
    this.bossBar = true;
    this.resized = new ResizeObserver(() => this.fit(box));
    this.resized.observe(box);
  }

  private fit(box: HTMLElement) {
    this.ready.then(() => {
      const [w, h] = sizeFor(box);
      if (this.destroyed || (w === this.viewW && h === this.viewH)) return;
      this.viewW = w;
      this.viewH = h;
      this.app.renderer.resize(w, h);
    });
  }

  /** The own player stays in the middle, at the edge of the map too: the thumbs cover the corners. */
  protected override updateCamera(dt: number) {
    const own = this.heroAt(this.me) && this.heroes.find((h) => h.look.pid === this.me);
    const at = own ? this.drawnAt(own) : null;
    const mid = this.follow.update(dt, at && [at[0] * T, at[1] * T - BODY]);
    if (mid) [this.cam.x, this.cam.y] = mid;
  }

  override frame(dt: number) {
    super.frame(dt);
    this.point();
  }

  /** An arrow at the edge for every teammate outside the picture; who is down blinks red. */
  private point() {
    const hw = this.viewW / 2 / SCALE,
      hh = this.viewH / 2 / SCALE;
    for (const h of this.heroes) {
      if (h.look.pid === this.me || !this.heroAt(h.look.pid) || !(h.flags & (P_ALIVE | P_DOWN)))
        continue;
      const [x, y] = this.drawnAt(h);
      const dx = x * T - this.cam.x,
        dy = y * T - BODY - this.cam.y;
      if (Math.abs(dx) < hw && Math.abs(dy) < hh) continue;
      const k = Math.min(
        (hw - EDGE) / Math.max(1e-6, Math.abs(dx)),
        (hh - (dy < 0 ? HUD : EDGE)) / Math.max(1e-6, Math.abs(dy)),
      );
      const px = this.cam.x + dx * k;
      const low = Math.abs(dx * k) < hw * DOCK_W ? hh - DOCK_H : hh;
      const py = this.cam.y + Math.min(dy * k, low);
      const a = Math.atan2(dy, dx);
      const tip = (turn: number, r: number) => [
        px + Math.cos(a + turn) * r,
        py + Math.sin(a + turn) * r,
      ];
      const down = !!(h.flags & P_DOWN);
      const red = down && Math.floor(this.clock * 4) % 2 === 0;
      this.ui
        .poly([...tip(0, 14), ...tip(2.4, 12), ...tip(Math.PI, 4), ...tip(-2.4, 12)])
        .fill({ color: red ? 0xff4057 : h.look.color })
        .stroke({ color: down ? 0xffffff : 0x05050c, width: 2 });
    }
  }

  override destroy() {
    this.resized.disconnect();
    super.destroy();
  }
}
