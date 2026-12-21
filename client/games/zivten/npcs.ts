/** The people of the quarter as pixel art – on the phones (scene.ts) and small on the TV (host.tsx). */
import { shade } from '/js/common/pixel.js';
import type { NpcId } from '/shared/games/zivten.js';

type G = CanvasRenderingContext2D;
type R = (c: string, x: number, y: number, w: number, h: number) => void;
type Person = Exclude<NpcId, 'dove1' | 'dove2' | 'rat'>;

/** coat, hair, and what makes them special (drawn over the head) */
const WHO: Record<Person, [string, string, (r: R) => void]> = {
  banker: [
    '#2c3350',
    '#3a2a1c',
    (r) => {
      r('#f4f0ff', -2, -4, 4, 4);
      r('#ff4057', -0.5, -4, 1, 6);
      r('#5a3418', 6, 0, 6, 5);
      // it snowed on the nose
      r('#ffffff', -1, -8, 3, 1.5);
    },
  ],
  techno: [
    '#ff3fb0',
    '#6fff7a',
    (r) => {
      r('#6fff7a', -1.5, -19, 3, 4);
      r('#0d0820', -5, -11.5, 10, 3);
      r('#3ee0d0', -4, -11, 3, 1);
    },
  ],
  hippie: [
    '#6a8a3a',
    '#8a5a2a',
    (r) => {
      r('#8a5a2a', -6.5, -12, 2, 10);
      r('#8a5a2a', 4.5, -12, 2, 10);
      r('#8a5a2a', -3, -7, 6, 4);
      r('#ff4f9a', -5.5, -14, 11, 1.5);
    },
  ],
  messe: [
    '#8a8798',
    '#e8b48c',
    (r) => {
      r('#ffffff', -4, -2, 5, 4);
      r('#4a8cff', -4, -2, 5, 1.5);
      r('#b8263a', -3.5, -8, 7, 1);
    },
  ],
  tourist: [
    '#ffb04a',
    '#4a8cff',
    (r) => {
      r('#4a8cff', -6, -14, 14, 2);
      r('#0d0820', -3, -3, 6, 4);
      r('#8fc7dd', -1, -2, 2, 2);
    },
  ],
  amt: [
    '#1f3f8f',
    '#14265a',
    (r) => {
      r('#14265a', -7, -14, 14, 3);
      r('#ffd23f', -1, -16, 2, 2);
      r('#3a2a1c', -3.5, -7.5, 7, 2);
      r('#f4f0ff', 5, -2, 5, 6);
    },
  ],
  chantal: [
    '#d9a24a',
    '#ffe98a',
    (r) => {
      r('#ffe98a', -8, -17, 16, 5);
      r('#ffe98a', -8, -12, 3, 9);
      r('#ffe98a', 5, -12, 3, 9);
      r('#ff2a5a', -2, -7.5, 4, 1.5);
      for (const [x, y] of [
        [-4, -2],
        [0, 0],
        [3, -3],
        [-2, 1],
      ])
        r('#5a3418', x, y, 1.5, 1.5);
    },
  ],
  kalle: [
    '#f4f0ff',
    '#c9c9d2',
    (r) => {
      r('#3f7a4a', -3, -2, 6, 6);
      r('#c9c9d2', -3.5, -7.5, 7, 2);
    },
  ],
};

/** `u`: pixels per art pixel; (x, y): the middle of the body, like a player's character. */
export function drawNpc(
  g: G,
  id: NpcId,
  x: number,
  y: number,
  u: number,
  p: { left: boolean; moving: boolean },
  time: number,
) {
  // the pigeons are drawn by the scene (too small for the TV)
  if (id === 'dove1' || id === 'dove2') return;
  const r: R = (c, a, b, w, h) => {
    g.fillStyle = c;
    g.fillRect(x + (p.left ? -a - w : a) * u, y + b * u, w * u, h * u);
  };
  if (id === 'rat') {
    r('#0d0820', -5, 0, 10, 5);
    r('#7d7890', -4, 1, 8, 3);
    r('#ff9ab0', -9, 3, 5, 1);
    r('#ff4057', 3, 1, 1, 1);
    return;
  }
  const step = p.moving ? Math.sin(time / 110) : 0;
  const [coat, hair, extra] = WHO[id];
  g.fillStyle = 'rgba(0,0,0,.4)';
  g.beginPath();
  g.ellipse(x, y + 5 * u, 6 * u, 2.5 * u, 0, 0, 7);
  g.fill();
  r('#140c1c', -4, 2 + Math.max(0, step), 3, 4);
  r('#140c1c', 1, 2 + Math.max(0, -step), 3, 4);
  r('#140c1c', -6, -5, 12, 9);
  r(coat, -5, -4, 10, 7);
  r(shade(coat, 0.7), -5, 1, 10, 2);
  r('#140c1c', -6, -16, 12, 12);
  r('#e8b48c', -5, -13, 10, 8);
  r(hair, -5, -15, 10, 3);
  r('#140c1c', 0, -10.5, 1.5, 1.5);
  r('#140c1c', 3, -10.5, 1.5, 1.5);
  extra(r);
}
