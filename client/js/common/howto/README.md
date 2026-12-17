# How-to kit (phone animations)

Players often don't know how to hold or move their phone for a game. A how-to shows it: a
low-poly phone in 3D, held by two hands, moved step by step, with a caption for each step. Intros
show one next to the rules (TV) and with them (phone):

```tsx
import { padHowto } from '/js/common/howto/index.js';

// once, outside the component: the script must stay the same object
const HOWTO = padHowto({ right: 'button', steer: 'snake.howto.steer', press: 'snake.howto.boost' });

<HostIntro game="snake" … howto={HOWTO} />
<PlayerIntro game="snake" … howto={HOWTO} />
```

Anywhere else: `<HowTo script={HOWTO} />` from `/js/ui/howto.js`.

## Pieces

|                                     |                                                                                                                                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script.ts`                         | Pure (no DOM, no WebGL, unit-tested): `howto(screen, steps, options)` makes a `Script`, `poseAt(script, seconds)` says where the phone, the hands and the thumbs are and which caption shows. It loops from `loop` for ever.        |
| `Pose`                              | The phone's place (`x`, `y`, `z`), `turn` (0 upright … 1 sideways), `tilt` (° in the screen's plane, + left end down), `pitch`, `yaw`, `grip` (0 no hands … 1 held) and both thumbs (`x`, `y` on the screen from -1 to 1, `press`). |
| `Step`                              | `dur` seconds, `to` (the pose at its end, eased), `moves` (movements on top: `circle`, `presses`, `strokes` or your own), `say` (an i18n key; stays until the next one).                                                            |
| `sideways`, `hold`                  | Turn the phone from upright to sideways, then the hands take it; stay as it is.                                                                                                                                                     |
| `stick`, `tap`, `together`          | A thumb goes to a stick and circles, or to a button and presses; both at once.                                                                                                                                                      |
| `padHowto`                          | The whole how-to of a game pad game (`.pp-pad`): sideways, the left thumb steers, the right one presses (`right: 'button'`) or steers too (`'stick'`), then both at once. `second`: a smaller second button.                        |
| `PadLayout` (`script.screen`)       | What is on the phone's screen: `sticks`, `buttons` (`color`, `r`). Knobs follow the thumb on them, buttons sink under it.                                                                                                           |
| `paddle`, `sleeve`, `start`         | Options of a script: a paddle through the hands and water below (Kanu-Cup), the sleeves' colour (a team's), the start pose.                                                                                                         |
| `HowToRig` (`rig.ts`), `howtoStage` | The 3D picture on a `Stage3D` (/js/common/3d): `set(pose)`. Loaded only when a how-to is shown, so games without one never load PixiJS 3D for it.                                                                                   |
| `<HowTo>` (`/js/ui/howto.tsx`)      | Plays a script: the 3D view and the caption below it (`--howto-h`: its height). Without WebGL only the captions change. In the preview's `&still` the clock stands still: the first frame.                                          |

## A script of your own

A game's own movement (Kanu-Cup: `client/games/kanu/howto.ts`) is a list of steps; the game's
captions are in its i18n file under `howto`:

```ts
const side = (tilt: number, say: string): Step[] => [
  { dur: 0.9, to: { tilt }, say },
  { dur: 3.6, moves: [strokes(3)], say: 'kanu.howto.pull' },
  { dur: 0.7, to: { tilt: 0 }, say: 'kanu.howto.level' },
];
howto(
  {},
  [
    sideways('common.howto.sideways', 'kanu.howto.hold'),
    side(45, 'kanu.howto.left'),
    side(-45, 'kanu.howto.right'),
  ],
  { loop: 4, paddle: true },
);
```

`loop` is the index of the step it goes on from after the last one: the pose at the end of the
last step should be the one at its start, or the picture jumps.

A movement a second game needs (a swing for Bowling or Golf, a shake, a tilt to steer) belongs
here as a `Move` with a test, not in the game.

## Checking the picture

The intro previews show it (`/preview.html?game=kanu&fixture=intro`, `…&phone=intro`). For
screenshots in Docker use the Playwright image of the [3D kit's README](../3d/README.md#checking-a-scene-quickly) – the newer images draw no 3D meshes with software GL.
