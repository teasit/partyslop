# Buddelfunk – design

Game id `buddel` · [Player docs](../../games/buddelfunk.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A word-association game for two teams (`teams: { min: 2, max: 2, minPerTeam: 2 }`), `screen: 'own'`.

## Files

| File                                                                    |                                                                                                    |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`shared/games/buddel.ts`](../../../shared/games/buddel.ts)             | contract and constants (field size, treasures, points)                                             |
| [`server/games/buddel/index.ts`](../../../server/games/buddel/index.ts) | `Buddel`: rounds, turns, messages                                                                  |
| [`server/games/buddel/field.ts`](../../../server/games/buddel/field.ts) | `drawMap`, `checkClue` – the rules without a network                                               |
| [`server/games/buddel/words.ts`](../../../server/games/buddel/words.ts) | word files                                                                                         |
| [`server/games/buddel/bot.ts`](../../../server/games/buddel/bot.ts)     | the bot; `botClue` picks a keyword that fits own treasures and not the badger                      |
| [`client/games/buddel/`](../../../client/games/buddel/)                 | `field.tsx` (hills, pixel art, radio log – shared), `host.tsx`, `player.tsx` (phone and PC layout) |

## Flow

```
intro → field: clue (clueTime) → dig (digTime) → clue (the other crew) … → over (14 s) → next round …
```

- One view, `field`, for a whole round: `phase` changes, the `key` (`r1`) stays.
- **The map is secret.** `field()` holds only what everybody may see; `broadcast()` adds `map` for the
  two navigators. The TV never gets it.
- Two steps to dig: `mark` (shown to everybody), then `dig` – accepted only for the hill the
  player points at, so a late tap can't dig up another one.
- Deadlines: `endsAt` plus `ctx.grace()`; messages count by `ctx.actedAt`. No clue in time, or no dig: the
  other crew's turn.
- A phone that sleeps is no reason to change anything: only after `AWAY_MS` (25 s) another navigator
  takes over, or – with fewer than two players left in a crew – the round ends (`left`).

## Client

On a big screen `player.tsx` uses `WideFrame` (`fill`) and `useKeys`; on phones `PictureColumns`: 3 × 8
hills upright, 4 × 6 sideways. The hills are numbered, as the order is the same everywhere but the
columns aren't. Each crew has its own treasure picture, not just its own colour.

## Tests

[`test/buddel.test.ts`](../../../test/buddel.test.ts); the bots play it in
[`test/demo.test.ts`](../../../test/demo.test.ts).
