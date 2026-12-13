/**
 * The avatar rig at low detail: a 16 × 20 pixel figure for games where players are tiny (Blast).
 * The head is the big part (the face or the back of the head in the player's colour, 14 px); the
 * body, arms and legs come from the same rig bodies as the big avatar (bodyAt), squeezed into the
 * few pixels below the head, so walking, dropping and the views look like the big one.
 */
import { MID, project, REST, SIDES, type Body } from '/shared/avatar/rig.js';
import type { View } from '/shared/items.js';
import { shade } from './core.js';

export const TINY_W = 16;
export const TINY_H = 20;

const INK = '#111';
const SKIN = '#f2c9a0';

/** body grid → tiny grid: x squeezed 4:1 around the middle, y piecewise (torso, legs) */
function tinyPoint(view: View, p: [number, number, number]): [number, number] {
  const [sx, sy] = project(view, p).p;
  const x = TINY_W / 2 + (sx - MID) / 4;
  const y = sy < 72 ? 11 + ((sy - 40) * 6) / 32 : 17 + ((sy - 72) * 3) / 16;
  return [Math.round(x), Math.round(y)];
}

/**
 * Paints one tiny frame at (ox, oy). `face`: the player's face picture (front), `null` while it
 * loads. The side view faces right (mirror the sprite for left).
 */
export function paintTiny(
  g: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  body: Body,
  view: View,
  color: string,
  face: HTMLCanvasElement | null,
) {
  const r = (c: string, x: number, y: number, w = 1, h = 1) => {
    g.fillStyle = c;
    g.fillRect(ox + x, oy + y, w, h);
  };
  const bob = Math.round(body.head[1] - REST.head[1]);
  const arm = shade(color, -0.28);
  // the legs: from under the body to the foot (lifted feet are higher / further out)
  const order = [...SIDES].sort(
    (a, b) => project(view, body.legs[b].foot).d - project(view, body.legs[a].foot).d,
  );
  for (const s of order) {
    const [fx, fy] = tinyPoint(view, body.legs[s].foot);
    const top = 17;
    const y = Math.min(fy, 20);
    r(INK, fx - 1, Math.min(top, y - 3), 3, Math.max(3, y - Math.min(top, y - 3)));
  }
  // the body
  const side = view === 'side';
  const bw = side ? 6 : 10;
  const bx = (TINY_W - bw) / 2;
  r(INK, bx, 11 + bob, bw, 7);
  r(color, bx + 1, 12 + bob, bw - 2, 5);
  r('rgba(255,255,255,.3)', bx + 1, 12 + bob, bw - 2, 1);
  // the arms behind (far) and in front (near) of the body
  const arms = [...SIDES].sort(
    (a, b) => project(view, body.arms[b].hand).d - project(view, body.arms[a].hand).d,
  );
  for (const s of arms) {
    const [hx, hy] = tinyPoint(view, body.arms[s].hand);
    const [sx0, sy0] = tinyPoint(view, body.arms[s].shoulder);
    const x0 = Math.min(Math.max(hx, 0), TINY_W - 2);
    const top = Math.min(sy0, hy) + bob;
    const bottom = Math.max(sy0, hy) + bob;
    // the sleeve column from the shoulder to the hand, the hand at its end
    const ax = Math.round((x0 + Math.min(Math.max(sx0, 0), TINY_W - 2)) / 2);
    r(INK, ax - 1, top, 3, bottom - top + 2);
    r(arm, ax, top + 1, 1, Math.max(1, bottom - top - 1));
    r(INK, x0 - 1, hy + bob - 1, 3, 3);
    r(SKIN, x0, hy + bob, 1, 1);
  }
  // the head
  if (view === 'front' && face) {
    g.drawImage(face, 0, 0, face.width, face.height, ox + 1, oy + bob, 14, 14);
  } else {
    r(INK, 2, bob, 12, 13);
    r(color, 3, 1 + bob, 10, 11);
    r('rgba(0,0,0,.25)', 3, 8 + bob, 10, 4);
    if (side) {
      // a face from the side: a skin cheek with an eye at the front
      r(SKIN, 9, 3 + bob, 4, 7);
      r(INK, 13, 4 + bob, 1, 5);
      r(INK, 11, 5 + bob, 1, 1);
      if (face) {
        // the face picture's middle strip squeezed into the cheek (the selfie's colours)
        g.drawImage(
          face,
          face.width * 0.55,
          face.height * 0.2,
          face.width * 0.35,
          face.height * 0.6,
          ox + 9,
          oy + 3 + bob,
          4,
          7,
        );
      }
    }
  }
}
