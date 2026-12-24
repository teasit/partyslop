# Blaumacher – design

Game id `stroop` · [Player docs](../../games/blaumacher.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A reaction game on the Stroop effect, everybody against everybody, `screen: 'own'`.

## Files

| File                                                                    |                                                                                               |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`shared/games/stroop.ts`](../../../shared/games/stroop.ts)             | contract, colours and palettes, points                                                        |
| [`server/games/stroop/index.ts`](../../../server/games/stroop/index.ts) | `Stroop`: stages, signs, messages                                                             |
| [`server/games/stroop/signs.ts`](../../../server/games/stroop/signs.ts) | drawing signs and buttons, time, points – the rules without a network                         |
| [`server/games/stroop/bot.ts`](../../../server/games/stroop/bot.ts)     | the bot: slower and less sure from stage to stage                                             |
| [`client/games/stroop/`](../../../client/games/stroop/)                 | `sign.tsx` (question, sign, buttons – shared), `host.tsx`, `player.tsx` (phone and PC layout) |

## Flow

```
intro → stage (rule + example) → [ ready → sign → sign with `answer` ] × signs → scores → next stage …
```

- **`ready` and `sign` are two screens on purpose.** A phone measures a reaction from the moment a view
  with a new key appears (`shown`), so the sign needs a key of its own; and the sign is never sent before
  its time. `ready` lasts 1.3–2.2 s at random, so nobody can count along.
- Reaction times are `ctx.elapsed`, the deadline is `ctx.actedAt` ≤ `endsAt` plus `ctx.grace()`.
- `no`, the running number of the sign, comes back with every answer: a tap meant for the sign before
  is not taken as the one try for this one.
- The buttons react on the way down (`pointerdown`), not on release.
- Letters and background never have the same colour. While only the letters are asked for, word and
  letters agree now and then (1 in 6) – otherwise "never what it says" would rule out a button. In stage 3
  all three differ, so that every question has exactly one answer.
- Achievements are collected and unlocked with the standings: on a phone the message would lie over
  the next question.
- The word is as big as its sign allows (container units and its number of letters), as "SCHWARZ" is more
  than twice as long as "ROT".

## Tests

[`test/stroop.test.ts`](../../../test/stroop.test.ts); the bots play it in
[`test/demo.test.ts`](../../../test/demo.test.ts).
