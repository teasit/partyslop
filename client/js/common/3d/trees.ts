/**
 * The low-poly trees of the 3D kit: the shapes are in shared/models/trees.ts (pure data, so the
 * models and the baked sprites have the same trees); here they become geometries for `Props`.
 */
import { tree, type TreeKind, type TreeOptions } from '/shared/models/trees.js';
import { Geo } from './geo.js';
import type { Geometry3D } from './pixi3d.js';

export * from '/shared/models/trees.js';

/**
 * Shapes for `Props` (at the origin, the ground at y = 0): one per entry, e.g. three firs with
 * different seeds so a forest doesn't repeat itself.
 */
export function treeShapes(list: ({ kind: TreeKind } & TreeOptions)[]): Geometry3D[] {
  return list.map(({ kind, ...o }) => {
    const g = new Geo();
    tree(g, kind, 0, 0, 0, o);
    return g.build();
  });
}
