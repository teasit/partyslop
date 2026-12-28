# Turmsturm – design

Game id `siege` · [Player docs](../../games/turmsturm.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A tower defense of two teams with swapped sides, in the spirit of the classic path-and-building-site
games – name, art, maps, numbers and rules are our own. The defenders only build, the attackers only
send, and the attackers always win: the score is how long the castle held. `beta: true`,
`screen: 'own'` (playable on phones alone), teams `{ min: 2, max: 2, minPerTeam: 1 }`, 2–10 players.

## Files

| File                                                                      |                                                                                                                                                                                                   |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/siege.ts`](../../../shared/games/siege.ts)                 | **the rules and the contract**: the maps (paths, building sites, ponds in cells of 32 px), monsters, towers, gold, waves, path openings, the wire format, views, messages, events                 |
| [`server/games/siege/world.ts`](../../../server/games/siege/world.ts)     | `World`: one half – plain state + `step(dt, now) → WorldEvent[]`, no timers, no I/O. Gold, buying (`buy`, `sell`, `ask`, `vote`), monsters, soldiers, towers, openings, the end                   |
| [`server/games/siege/bot.ts`](../../../server/games/siege/bot.ts)         | `plan()`: one decision for either side; `siegeBot` (`GameDef.bot`) plays by it                                                                                                                    |
| [`server/games/siege/index.ts`](../../../server/games/siege/index.ts)     | `Siege`: intro, half, result, swapped half, result; `cleanAct()` checks an action field by field; views at most every 250 ms and only when changed, monsters as `tick` events 10 times per second |
| [`client/games/siege/sprites.ts`](../../../client/games/siege/sprites.ts) | the pixel art in code: monsters, soldiers, towers, the castle                                                                                                                                     |
| [`client/games/siege/scene.ts`](../../../client/games/siege/scene.ts)     | `SiegeStage`: the field (PixiJS, 640×360 scaled), the same on the TV and on the phones; floor and paths from `shared/pixels/`; bars and shots are `Quads`                                         |
| [`client/games/siege/field.tsx`](../../../client/games/siege/field.tsx)   | `Field`: the stage with its labels and, on the phone, the tap targets of the building sites and paths                                                                                             |
| [`client/games/siege/host.tsx`](../../../client/games/siege/host.tsx)     | TV: intro with the teams, the battle, the result of a half                                                                                                                                        |
| [`client/games/siege/player.tsx`](../../../client/games/siege/player.tsx) | phone (`PictureColumns`, upright and sideways) and PC (`WideFrame`): the field, the controls of both sides, the 🤝 question                                                                       |

Paying together is [`shared/kit/pool.ts`](../../../shared/kit/pool.ts), the same as the age-up of
Epochenschlacht.

## Rules worth knowing

- **It always ends.** Free monsters come with every wave and all of them get tougher by `FURY` per
  wave. A half without attackers still ends after 4 to 7 minutes.
- **Paths open anyway** (`OPENINGS`): buying one is a head start of 3 to 4 waves.
- **Gold is per team, split between the online players**, so 2 against 3 is fair; `crowd()` gives
  both teams 30 % more per player beyond the first of the bigger team.
- **One question per team at a time.** The act is checked again when the vote is over: if the site
  was taken meanwhile, nobody pays.
- The second half ends as soon as the time to beat is beaten (`target`).

## Balance notes

From headless bot-against-bot runs of `World` on all maps (1 v 1, 3 v 3, 3 v 2, 5 v 5):

| Length | One half lasts |
| ------ | -------------- |
| short  | 2.6–3.3 min    |
| normal | 3.2–5.2 min    |
| long   | 4–7.4 min      |

At most about 60 monsters were on the field at once (`UNIT_CAP` 110). Defenders who do nothing last
under a minute. `test/siege.test.ts` keeps the limits: after any change of a number, run it.
