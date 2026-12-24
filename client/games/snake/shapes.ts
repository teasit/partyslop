/**
 * Round shapes with smooth edges, drawn by the graphics card: the pellets, the snakes' bodies and
 * heads and the sparks of the pit (./scene.ts). A shape is a few corner points, and the shader works
 * out for every pixel how far it is from the edge – so a circle is 4 points at any size, nothing is
 * painted into a picture first, and the whole pit takes two draw calls.
 *
 *   Pellets   change only when somebody eats: they stay on the graphics card, which also pulses them
 *   Shapes    everything that moves: written anew in every frame (begin … end)
 *
 * All sizes are world units; the meshes are put into place and scaled by their container.
 */
import {
  Buffer,
  BufferUsage,
  Geometry,
  GlProgram,
  Mesh,
  Shader,
  UniformGroup,
} from '/vendor/pixi.mjs';
import { hexToRgb } from '/js/common/pixel.js';
import type { Arena } from '/shared/games/snake.js';
import type { Line } from './path.js';

/** What both shaders have to know. */
export const lens = () =>
  new UniformGroup({
    /** canvas pixels per world unit: the edges are one pixel soft */
    uPx: { value: 1, type: 'f32' },
    /** the edge of the pit: half width, half height, 1 if it is round */
    uPit: { value: new Float32Array(4), type: 'vec4<f32>' },
    /** the pellets' pulse (radians) */
    uPulse: { value: 0, type: 'f32' },
  });
export type Lens = ReturnType<typeof lens>;

export function setPit(l: Lens, arena: Arena, pad: number) {
  const pit = l.uniforms.uPit;
  pit[0] = arena.w + pad;
  pit[1] = arena.h + pad;
  pit[2] = arena.shape === 'round' ? 1 : 0;
}

const PLACE = `
  uniform mat3 uProjectionMatrix;
  uniform mat3 uWorldTransformMatrix;
  uniform mat3 uTransformMatrix;
  vec4 place(vec2 p) {
    mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    return vec4((m * vec3(p, 1.0)).xy, 0.0, 1.0);
  }`;

const colors = new Map<string, number>();
/** '#rrggbb' as the four bytes of a corner's colour; `alpha` 0 … 1 */
function pack(color: string, alpha = 1): number {
  let c = colors.get(color);
  if (c === undefined) {
    const [r, g, b] = hexToRgb(color);
    colors.set(color, (c = r | (g << 8) | (b << 16)));
  }
  return (c | (Math.round(alpha * 255) << 24)) >>> 0;
}

/** Numbers for the graphics card that may become more: floats, and colours in between. */
class Data {
  f = new Float32Array(4096);
  u = new Uint32Array(this.f.buffer);
  buffer = new Buffer({ data: this.f, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });

  /** Room for `n` numbers (what is in there stays). */
  room(n: number) {
    if (n <= this.f.length) return;
    const f = new Float32Array(Math.max(n, this.f.length * 2));
    f.set(this.f);
    this.f = f;
    this.u = new Uint32Array(f.buffer);
    this.buffer.data = f;
  }

  /** Sends the first `n` numbers. */
  send(n: number) {
    if (n) this.buffer.update(n * 4);
  }
}

/** corners a 16-bit index reaches */
const MAX_CORNERS = 65_536;

/** Which corners make the triangles. */
class Index {
  private i = new Uint16Array(4096);
  buffer = new Buffer({ data: this.i, usage: BufferUsage.INDEX | BufferUsage.COPY_DST });
  n = 0;

  room(more: number) {
    if (this.n + more <= this.i.length) return;
    const i = new Uint16Array(Math.max(this.n + more, this.i.length * 2));
    i.set(this.i);
    this.buffer.data = this.i = i;
  }

  /** Two triangles between the corner pairs a, a + 1 and b, b + 1. */
  quad(a: number, b: number) {
    const { i } = this;
    let { n } = this;
    i[n++] = a;
    i[n++] = a + 1;
    i[n++] = b;
    i[n++] = b;
    i[n++] = a + 1;
    i[n++] = b + 1;
    this.n = n;
  }

  send() {
    if (this.n) this.buffer.update(this.n * 2);
  }
}

// ------------------------------------------------------------------ pellets

/**
 * numbers per corner: x, y, radius, phase + 8 × which corner, colour. (Four corners each instead of
 * one instance per pellet: weak graphics cards, and WebGL without one, start anew for every instance.)
 */
const DOT = 5;

