# Besiedeln – design

Game id `besiedeln` · [Player docs](../../games/besiedeln.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                            |                                                                                                                |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`shared/games/besiedeln.ts`](../../../shared/games/besiedeln.ts)               | rules data (costs, pieces, decks), boards and their graph, the contract                                        |
| [`server/games/besiedeln/engine.ts`](../../../server/games/besiedeln/engine.ts) | `Engine`: the complete rules, turn by turn; strategy helpers for bots and timeouts                             |
| [`server/games/besiedeln/index.ts`](../../../server/games/besiedeln/index.ts)   | `Besiedeln`: clocks, offline players, views, log, achievements, moderator moments                              |
| [`server/games/besiedeln/bot.ts`](../../../server/games/besiedeln/bot.ts)       | the bot: plays from the phone view like a player                                                               |
| [`client/games/besiedeln/`](../../../client/games/besiedeln/)                   | `island.ts` (the pixel-art canvas; `pix.ts`: its pixels), `board.tsx` (shared parts), `host.tsx`, `player.tsx` |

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

## Worlds

The setting `world` (`World`: `island`, the default, or `mars`) changes names and pictures only:
the engine, the bot and the resource and terrain keys (`wood` … `ore`, `forest` … `desert`) are
the same in every world. The server puts it on the `Table` (`table.world`) and picks the moderator
lines and the hidden achievements of the kraken and the easter egg by it (`krakenslayer` and
`pirat`, on Mars `erstkontakt` and `alien`).

- **Texts:** `inWorld(api, table)` (board.tsx), called first thing in every screen, gives an `api`
  whose `t('besiedeln.x')` looks up `besiedeln.mars.x` first. The i18n files hold under `mars`
  only the texts that differ (the resources, terrains, pieces, cards, the robber, the harbours, the
  log lines that name them); a test checks that each overrides an island text with the same
  placeholders, in German and English alike.
- **Pictures:** `island.ts` draws in `table.world`: the sky instead of the sea (`sky()`: depth
  shades, an orange haze at the rim, twinkling stars), Mars's ground (`marsGround`), its objects
  (solar panels, methane vents that puff, ice, craters, rocks, rovers instead of sheep), domes
  (`drawDome`) and astronauts, a dust devil under a dust storm, landers at steel gangways, Phobos
  instead of the ship, shooting stars instead of gulls and dolphins, and a UFO instead of the
  kraken (`drawUfo`: it hovers with a beam; snapped, it zooms off). `sprites(world)` keeps one set
  per world. The icons outside the island (resource cards, build buttons, legend) follow
  `setArtWorld`, which `inWorld` sets.
- **Music:** the host plays the playlist `nordic` on the island and `mars` on Mars: ten electric
  ambience tracks in `client/js/common/music-mars.ts` (pads, sequencer arpeggios with an echo,
  theremin, synth lead, pulse bass, a soft beat, telemetry beeps, radio static, dust wind – no sea),
  written out bar by bar like the Nordic ones and played in the same hall.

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
public counts, turn, open offer, the kraken) and the last 7 log lines; each phone adds its hand,
its development cards (`fresh` until the next turn) and `can` – every legal spot for each piece,
robber tiles, steal victims, playable cards, harbour rates. The phone checks costs itself. Private events:
`stolen` (both sides), `drew`, `error`.

On a big screen (`useWide`: at least 900 × 600 CSS px – a PC, a tablet) the phone page lays out
like the TV: the island (448 × 336, as on the TV) on the left, sticky; on the right the hand,
the moves and the development cards above the seats, bank, offer and log that `board.tsx` shares
with the TV (`SeatRow`, `Bank`, `OfferBox`, `Log`). `#app:has(.bsp.wide)` lifts the player app's
560 px limit. The build buttons are `pieceIconUrl` icons – the island's own `drawHouse` and road
drawing in the seat's colour – in one row; only the big screen shows their costs, the TV has the
`CostLegend`.

The phone has select-then-confirm taps on the island (a ghost piece shows on the chosen corner,
edge or tile; tapping it again builds), zoom (pinch, wheel, buttons) and `api.attention` for its
turn and discards.

