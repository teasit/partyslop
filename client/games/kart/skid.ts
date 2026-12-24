/**
 * Vollgas – what the wheels leave on the road: black rubber behind a sliding kart, a rainbow behind
 * one with a rainbow. One mesh for all karts: a ring of quads, the oldest is painted over by the
 * newest, and all of them fade. Only the quads that changed go to the graphics chip: the whole ring
 * in every frame was most of what a phone uploaded.
 */
import { FlatMaterial, Geometry3D, Mesh3D, type Container3D } from '/js/common/3d/index.js';
import { newFrame, type Track } from '/shared/games/kart/track.js';

/** quads in the ring: 8 karts sliding for ~8 s at once */
const QUADS = 1400;
/** a new quad every … m */
const STEP = 0.9;
/** gone after (s); the colours are written again this often (s) */
const LIFE = 14;
const REPAINT_S = 0.2;
const LIFT = 0.036;

export interface Skid {
  /** 0xrrggbb */
  color: number;
  /** 0 … 1 */
  alpha: number;
  /** half the width (m) */
  half: number;
}

/** bytes of a quad: its positions, its colours */
const POS_BYTES = 4 * 3 * 4;
const COL_BYTES = 4 * 4;

/** The end of a trail: where one wheel was when its last quad ended. */
interface Tip {
  /** false: the wheel left nothing in the last frame */
  on: boolean;
  /** there is a quad already: it ended at the corners `l` and `r` */
  going: boolean;
  x: number;
  y: number;
  z: number;
  l: [number, number, number];
  r: [number, number, number];
}

const newTip = (): Tip => ({
  on: false,
  going: false,
  x: 0,
  y: 0,
  z: 0,
  l: [0, 0, 0],
  r: [0, 0, 0],
});

function start(tip: Tip, p: { x: number; y: number; z: number }) {
  tip.on = true;
  tip.going = false;
  tip.x = p.x;
  tip.y = p.y;
  tip.z = p.z;
}

export class SkidMarks {
  private pos = new Float32Array(QUADS * 12);
  private col = new Uint8Array(QUADS * 16);
  /** per quad: when it was made and how dark (0: gone) */
  private born = new Float32Array(QUADS).fill(-Infinity);
  private alpha = new Float32Array(QUADS);
  private next = 0;
  /** new quads since the last upload, before `next` */
  private fresh = 0;
  /** (drawn once without a mark, so that its shader isn't built in the first corner) */
  private live = true;
  private t = 0;
  private wait = REPAINT_S;
  private tips: Tip[] = [];
  private geo: Geometry3D;
  private mesh: Mesh3D;
  private f = newFrame();

  track: Track;

  constructor(parent: Container3D, track: Track) {
    this.track = track;
    const indices = new Uint32Array(QUADS * 6);
    for (let q = 0; q < QUADS; q++)
      indices.set(
        [0, 1, 2, 0, 2, 3].map((i) => q * 4 + i),
        q * 6,
      );
    this.geo = new Geometry3D({ positions: this.pos, colors: this.col, indices, dynamic: true });
    this.mesh = new Mesh3D({
      geometry: this.geo,
      material: new FlatMaterial({
        baseColor: 0xffffff,
        vertexColors: true,
        alphaMode: 'blend',
        doubleSided: true,
      }),
    });
    parent.addChild(this.mesh);
  }

  /** The wheel `id` (0, 1, …) leaves nothing in this frame. */
  lift(id: number) {
    if (this.tips[id]) this.tips[id].on = false;
  }

  /** The wheel `id` is at (s, d) of the track in this frame. */
  wheel(id: number, s: number, d: number, mark: Skid) {
    const tip = (this.tips[id] ??= newTip());
    const p = this.track.toWorld(s, d, LIFT, this.f);
    if (!tip.on) return start(tip, p);
    const dx = p.x - tip.x,
      dy = p.y - tip.y,
      dz = p.z - tip.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < STEP) return;
    // a jump (put back on the road, a late row): a new trail
    if (len > 6) return start(tip, p);
    // across the way of the wheel, in the plane of the road
    const { ux, uy, uz } = this.f;
    const k = mark.half / len;
    const cx = (uy * dz - uz * dy) * k,
      cy = (uz * dx - ux * dz) * k,
      cz = (ux * dy - uy * dx) * k;
    const { l, r } = tip;
    if (!tip.going) {
      l[0] = tip.x + cx;
      l[1] = tip.y + cy;
      l[2] = tip.z + cz;
      r[0] = tip.x - cx;
      r[1] = tip.y - cy;
      r[2] = tip.z - cz;
    }
    const q = this.next;
    this.next = (q + 1) % QUADS;
    this.fresh++;
    // from the last corners (left, right) to the new ones (right, left)
    this.pos.set(l, q * 12);
    this.pos.set(r, q * 12 + 3);
    l[0] = p.x + cx;
    l[1] = p.y + cy;
    l[2] = p.z + cz;
    r[0] = p.x - cx;
    r[1] = p.y - cy;
    r[2] = p.z - cz;
    this.pos.set(r, q * 12 + 6);
    this.pos.set(l, q * 12 + 9);
    this.born[q] = this.t;
    this.alpha[q] = mark.alpha;
    for (let v = q * 16; v < q * 16 + 16; v += 4) {
      this.col[v] = mark.color >> 16;
      this.col[v + 1] = mark.color >> 8;
      this.col[v + 2] = mark.color;
      this.col[v + 3] = Math.round(mark.alpha * 255);
    }
    tip.going = true;
    tip.x = p.x;
    tip.y = p.y;
    tip.z = p.z;
  }

  /** Every frame, after the wheels. */
  update(dt: number) {
    this.t += dt;
    this.wait -= dt;
    if (this.fresh) {
      const n = Math.min(QUADS, this.fresh);
      this.fresh = 0;
      this.live = this.mesh.visible = true;
      // the ring may have started over
      const from = this.next - n;
      this.upload(Math.max(0, from), this.next, true);
      if (from < 0) this.upload(from + QUADS, QUADS, true);
    }
    if (this.wait > 0 || !this.live) return;
    this.wait = REPAINT_S;
    // from `next` on they are the oldest: what fades is in one piece on each side of it
    const a = this.fade(0, this.next),
      b = this.fade(this.next, QUADS);
    this.live = this.mesh.visible = a || b;
  }

  /** The quads from … to (not included) get paler; is any of them still there? */
  private fade(from: number, to: number): boolean {
    let live = false;
    let lo = to,
      hi = from;
    for (let q = from; q < to; q++) {
      if (this.alpha[q] === 0) continue;
      const left = 1 - (this.t - this.born[q]) / LIFE;
      // dark for a while, then it fades
      const a = left <= 0 ? 0 : Math.round(this.alpha[q] * Math.min(1, left * 2) * 255);
      if (left <= 0) this.alpha[q] = 0;
      else live = true;
      const v = q * 16 + 3;
      if (this.col[v] === a) continue;
      this.col[v] = this.col[v + 4] = this.col[v + 8] = this.col[v + 12] = a;
      lo = Math.min(lo, q);
      hi = q + 1;
    }
    this.upload(lo, hi, false);
    return live;
  }

  private upload(from: number, to: number, shape: boolean) {
    if (from >= to) return;
    const { aPosition, aColor } = this.geo.attributes;
    if (shape) aPosition.buffer.update((to - from) * POS_BYTES, from * POS_BYTES);
    aColor.buffer.update((to - from) * COL_BYTES, from * COL_BYTES);
  }
}
