/**
 * The alley of the Bowling stage as PixiJS meshes: lanes, walls, neon edges and marks, the shadows
 * under the pins, the aiming line. Their points are places in the alley (m), made once; the graphics
 * card looks at them through the camera (`uCam`). So a ride down the lane sends three numbers per
 * frame – as `Graphics` the whole alley had to be cut into triangles again for each picture.
 *
 * Every corner lands on a whole pixel, like those of the sprites (Pixi's `roundPixels`).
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
import { GUTTER, HEAD_PIN, LANE_HALF, PIN_R, PIT } from '/shared/games/bowling.js';
import { NEON, W } from './effects.js';

/** the horizon (y on the stage) and the focal length (px) */
export const HORIZON = 70;
export const F = 270;
/** nothing is closer to the camera than this (m) */
export const NEAR = 0.4;
/** neighbour lanes (dim, for depth) */
export const LANE_PITCH = 1.75;
const WALL = LANE_HALF + GUTTER;
/** the lane ends here, in front of the masking unit */
const END = PIT + 0.6;
/** the lane starts here: behind the camera of the aiming bowler */
const START = -5;

const glsl = (n: number) => n.toFixed(5);

/** How a place in the alley gets on the stage – the same as `BowlingStage.proj`. */
const LOOK = `
  uniform mat3 uProjectionMatrix;
  uniform vec2 uResolution;
  uniform vec3 uCam;

  vec2 look(vec3 p) {
    float k = ${glsl(F)} / max(0.35, p.y - uCam.y);
    return vec2(${glsl(W / 2)} + (p.x - uCam.x) * k, ${glsl(HORIZON)} + (uCam.z - p.z) * k);
  }
  vec4 onPixel(vec2 p) {
    vec2 c = (uProjectionMatrix * vec3(p, 1.0)).xy;
    return vec4(floor((c * 0.5 + 0.5) * uResolution + 0.5) / uResolution * 2.0 - 1.0, 0.0, 1.0);
  }
  const vec4 NOWHERE = vec4(2.0, 2.0, 2.0, 1.0);
`;

const FRAGMENT = `
  in vec4 vColor;
  out vec4 finalColor;
  void main() {
    finalColor = vec4(vColor.rgb * vColor.a, vColor.a);
  }
`;

const SHAPES = `
  in vec4 aAt; // x, y, z; w: how far it moves along with the aim (0 at the ball … 1 at the pins)
  in vec3 aTo; // a line: its other end
  in vec4 aPx; // moved by so many pixels: x, y, z across the line; w: gone when the camera is past it
  in vec4 aColor;
  out vec4 vColor;
  uniform vec2 uAim; // x at the ball, and how much further right at the pins
  ${LOOK}

  vec2 place(vec3 p, float along) {
    return look(vec3(p.x + uAim.x + uAim.y * along, max(p.y, uCam.y + ${glsl(NEAR)}), p.z));
  }
  void main() {
    vColor = aColor;
    vec2 p = place(aAt.xyz, aAt.w);
    if (aPx.z != 0.0) {
      vec2 d = place(aTo, aTo.y / ${glsl(HEAD_PIN)}) - p;
      p += normalize(vec2(-d.y, d.x)) * aPx.z;
    }
    gl_Position = uCam.y + ${glsl(NEAR)} >= aPx.w ? NOWHERE : onPixel(p + aPx.xy);
  }
`;

/** a pin's shadow: a bit wider than the pin, light from above, a bit to the right */
const SHADOW_R = PIN_R * 1.5;