const dotProgram = () =>
  GlProgram.from({
    name: 'snake-pellets',
    preferredFragmentPrecision: 'highp',
    vertex: `${PLACE}
      in vec2 aPosition;
      in vec2 aDot;
      in vec4 aColor;
      out vec2 vUv;
      out float vR;
      out vec3 vColor;
      uniform float uPx;
      uniform float uPulse;
      void main() {
        float corner = floor(aDot.y / 8.0);
        vec2 side = vec2(mod(corner, 2.0), floor(corner / 2.0)) * 2.0 - 1.0;
        vR = aDot.x * (1.0 + 0.15 * sin(uPulse + aDot.y - corner * 8.0));
        vUv = side * (vR * 2.2 + 1.0 / uPx);
        vColor = aColor.rgb;
        gl_Position = place(aPosition + vUv);
      }`,
    // a bright core and a glow of 2.2 times its size
    fragment: `
      in vec2 vUv;
      in float vR;
      in vec3 vColor;
      out vec4 finalColor;
      uniform float uPx;
      void main() {
        float d = length(vUv);
        float core = clamp((vR - d) * uPx + 0.5, 0.0, 1.0);
        float glow = 0.25 * clamp((vR * 2.2 - d) * uPx + 0.5, 0.0, 1.0);
        finalColor = vec4(vColor, 1.0) * (core + glow * (1.0 - core));
      }`,
  });

export class Pellets {
  readonly mesh: Mesh<Geometry, Shader>;
  private data = new Data();
  private index = new Index();
  private geometry: Geometry;
  private n = 0;
  /** so many indices the graphics card has: they are always the same */
  private sent = 0;

  constructor(l: Lens) {
    const { buffer } = this.data;
    const per = { buffer, stride: DOT * 4 };
    this.geometry = new Geometry({
      attributes: {
        aPosition: { ...per, format: 'float32x2', offset: 0 },
        aDot: { ...per, format: 'float32x2', offset: 8 },
        aColor: { ...per, format: 'unorm8x4', offset: 16 },
      },
      indexBuffer: this.index.buffer,
    });
    const shader = new Shader({ glProgram: dotProgram(), resources: { lens: l } });
    this.mesh = new Mesh({ geometry: this.geometry, shader });
  }

  /** From here on: all pellets anew (add …, end). */
  begin() {
    this.n = 0;
    this.index.n = 0;
  }

  add(x: number, y: number, r: number, phase: number, color: string) {
    const { n } = this;
    if (n + 4 > MAX_CORNERS) return;
    this.data.room((n + 4) * DOT);
    this.index.room(6);
    const { f, u } = this.data;
    const c = pack(color);
    for (let k = 0, at = n * DOT; k < 4; k++, at += DOT) {
      f[at] = x;
      f[at + 1] = y;
      f[at + 2] = r;
      f[at + 3] = phase + k * 8;
      u[at + 4] = c;
    }
    this.index.quad(n, n + 2);
    this.n = n + 4;
  }

  end() {
    this.geometry.indexCount = this.index.n;
    this.mesh.visible = this.n > 0;
    this.data.send(this.n * DOT);
    if (this.index.n <= this.sent) return;
    this.index.send();
    this.sent = this.index.n;
  }

  destroy() {
    this.geometry.destroy(true);
  }
}

// ------------------------------------------------------------------ everything that moves

/** numbers per corner: x, y, from the middle line (across, past the end), radius, band, colour */
const CORNER = 7;
/** no bands / a square that may leave the pit (radius) */
const PLAIN = -1;
/** the light bands of a body: one every … radii along it, … radii big */
const BAND_EVERY = 1.8;
const BAND_R = 0.72;
const shapeProgram = () =>
  GlProgram.from({
    name: 'snake-shapes',
    preferredFragmentPrecision: 'highp',
    vertex: `${PLACE}
      in vec2 aPosition;
      in vec2 aOff;
      in vec2 aShape;
      in vec4 aColor;
      out vec2 vPos;
      out vec2 vOff;
      out vec2 vShape;
      out vec4 vColor;
      void main() {
        vPos = aPosition;
        vOff = aOff;
        vShape = aShape;
        vColor = aColor;
        gl_Position = place(aPosition);
      }`,
    fragment: `
      in vec2 vPos;
      in vec2 vOff;
      in vec2 vShape;
      in vec4 vColor;
      out vec4 finalColor;
      uniform float uPx;
      uniform vec4 uPit;
      float inside(float gap) {
        return clamp(gap * uPx + 0.5, 0.0, 1.0);
      }
      void main() {
        float r = vShape.x;
        vec3 color = vColor.rgb;
        float a = vColor.a;
        if (r > 0.0) {
          vec2 gap = uPit.xy - abs(vPos);
          a *= inside(r - length(vOff));
          a *= inside(uPit.z > 0.5 ? uPit.x - length(vPos) : min(gap.x, gap.y));
          if (vShape.y > -0.5) {
            float along = (fract(vShape.y + 0.5) - 0.5) * r * ${BAND_EVERY.toFixed(2)};
            float band = inside(r * ${BAND_R.toFixed(2)} - length(vec2(vOff.x, along)));
            color = mix(color * 0.75, color * 0.95 + 0.05, band);
          }
        }
        finalColor = vec4(color, 1.0) * a;
      }`,
  });

