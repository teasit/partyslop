# Rauswurf! – design

Game id `ludo` · [Player docs](../../games/rauswurf.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                  |                                                                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`shared/games/ludo.ts`](../../../shared/games/ludo.ts)               | board geometry, table sizes, `pickMove` (server, TV, phones and bots) and the contract     |
| [`server/games/ludo/engine.ts`](../../../server/games/ludo/engine.ts) | `LudoEngine`: the rules of one board                                                       |
| [`server/games/ludo/index.ts`](../../../server/games/ludo/index.ts)   | `Ludo`: seating, parallel boards, turn timers, views, achievements                         |
| [`client/games/ludo/`](../../../client/games/ludo/)                   | `board.tsx` (board + die, shared by TV and phone), `host.tsx`, `player.tsx`, `fixtures.ts` |
| [`public/games/ludo/ludo.css`](../../../public/games/ludo/ludo.css)   | styles                                                                                     |

## Geometry

The board is an 11 × 11 grid. The 40 track fields run clockwise from seat 0's start field
(`TRACK_XY`); seat 0's quarter is written out once and rotated by 90° for seats 1–3, as are the
houses (`HOUSE_XY`) and goals (`GOAL_XY`). Seats: 0 red (left), 1 blue (top), 2 green (right),
3 yellow (bottom).

A piece's position is relative to its owner: `HOME` (−1), `0…39` steps on the track (0 = own
start field), `40…43` the goal fields. `absField(seat, pos)` maps a track position to the shared
field – that is where captures and blocking are decided. `cellOf(seat, piece, pos)` gives the
grid cell for drawing.

## Engine

`LudoEngine` holds one board: `pieces` per seat, whose `turn`, the `die`, `phase` (`roll` →
`move` → next turn, `wait` in between) and `tries`. `legalMoves(seat, d)` applies the forced moves
in order: a six must bring a piece out (if the start field isn't blocked by an own piece), then the
start field must be cleared while pieces wait in the house, then – with `mustCapture` – only
captures. Into the goal only with the exact count and without jumping over own pieces.

`roll()` returns `next`: `move` (choose a piece), `again` (a six without a move, or tries left) or
`pass`. `move()` returns `again` after a six. Three tries are given when no piece is on the track
and the goal pieces are packed in (`stuck`). A board is `over` when the first player is home
(`until: 'first'`) or when one player is left (`until: 'all'`).

## Parallel boards

`tableSizes(n)`: up to four players on one board, five to eight on two (`[ceil(n/2), floor(n/2)]`).
`seatsFor(n)`: two players sit opposite (seats 0 and 2). Every board has its own timer (`arm(b)`):
`turnTime` to roll or choose, 1.5 s for an offline player, 1.1 s when only one move is possible;
then the server rolls or makes the `pickMove` move (capture > into the goal > out of the house >
the piece furthest ahead). The TV shows all boards in one `play` view; each phone gets only its
board and its `act`.

## AI moderator

`ctx.moderate` moments: `capture` and `home` (a player brought all pieces home).

## Tests

[`test/ludo.test.ts`](../../../test/ludo.test.ts) – geometry (closed track, no overlapping cells),
table sizes, coming out with a six and rolling again, clearing the start field, three tries,
capturing and blocking, the goal rules, mandatory capture, winning, random games always end
(never two pieces on one field), and two end-to-end games over the network (seven players on two
boards up to the podium; two players opposite each other).