const SHADOWS = `
  in vec2 aUnit;
  in vec2 aPin;
  out vec4 vColor;
  ${LOOK}

  void main() {
    vColor = vec4(${[0x07, 0x02, 0x1a].map((c) => glsl(c / 255)).join(', ')}, 0.45);
    vec2 p = vec2(aPin.x + 0.02, aPin.y);
    // an ellipse on the floor, never flatter than a pixel
    float front = look(vec3(p.x, p.y - ${glsl(SHADOW_R * 0.6)}, 0.0)).y;
    float back = look(vec3(p.x, p.y + ${glsl(SHADOW_R * 0.6 + 0.04)}, 0.0)).y;
    float x = look(vec3(p.x + ${glsl(SHADOW_R)} * aUnit.x, p.y, 0.0)).x;
    float y = (front + back) * 0.5 + max(0.6, (front - back) * 0.5) * aUnit.y;
    gl_Position = p.y - uCam.y < ${glsl(NEAR)} ? NOWHERE : onPixel(vec2(x, y));
  }
`;

type P3 = [x: number, y: number, z: number];
/** never gone */
const ALWAYS = 1e3;
const USAGE = BufferUsage.VERTEX | BufferUsage.COPY_DST;
const floats = (data: number[]) => new Buffer({ data: new Float32Array(data), usage: USAGE });

/** Collects the triangles of a mesh. */
class Shapes {
  private at: number[] = [];
  private to: number[] = [];
  private px: number[] = [];
  private color: number[] = [];
  private index: number[] = [];
  /** of what comes next: alpha, and how far a point moves along with the aim */
  alpha = 1;
  along: (y: number) => number = () => 0;

  private corner(p: P3, color: number, px = 0, py = 0, side = 0, to: P3 = p, gone = ALWAYS) {
    this.at.push(...p, this.along(p[1]));
    this.to.push(...to);
    this.px.push(px, py, side, gone);
    this.color.push(color >> 16, (color >> 8) & 255, color & 255, Math.round(this.alpha * 255));
    return this.px.length / 4 - 1;
  }

