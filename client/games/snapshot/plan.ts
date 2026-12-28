/**
 * The maze from above as a picture: `groundCanvas` is the ground of the 3D garden (gravel, the
 * shadows of the hedges), `planCanvas` the whole maze for the intro on the TV.
 */
import { rng } from '/shared/rng.js';
import type { Maze } from '/shared/games/snapshot.js';

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Pixels per metre of the ground. */
const Q = 8;
const GRAVEL = [0xd9c495, 0xd2bb8a, 0xe0cda2, 0xc9b283];

let last: { maze: Maze; canvas: HTMLCanvasElement } | null = null;

/** The gravel of the passages; the views and the photos of a round share the picture. */
export function groundCanvas(m: Maze): HTMLCanvasElement {
  if (last?.maze.seed === m.seed && last.maze.size === m.size) return last.canvas;
  const [c, g] = canvas(m.w * Q, m.h * Q);
  const r = rng(m.seed ^ 0x51f3);
  g.fillStyle = css(GRAVEL[0]);
  g.fillRect(0, 0, c.width, c.height);
  // pebbles, a few pixels each
  for (let i = 0; i < m.w * m.h * 7; i++) {
    g.fillStyle = css(GRAVEL[Math.floor(r() * GRAVEL.length)]);
    g.fillRect(
      Math.floor(r() * c.width),
      Math.floor(r() * c.height),
      1 + Math.floor(r() * 3),
      1 + Math.floor(r() * 2),
    );
  }
  // grass along the hedges, and their shadow to the south-east
  for (const [pad, dx, dy, fill] of [
    [0.32, 0, 0, '#7da04e'],
    [0.2, 0, 0, '#5f8a3e'],
    [0, 0.55, 0.45, 'rgba(40, 34, 60, 0.3)'],
  ] as const) {
    g.fillStyle = fill;
    // (one path: shadows that overlap don't get darker)
    g.beginPath();
    for (const b of m.hedges)
      g.rect(
        (b.x0 - pad + dx) * Q,
        (b.y0 - pad + dy) * Q,
        (b.x1 - b.x0 + 2 * pad) * Q,
        (b.y1 - b.y0 + 2 * pad) * Q,
      );
    g.fill();
  }
  // a ring of darker stones around the fountain
  const { x, y, r: fr } = m.fountain;
  g.strokeStyle = '#a89878';
  g.lineWidth = Q * 0.5;
  g.beginPath();
  g.arc(x * Q, y * Q, (fr + 0.5) * Q, 0, Math.PI * 2);
  g.stroke();
  last = { maze: m, canvas: c };
  return c;
}

/** The whole maze from above (12 px per metre). */
export function planCanvas(m: Maze): HTMLCanvasElement {
  const P = 12;
  const [c, g] = canvas(m.w * P, m.h * P);
  g.imageSmoothingEnabled = false;
  g.drawImage(groundCanvas(m), 0, 0, c.width, c.height);
  const dot = (x: number, y: number, r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x * P, y * P, r * P, 0, Math.PI * 2);
    g.fill();
  };
  dot(m.fountain.x, m.fountain.y, 1.3, '#b9b2a6');
  dot(m.fountain.x, m.fountain.y, 1.02, '#3a9bd8');
  dot(m.fountain.x, m.fountain.y, 0.45, '#d8f2ff');
  const looks = {
    bench: '#8a5a32',
    gnome: '#ff4057',
    topiary: '#3f9a40',
    scarecrow: '#c08a40',
    sunflowers: '#ffd23f',
  };
  m.props.forEach((p, i) => {
    dot(p.x, p.y, 0.55, 'rgba(40, 34, 60, 0.35)');
    const { x0, y0, x1, y1 } = m.blocks[i];
    g.fillStyle = looks[p.kind];
    g.fillRect(x0 * P, y0 * P, (x1 - x0) * P, (y1 - y0) * P);
  });
  for (const [dy, fill] of [
    [0, '#1f5a2a'],
    [-0.3, '#3b8f3f'],
  ] as const) {
    g.fillStyle = fill;
    for (const b of m.hedges)
      g.fillRect(b.x0 * P, (b.y0 + dy) * P, (b.x1 - b.x0) * P, (b.y1 - b.y0) * P);
  }
  const r = rng(m.seed);
  for (const b of m.hedges)
    for (let i = 0; i < (b.x1 - b.x0) * (b.y1 - b.y0) * 3; i++) {
      g.fillStyle = r() < 0.5 ? '#57ad50' : '#2f7a36';
      g.fillRect(
        Math.floor((b.x0 + r() * (b.x1 - b.x0 - 0.2)) * P),
        Math.floor((b.y0 - 0.3 + r() * (b.y1 - b.y0 - 0.2)) * P),
        2,
        2,
      );
    }
  return c;
}