`island.ts` puts the picture together in memory and hands it to the canvas in one piece
(`putImageData`), 30 times a second (`TICK_FPS`; sooner when the table or the targets change). The
sprites, plates and icons are `Pix` (`pix.ts`: one 32-bit number per pixel, with `rect`, `draw` and
an `alpha` like a canvas's): copying a few hundred tiny sprites is a matter of memory writes, as
calls of a 2D canvas it was most of the frame. Rules for changes:

- **What never changes is painted once:** the land, piers, signs and most of the sea lie in `ground`,
  the roads are a list of pixels (`drawRoads`, only when one is built).
- **The sea** moves 12 times a second (`WATER_FPS`), and only the pixels that can change are looked
  at (`prepareWater`: surf, swell crests, far dashes; Mars: haze, twinkling stars).
- **Movement goes by time, not by frames:** what drips steadily (rain, smoke) goes by `STREAM_FPS`.
- Scrolled off the screen nothing is drawn.
- The canvas is a CPU canvas (`willReadFrequently`) and never holds a half-drawn picture: on a Pixel
  7 (Chrome) a GPU canvas flickered.

## The kraken

A rare surprise: about every five minutes (`KRAKEN_EVERY_MS` ± 45 s, planned when play starts)
`raiseKraken` puts `table.kraken = {id, edge, dead: null}` on a random coastal edge without a
harbour for `KRAKEN_SHOW_MS` (5 s). The island draws it off that coast in open water
(`krakenSpot`): rising, its tentacles waving, flinching on a hit, sinking in a cloud of ink when
slain, diving when not. The phone counts the taps on it (`onKraken`, before corners and edges);
the third sends `{a: 'kraken', id}` – not a move, anybody may at any time. The first to arrive
slays it: the hidden achievement `krakenslayer`, a log line and a moderator moment; it sinks for
2.5 s, then the next one is planned. A won game cancels it.

Big ships pass by on their own (client only), one at a time every 25–60 s. `findSea` marks the
nodes of a 4 px grid where a ship's whole picture stays `SHIP_CLEAR` (8 px) off the coast, piers
and signs; `route` finds the cheapest way from one edge of the picture to another on it (water
closer than `SHIP_ROOM`, 18 px, costs more, and so does running under the top edge), smoothed and
begun and ended outside the picture. The ship follows it in one of eight headings
(`Sprites.ship`). On Mars Phobos takes the same routes, and shooting stars only streak where they
stay off the planet.

## The easter egg

Once a game, as a random turn between 3 and 10 begins (`EGG_TURNS`, `raiseEgg` in `update`),
`table.egg = {id, dead: null}` sends the Black Pearl across the sea – the two-master in black with
ragged sails (`PEARL_PAL`, `ragged`) – or, on Mars, a flying saucer with blinking lights. The
screens give it a route (`setEgg`) and pace it to cross in `EGG_SHOW_MS` (40 s, shared); the server
takes it off the table after that. One tap on a phone (`onEgg`, before the kraken's and the board's
taps) sends `{a: 'egg', id}` – not a move, anybody may at any time. The first to arrive catches it:
the hidden achievement `pirat` (Mars: `alien`), a log line and a moderator moment; it fires a
broadside (Mars: sparks) and makes off for 3 s. It never comes back that game.

## AI moderator

`ctx.moderate` moments: `seven`, `city`, `monopoly`, `kraken`, `egg` and `over`.

## Tests

[`test/besiedeln.test.ts`](../../../test/besiedeln.test.ts) – board shapes, chips and harbours,
setup in snake order, turn order (out-of-turn moves are refused), production and the robber, the 7,
development cards, trading, the paired turns of 5–6 players, 40 random games to a winner with the
cards always adding up, one game over the network, and the kraken on a fake context (planned,
rising off a coast without a harbour, slain once, diving, cancelled with the game), the easter egg
(not before its turn, caught by the first tap, `pirat` / `alien`, once a game), Mars (the
`world` setting reaches the table, the UFO's own achievement) and the Mars texts (each overrides an
island text with the same placeholders, German and English alike).
[`test/browser.test.ts`](../../../test/browser.test.ts): the TV dice land on the number just
rolled, and three taps on the kraken (found by its colour on the canvas) send the kill once.