  private face(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  /** Four corners, one after the other. */
  quad(a: P3, b: P3, c: P3, d: P3, color: number) {
    this.face(
      this.corner(a, color),
      this.corner(b, color),
      this.corner(c, color),
      this.corner(d, color),
    );
  }

  tri(ps: [P3, P3, P3], color: number, gone: number) {
    for (const p of ps) this.index.push(this.corner(p, color, 0, 0, 0, p, gone));
  }

  /** A line of `w` pixels. */
  line(a: P3, b: P3, w: number, color: number, gone = ALWAYS) {
    const h = w / 2;
    // seen from its other end left is right
    this.face(
      this.corner(a, color, 0, 0, h, b, gone),
      this.corner(b, color, 0, 0, -h, a, gone),
      this.corner(b, color, 0, 0, h, a, gone),
      this.corner(a, color, 0, 0, -h, b, gone),
    );
  }

  /** `w` × `h` pixels, their corner `x`, `y` pixels from a place. */
  mark(p: P3, x: number, y: number, w: number, h: number, color: number, gone = ALWAYS) {
    this.face(
      this.corner(p, color, x, y, 0, p, gone),
      this.corner(p, color, x + w, y, 0, p, gone),
      this.corner(p, color, x + w, y + h, 0, p, gone),
      this.corner(p, color, x, y + h, 0, p, gone),
    );
  }

  /** A strip of `h` pixels below the edge from a to b. */
  rim(a: P3, b: P3, h: number, color: number) {
    this.face(
      this.corner(a, color),
      this.corner(b, color),
      this.corner(b, color, 0, h),
      this.corner(a, color, 0, h),
    );
  }

  geometry(): Geometry {
    return new Geometry({
      attributes: {
        aAt: { buffer: floats(this.at), format: 'float32x4' },
        aTo: { buffer: floats(this.to), format: 'float32x3' },
        aPx: { buffer: floats(this.px), format: 'float32x4' },
        aColor: {
          buffer: new Buffer({ data: new Uint8Array(this.color), usage: USAGE }),
          format: 'unorm8x4',
        },
      },
      indexBuffer: new Uint16Array(this.index),
    });
  }
}

/** Everything that never moves, back to front. */
function alley(): Geometry {
  const s = new Shapes();
  // neon tubes at the ceiling running towards the pins
  for (const x of [-2.6, 2.6]) s.line([x, START, 2.6], [x, PIT + 1, 2.6], 2, NEON.purple);
  // back wall (masking unit) behind the pins
  const wall = (x0: number, x1: number, z0: number, z1: number, color: number) =>
    s.quad([x0, END, z0], [x1, END, z0], [x1, END, z1], [x0, END, z1], color);
  wall(-6, 6, 1.6, -0.1, 0x1d0d3d);
  s.rim([-6, END, 1.6], [6, END, 1.6], 2, NEON.pink);
  for (let k = -2; k <= 2; k++) {
    const x = k * LANE_PITCH;
    wall(x - 0.5, x + 0.5, 1.2, 0.7, k === 0 ? NEON.purple : 0x2a1550);
  }
  // the lanes (neighbours dim) in 1 m slices; the approach before the foul line
  for (let k = -2; k <= 2; k++) {
    const ox = k * LANE_PITCH;
    const dim = k !== 0;
    const floor = (x0: number, x1: number, y0: number, y1: number, z: number, color: number) =>
      s.quad([ox + x0, y0, z], [ox + x1, y0, z], [ox + x1, y1, z], [ox + x0, y1, z], color);
    for (let y = START; y < END; y++) {
      const y1 = Math.min(END, y + 1);
      const approach = y1 <= 0;
      const deck = y >= HEAD_PIN - 0.6;
      const wood = approach
        ? dim
          ? 0x170a2b
          : 0x231040
        : deck
          ? dim
            ? 0x2d1750
            : 0x5a3590
          : dim
            ? 0x24113f
            : y % 2
              ? 0x41206c
              : 0x3c1d64;
      floor(-LANE_HALF, LANE_HALF, y, y1, 0, wood);
      const gutter = approach ? wood : 0x12082a;
      floor(-WALL, -LANE_HALF, y, y1, approach ? 0 : -0.04, gutter);
      floor(LANE_HALF, WALL, y, y1, approach ? 0 : -0.04, gutter);
    }
    // neon edges of the lane (from the foul line on)
    for (const [x, z, color] of [
      [LANE_HALF, 0, dim ? 0x4b2a80 : NEON.cyan],
      [WALL, 0.05, dim ? 0x3a1f66 : NEON.pink],
    ])
      for (const ex of [ox - x, ox + x]) s.line([ex, 0, z], [ex, END, z], 1, color);
  }
  // foul line (darker than the aiming line), approach dots, arrows
  s.line([-WALL, 0.02, 0], [WALL, 0.02, 0], 1, 0x8a1f3c, 0.05);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.13;
    for (const y of [-1.2, -0.6, 2.1]) s.mark([x, y, 0], -1, 0, 2, 1, NEON.yellow, y - 0.1);
    const y = 4.6 + Math.abs(i) * 0.3;
    s.tri(
      [
        [x, y + 0.25, 0],
        [x - 0.04, y, 0],
        [x + 0.04, y, 0],
      ],
      NEON.yellow,
      y - 0.1,
    );
  }
  return s.geometry();
}

/** The aiming line from the ball to the pins: dotted while aiming, solid while swinging. */
function aimLine(live: boolean): Geometry {
  const s = new Shapes();
  const steps = 24;
  s.along = (y) => y / HEAD_PIN;
  s.alpha = live ? 0.95 : 0.55;
  for (let i = 0; i < steps; i += live ? 1 : 2)
    s.line(
      [0, (i / steps) * HEAD_PIN, 0.01],
      [0, ((i + 1) / steps) * HEAD_PIN, 0.01],
      live ? 2 : 1,
      NEON.red,
    );
  // the target at the pins
  s.along = () => 1;
  s.alpha = live ? 1 : 0.6;
  s.mark([0, HEAD_PIN - 0.3, 0.01], -2, -1, 5, 3, NEON.red);
  return s.geometry();
}

