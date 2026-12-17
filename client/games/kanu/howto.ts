/**
 * The how-to of the intro: the phone turns sideways, both hands hold it across like a paddle's
 * shaft, it tilts 45° to a side and is pulled back towards you a few times – then the other side.
 */
import { howto, sideways, strokes, type Script, type Step } from '/js/common/howto/index.js';

/** One side: tilt, three strokes, level again. */
const side = (tilt: number, say: string): Step[] => [
  { dur: 0.9, to: { tilt }, say },
  { dur: 3.6, moves: [strokes(3)], say: 'kanu.howto.pull' },
  { dur: 0.7, to: { tilt: 0 }, say: 'kanu.howto.level' },
];

/** `color`: the sleeves (the team's colour on the phone). */
export function paddleHowto(color?: string): Script {
  return howto(
    {},
    [
      sideways('common.howto.sideways', 'kanu.howto.hold'),
      side(45, 'kanu.howto.left'),
      side(-45, 'kanu.howto.right'),
    ],
    {
      loop: 4,
      paddle: true,
      sleeve: color ? parseInt(color.slice(1), 16) : undefined,
      // held up in front of the chest, screen to you
      start: { pitch: 6 },
    },
  );
}
