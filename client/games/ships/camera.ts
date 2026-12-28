/** The sums of the camera of Schiffe versenken: where it has to be, and what lies under a finger. */

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export interface Shot3 {
  pos: P3;
  to: P3;
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** parts of the picture (0 … 1) that stay free on each side */
export interface Inset {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const sub = (a: P3, b: P3): P3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P3, b: P3): P3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (a: P3): P3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** What the camera sees where: `fov` is the vertical angle (degrees), `aspect` width / height. */
export class Lens {
  fov: number;
  aspect: number;

  constructor(fov: number, aspect: number) {
    this.fov = fov;
    this.aspect = aspect;
  }

  private axes(c: Shot3) {
    const f = norm(sub(c.to, c.pos));
    const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
    return { f, r, u: cross(r, f), k: Math.tan((this.fov * Math.PI) / 360) };
  }

  /** A point in the picture: 0 … 1 from the left and from the top; null: behind the camera. */
  project(c: Shot3, p: P3): [number, number] | null {
    const { f, r, u, k } = this.axes(c);
    const d = sub(p, c.pos);
    const far = dot(d, f);
    if (far <= 0.01) return null;
    return [0.5 + dot(d, r) / (far * k * this.aspect * 2), 0.5 - dot(d, u) / (far * k * 2)];
  }

  /** The point of the plane at height `y` under a point of the picture. */
  ground(c: Shot3, px: number, py: number, y = 0): P3 | null {
    const { f, r, u, k } = this.axes(c);
    const [a, b] = [(px * 2 - 1) * k * this.aspect, (1 - py * 2) * k];
    const dir = {
      x: f.x + r.x * a + u.x * b,
      y: f.y + r.y * a + u.y * b,
      z: f.z + r.z * a + u.z * b,
    };
    if (dir.y > -1e-4) return null;
    const t = (y - c.pos.y) / dir.y;
    return { x: c.pos.x + dir.x * t, y, z: c.pos.z + dir.z * t };
  }

  /** The camera, looking down by `pitch` degrees to −z, that shows `rect` as big as it can. */
  fit(rect: Rect, pitch: number, inset: Inset): Shot3 {
    const a = (pitch * Math.PI) / 180;
    const to = { x: (rect.x0 + rect.x1) / 2, y: 0, z: (rect.z0 + rect.z1) / 2 };
    let dist = Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0) * 1.5;
    const shot = (): Shot3 => ({
      pos: { x: to.x, y: Math.sin(a) * dist, z: to.z + Math.cos(a) * dist },
      to: { ...to },
    });
    const [w, h] = [1 - inset.left - inset.right, 1 - inset.top - inset.bottom];
    for (let i = 0; i < 14; i++) {
      const c = shot();
      const pts = [rect.x0, rect.x1].flatMap((x) =>
        [rect.z0, rect.z1].map((z) => this.project(c, { x, y: 0, z }) ?? [0.5, 0.5]),
      );
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      // the middle of what it shows to the middle of the room there is
      const now = this.ground(c, (l + r) / 2, (t + b) / 2);
      const want = this.ground(c, inset.left + w / 2, inset.top + h / 2);
      if (now && want) {
        to.x += now.x - want.x;
        to.z += now.z - want.z;
      }
      dist *= Math.max((r - l) / w, (b - t) / h);
    }
    return shot();
  }
}
