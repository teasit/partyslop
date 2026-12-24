/**
 * Small additions to the materials' shaders (PixiJS 3D's `ShaderBit`s): water that moves, stars
 * that twinkle, leaves that flutter – on the GPU, without work per frame for the phone.
 *
 * PixiJS wants every bit twice, in GLSL (WebGL, what the stages ask for) and in WGSL (WebGPU, the
 * fallback). `shaderBit` takes the GLSL and writes the other: use only `float` and `vec2 … 4`, their
 * constructors with one value per component, and functions both languages have (no `mod`, no `?:`).
 */
import type { ShaderBit } from './pixi3d.js';

function wgsl(code: string): string {
  return code
    .replace(/\b(float|vec[234]) (\w+)\(([^)]*)\) \{/g, (_, type, name, args: string) => {
      const list = args.split(',').map((a) => {
        const [t, n] = a.trim().split(' ');
        return `${n}: ${wide(t)}`;
      });
      return `fn ${name}(${list.join(', ')}) -> ${wide(type)} {`;
    })
    .replace(/\b(?:float|vec[234]) (\w+) =/g, 'var $1 =')
    .replace(/\bvec([234])\(/g, 'vec$1<f32>(')
    .replace(/\b(vPosition|vUV|aPosition)\b/g, 'input.$1')
    .replace(/\buCameraPosition\b/g, 'camera.uCameraPosition');
}
const wide = (t: string) => (t === 'float' ? 'f32' : `${t}<f32>`);

export interface BitCode {
  /** unique: PixiJS keeps the compiled shaders by the names */
  name: string;
  /** what `material.data.<name>` (particles: `uniforms.<name>`) sets */
  uniforms?: Record<string, 'f32' | 'vec2<f32>' | 'vec3<f32>' | 'vec4<f32>'>;
  /** functions */
  header?: string;
  /**
   * may change `position` (vec4, local), `uv`; particles: `particleColor`, with `particleAge`
   * (seconds), `particleProgress` (0 … 1) and `aPosition`, where it was born
   */
  vertex?: string;
  /** may change `albedo`, `alpha` (Phong: `emissive`); knows `vPosition` (world), `vUV` */
  fragment?: string;
}

export function shaderBit({ name, uniforms, header, vertex, fragment }: BitCode): ShaderBit {
  const half = (f: (s: string) => string) => ({
    ...(header ? { header: f(header) } : {}),
    ...(vertex ? { vertex: { beforeTransform: `{${f(vertex)}}` } } : {}),
    ...(fragment ? { fragment: { material: `{${f(fragment)}}` } } : {}),
  });
  return {
    name,
    ...(uniforms ? { bindings: { material: uniforms } } : {}),
    gl: half((s) => s),
    gpu: half(wgsl),
  };
}

/**
 * Vertex colours as they are written, for a `FlatMaterial` (`extraBits: [asWritten]` instead of
 * `vertexColors`). A flat material works in linear light as soon as the view has fog, and its plain
 * vertex colours get paler then; these don't.
 */
export const asWritten: ShaderBit = {
  name: 'colorsAsWritten',
  attributes: { aColor: 'float32x4' },
  interStage: { vColor: 'vec4<f32>' },
  gl: {
    vertex: { end: 'vColor = aColor;' },
    fragment: { material: 'albedo *= decodeColor(vColor.rgb); alpha *= vColor.a;' },
  },
  gpu: {
    vertex: { end: 'output.vColor = input.aColor;' },
    fragment: { material: 'albedo *= decodeColor(input.vColor.rgb); alpha *= input.vColor.a;' },
  },
};

/** Noise for the bits' headers: `rnd(vec2)` per cell and `noise(vec2)`, both 0 … 1. */
export const NOISE = `
float rnd(vec2 p) {
  vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
  q = q + dot(q, vec3(q.y, q.z, q.x) + vec3(33.33, 33.33, 33.33));
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (vec2(3.0, 3.0) - 2.0 * f);
  return mix(
    mix(rnd(i), rnd(i + vec2(1.0, 0.0)), u.x),
    mix(rnd(i + vec2(0.0, 1.0)), rnd(i + vec2(1.0, 1.0)), u.x),
    u.y);
}
`;

/** 0xrrggbb as a uniform; the bits read it through `decodeColor(material.x.rgb)`. */
export const colorUniform = (c: number, a = 1): [number, number, number, number] => [
  ((c >> 16) & 255) / 255,
  ((c >> 8) & 255) / 255,
  (c & 255) / 255,
  a,
];
