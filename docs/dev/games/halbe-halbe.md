# Halbe-Halbe – design

Game id `halbe` · [Player docs](../../games/halbe-halbe.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A game of measuring by eye, in crews of one or two. `screen: 'own'`,
`teams: { min: 1, max: 4, minPerTeam: 1, maxPerTeam: 2, optional: true }` – one team alone is two friends
without opponents.

## Files

| File                                                                  |                                                                                                              |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [`shared/games/halbe.ts`](../../../shared/games/halbe.ts)             | contract, points, and the knife: `bladeOf`, `clip`, `shareOf`, `moveEnds`                                    |
| [`shared/games/halbe-foods.ts`](../../../shared/games/halbe-foods.ts) | the shapes: `foodShape({ kind, seed })`                                                                      |
| [`server/games/halbe/index.ts`](../../../server/games/halbe/index.ts) | `Halbe`: rounds, who holds which end, the cut, record, achievements                                          |
| [`server/games/halbe/bot.ts`](../../../server/games/halbe/bot.ts)     | the bot: `halving` finds the exact cut through a point, then its hand shakes                                 |
| [`client/games/halbe/`](../../../client/games/halbe/)                 | `paint.ts` (food, board, knife), `garden.tsx` (the TV's scene), `board.tsx` (a cut), `aim.tsx` (the fingers) |

## Flow

```
intro → [ aim → result ] × rounds → podium
```

- **A food is a kind and a seed.** Server and screens work out the same outline from it, so what is measured
  is what is painted, and a view stays tiny. Everything is measured on a board of 100 × 100.
- **The area is exact** (the polygon is clipped, no pixels are counted), then rounded to 0.1 % – points and
  ranking use the rounded number, so a tie on the screen is a tie.
- `aim` messages only keep the server and the partner up to date (every 80 ms while a point moves); `lock` ends
  it. When the time runs out, the ends are cut where they are. Every message names its `round`, so a late one
  never moves the knife of the next food.
- A phone moves its own ends at once and never waits for the server; of the partner's end it believes the
  server only (`useKnife`).
- The ends start below the food: whoever does nothing misses it. The button works once an end has moved.
- Crews swap their ends every round. If one of a pair leaves, the other takes over the end that is still open.
- The result is one view with a `turn` per cut; the screens play it from there with CSS delays (`shownAt`).
  Phones wait with the ranking until the TV has shown the last cut. Achievements wait, too: a message
  before that would give the result away.

## Look

The TV shows a table in a garden, put together from the [kits](../../../server/games/README.md#kit-at-a-glance):
floors and decals (`shared/pixels/`), fence, trees, animals and things on the table (`shared/models/packs/`),
the confetti (`fx`). It is painted once; only four small animals move. Food, board and knife are the game's own.

**A new food** is an entry in `FOODS` and `SKETCHES` (its outline, about −1 … 1, from a random generator), its
colours in `paint.ts` and its name in both i18n files. The test checks its outline over many seeds.

## Tests

[`test/halbe.test.ts`](../../../test/halbe.test.ts); the bots play it in
[`test/demo.test.ts`](../../../test/demo.test.ts).
