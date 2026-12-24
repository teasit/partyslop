/**
 * Vollgas – what the wheels leave on the road: black rubber behind a sliding kart, a rainbow behind
 * one with a rainbow. One mesh for all karts: a ring of quads, the oldest is painted over by the
 * newest, and all of them fade.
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

/** The end of a trail: where one wheel was when its last quad ended. */
interface Tip {
  x: number;
  y: number;
  z: number;
  /** its left and right corner */
  l: number[];
  r: number[];
}

export class SkidMarks {
  private pos = new Float32Array(QUADS * 12);
  private col = new Float32Array(QUADS * 16);
  /** per quad: when it was made and how dark */
  private born = new Float32Array(QUADS).fill(-Infinity);
  private alpha = new Float32Array(QUADS);
  private next = 0;
  private t = 0;
  private wait = 0;
  private fresh = false;
  private tips = new Map<string, Tip>();
  private geo: Geometry3D;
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
    parent.addChild(
      new Mesh3D({
        geometry: this.geo,
        material: new FlatMaterial({
          baseColor: 0xffffff,
          vertexColors: true,
          alphaMode: 'blend',
          doubleSided: true,
        }),
      }),
    );
  }

  /** A wheel (`id`) at (s, d) of the track this frame; null: it leaves nothing. */
  wheel(id: string, s: number, d: number, mark: Skid | null) {
    const tip = this.tips.get(id);
    if (!mark) {
      if (tip) this.tips.delete(id);
      return;
    }
    const p = this.track.toWorld(s, d, LIFT, this.f);
    if (!tip) {
      this.tips.set(id, { ...p, l: [], r: [] });
      return;
    }
    const dx = p.x - tip.x,
      dy = p.y - tip.y,
      dz = p.z - tip.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < STEP) return;
    // a jump (put back on the road, a late row): a new trail
    if (len > 6) {
      this.tips.set(id, { ...p, l: [], r: [] });
      return;
    }
    // across the way of the wheel, in the plane of the road
    const { ux, uy, uz } = this.f;
    const k = mark.half / len;
    const cx = (uy * dz - uz * dy) * k,
      cy = (uz * dx - ux * dz) * k,
      cz = (ux * dy - uy * dx) * k;
    const l = [p.x + cx, p.y + cy, p.z + cz],
      r = [p.x - cx, p.y - cy, p.z - cz];
    const l0 = tip.l.length ? tip.l : [tip.x + cx, tip.y + cy, tip.z + cz],
      r0 = tip.r.length ? tip.r : [tip.x - cx, tip.y - cy, tip.z - cz];
    const q = this.next;
    this.next = (q + 1) % QUADS;
    this.pos.set([...l0, ...r0, ...r, ...l], q * 12);
    this.born[q] = this.t;
    this.alpha[q] = mark.alpha;
    const rgb = [
      (mark.color >> 16) / 255,
      ((mark.color >> 8) & 255) / 255,
      (mark.color & 255) / 255,
    ];
    for (let v = 0; v < 4; v++) this.col.set([...rgb, mark.alpha], q * 16 + v * 4);
    this.tips.set(id, { ...p, l, r });
    this.fresh = true;
  }

  /** Every frame, after the wheels. */
  update(dt: number) {
    this.t += dt;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = REPAINT_S;
      for (let q = 0; q < QUADS; q++) {
        if (this.alpha[q] === 0) continue;
        const left = 1 - (this.t - this.born[q]) / LIFE;
        // dark for a while, then it fades
        const a = left <= 0 ? 0 : this.alpha[q] * Math.min(1, left * 2);
        if (left <= 0) this.alpha[q] = 0;
        for (let v = 0; v < 4; v++) this.col[q * 16 + v * 4 + 3] = a;
        this.fresh = true;
      }
    }
    if (!this.fresh) return;
    this.fresh = false;
    this.geo.attributes.aPosition.buffer.update();
    this.geo.attributes.aColor.buffer.update();
  }
}
