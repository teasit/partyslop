# Übergepäck – design

Game id `koffer` · [Player docs](../../games/uebergepaeck.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A falling-pieces game built around crews that share one bay. `teams: { min: 2, max: 4, optional: true }`,
`screen: 'own'`.

**Keep it our own.** Only the general principle (stow falling pieces, full rows leave) is borrowed. Name,
theme, art, music, the pieces (one to six cells, plus the bulky ones), the bay (16 rows, 9 to 21 columns)
and the crew modes are ours. Don't move it towards the well-known seven pieces, their colours, a 10 × 20
field or that tune.

## Files

| File                                                                    |                                                                                                                |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`shared/games/koffer.ts`](../../../shared/games/koffer.ts)             | contract, the pieces (`KINDS`), `fits` and `landing` for server, client and bot                                |
| [`server/games/koffer/index.ts`](../../../server/games/koffer/index.ts) | `Koffer`: flights, the two modes (`relay`, `together`), points, messages                                       |
| [`server/games/koffer/bay.ts`](../../../server/games/koffer/bay.ts)     | `Bay`: one bay without a network – fall, turn, rest, rows that roll off                                        |
| [`server/games/koffer/pace.ts`](../../../server/games/koffer/pace.ts)   | `cruise`: seconds per row and between pieces – tune the difficulty here                                        |
| [`server/games/koffer/bot.ts`](../../../server/games/koffer/bot.ts)     | the bot; `bestSpot` picks the place with the fewest gaps                                                       |
| [`client/games/koffer/`](../../../client/games/koffer/)                 | `luggage.ts` (pixel art), `stage.ts` (a bay on a canvas), `field.tsx` (shared parts), `host.tsx`, `player.tsx` |

## Flow

```
intro → play (3 s countdown, until a plane is full or one bay is left) → result (9 s) → play … → podium
```

- `RealtimeLoop`, 20 steps a second. The game counts its own seconds (`t`), so a pause just stops it.
- **Only news is sent** (`Bay.news`, `tick`): the bays in which something changed, and of them only that. An
  input is answered with a tick at once.
  - A piece that just falls is not news: its row carries since when and how fast it falls, and the screens
    work out the row themselves (`rowAt`, by the server's clock). The server checks in every step whether
    they still see it where it is and corrects them when it is more than 80 ms off – the relay gets faster,
    the server was busy, the pile changed.
  - The pile is never sent: `rest` says where a piece lies, `load` which rows leave, and the screens stow
    and roll off with the server's own functions (`Hold`, `stow`, `rollOff`).
  - A phone hears only of its own bay, and of the others how full their planes are. A page that shows all
    bays (a PC) says so once with `watch`; with an audience everybody hears everything.
  - The view of a flight stays alive (`state` is a getter): whoever (re)connects, or comes back after a
    pause, gets the bays as they are then.
- Every input names the piece it is for (`id`): a late tap never moves the next piece.
- Pieces in the air ignore each other. When one comes to rest where another one is, the other is lifted
  until it is free (`Bay.rest`).
- After a `load` the client paints the rows that leave and the pile without them; the pile above sinks column by column as the row passes (`BayStage.hang`).
- A cell stores its kind, which neighbours belong to the same piece, and the label (`cellOf`): a piece that
  was cut in two closes its edge.
- `BayStage` paints nothing twice: background with plane, pile, belt, and every piece with its outline are
  pictures of their own, and a frame in which nothing moved draws nothing. All idle belts move on in the same
  frame. A new moving thing has to report itself in `frame`, or it stands still.

## Tests

[`test/koffer.test.ts`](../../../test/koffer.test.ts); the bots play it in
[`test/demo.test.ts`](../../../test/demo.test.ts).
