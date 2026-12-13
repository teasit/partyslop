# Besiedeln – design

Game id `besiedeln` · [Player docs](../../games/besiedeln.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                            |                                                                                          |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [`shared/games/besiedeln.ts`](../../../shared/games/besiedeln.ts)               | rules data (costs, pieces, decks), boards and their graph, the contract                  |
| [`server/games/besiedeln/engine.ts`](../../../server/games/besiedeln/engine.ts) | `Engine`: the complete rules, turn by turn; strategy helpers for bots and timeouts       |
| [`server/games/besiedeln/index.ts`](../../../server/games/besiedeln/index.ts)   | `Besiedeln`: clocks, offline players, views, log, achievements, moderator moments        |
| [`server/games/besiedeln/bot.ts`](../../../server/games/besiedeln/bot.ts)       | the bot: plays from the phone view like a player                                         |
| [`client/games/besiedeln/`](../../../client/games/besiedeln/)                   | `island.ts` (the pixel-art canvas), `board.tsx` (shared parts), `host.tsx`, `player.tsx` |

## Boards

`makeBoard(players, kind, rng)` builds the tiles, chips and harbours:

- `classic` (default): rows 3-4-5-4-3 (`SMALL`, 2–4 players) or 3-4-5-6-5-4-3 (`LARGE`, 5–6
  players, two deserts). Terrains are shuffled; the number chips are laid in the fixed order of the
  rules, counter-clockwise in a spiral from a corner, skipping deserts. Of the six corners the one
  with the best `chipScore` is taken (no 6/8 next to each other, few equal neighbours, no corner with
  too many pips).
- `island`: the same tiles grown into a random island shape (`islandShape`), the chips shuffled
  until 6 and 8 don't touch.

Harbours (`placeHarbors`) go on coast edges spread evenly around the island, never two on one
corner; 4 (5) generic 3 : 1 and one 2 : 1 per resource (two for wool on the large board).

`graphOf(hexes)` gives the corners (`vx`, `vy` in half units, `vHex`, `vAdj`, `vEdge`) and edges
(`eV`, `eHex`), plus per tile its corners (`hV`). Corners and edges are sorted by position, so the
same tiles always give the same numbers – the server, the phones, the TV and the bots agree on
every index. `harborsAt` maps each corner to its harbour.

## Engine

`Engine` holds the whole game: buildings per corner (`vb`: seat·2, +1 for a city), roads per edge,
the robber, hands, development cards (`at`: the turn they were bought in), the bank and the deck.
`act(seat, msg)` checks **who may act** before anything else – only `actor` (setup: the snake
order; otherwise Stein 1, in part 2 Stein 2), except the discards on a 7 (`discards`: who owes how
many) and answers to an open offer. Every message is validated (phase, position, costs, pieces
left) and returns `{ok}` or `{ok: false, error}`; what happened is pushed to `events`.

Phases: `setup` → `roll` → `main` (build, trade, cards, end) with the detours `discard` → `robber`
→ `steal` (a 7 or a knight) and `roads` (road building card). A knight before the roll returns to
`roll`. `endTurn` goes from part 1 to part 2 when there is a Stein 2 (5–6 players: three seats
on), then both move on by one.

Rules worth knowing: production with the bank shortage rule; the longest road is a DFS that doesn't
pass through other players' buildings, kept on a tie, set aside when nobody is clearly longest
after a broken road; the largest army needs 3 knights and is taken over only by more; the goal
counts only for players on turn (`checkWin`: Stein 1 first) and includes hidden point cards.

`autoMove()` finishes a turn when the time is up (setup: `bestSpot` / `bestRoad`; roll; robber:
`robberTarget`; steal from the richest; end) and `autoDiscard` gives back what a hand has most of.

## Clocks

`Besiedeln` arms one clock per actor and turn part (`clockKey`): `turnTime`, at most 60 s for a
setup step, 4 s for an offline player. On a 7 the discarders get 30 s of their own; the actor's
remaining time is paused and resumed afterwards. Deadlines live on the game object (`endsAt`,
`discardEndsAt`) so a pause shifts them.

## Views

Everybody gets the same `Table` (tiles, buildings, roads, robber, dice, bank, deck, seats with
public counts, turn, open offer); the TV adds the last 7 log lines, each phone its hand, its
development cards (`fresh` until the next turn) and `can` – every legal spot for each piece, robber
tiles, steal victims, playable cards, harbour rates. The phone checks costs itself. Private events:
`stolen` (both sides), `drew`, `error`.

The phone has select-then-confirm taps on the island (a ghost piece shows on the chosen corner,
edge or tile; tapping it again builds), zoom (pinch, wheel, buttons) and `api.attention` for its
turn and discards.

`island.ts` draws every frame into an off-screen canvas and copies the finished frame to the
visible one in one go; all its canvases are CPU canvases (`ctx2d`: `willReadFrequently`). On a
Pixel 7 (Chrome) the GPU canvas showed half-drawn frames – only the ground, or some of the pieces –
flickering every frame. The sea is written with `putImageData` only when it moves (12 fps), into
its own layer.

## AI moderator

`ctx.moderate` moments: `seven`, `city`, `monopoly` and `over`.

## Tests

[`test/besiedeln.test.ts`](../../../test/besiedeln.test.ts) – board shapes, chips and harbours,
setup in snake order, turn order (out-of-turn moves are refused), production and the robber, the 7,
development cards, trading, the paired turns of 5–6 players, 40 random games to a winner with the
cards always adding up, and one game over the network.
