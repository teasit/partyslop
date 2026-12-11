# Darts – design

Game id `darts` · [Player docs](../../games/darts.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The **phone is the dart**: the player picks a field, then throws the phone (holding on to it) and
lets go of the button in the throw. The phone measures the throw with its motion sensors, the
server decides where the dart lands, the TV flies it. There is no crosshair to line up – aiming is
picking a field; the arm decides the rest. Without sensors (plain HTTP, no permission) the phone
falls back to a swipe.

## Files

| File                                                                      |                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`shared/games/darts.ts`](../../../shared/games/darts.ts)                 | the board in mm, `hitAt`, `targetAt`, the throw's errors (`throwError`, `landing`, `SCATTER`), x01 (`x01Step`), checkout routes, effects, the contract |
| [`server/games/darts/index.ts`](../../../server/games/darts/index.ts)     | `Darts`: turn order, three darts per turn, bust/finish, views, achievements; `effectOf`                                                                |
| [`server/games/darts/bot.ts`](../../../server/games/darts/bot.ts)         | the bot: checkout route or treble 20, grips, holds still, throws with a pub player's arm                                                               |
| [`shared/darts-throw.ts`](../../../shared/darts-throw.ts)                 | `DartGrip`: the motion throw from the sensor samples – steady, moving, release, `result()`                                                             |
| [`client/games/darts/player.ts`](../../../client/games/darts/player.ts)   | the phone: board canvas (tap a field), the grip button, the motion throw (or the swipe), feedback chips                                                |
| [`client/games/darts/host.ts`](../../../client/games/darts/host.ts)       | the TV around the stage: thrower card, scoreboard, turn banner, the caller (speech)                                                                    |
| [`client/games/darts/scene.ts`](../../../client/games/darts/scene.ts)     | the stage (PixiJS, 480×270 pixelated): arena, spotlights, board, darts, the crowd, camera, crowd sounds                                                |
| [`client/games/darts/effects.ts`](../../../client/games/darts/effects.ts) | the pixel celebrations, each a step function `(t) => alive`                                                                                            |

## The throw

1. **Target** – the player taps a field; the phone sends `aim` and the server snaps it to the
   field's middle (`targetAt`). With a finish on, the next dart's target is the checkout route's
   field.
2. **Grip** – the player presses and holds the button. `DartGrip` (shared/darts-throw.ts) reads the
   sensor stream (`motionStream`, like Bowling): once the rotation rate stays below `STILL_RAD` for
   `STILL_MS` it is `steady` (button green; the gravity vector there is "up", the tremble is
   `shake`). A slow pull-back is allowed; reaching `MOVE_RAD` within 500 ms is the throw
   (`moving`), else it settles again. The phone sends `grip` (hold / steady / cancel) – the TV
   rings the target green and the hall goes quiet.
3. **Release** – lifting the finger during the throw ends it (before: `cancel`, nothing thrown).
   After `FOLLOW_MS` of follow-through `result()` measures `power` (peak rotation rate /
   `IDEAL_SPEED`), `timing` (release − the moment of the peak, ms), `side` (the turn about "up"
   from the start of the throw to the release, degrees) and `shake`.
4. **Server** – `landing(target, input, difficulty, noise)`: `throwError` has dead zones
   (`TIMING_OK`, `POWER_OK`, `SIDE_OK`), then late = low (0.9 mm/ms), hard = high (80 mm per unit of
   power), twisted = wide (9 mm/°); on top a Gaussian scatter (`SCATTER`: 6 / 9 / 12 mm, +60 % for a
   shaky hand, +3 mm for a swipe). On League a perfect throw hits T20 about 26 % of the time, a
   beginner about 7 %. The server keeps the score – x01 (`x01Step`: bust restores the turn's start,
   double out) or points.
5. **Swipe** (no sensors) – a swipe up on the button: speed → power, direction → side.

Offline players and players whose time runs out throw a hurried dart at their target.

## Flow

```
intro → beginTurn → beginDart (aim) → throw → fly (700 ms + show) → next dart … → turnEnd (2.4 s) → next player → … → done
```

`show` is 0.9 s for an ordinary dart, 1.6 s for a small effect and 3.4 s for a big one (`BIG`:
the camera zooms in, the crowd goes wild). In x01 the round of the first finish is played to its
end; then, or after the last round, the game is over (ranked by the rest, then by darts).

## The TV

- The board is vector shapes (`Graphics`) in the zoomable `world` container, so close-ups stay
  sharp; the camera (`camShot`) zooms on the dart (or the three darts for 180 / ton / bed) and the
  foreground (thrower, crowd) slides out of the shot meanwhile.
- The crowd: two rows of silhouettes with rim light, the other players' avatars (from behind) in
  the front row. `react('wild' | 'cheer' | 'clap' | 'groan')` sets hops, raised arms, "180" signs
  and camera flashes. Sounds are made from the chip engine's noise: a murmur loop (quiet while
  somebody aims), cheering (band-passed noise + whistles + applause), a groan.
- The caller uses `speechSynthesis` in the server's language (`_locale`): the turn's score,
  "Bust!", "Game shot!", "you require …" when a finish is on.

## Tests

[`test/darts.test.ts`](../../../test/darts.test.ts) – the board (every field's centre is in that
field, taps snap to a field), x01 with bust and double out, every checkout route adds up and ends
on a double, the throw's errors and how rare a T20 is, `DartGrip` on simulated sensor data (steady,
release timing, power, sideways turn, cancel), the effects' priority, a phone's throw over the
network and two bots playing 301 to the end.
