/**
 * Vollgas – the picture of the orbital strike (shared/games/kart/orbital.ts): three lasers with
 * their spots on the road, the build-up, the beam – and what it leaves in the seat: a skeleton.
 */
import { Container3D, FlatMaterial, Geo, Mesh3D, type Geometry3D } from '/js/common/3d/index.js';
import { LASERS, type OrbitalLook } from '/shared/games/kart/orbital.js';
import { C } from '/shared/models/palette.js';
import { Sculpt } from '/shared/models/sculpt.js';
import { faceted } from './lowpoly.js';

/** how high the lasers and the beam go (m): out of every picture */
const HIGH = 90;
const GLOW = {
  vertexColors: true,
  doubleSided: true,
  alphaMode: 'blend',
  fog: false,
} as const;

/** An open tube, radius 1, 1 high, from a bit below the ground. */
function tube(): Geometry3D {
  const g = new Geo();
  const N = 18;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const v = g.vert(x, -0.02, z, [x, 0, z], [1, 1, 1]);
    g.vert(x, 1, z, [x, 0, z], [1, 1, 1]);
    if (i) g.idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
  }
  return g.build();
}

/** A spot of light on the road, radius 1, fading to its rim. */
function spot(): Geometry3D {
  const g = new Geo();
  const N = 18;
  const up: [number, number, number] = [0, 1, 0];
  const mid = g.vert(0, 0, 0, up, [1, 1, 1]);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const v = g.vert(Math.cos(a), 0, Math.sin(a), up, [1, 1, 1]);
    g.col[v * 4 + 3] = 0;
    if (i) g.idx.push(mid, v, v - 1);
  }
  return g.build();
}

export class OrbitalView {
  node = new Container3D();
  private lasers: { beam: Mesh3D; spot: Mesh3D }[] = [];
  private core: Mesh3D;
  private shell: Mesh3D;
  private halo: Mesh3D;
  private red = new FlatMaterial({ ...GLOW, baseColor: 0xff2a4a, alpha: 0.8 });
  private glow = new FlatMaterial({ ...GLOW, baseColor: 0xff5a6a, alpha: 0.9 });
  /** (solid: drawn before everything see-through, so that the shell never hides it) */
  private white = new FlatMaterial({ baseColor: 0xffffff, doubleSided: true, fog: false });
  private outer = new FlatMaterial({ ...GLOW, baseColor: 0xff2a4a, alpha: 0.4 });

  constructor() {
    const [t, s] = [tube(), spot()];
    for (let i = 0; i < LASERS; i++) {
      const beam = new Mesh3D({ geometry: t, material: this.red });
      const dot = new Mesh3D({ geometry: s, material: this.glow });
      beam.scale.set(0.09, HIGH, 0.09);
      dot.scale.set(0.9);
      this.lasers.push({ beam, spot: dot });
      this.node.addChild(beam, dot);
    }
    this.halo = new Mesh3D({ geometry: s, material: this.glow });
    this.core = new Mesh3D({ geometry: t, material: this.white });
    this.shell = new Mesh3D({ geometry: t, material: this.outer });
    this.node.addChild(this.halo, this.core, this.shell);
    this.node.visible = false;
  }

  /** `o`: how far it is (null: gone), around the kart at x, y, z. */
  set(o: OrbitalLook | null, x = 0, y = 0, z = 0) {
    this.node.visible = !!o;
    if (!o) return;
    this.node.position.set(x, y + 0.06, z);
    const { beam, charge } = o;
    this.glow.alpha = 0.9 * (1 - (beam ?? 0));
    this.lasers.forEach((l, i) => {
      l.beam.visible = l.spot.visible = charge === 0;
      const a = o.turn + (i / LASERS) * Math.PI * 2;
      const [px, pz] = [Math.cos(a) * o.r, Math.sin(a) * o.r];
      l.beam.position.set(px, 0, pz);
      l.spot.position.set(px, 0.02 * i, pz);
    });
    // the build-up: a glow on the road that grows, and a thin white line in a red one, trembling
    this.halo.visible = charge > 0;
    this.core.visible = charge > 0;
    this.shell.visible = charge > 0;
    if (beam === null) {
      const r = 0.05 + 0.16 * charge * (0.7 + Math.random() * 0.6);
      this.core.scale.set(r, HIGH, r);
      this.shell.scale.set(r * 2.4, HIGH, r * 2.4);
      this.outer.alpha = 0.4;
      this.halo.scale.set(0.8 + charge * 3.2);
      return;
    }
    // there at once, then it gets thin and fades
    const wide = Math.min(1, beam / 0.08) * (1 - Math.max(0, beam - 0.45) / 0.55);
    this.core.scale.set(1.5 * wide + 0.01, HIGH, 1.5 * wide + 0.01);
    this.shell.scale.set(2.6 * wide + 0.02, HIGH, 2.6 * wide + 0.02);
    this.halo.scale.set(4 + 5 * beam);
    this.outer.alpha = 0.4 * Math.min(1, (1 - beam) * 2);
  }
}

/** What is left of a driver: sits in the seat (its middle, from the seat up), hands on the wheel. */
export function skeletonGeometry(): Geometry3D {
  const s = new Sculpt({ ground: false });
  const B = C.bone;
  // the spine, the pelvis and the ribs
  s.beam([0, 0, 0], [0, 0.52, -0.02], 0.055, B);
  s.beam([-0.13, 0.03, 0], [0.13, 0.03, 0], 0.09, B);
  [0.2, 0.28, 0.36, 0.44].forEach((y, i) => {
    const w = [0.11, 0.14, 0.16, 0.15][i];
    for (const k of [1, -1]) {
      s.beam([0, y, -0.03], [k * w, y, 0.02], 0.035, B);
      s.beam([k * w, y, 0.02], [k * 0.03, y - 0.03, 0.14], 0.035, B);
    }
  });
  s.beam([0, 0.2, 0.14], [0, 0.44, 0.14], 0.04, B);
  for (const k of [1, -1]) {
    // shoulder, arm, hand on the wheel; a thigh
    s.beam([0, 0.49, -0.01], [k * 0.23, 0.49, 0], 0.045, B);
    s.beam([k * 0.23, 0.49, 0], [k * 0.27, 0.27, 0.15], 0.045, B);
    s.beam([k * 0.27, 0.27, 0.15], [k * 0.17, 0.33, 0.42], 0.04, B);
    s.beam([k * 0.1, 0.03, 0.02], [k * 0.13, 0.12, 0.32], 0.055, B);
  }
  // the skull: big, like the drivers' heads
  s.at(0, 0.58, 0, () => {
    s.at(0, 0.09, 0, () => s.block(0.38, 0.27, 0.34, B));
    s.at(0, 0, 0.03, () => s.block(0.25, 0.09, 0.26, B));
    for (const k of [1, -1]) s.at(k * 0.09, 0.15, 0.165, () => s.block(0.105, 0.11, 0.03, C.ink));
    s.at(0, 0.1, 0.165, () => s.block(0.04, 0.05, 0.03, C.ink));
    for (const x of [-0.075, -0.025, 0.025, 0.075])
      s.at(x, 0.03, 0.155, () => s.block(0.012, 0.055, 0.02, C.ink));
  });
  return faceted([{ mesh: s }])[0];
}
