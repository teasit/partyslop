/** The how-to of the intro: the phone sideways as a balancing pole (or the stick), a thumb walks. */
import {
  howto,
  PAD,
  padHowto,
  sideways,
  tap,
  type Script,
  type Step,
} from '/js/common/howto/index.js';
import type { Control } from '/shared/games/rope.js';

const GREEN = 0x6fdc4a;

const lean = (tilt: number, say: string): Step[] => [{ dur: 0.7, to: { tilt }, say }, { dur: 0.5 }];

const TILT = howto(
  { buttons: [{ ...PAD.button, color: GREEN }] },
  [
    sideways('common.howto.sideways', 'common.howto.grip'),
    // (+: the left end goes down)
    lean(24, 'rope.howto.left'),
    lean(-24, 'rope.howto.right'),
    { dur: 0.5, to: { tilt: 0 } },
    tap('right', PAD.button, 1, 'rope.howto.walk'),
  ],
  { loop: 4 },
);

const TOUCH = padHowto({
  right: 'button',
  steer: 'rope.howto.steer',
  press: 'rope.howto.walk',
  color: GREEN,
});

export const howtoFor = (c: Control): Script => (c === 'touch' ? TOUCH : TILT);
