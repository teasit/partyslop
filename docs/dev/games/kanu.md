# Kanu-Cup – design

Game id `kanu` · [Player docs](../../games/kanu.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The strokes are **detected on the phone, simulated on the server and drawn on the TV**.
`pausable: false`, `needs: ['motion']`, `teams: { min: 1, max: 4 }` (the core lobby: the host sets
the number of boats, players pick their team).

## Files

| File                                                                              |                                                                                                                                                                 |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/kanu.ts`](../../../shared/games/kanu.ts)                           | course from a seed (bends, lanes, gate, decoration), boat physics, `stepBoat` (lane buoys, log boom, gate), `PoseCatcher` (a pose = held still), contract       |
| [`shared/kanu-paddle.ts`](../../../shared/kanu-paddle.ts)                         | `PaddleTracker`: motion sensors → the way of a stroke, `PADDLE` (its parameters)                                                                                |
| [`server/games/kanu/pulls.ts`](../../../server/games/kanu/pulls.ts)               | `PullLimit`: how far hands can pull                                                                                                                             |
| [`server/games/kanu/index.ts`](../../../server/games/kanu/index.ts)               | `Kanu`: boats from the teams, calibration phase, races (20 Hz ticks), results, scores                                                                           |
| [`server/games/kanu/bot.ts`](../../../server/games/kanu/bot.ts)                   | the bot: paddles on the side that turns towards `aim`, alternates on course                                                                                     |
| [`server/games/kanu/training.ts`](../../../server/games/kanu/training.ts)         | training mode: the file of a recording, checks of the phone's pieces, the row on the admin page                                                                 |
| [`client/games/kanu/paddle.ts`](../../../client/games/kanu/paddle.ts)             | sensor stream, live strokes, `MotionRecorder` (training mode)                                                                                                   |
| [`client/games/kanu/player.tsx`](../../../client/games/kanu/player.tsx)           | the phone: calibration screen, race with steering hint, result                                                                                                  |
| [`server/games/kanu/practice.ts`](../../../server/games/kanu/practice.ts)         | `KanuTraining`: the training mode (no race, one tester)                                                                                                         |
| [`client/games/kanu/controls.ts`](../../../client/games/kanu/controls.ts)         | calibration widget and the paddle (gauge, buttons, strokes) for race and training                                                                               |
| [`client/games/kanu/practice.tsx`](../../../client/games/kanu/practice.tsx)       | the phone in training mode: test, keep or delete, end of a round                                                                                                |
| [`client/games/kanu/practice-tv.tsx`](../../../client/games/kanu/practice-tv.tsx) | the TV in training mode: the boat on its spot, the movement to do                                                                                               |
| [`client/games/kanu/movement.ts`](../../../client/games/kanu/movement.ts)         | the animation of a paddling movement (TV and phone)                                                                                                             |
| [`client/games/kanu/poses.ts`](../../../client/games/kanu/poses.ts)               | `BoatPoses`: the boats between the last two ticks                                                                                                               |
| [`client/games/kanu/river.ts`](../../../client/games/kanu/river.ts)               | what stands still, made once for all views: water, banks, props, buoys, boom and gates in pieces of 40 m (one draw call each, the sun painted into the colours) |
| [`client/games/kanu/scene.ts`](../../../client/games/kanu/scene.ts)               | `RiverWorld` (the river and its boats in one or more views), boats with seated avatars and paddles, chase camera                                                |
| [`client/games/kanu/split.ts`](../../../client/games/kanu/split.ts)               | `SplitStage`: one canvas below all cells of the split screen, a view per cell                                                                                   |
| [`client/games/kanu/host.tsx`](../../../client/games/kanu/host.tsx)               | the TV: intro, calibration overview, split screen (a view per boat), results                                                                                    |
| [`client/games/kanu/dev3d.ts`](../../../client/games/kanu/dev3d.ts)               | camera poses for `scripts/scene3d.ts kanu`                                                                                                                      |
| [`client/games/kanu/fixtures.ts`](../../../client/games/kanu/fixtures.ts)         | previews: TV (intro, calibration, 1–4 boats, result, training) and phone (race, result, training)                                                               |

## Course

Course coordinates: `x` metres to the right of the start's centre line, `y` metres downstream; a
heading `h` of 0 points downstream and grows to the right. The TV maps `x → x`, `y → −z`.

`buildCourse(seed, length, lanes)` gives the centre line (two sine waves, straight for the first
12 m and the last 30 m), one 8 m lane per boat, the gate's offset (the same in every lane, so the
lanes are fair) and the props along the banks. Server and TV build the same course from the seed
in the race view.

## Physics (`shared/games/kanu.ts`)

A boat has a forward speed `v`, a sideways drift and a turning speed `w`. A stroke on side `s`
with power `p` in a boat of `crew` paddlers adds `STROKE_PUSH · p / crew` to `v` and
`−s · STROKE_TURN · p / crew` to `w` (left turns right). Drag: forward 0.55/s, sideways 3.5/s,
turning 2.2/s. So a solo paddler alternating every 0.5 s goes about 3 m/s with a heading wobble of
a few degrees; two strokes on the same side turn about 20°. Dividing by the crew makes a crew in
rhythm as fast as a solo paddler at the same rate – numbers don't win, coordination does. The
crew counts the members online at the moment of the stroke.

`stepBoat` moves a boat per tick: the lane buoys push it back and slow it (one bump per 600 ms);
when the **bow** crosses the boom it must be within `GATE_W / 2 − 0.6 · half width` of the gate's
middle – otherwise it bounces back (`v = −0.35 v`) and counts a `boomHits`. Through the gate the
boat coasts into the basin.

With buttons a player strokes at most every `STROKE_GAP_MS` (280 ms, checked on the server).

## The paddle (phone)

The phone streams `accelerationIncludingGravity` – its own axes, so it doesn't matter how the
screen is turned. The calibration takes three gravity vectors (middle, left, right), each when the
direction moved less than 6° for 0.9 s; the sides must be ≥ 18° from the other poses.

From pose to pose the calibration also checks how the browser orders the gyro's axes
(`AxisOrderCheck` in `/js/common/motion.js`).

**The tilt only chooses the side, the way of the hands moves the boat.** `PaddleTracker`
([`shared/kanu-paddle.ts`](../../../shared/kanu-paddle.ts)), every value in `PADDLE`:

| State    | What happens                                                                                           | Goes on when                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `idle`   | no side                                                                                                | tilted 60 % of the way to a calibrated pose (85 % on the other side within 1 s of a stroke), held for `holdMs`                      |
| `ready`  | waits for the pull                                                                                     | the hand moves back faster than `startV` → `pull`; tilt gone → `idle`                                                               |
| `pull`   | the way back counts, from its start, once it is 8 cm (`minWay`); the side stays as it was at the start | the hand turns round, the phone is tilted to the other side, `maxWay` or `pullMs`                                                   |
| `return` | nothing counts                                                                                         | the hand came forward by `back` of the stroke and turns round, the phone leaves the side, or `returnMs` are over → `ready` / `idle` |

- **Axis.** From the left to the right pose the phone turns about the forward/back axis, so
  `left × right` points back to the player in any grip. It is taken level and fixed in the world for
  a stroke, so it contains no gravity. The speed is kept as a vector: players turn the phone by about
  45° from side to side.
- **Way.** The acceleration along the axis is integrated twice. An error of the tilt grows with t²
  (2°: 4 cm after 0.5 s, 17 cm after 1 s), so the absolute position is never used: a stroke starts
  and ends at the hand's turning points, the mean acceleration (`bias`) is taken off and the speed
  fades (`fade`). Slow strokes are therefore measured too short
  (2 s there and back: about 3/4).
- **Push.** The phone sends the metres about 10×/s (`pull`), each metre pushes the same
  (`PULL_FULL` = 0.12 m is one button stroke; real pulls are 15–30 cm). Short quick strokes get as far as long slow ones, long
  quick ones get the furthest. `PullLimit` on the server allows 0.9 m at once and 1 m/s on average.

Buttons and bots send whole strokes (`stroke`). The lean (−1.5 … 1.5) also goes to the server
~10×/s, so the avatar's paddle on the TV follows the phone.

## Server → TV

`tick` 20×/s: `[team, x, y, h×1000, v×100, finished]` per boat, the strokes since the last tick
(`[pid, side]`) and the leans. The TV draws the boats between the last two ticks. Every phone gets
its boat 4×/s (`togo`, speed, place, `aim` – where to steer, also used by the bot).

## Split screen

One canvas below all cells (`SplitStage`): one `Stage3D` and in it a `View3D` per boat, in the
rectangle of its cell. The views share the shapes, materials and pictures, so four boats cost the
graphics chip four times the drawing but not four times the memory and uploads. `River` cuts the
still world into pieces of 40 m; a view shows those in front of its camera and nearer than the
haze (`FOG_FAR`). Their light is painted into the colours, only the boats and paddles are lit while
drawing. A boat behind a camera is left out of that view.

Each view has a chase camera: it follows its boat's smoothed heading (not the zigzag of every stroke) and
rises with the crew size so the front paddlers stay visible. The avatars are the platform's pixel
avatars cut at the waist (they sit), as billboards; a paddle per seat rolls with the lean and
sweeps back on a stroke (with a splash).

## Ideas for later

- boats bumping into each other on a shared course (now: one lane per boat)
- currents, rocks or slalom gates on the way; a longer course with a minimap

## Training mode

To tune the stroke detection with real phones. With `training: true` the game is `KanuTraining`
(`practice.ts`) instead of `Kanu`; `GameDef.solo` tells the lobby that one person plays (no teams).
After the calibration the tester does one test of each kind in `KANU_TESTS` (`left`, `right`,
`alternate`): 5 s animation of the movement, 10 s paddling. The boat lies at `trainingSpot()`;
`stepOnSpot` lets it turn and surge a little, the TV's camera stays.

During a test the phone runs a `MotionRecorder`: every `devicemotion` event as
`[t, ax, ay, az, rα, rβ, rγ]` (`accelerationIncludingGravity` and the
gyro), plus markers: `go`, every stroke it sent (`strokeL`/`strokeR`,
`btnL`/`btnR`) and `recal` with the new calibration. It goes to the server in pieces of `REC_CHUNK`
samples (`rec` messages, well below the 64 KB limit); the last one when the test's screen ends. `t`
is ms since the recording started, `head.clock` the server's clock then. Every attempt has its own
number (`run`), pieces and answers of another one are ignored.

The server checks every piece (`training.ts`: shape, finite numbers, in order) and logs every stroke
message with what it did with it (`ok`, `early`, `gap`, `late`, at `ctx.actedAt` in the recording's
clock). The recording stays in memory until the tester has decided: `keep` (possible once the last
piece is there) saves one file with the kit (`server/kit/training.ts`, `<DATA_DIR>/kanu-training/`),
`drop` forgets it and starts the same test again. A file (`v: 2`) has what the tester was asked to do
(`test`), the samples, the calibrations, the detector's parameters, when they paddled (`goAt`,
`endsAt`), the server's strokes and every pull that moved the boat (`pulls`: time, side, metres). Files of the first version (`v: 1`, one per race, labelled with
how paddling felt) are still listed. The admin page's training panel downloads and deletes them all.

Replaying a file: turn the samples into `ImuSample`s with `sampleOf` (degrees → radians, axis order
`head.order`), feed them through `new PaddleTracker(head.cal)` and compare the strokes and metres
between `goAt` and `endsAt` with `test`. `test/kanu.test.ts` does that with two sets of real recordings
(without name and device): `kanu-pulls-2026-12-17.json.gz` (pulls) and `kanu-strokes-2026-12-17.json.gz`
(from before the way counted: only tilts, so the boat must hardly move). It also simulates a paddler
with strokes of a known way.
