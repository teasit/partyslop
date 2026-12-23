/**
 * How the items on the head line up with a selfie. Items are drawn for the pixel face, whose eyes
 * and mouth never move; on a selfie they are wherever the photo was cut out. A FaceFit
 * (shared/items.ts, set in client/js/player/align.ts) says where, and `itemFit` moves, scales and
 * tilts an item's picture to match.
 *
 * All points are art pixels of the head's 40×40 grid. Pure math, no DOM: the pixels are moved in
 * client/js/avatar/fit.ts.
 */
import type { FaceFit, FitPoint } from '../items.ts';

/** x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

/** The eyes and the mouth the items are drawn for (`lenses`: the middles of a pair of glasses). */
const LENSES: [FitPoint, FitPoint] = [
  [12, 18.5],
  [28, 18.5],
];
const MOUTH: FitPoint = [20, 28];
/** the same in the side view, which has one eye */
const SIDE_EYE: FitPoint = [31, 18.5];
const SIDE_MOUTH: FitPoint = [32, 28];
/** from the side the head is 36 wide: the 40 wide photo is cut off by this much on the left */
const SIDE_CUT = 2;
const HEAD = 40;

/** The middle between two points. */
const middle = (a: FitPoint, b: FitPoint): FitPoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Turns and scales around `from`, which ends up at `to`. */
function around(from: FitPoint, to: FitPoint, scale: number, angle: number): Matrix {
  const c = Math.cos(angle) * scale;
  const s = Math.sin(angle) * scale;
  return [c, s, -s, c, to[0] - c * from[0] + s * from[1], to[1] - s * from[0] - c * from[1]];
}

/** What an item is lined up with. */
export type FitTo = 'eyes' | 'mouth' | 'hair' | 'hat';

/**
 * Where an item's picture goes on a selfie, or null when it stays where it is. `edges`: the left
 * and right edge of the cut-out head at the height of the eyes (hair and hats, front view).
 */
export function itemFit(
  fit: FaceFit,
  to: FitTo,
  view: 'front' | 'side',
  edges: [number, number] = [0, HEAD],
): Matrix | null {
  const [left, right] = fit.eyes;
  if (view === 'side') {
    // one eye tells neither the size nor the tilt: the item only moves
    if (to === 'hair' || to === 'hat') return null;
    const [from, at] = to === 'mouth' ? [SIDE_MOUTH, fit.mouth] : [SIDE_EYE, left];
    return around(from, [at[0] - SIDE_CUT, at[1]], 1, 0);
  }
  if (!right) return null;
  const dx = right[0] - left[0];
  const dy = right[1] - left[1];
  const tilt = Math.atan2(dy, dx);
  // an almost straight head stays straight: a tilt of a pixel only frays the picture
  const angle = Math.abs(tilt) < 0.035 ? 0 : tilt;
  const eyes = middle(left, right);
  if (to === 'eyes' || to === 'mouth') {
    // real eyes are closer together than the lenses of the big pixel glasses: go only part of the
    // way, or they get tiny
    const raw = 0.4 + 0.6 * (Math.hypot(dx, dy) / (LENSES[1][0] - LENSES[0][0]));
    const scale = Math.abs(raw - 1) < 0.05 ? 1 : clamp(raw, 0.6, 1.4);
    return to === 'mouth'
      ? around(MOUTH, fit.mouth, scale, angle)
      : around(middle(...LENSES), eyes, scale, angle);
  }
  // hung on the crown of the head, so that no bald spot shows above a wig; as wide as the head
  const scale = clamp(((edges[1] - edges[0]) / HEAD) * 1.06, 0.85, 1.12);
  // eyes high up on the picture: the fringe makes a little room
  const lift = to === 'hair' ? clamp(eyes[1] - LENSES[0][1], -2, 0) : 0;
  const crown: FitPoint = [(edges[0] + edges[1]) / 2 + Math.sin(angle) * 18, lift];
  return around([HEAD / 2, 0], crown, scale, angle);
}
