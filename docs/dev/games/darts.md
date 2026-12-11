# Darts – design

Game id `darts` · [Player docs](../../games/darts.md) · general module contract:
[Writing a game](../../../server/games/README.md)

The dart is **aimed and flicked on the phone, decided on the server and flown on the TV**. Touch
only – no motion sensors, so it works over plain HTTP and on every phone.

## Files

| File                                                                      |                                                                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/darts.ts`](../../../shared/games/darts.ts)                 | the board in mm, `hitAt`, the sway (`swayAt`), the flick (`flickError`, `landing`), x01 (`x01Step`), checkout routes, effects, the contract |
| [`server/games/darts/index.ts`](../../../server/games/darts/index.ts)     | `Darts`: turn order, three darts per turn, bust/finish, views, achievements; `effectOf`                                                     |
| [`server/games/darts/bot.ts`](../../../server/games/darts/bot.ts)         | the bot: checkout route or treble 20, glides the crosshair there, flicks with a shaky hand                                                  |
| [`client/games/darts/player.ts`](../../../client/games/darts/player.ts)   | the phone: board canvas (crosshair over the finger, loupe), the flick pad, feedback meter                                                   |
| [`client/games/darts/host.ts`](../../../client/games/darts/host.ts)       | the TV around the stage: thrower card, scoreboard, turn banner, the caller (speech)                                                         |
| [`client/games/darts/scene.ts`](../../../client/games/darts/scene.ts)     | the stage (PixiJS, 480×270 pixelated): arena, spotlights, board, darts, the crowd, camera, crowd sounds                                     |
| [`client/games/darts/effects.ts`](../../../client/games/darts/effects.ts) | the pixel celebrations, each a step function `(t) => alive`                                                                                 |

## The throw

1. **Aim** – the phone sends the aim point (`aim`, mm, at most every 60 ms); the TV moves the
   crosshair.
2. **Sway** – `swayAt(elapsed, seed, amp)` is a deterministic wobble (two sines per axis). The
   server picks a `seed` and stamps `startedAt` for every dart; phone and TV draw the same sway from
   the server clock (`api.serverNow()`). After `TIRED_MS` the amplitude grows (up to +60 %).
3. **Flick** – the phone measures the swipe on the pad: `power` = speed of the last ~80 ms /
   `FLICK_IDEAL`, `angle` = direction of the whole swipe. It sends them with the aim and `at` (server
   time of the flick).
4. **Server** – `landing(aim, swayAt(at − startedAt), power, angle, noise)`: the flick error has a
   dead zone (`POWER_OK`, `ANGLE_OK`), then grows linearly; a little Gaussian noise (1.5 mm). The
   server keeps the score – x01 (`x01Step`: bust restores the turn's start, double out) or points.
   An `at` more than 2 s off the server clock counts as "now".

Offline players and players whose time runs out throw a hurried dart at their last aim.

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
field), x01 with bust and double out, every checkout route adds up and ends on a double, the sway's
bounds, the flick's error, the effects' priority, a phone's throw over the network and two bots
playing 301 to the end.