export class Shapes {
  readonly mesh: Mesh<Geometry, Shader>;
  private data = new Data();
  private index = new Index();
  private geometry: Geometry;
  /** corners of this frame */
  private n = 0;
  /** one canvas pixel (world units): the soft edge needs that much more room */
  private soft = 1;

  constructor(l: Lens) {
    const { buffer } = this.data;
    const per = { buffer, stride: CORNER * 4 };
    this.geometry = new Geometry({
      attributes: {
        aPosition: { ...per, format: 'float32x2', offset: 0 },
        aOff: { ...per, format: 'float32x2', offset: 8 },
        aShape: { ...per, format: 'float32x2', offset: 16 },
        aColor: { ...per, format: 'unorm8x4', offset: 24 },
      },
      indexBuffer: this.index.buffer,
    });
    const shader = new Shader({ glProgram: shapeProgram(), resources: { lens: l } });
    this.mesh = new Mesh({ geometry: this.geometry, shader });
  }

  /** Starts a frame; `px`: canvas pixels per world unit. */
  begin(px: number) {
    this.n = this.index.n = 0;
    this.soft = 1 / px;
  }

  /** Room for this many more corners and indices; false: that is more than can be drawn. */
  private room(corners: number, indices: number): boolean {
    if (this.n + corners > MAX_CORNERS) return false;
    this.data.room((this.n + corners) * CORNER);
    this.index.room(indices);
    return true;
  }

  private corner(x: number, y: number, u: number, v: number, r: number, band: number, c: number) {
    const at = this.n++ * CORNER;
    const { f } = this.data;
    f[at] = x;
    f[at + 1] = y;
    f[at + 2] = u;
    f[at + 3] = v;
    f[at + 4] = r;
    f[at + 5] = band;
    this.data.u[at + 6] = c;
  }

  disc(x: number, y: number, r: number, color: string, alpha = 1) {
    this.box(x, y, r + this.soft, r, pack(color, alpha));
  }

  /** A square of `size`; nothing keeps it inside the pit. */
  square(x: number, y: number, size: number, color: string, alpha = 1) {
    this.box(x, y, size / 2, PLAIN, pack(color, alpha));
  }

  private box(x: number, y: number, h: number, r: number, c: number) {
    if (!this.room(4, 6)) return;
    const a = this.n;
    this.corner(x - h, y - h, -h, -h, r, PLAIN, c);
    this.corner(x + h, y - h, h, -h, r, PLAIN, c);
    this.corner(x - h, y + h, -h, h, r, PLAIN, c);
    this.corner(x + h, y + h, h, h, r, PLAIN, c);
    this.index.quad(a, a + 2);
  }

  /** A line of radius `r` with round ends; `bands`: a snake's skin instead of the plain colour. */
  line(l: Line, r: number, color: string, alpha = 1, bands = false) {
    const { p } = l;
    const c = pack(color, alpha);
    const w = r + this.soft;
    for (let k = 0; k < l.starts.length; k++) {
      const from = l.starts[k],
        n = l.until(k) - from;
      // (a point alone has no direction: the head that just came through the wall)
      if (n < 2) continue;
      if (!this.room((n + 2) * 2, (n + 1) * 6)) return;
      const first = this.n;
      for (let j = -1; j <= n; j++) {
        const at = (from + Math.max(0, Math.min(n - 1, j))) * 5;
        // the round ends: half a circle further, in front of the first point and behind the last
        const past = j < 0 ? -w : j === n ? w : 0;
        const nx = p[at + 2],
          ny = p[at + 3];
        const x = p[at] + ny * past,
          y = p[at + 1] - nx * past;
        // (+ 1: in front of the head, too, it is more than "no bands")
        const band = bands ? (p[at + 4] + past) / (r * BAND_EVERY) + 1 : PLAIN;
        this.corner(x + nx * w, y + ny * w, w, past, r, band, c);
        this.corner(x - nx * w, y - ny * w, -w, past, r, band, c);
      }
      // from the tail to the head: where a snake crosses itself the front lies on top
      for (let j = n; j >= 0; j--) this.index.quad(first + j * 2, first + j * 2 + 2);
    }
  }

  /** The frame is complete. */
  end() {
    this.geometry.indexCount = this.index.n;
    this.mesh.visible = this.n > 0;
    this.data.send(this.n * CORNER);
    this.index.send();
  }

  destroy() {
    this.geometry.destroy(true);
  }
}
