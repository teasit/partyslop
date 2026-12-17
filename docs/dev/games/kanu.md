# Kanu-Cup – design

Game id `kanu` · [Player docs](../../games/kanu.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The strokes are **detected on the phone, simulated on the server and drawn on the TV**.
`pausable: false`, `needs: ['motion']`, `teams: { min: 1, max: 4 }` (the core lobby: the host sets
the number of boats, players pick their team).

## Files

| File                                                                              |                                                                                                                                                                             |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/kanu.ts`](../../../shared/games/kanu.ts)                           | course from a seed (bends, lanes, gate, decoration), boat physics, `stepBoat` (lane buoys, log boom, gate), `PoseCatcher` (a pose = held still), `StrokeDetector`, contract |
| [`server/games/kanu/index.ts`](../../../server/games/kanu/index.ts)               | `Kanu`: boats from the teams, calibration phase, races (20 Hz ticks), results, scores                                                                                       |
| [`server/games/kanu/bot.ts`](../../../server/games/kanu/bot.ts)                   | the bot: paddles on the side that turns towards `aim`, alternates on course                                                                                                 |
| [`server/games/kanu/training.ts`](../../../server/games/kanu/training.ts)         | training mode: the file of a recording, checks of the phone's pieces, the row on the admin page                                                                             |
| [`client/games/kanu/paddle.ts`](../../../client/games/kanu/paddle.ts)             | gravity stream, live strokes, `MotionRecorder` (training mode)                                                                                                              |
| [`client/games/kanu/player.tsx`](../../../client/games/kanu/player.tsx)           | the phone: calibration screen, race with steering hint, result                                                                                                              |
| [`server/games/kanu/practice.ts`](../../../server/games/kanu/practice.ts)         | `KanuTraining`: the training mode (no race, one tester)                                                                                                                     |
| [`client/games/kanu/controls.ts`](../../../client/games/kanu/controls.ts)         | calibration widget and the paddle (gauge, buttons, strokes) for race and training                                                                                           |
| [`client/games/kanu/practice.tsx`](../../../client/games/kanu/practice.tsx)       | the phone in training mode: test, keep or delete, end of a round                                                                                                            |
| [`client/games/kanu/practice-tv.tsx`](../../../client/games/kanu/practice-tv.tsx) | the TV in training mode: the boat on its spot, the movement to do                                                                                                           |
| [`client/games/kanu/movement.ts`](../../../client/games/kanu/movement.ts)         | the animation of a paddling movement (TV and phone)                                                                                                                         |
| [`client/games/kanu/poses.ts`](../../../client/games/kanu/poses.ts)               | `BoatPoses`: the boats between the last two ticks                                                                                                                           |
| [`client/games/kanu/scene.ts`](../../../client/games/kanu/scene.ts)               | the 3D river (3D kit): water, banks, props, buoys, boom and gates, boats with seated avatars and paddles, chase camera                                                      |
| [`client/games/kanu/host.tsx`](../../../client/games/kanu/host.tsx)               | the TV: intro, calibration overview, split screen (one `Stage3D` per boat), results                                                                                         |
| [`client/games/kanu/dev3d.ts`](../../../client/games/kanu/dev3d.ts)               | camera poses for `scripts/scene3d.ts kanu`                                                                                                                                  |
| [`client/games/kanu/fixtures.ts`](../../../client/games/kanu/fixtures.ts)         | previews: TV (intro, calibration, 1–4 boats, result, training) and phone (race, result, training)                                                                           |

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

A player strokes at most every `STROKE_GAP_MS` (280 ms, checked on the phone and the server).

## The paddle (phone)

The phone streams `accelerationIncludingGravity` – its own axes, so it doesn't matter how the
screen is turned. The calibration takes three gravity vectors (middle, left, right), each when the
direction moved less than 6° for 0.9 s; the sides must be ≥ 18° from the other poses.

`StrokeDetector` smooths gravity, normalises it and projects it onto the way from the middle to the
left / right pose (`leanOf`: 0 = middle, 1 = the calibrated pose). Above 0.6 is a stroke on that
side; that side is armed again below 0.3. Within `SWITCH_MS` (1 s) after a stroke the **other** side
needs 0.85 (`ENTER_SWITCH`): paddling fast on one side, the phone swings past the middle on the way
back (about 0.7 in real recordings, real strokes reach 1.0 and more). The lean (−1.5 … 1.5) also goes to the server ~10×/s, so
the avatar's paddle on the TV follows the phone.

Played sideways only: `landscapeOnly(root, { busy: moving })` in `mount`. `moving()` (`paddle.ts`) is
true while the sensors are read (calibration, paddling), so the gate never covers a stroke that turns
the page; a tap locks the phone sideways even then (`landscape: true`). `kanu.css` has the low, wide layout.

## Server → TV

`tick` 20×/s: `[team, x, y, h×1000, v×100, finished]` per boat, the strokes since the last tick
(`[pid, side]`) and the leans. The TV draws the boats between the last two ticks. Every phone gets
its boat 4×/s (`togo`, speed, place, `aim` – where to steer, also used by the bot).

## Split screen

One `Stage3D` (own WebGL context, `scale: 'auto'`) per boat, each with the whole river and all
boats; its chase camera follows its boat's smoothed heading (not the zigzag of every stroke) and
rises with the crew size so the front paddlers stay visible. The avatars are the platform's pixel
avatars cut at the waist (they sit), as billboards; a paddle per seat rolls with the lean and
sweeps back on a stroke (with a splash).

## Ideas for later

- boats bumping into each other on a shared course (now: one lane per boat)
- currents, rocks or slalom gates on the way; a longer course with a minimap
- stroke power from the speed of the tilt

## Training mode

To tune the stroke detection with real phones. With `training: true` the game is `KanuTraining`
(`practice.ts`) instead of `Kanu`; `GameDef.solo` tells the lobby that one person plays (no teams).
After the calibration the tester does one test of each kind in `KANU_TESTS` (`left`, `right`,
`alternate`): 5 s animation of the movement, 10 s paddling. The boat lies at `trainingSpot()`;
`stepOnSpot` lets it turn and surge a little, the TV's camera stays.

During a test the phone runs a `MotionRecorder`: every `devicemotion` event as
`[t, ax, ay, az, rα, rβ, rγ]` (`accelerationIncludingGravity` – what `StrokeDetector` uses – and the
gyro, to try better detectors), plus markers: `go`, every stroke it sent (`strokeL`/`strokeR`,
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
`endsAt`) and the server's strokes. Files of the first version (`v: 1`, one per race, labelled with
how paddling felt) are still listed. The admin page's training panel downloads and deletes them all.

Replaying a file: feed `samples` (columns 1–3) through `new StrokeDetector(head.cal)` and compare
its strokes between `goAt` and `endsAt` with `test`: only left, only right, or strictly in turns.
`test/fixtures/kanu-strokes-2026-12-17.json.gz` has three real recordings (without name and device) that
`test/kanu.test.ts` replays like this.
