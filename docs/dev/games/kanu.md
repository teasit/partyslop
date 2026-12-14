# Kanu-Cup – design

Game id `kanu` · [Player docs](../../games/kanu.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The strokes are **detected on the phone, simulated on the server and drawn on the TV**.
`pausable: false`, `needs: ['motion']`, `teams: { min: 1, max: 4 }` (the core lobby: the host sets
the number of boats, players pick their team).

## Files

| File                                                                      |                                                                                                                                        |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/kanu.ts`](../../../shared/games/kanu.ts)                   | course from a seed (bends, lanes, gate, decoration), boat physics, `stepBoat` (lane buoys, log boom, gate), `StrokeDetector`, contract |
| [`server/games/kanu/index.ts`](../../../server/games/kanu/index.ts)       | `Kanu`: boats from the teams, calibration phase, races (20 Hz ticks), results, scores                                                  |
| [`server/games/kanu/bot.ts`](../../../server/games/kanu/bot.ts)           | the bot: paddles on the side that turns towards `aim`, alternates on course                                                            |
| [`server/games/kanu/training.ts`](../../../server/games/kanu/training.ts) | training mode: the file of a recorded race, checks of the phone's pieces, the row on the admin page                                    |
| [`client/games/kanu/paddle.ts`](../../../client/games/kanu/paddle.ts)     | gravity stream, `PoseCatcher` (a pose = held still), live strokes, `MotionRecorder` (training mode)                                    |
| [`client/games/kanu/player.tsx`](../../../client/games/kanu/player.tsx)   | the phone: calibration, paddle gauge or buttons, steering hint, training mode (⚡ marker, how it felt)                                 |
| [`client/games/kanu/scene.ts`](../../../client/games/kanu/scene.ts)       | the 3D river (3D kit): water, banks, props, buoys, boom and gates, boats with seated avatars and paddles, chase camera                 |
| [`client/games/kanu/host.tsx`](../../../client/games/kanu/host.tsx)       | the TV: intro, calibration overview, split screen (one `Stage3D` per boat), results                                                    |
| [`client/games/kanu/dev3d.ts`](../../../client/games/kanu/dev3d.ts)       | camera poses for `scripts/scene3d.ts kanu`                                                                                             |
| [`client/games/kanu/fixtures.ts`](../../../client/games/kanu/fixtures.ts) | TV preview: intro, calibration, 1–4 boats, result; phone: race and result in training mode                                             |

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
side; that side is armed again below 0.3. The lean (−1.5 … 1.5) also goes to the server ~10×/s, so
the avatar's paddle on the TV follows the phone.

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

To tune the stroke detection with real phones. With `training: true` the phone's race screen runs
a `MotionRecorder`: every `devicemotion` event as `[t, ax, ay, az, rα, rβ, rγ]`
(`accelerationIncludingGravity` – what `StrokeDetector` uses – and the gyro, to try better
detectors), plus markers: `go`, every stroke it sent (`strokeL`/`strokeR`, `btnL`/`btnR`), `recal`
with the new calibration, and `glitch` – the player taps **⚡ Das war falsch!** when the paddle did
something else than they did. It goes to the server in pieces of `REC_CHUNK` samples (`rec`
messages, well below the 64 KB limit); the last one when the race screen ends. `t` is ms since the
recording started, `head.clock` the server's clock then.

The server checks every piece (`training.ts`: shape, finite numbers, in order, at most
`REC_MAX_SAMPLES` per race), logs every stroke message with what it did with it (`ok`, `early`,
`gap`, `finished`, at `ctx.actedAt` in the recording's clock) and saves one file per player and
race with the kit (`server/kit/training.ts`, `<DATA_DIR>/kanu-training/`): the samples, the
calibrations, the detector's parameters, the start (`goAt`), the server's strokes and the boat's
result. A recording that didn't end before the next race (or the end of the game) is saved as it
is (`cut: true`). After the race the phone asks how paddling felt (`good`, `missed`, `extra`,
`late`); the label goes into the file. The admin page's training panel lists the races and
downloads them all as one JSON file.

Replaying a file: feed `samples` (columns 1–3) through `new StrokeDetector(head.cal)` and compare
its strokes with `events`, `strokes` and the `glitch` marks.
