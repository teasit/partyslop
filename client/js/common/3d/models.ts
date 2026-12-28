/**
 * The models of shared/models/ in a 3D scene:
 *
 *   import { palm, hut } from '/shared/models/packs/island.js';
 *   const kit = new ModelKit(stage.view.root);
 *   kit.scenery([{ model: palm, x: 3, z: 2, seed: 4 }, { model: hut, x: -4, z: 1 }]);  // still: two draw calls
 *   const flag = kit.add(teamFlag, { x: 0, z: 5, tint: 0xff4f9a });                    // a node to move
 *   stage.onFrame((dt) => kit.update(dt));                                             // moving parts
 *   const { solid, glow } = kit.crowd(rock, list);                                     // many copies, hideable
 */
import { Mesh } from '/shared/models/mesh.js';
import {
  buildModel,
  mergePlaced,
  poseAt,
  type Model,
  type ModelOptions,
  type Motion,
  type PartPose,
  type Placed,
} from '/shared/models/model.js';
import { asWritten } from './bits.js';
import { geometryOf } from './geo.js';
import { Container3D, FlatMaterial, Mesh3D, PhongMaterial, type Geometry3D } from './pixi3d.js';
import { Props, type Prop } from './scene.js';

/** Turns a node as the models are turned (addMesh, Sculpt.put): z, then x, then y – not PixiJS' order. */
export function rotate(node: Container3D, x: number, y: number, z: number) {
  const [sx, cx, sy, cy, sz, cz] = [x, y, z].flatMap((a) => [Math.sin(a / 2), Math.cos(a / 2)]);
  const [qx, qy, qz, qw] = [cy * sx, sy * cx, -sy * sx, cy * cx];
  node.quaternion.set(qx * cz + qy * sz, qy * cz - qx * sz, qw * sz + qz * cz, qw * cz - qz * sz);
}

interface Part {
  node: Container3D;
  at: [number, number, number];
  motion: Motion[];
}

/** A placed model: move, turn and scale `node`; `update` moves its parts. */
export class ModelNode {
  node = new Container3D();
  parts: Part[] = [];
  /** seconds its parts have moved */
  t = 0;
  private pose = {} as PartPose;

  update(dt: number) {
    this.t += dt;
    for (const p of this.parts) {
      const q = poseAt(p.motion, this.t, this.pose);
      p.node.visible = q.visible;
      p.node.position.set(p.at[0] + q.x, p.at[1] + q.y, p.at[2] + q.z);
      rotate(p.node, q.rx, q.ry, q.rz);
      p.node.scale.set(q.scale);
    }
  }
}

interface Built {
  solid: Geometry3D | null;
  glow: Geometry3D | null;
  parts: { solid: Geometry3D | null; glow: Geometry3D | null; at: Part['at']; motion: Motion[] }[];
}

/**
 * A mesh whose colours come out as they are written. PixiJS 3D lights in linear light and brightens
 * vertex colours on the way to the screen; `Geo.build()` leaves that as it is (the older scenes are
 * tuned to the paler look), the models are converted first.
 */
export function modelGeometry(m: Mesh): Geometry3D {
  const c = new Mesh();
  Object.assign(c, m, { col: m.col.map((v, i) => (i % 4 === 3 ? v : v ** 2.2)) });
  return geometryOf(c);
}

/** Puts models into a scene; equal ones share their geometry. */
export class ModelKit {
  parent: Container3D;
  /** the lit parts; swap it for another look (all models of this kit change) */
  solid: Mesh3D['material'] = new PhongMaterial({
    baseColor: 0xffffff,
    vertexColors: true,
    shininess: 4,
    specularStrength: 0.05,
  });
  /** what glows: the same by day and by night, with or without fog in the view */
  glow: Mesh3D['material'] = new FlatMaterial({ baseColor: 0xffffff, extraBits: [asWritten] });
  private cache = new Map<string, Built>();
  private pale: boolean;
  private nodes = new Set<ModelNode>();

  /** `pale`: the lighter colours of scenes built with `Geo` (see modelGeometry), to match them */
  constructor(parent: Container3D, { pale = false }: { pale?: boolean } = {}) {
    this.parent = parent;
    this.pale = pale;
  }

