# How Drahtseilakt is built

Game id `rope`. Player docs: [docs/games/drahtseilakt.md](../../games/drahtseilakt.md).

- **The balancing act** is [`shared/games/rope.ts`](../../../shared/games/rope.ts): `stepWalker` moves
  an upside-down pendulum (lean `a`, −1 … 1, and its speed `w`) with the pole, the sway of the steps
  and the troubles. Pure and without dice, so the server's step and the TV's prediction are the same
  rule. `makeTroubles(seed, …)` plans all gusts and shakes of a round.
- **The server** ([`server/games/rope/index.ts`](../../../server/games/rope/index.ts)) steps 20 times a
  second, decides about falls and places and announces each trouble `WARN_S` before it starts. The time
  of a round (`t`) only moves with the loop, so a pause needs nothing special.
- **The TV** (`client/games/rope/tv.ts`, `scene.ts`): one city in a `MultiView`, a camera per walker.
  `Predictor` moves every tick on to now; whether somebody falls is left to the server.
- **The phone** sends the usual pad message: `x` is the pole (stick, keys or the kit's `Wheel`), button 0
  walks.

## Tuning

`TIP` (how fast a lean grows), `POLE`, `GUST`, `SHAKE` and `STANDING` were set with simulated players
whose hands are 250–450 ms late and shaky. On _Windig_ somebody who stops for every gust hardly ever
falls, somebody who keeps walking falls two to three times and is about as fast. The test
_playable – with late, shaky hands_ in `test/rope.test.ts` guards that balance. It is not yet tuned
with real players.

`scripts/browser.sh scripts/scene3d.ts rope [start|rope|gust|shake|fall|goal]` photographs the scene.
