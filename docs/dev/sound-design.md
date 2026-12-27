# Sound design: which sound when

The TV plays a game's sounds, phones with their sound on play along (`SFX_NAMES` in
`shared/protocol.ts`). All sounds are methods of `api.audio` (`client/js/common/audio.ts`).

## How big is the moment?

A sound says how much something matters. If every round ends with the fanfare, the winner of the
evening gets nothing special – and a sad trombone for somebody who respawns in three seconds is
just wrong. So pick the smallest sound that fits:

| Moment                                                                 | Sound                                      |
| ---------------------------------------------------------------------- | ------------------------------------------ |
| the whole game is won (the podium plays it), a perfect strike streak   | `fanfare()` (2.6 s)                        |
| a round, duel, board, flight or lap race is won                        | `win()` (1 s)                              |
| a round is over without a winner: a draw, everybody out, playing alone | `roundOver()` (0.9 s)                      |
| something good on the way: a level, a spare, an award                  | `achievement()`, `ding()`, `coin()`        |
| somebody is out while the others play on                               | `thud()`                                   |
| a small mishap: gutter ball, nobody knew it, a turn timed out          | `oops()` (0.45 s)                          |
| wrong answer, time is up, a rule broken                                | `buzzer()`                                 |
| danger: sudden death, a boss, the alarm goes off                       | `alarm()`                                  |
| the whole game is lost **and that is the joke** (the Durak)            | `sad()` (2.4 s)                            |
| start signal after a countdown                                         | `tick(true)` per second, `ding()` for "go" |

The podium counts through four fanfares (`fanfare(n)`), so the evening's winners don't all get the same
one; without a number it is the classic one.

Does the podium follow right away? Then the game itself ends with `win()` or `roundOver()`; the
fanfare belongs to the podium.

## One jingle at a time

`oops`, `buzzer`, `achievement`, `roundOver`, `win`, `sad` and `fanfare` are **jingles**: tunes that
say how something ended. The engine never plays two of them at once:

- a heavier or newer jingle cuts the one that plays (30 ms fade),
- a lighter one is left out while a heavier one plays,
- the same one again within 0.3 s (two boards finish together) is played once.

The weights are `JINGLES` in `audio.ts`. A game therefore plays what fits each event and doesn't
need to know what else happens in the same moment. Everything else (`thud`, `coin`, `pop`, noises …)
is short and mixes freely.

`win(wait)` and `roundOver(wait)` start `wait` seconds later, so that the explosion that decided the
round rings out first.

## The end of a round

`roundEnd(audio, { winners, players, teamOf }, wait)` (`/js/common/round-end.js`) picks `win()` or
`roundOver()` the way the banner does: a win only if one side – a player or a team – beat another.
Somebody playing Bombenstimmung alone who blows themselves up is the last one standing for the
server, but hears no victory.

## Own tones and noises

`audio.tone()` and `audio.noise()` play now unless told otherwise. `t` is the time of the audio
context, for notes one after the other: `audio.ctx.currentTime + 0.1`. A `t` in the past (`t: 0`)
means now.