  /** A mesh in the look of this kit for its `solid` material (null: nothing in it). */
  geometry(m: Mesh): Geometry3D | null {
    if (!m.idx.length) return null;
    return this.pale ? geometryOf(m) : modelGeometry(m);
  }

  /** … for its `glow` material, which takes the colours as they are. */
  glowGeometry(m: Mesh): Geometry3D | null {
    return m.idx.length ? geometryOf(m) : null;
  }

  private built(m: Model, o: ModelOptions): Built {
    const key = `${m.id}|${o.seed ?? 1}|${o.tint ?? ''}|${o.variant ?? 0}`;
    let b = this.cache.get(key);
    if (b) return b;
    const q = buildModel(m, o);
    b = {
      solid: this.geometry(q.solid),
      glow: this.glowGeometry(q.glow),
      parts: q.parts.map((p) => ({
        solid: this.geometry(p.solid),
        glow: this.glowGeometry(p.glow),
        at: p.at,
        motion: p.motion,
      })),
    };
    this.cache.set(key, b);
    return b;
  }

  private meshes(to: Container3D, b: { solid: Geometry3D | null; glow: Geometry3D | null }) {
    if (b.solid) to.addChild(new Mesh3D({ geometry: b.solid, material: this.solid }));
    if (b.glow) to.addChild(new Mesh3D({ geometry: b.glow, material: this.glow }));
  }

  /** One model with its moving parts, in the scene (`parent`: or on another node, e.g. in a hand). */
  add(m: Model, o: Partial<Omit<Placed, 'model'>> = {}, parent = this.parent): ModelNode {
    const b = this.built(m, o);
    const n = new ModelNode();
    this.meshes(n.node, b);
    for (const p of b.parts) {
      const node = new Container3D();
      this.meshes(node, p);
      n.node.addChild(node);
      n.parts.push({ node, at: p.at, motion: p.motion });
    }
    n.node.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    rotate(n.node, 0, o.turn ?? 0, 0);
    n.node.scale.set(o.scale ?? 1);
    n.update(0);
    parent.addChild(n.node);
    if (n.parts.length) this.nodes.add(n);
    return n;
  }

  remove(n: ModelNode) {
    this.nodes.delete(n);
    n.node.destroy({ children: true });
  }

  /**
   * A whole set at once: everything still becomes one mesh (and one for what glows), models with
   * moving parts are added one by one. `still`: those stand still in the same mesh (scenery far
   * away, a weak device).
   */
  scenery(list: Placed[], { still = false }: { still?: boolean } = {}): ModelNode[] {
    const { solid, glow } = mergePlaced(still ? list : list.filter((p) => !p.model.parts?.length));
    this.meshes(this.parent, { solid: this.geometry(solid), glow: this.glowGeometry(glow) });
    if (still) return [];
    return list.filter((p) => p.model.parts?.length).map((p) => this.add(p.model, p));
  }

  /**
   * Many copies of one model as `Props` (one draw call each for solid and glow), whose copies can be
   * hidden near the camera. `seeds`: so many different shapes among them.
   */
  crowd(m: Model, items: Omit<Prop, 'shape'>[], o: ModelOptions & { seeds?: number } = {}) {
    const shapes = Array.from({ length: o.seeds ?? 3 }, (_, i) => {
      const { solid, glow } = mergePlaced([
        { ...o, model: m, x: 0, z: 0, seed: (o.seed ?? 1) + i },
      ]);
      return { solid: this.geometry(solid), glow: this.glowGeometry(glow) };
    });
    const list = items.map((p, i) => ({ ...p, shape: i }));
    const props = (kind: 'solid' | 'glow') => {
      const g = shapes.map((s) => s[kind]).filter((s) => s !== null);
      if (!g.length) return null;
      const p = new Props(g, this[kind], list);
      this.parent.addChild(p.mesh);
      return p;
    };
    return { solid: props('solid'), glow: props('glow') };
  }

  /** Moves the parts of all models (seconds since the last frame). */
  update(dt: number) {
    for (const n of this.nodes) n.update(dt);
  }
}