/** corners of a shadow */
const ROUND = 20;

type AlleyMesh = Mesh<Geometry, Shader>;

export class Alley {
  /** lanes, walls and marks */
  readonly lanes: AlleyMesh;
  /** under the pins (`setShadow`) */
  readonly shadows: AlleyMesh;
  /** the aiming line: dotted, and solid while swinging (`setAim`) */
  readonly dots: AlleyMesh;
  readonly line: AlleyMesh;
  private camera = new UniformGroup({
    uCam: { value: new Float32Array(3), type: 'vec3<f32>' },
  });
  private aim = new UniformGroup({
    uAim: { value: new Float32Array(2), type: 'vec2<f32>' },
  });
  private pins: Float32Array;
  private pinBuffer: Buffer;
  private parts: { geometry: Geometry; shader: Shader }[] = [];

  /** `pins`: how many shadows. */
  constructor(pins: number) {
    const { camera, aim } = this;
    const still = new UniformGroup({ uAim: { value: new Float32Array(2), type: 'vec2<f32>' } });
    const mesh = (vertex: string, geometry: Geometry, groups: Record<string, UniformGroup>) => {
      const glProgram = GlProgram.from({ name: 'bowling-alley', vertex, fragment: FRAGMENT });
      const shader = new Shader({ glProgram, resources: { camera, ...groups } });
      this.parts.push({ geometry, shader });
      return new Mesh({ geometry, shader });
    };
    this.lanes = mesh(SHAPES, alley(), { aim: still });
    this.dots = mesh(SHAPES, aimLine(false), { aim });
    this.line = mesh(SHAPES, aimLine(true), { aim });

    this.pins = new Float32Array(pins * 2);
    this.pinBuffer = new Buffer({ data: this.pins, usage: USAGE });
    const unit = [0, 0];
    const index: number[] = [];
    for (let i = 0; i < ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2;
      unit.push(Math.cos(a), Math.sin(a));
      index.push(0, i + 1, ((i + 1) % ROUND) + 1);
    }
    this.shadows = mesh(
      SHADOWS,
      new Geometry({
        attributes: {
          aUnit: { buffer: floats(unit), format: 'float32x2' },
          aPin: { buffer: this.pinBuffer, format: 'float32x2', instance: true },
        },
        indexBuffer: new Uint16Array(index),
        instanceCount: pins,
      }),
      {},
    );
    for (let i = 0; i < pins; i++) this.setShadow(i, null);
  }

  look(cam: { x: number; y: number; h: number }) {
    const c = this.camera.uniforms.uCam;
    c[0] = cam.x;
    c[1] = cam.y;
    c[2] = cam.h;
  }

  /** The shadow of pin `i`: where it stands on the floor (null: none). */
  setShadow(i: number, at: { x: number; y: number } | null) {
    const p = this.pins;
    // none: far behind the camera
    const x = Math.fround(at ? at.x : 0);
    const y = at ? Math.fround(at.y) : -1000;
    if (p[i * 2] === x && p[i * 2 + 1] === y) return;
    p[i * 2] = x;
    p[i * 2 + 1] = y;
    this.pinBuffer.update();
  }

  /** The aiming line from x0 at the ball to x1 at the pins (null: none), `live` while swinging. */
  setAim(at: { x0: number; x1: number } | null, live: boolean) {
    this.dots.visible = !!at && !live;
    this.line.visible = !!at && live;
    if (!at) return;
    const a = this.aim.uniforms.uAim;
    a[0] = at.x0;
    a[1] = at.x1 - at.x0;
  }

  /** The meshes go with the stage; their geometry and shaders are ours. */
  destroy() {
    for (const { geometry, shader } of this.parts) {
      geometry.destroy(true);
      shader.destroy();
    }
  }
}
