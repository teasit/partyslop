/**
 * Vollgas – the look of a `PhongMaterial` with `flatShading` for low-poly shapes, at a fraction of
 * the price: every face has one normal and one colour, so its light is worked out at its corners and
 * not again for every pixel. A weak graphics chip (Raspberry Pi 4) is short of exactly that.
 *
 * Left out: the highlight, which the karts' and the track's material was too dull to show. The shapes
 * need a normal per face (`Geo` makes them) and vertex colours; their alpha says how much light they
 * take: 1 lit, 0 glowing (the colour as a FlatMaterial with `vertexColors` shows it).
 */
import { BaseMaterial3D, Geometry3D, rgbOf, type ShaderBit } from '/js/common/3d/index.js';
import type { Mesh } from '/shared/models/mesh.js';

export interface LowPolyLight {
  /** the hemisphere, as the stage has it: 0xrrggbb */
  sky: number;
  ground: number;
  sun: {
    color: number;
    intensity: number;
    from: { x: number; y: number; z: number };
    to: { x: number; y: number; z: number };
  };
}

const vertexLight: ShaderBit = {
  name: 'kartVertexLight',
  bindings: {
    material: {
      litSky: 'vec4<f32>',
      litGround: 'vec4<f32>',
      litSun: 'vec4<f32>',
      litToSun: 'vec4<f32>',
    },
  },
  attributes: { aColor: 'float32x4' },
  interStage: { vColor: 'vec3<f32>' },
  gl: {
    vertex: {
      end: `{
        vec3 n = normalize(worldNormal);
        // seen from behind: lit from behind
        if (dot(n, uCameraPosition - worldPosition.xyz) < 0.0) n = -n;
        vec3 light = mix(material.litGround.rgb, material.litSky.rgb, n.y * 0.5 + 0.5)
          + material.litSun.rgb * max(dot(n, material.litToSun.xyz), 0.0);
        vColor = aColor.rgb * mix(vec3(1.0), light, aColor.a);
      }`,
    },
    fragment: { material: 'albedo *= vColor;' },
  },
  gpu: {
    vertex: {
      end: `{
        var n = normalize(worldNormal);
        if (dot(n, camera.uCameraPosition - worldPosition.xyz) < 0.0) { n = -n; }
        let light = mix(material.litGround.rgb, material.litSky.rgb, n.y * 0.5 + 0.5)
          + material.litSun.rgb * max(dot(n, material.litToSun.xyz), 0.0);
        output.vColor = input.aColor.rgb * mix(vec3<f32>(1.0), light, input.aColor.a);
      }`,
    },
    fragment: { material: 'albedo *= input.vColor;' },
  },
};

/** a colour in linear light, `k` times as bright */
const linear = (c: number, k = 1): [number, number, number, number] => {
  const [r, g, b] = rgbOf(c);
  return [r ** 2.2 * k, g ** 2.2 * k, b ** 2.2 * k, 1];
};

export class LowPolyMaterial extends BaseMaterial3D {
  override lit = false;

  constructor({ sky, ground, sun }: LowPolyLight) {
    super({
      doubleSided: true,
      descriptor: { bitsGpu: [vertexLight], bitsGl: [vertexLight] },
    });
    const [x, y, z] = [sun.from.x - sun.to.x, sun.from.y - sun.to.y, sun.from.z - sun.to.z];
    const l = Math.hypot(x, y, z) || 1;
    Object.assign(this.data, {
      litSky: linear(sky),
      litGround: linear(ground),
      // (1/π: as the lit materials do it)
      litSun: linear(sun.color, sun.intensity / Math.PI),
      litToSun: [x / l, y / l, z / l, 0],
    });
  }
}

/** `glow`: takes no light */
export interface Shape {
  mesh: Mesh;
  glow?: boolean;
}

/** the corners of the triangles collected so far */
class Corners {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  build(): Geometry3D {
    return new Geometry3D({
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nor),
      colors: new Float32Array(this.col),
      indices: new Uint32Array(this.idx),
    });
  }
}

/**
 * Shapes as geometries for the LowPolyMaterial: every triangle gets the normal it really has (a
 * bent four-cornered face has two). `part` sorts the triangles, by their middle and their size, into
 * several geometries, so that those out of the picture need not be drawn; default: all in one.
 */
export function faceted(
  shapes: Shape[],
  part: (x: number, z: number, size: number) => string = () => '',
): Geometry3D[] {
  const parts = new Map<string, Corners>();
  for (const { mesh, glow } of shapes) {
    const { pos, col, idx } = mesh;
    /** the corners of `mesh` in the parts: where, and with which normals */
    const made = new Map<Corners, Map<number, number[]>>();
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const [ux, uy, uz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
      const [vx, vy, vz] = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) continue;
      for (let i = 0; i < 3; i++) n[i] /= l;
      const key = part(
        (pos[a] + pos[b] + pos[c]) / 3,
        (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3,
        Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)),
      );
      let to = parts.get(key);
      if (!to) parts.set(key, (to = new Corners()));
      let mine = made.get(to);
      if (!mine) made.set(to, (mine = new Map()));
      for (let k = 0; k < 3; k++) {
        const v = idx[t + k];
        let known = mine.get(v);
        if (!known) mine.set(v, (known = []));
        let at = known.find(
          (q) =>
            Math.abs(to.nor[q * 3] - n[0]) < 1e-4 &&
            Math.abs(to.nor[q * 3 + 1] - n[1]) < 1e-4 &&
            Math.abs(to.nor[q * 3 + 2] - n[2]) < 1e-4,
        );
        if (at === undefined) {
          at = to.pos.length / 3;
          known.push(at);
          to.pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
          to.nor.push(n[0], n[1], n[2]);
          to.col.push(col[v * 4], col[v * 4 + 1], col[v * 4 + 2], glow ? 0 : 1);
        }
        to.idx.push(at);
      }
    }
  }
  return [...parts.values()].map((p) => p.build());
}
