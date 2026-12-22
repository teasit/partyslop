# Golf – design

Game id `golf` · [Player docs](../../games/golf.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The swing is **measured on the phone, simulated on the server and played on the TV**, like
Bowling; the TV joins the live swing and the shot into one. `pausable: false`, `needs: ['motion']`, `beta: true`.

## Files

| File                                                                  |                                                                                                                                                      |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/golf-swing.ts`](../../../shared/golf-swing.ts)               | the swing model (attitude filter: `shared/attitude.ts`): address, swing plane, impact, face/path/contact/tempo, calibration helpers, compass heading |
| [`shared/games/golf.ts`](../../../shared/games/golf.ts)               | clubs, the course generator (seeded holes), surfaces and heights, scores, the contract                                                               |
| [`server/games/golf/sim.ts`](../../../server/games/golf/sim.ts)       | swing → launch, the ball physics (flight, bounces, roll, cup), automatic swings                                                                      |
| [`server/games/golf/index.ts`](../../../server/games/golf/index.ts)   | `Golf`: calibration phase, holes, turn order, shots, penalties, score cards, achievements                                                            |
| [`server/games/golf/bot.ts`](../../../server/games/golf/bot.ts)       | the demo bot                                                                                                                                         |
| [`client/games/golf/player.ts`](../../../client/games/golf/player.ts) | the phone: calibration wizard, club/aim, the grip circle with the live swing, swing meter fallback                                                   |
| [`client/games/golf/scene.ts`](../../../client/games/golf/scene.ts)   | the TV stage (3D kit, about 640 px wide scaled up pixelated): terrain, trees, ball, cameras                                                          |
| [`client/games/golf/golfer.ts`](../../../client/games/golf/golfer.ts) | the golfer sprite: the player's avatar with painted arms and club for a swing angle                                                                  |
| [`client/games/golf/range.ts`](../../../client/games/golf/range.ts)   | the driving range on the TV: a 2D pixel lane per player, live golfers, practice balls, the steps acted out                                           |
| [`client/games/golf/host.ts`](../../../client/games/golf/host.ts)     | the TV: calibration screen, HUD, minimap, shot banners, scorecard, sounds                                                                            |
| [`test/golf.test.ts`](../../../test/golf.test.ts)                     | synthetic swings (sensor streams of a generated golfer), course, physics                                                                             |

## The swing

1. **Attitude** – a Mahony filter integrates the gyroscope and pulls towards gravity when the phone
   is calm, giving the phone's orientation q (phone → world, z up).
2. **Address** – thumb on the circle and still for 450 ms: q0 and the shaft direction at the
   address (the phone's top edge, pointing at the ball).
3. **Swing plane** – the rotation axis N of the swing (from the calibration; live from the
   principal axis of the first motion). θ = the angle turned about N since the address
   (+ = backswing). The phone streams θ to the TV (about 20 Hz) – the avatar swings with it.
4. **Impact** – θ crosses 0 on the way down: club speed = angular rate × shaft length; face =
   twist of the phone about the shaft relative to the address; path = direction of the motion at
   the impact relative to the target line; contact from the shaft angle; tempo from the times of
   backswing and downswing; the follow-through is measured for another 650 ms at most.
   The shot goes out as soon as the rest of the follow-through can't change it (`strike()`: past
   `followMin`, a putt once it is surely a shot) – a few hundredths of a second after the impact.
   The TV takes over the live club where it is in the downswing (`takeOver`), so the live swing
   runs on into the ball, and lets it swing out (`swingOut`). Only a club stopped at the ball
   waits for the end of the swing. The calibration swings are measured to the end (the axis check
   needs the still phone after the swing) and are replayed from the top.
5. **Calibration** – three ordinary swings: after each, the swing axis and "up" at the address
   are taken into phone coordinates (q0⁻¹) and averaged; they give the handedness and the target
   direction. The raw gyro samples of each swing decide the browser's axis order (only the right
   order turns gravity as the accelerometer saw it; a swing measured with the wrong order is
   thrown away). Compass readings at the address (`deviceorientationabsolute` /
   `webkitCompassHeading`) give the target's heading; with the compass setting on, the difference
   of the current heading to it turns the aim during a turn (±30°).

## The ball

`launchOf` turns the swing into ball speed, launch angle, spin and direction for the club and lie
(rough, bunker and fat/thin contact cost speed; open face + out-to-in path = slice …).
`simulate` steps at 240 Hz: gravity, drag, Magnus lift from the backspin, a tilted spin axis for
the curve, wind; bounces per surface (spin bites on the green), rolling resistance and slope,
trees, the pin, cup capture and lip-outs, water (drop) and out of bounds (stroke and distance).
The TV replays the frames (30 fps) – the server alone keeps the score.

## The TV

The hole is generated from the seed on server and TV alike (`makeHole`). The ground is a painted
canvas (mowing stripes, checkered green, dithered rough, sand, waves, slope shading) on a height
grid; trees are batched low-poly props (firs, leafy trees, poplars and birches of the 3D kit's `trees.ts`, six variants). Cameras: flyover at the start of a hole, down the target line
while aiming (landing zone ring, cross and marker pole), face-on at the golfer from the address on, chase cam in flight, a watching camera after the landing, a low
camera behind putts, an orbit over the green for the scorecard.

## The range and the feedback

The game starts on the driving range (`screen: 'calib'`): phones stream their club angle to the
TV (`pose`) and send every swing as a practice shot, which the server flies on `makeRange()` (flat,
no wind) and sends to the TV as a host event with its frames. `progress` tells the TV how far each
calibration is; the old `calib` message now means "ready".

`diagnose()` (shared/games/golf.ts) explains a shot: the landing point against the aim line
(side) and the goal (the pin in reach, else a full shot of the club; putts at rest), then the
fault that pushed it that way – face, curve (face − path), path, crosswind; short: backswing,
speed, no follow-through, fat contact, lie, headwind; long: too much power, thin, tailwind. At
most two reasons, each with a tip (`golf.why.*`, `golf.tip.*`).
