# Epochenschlacht – design

Game id `epochen` · [Player docs](../../games/epochenschlacht.md) · general module contract:
[Writing a game](../../../server/games/README.md)

A team tower defense on one lane, in the spirit of the classic "age" lane battlers – the name,
art, music, numbers and rules are our own. Two teams of up to four, always even (AI commanders fill
the smaller team), every player with their own gold, stacks, special cooldown, troop upgrades and
one turret slot. Server-side simulation at 20 steps per second. `pausable: false`, `beta: true`,
teams `{ min: 2, max: 2, minPerTeam: 1 }`, 2–8 players.

## Files

| File                                                                          |                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/epochen.ts`](../../../shared/games/epochen.ts)                 | **the rules and the contract**: ages, unit stats, prices, turrets (`turretNext`, upgrade = sell and rebuild), `ageUpShares()`, roles, the clock, the wire format, views, messages, events                                                                   |
| [`server/games/epochen/world.ts`](../../../server/games/epochen/world.ts)     | `World`: the battle – plain state + `step(dt, now) → WorldEvent[]`, no timers, no I/O. Gold (front-line bonus, wallet cap overflow), stacks and auto-send, troops walking and fighting, turrets, squads, the age-up vote, the escalation and the last stand |
| [`server/games/epochen/ai.ts`](../../../server/games/epochen/ai.ts)           | `aiPlan()`: one decision for the AI commanders and the bots – never proposes an age-up, always votes yes                                                                                                                                                    |
| [`server/games/epochen/index.ts`](../../../server/games/epochen/index.ts)     | `Epochen`: teams (filled up with AIs), intro, the roles phase (`ROLES_MS`, ends when every human has one; `{a:'role'}` only there), the realtime loop, views (TV at most every 500 ms, phones every 250 ms – only when changed), scoring                    |
| [`server/games/epochen/bot.ts`](../../../server/games/epochen/bot.ts)         | `epochenBot` (`GameDef.bot`): a free role on the roles screen, then `aiPlan()` once a second                                                                                                                                                                |
| [`client/games/epochen/sprites.ts`](../../../client/games/epochen/sprites.ts) | the pixel art in code: 15 troops, 5 turrets, 5 bases with four turret slots each; team colours from the lobby                                                                                                                                               |
| [`client/games/epochen/scene.ts`](../../../client/games/epochen/scene.ts)     | `EpochenStage`: the lane on the TV (PixiJS, 640×270 scaled up), backdrop (dusk from the modern age on), bases, turrets, troops, shots per age, puffs; bars, shots and puffs are stretched white pixels from a pool (`Quads`)                                |
| [`client/games/epochen/host.tsx`](../../../client/games/epochen/host.tsx)     | TV: intro with the teams, the roles filling in with the countdown, the battle with team panels, clock, banners, labels; the music follows the highest age (`switchMusic`)                                                                                   |
| [`client/games/epochen/player.tsx`](../../../client/games/epochen/player.tsx) | phone, upright with everything on one screen (sideways: the same in two columns, CSS only): the roles screen; troops, gold, upgrades, turret, the age-up, pings, the vote                                                                                   |
| [`client/games/epochen/dock.tsx`](../../../client/games/epochen/dock.tsx)     | PC: the command bar under the TV picture (`usePadSession` with `desk: 'dock'`) and the roles bar on the roles screen; the keys are in `player.tsx`, in the bar's order                                                                                      |
| [`client/js/common/music-ages.ts`](../../../client/js/common/music-ages.ts)   | five tracks each for the stone age, the middle ages, gunpowder and modern; the future plays `rave`                                                                                                                                                          |

## Balance notes

The numbers come from headless AI-against-AI runs of `World` (2 v 2 and 4 v 4, short length):

- Equal teams end in 2–9 minutes, either side wins; a team that ages up while the other doesn't
  wins nearly always within 4–8 minutes.
- At most 24 troops per team on the lane (`UNIT_CAP`): full stacks wait instead of piling up.
- Regular troops do half damage to bases (`siege 0.5`), specials three times – bases (3000 + 1000
  per age) fall to pushes with specials, not to a trickle.
- Ranged troops don't block their own melee and specials, which step past them to the front.
- Ranged troops **stack**: one behind a ranged troop walks onto its spot (never past it), so a pile
  shoots at once. With a queue, two ranged lines facing each other at their range had only their
  front troop in range – the lines stood still, and a troop walking in met the whole queue at
  once. 2 v 2 AI battles used to run into the end of the clock; with stacking a base falls after
  12–14 minutes. The TV fans a pile out a little (3 px back per troop, rows of four).
- Turrets do 30/42/58 damage per shot (× 1.6 per age), less against later ages (−40 % per age).
