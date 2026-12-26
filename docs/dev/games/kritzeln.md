# Kritzeln – design

Game id `draw` · [Player docs](../../games/kritzeln.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                      |                                                                                                                        |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/draw.ts`](../../../shared/games/draw.ts)                   | contract: `DrawHostView`, `DrawPlayerView` (roles `drawer` / `guesser`), `DrawAudienceView`, `DrawStream`              |
| [`shared/draw-core.ts`](../../../shared/draw-core.ts)                     | drawing operations (`DrawOp`, `PaintOp`), shared by phone, TV and server                                               |
| [`server/games/draw/index.ts`](../../../server/games/draw/index.ts)       | `Draw`, `guessPoints`, `drawerPoints`, letter hints                                                                    |
| [`server/games/draw/words.ts`](../../../server/games/draw/words.ts)       | word lists: `parseWordFile`, `loadWordSets`, `ANSWER_MATCH` (shared with the bot)                                      |
| [`server/games/draw/bot.ts`](../../../server/games/draw/bot.ts)           | the bot (used by [`botbrain.ts`](../../../server/botbrain.ts)): draws from the sketchbook, guesses from the word lists |
| [`server/games/draw/sketches.ts`](../../../server/games/draw/sketches.ts) | the bot's sketchbook: about 240 sketches of lines and fills, `place()` puts one on the canvas                          |
| [`server/drawings.ts`](../../../server/drawings.ts)                       | saving a turn's picture as PNG to `/drawings`                                                                          |
| [`client/js/common/draw.ts`](../../../client/js/common/draw.ts)           | the drawing pad                                                                                                        |
| [`client/games/draw/`](../../../client/games/draw/)                       | `host.ts`, `player.ts`                                                                                                 |

## Live drawing

The drawer's phone sends drawing operations (`{ a: 'draw', ops }`), the server validates them
(`onOps`), appends them to the turn's operation log and broadcasts them as a fire-and-forget
`DrawStream` event `{ e: 'ops' }` to the TV and every phone. A screen that (re)connects asks with
`{ a: 'sync' }` and gets `{ e: 'sync', ops }` – the whole drawing – so views stay small and the
picture is never part of a view. All screens render the same ops with `draw-core.ts`.

The eraser is a line in the paper's white, no op of its own. Zoom (`ZoomView`) is only the drawer's
view, nothing of it is sent. A pinch begins with one finger, so its stroke may be out already: a
second finger within 300 ms takes it back with an undo op, later the stroke stays. The fill bucket
fills when the finger lifts.

A guesser's phone keeps the picture in view while typing: `useKeyboardFit` (`/js/ui/layout.js`)
fits the screen above the keyboard, `.kb-fit .drp-watch` in `draw.css` gives the picture the room
that is left (sideways: picture and field side by side).

## Flow

```
intro → turn: choose word (15 s) → draw (drawTime) ─(time up / all guessed)→ end (7 s) → next drawer …
                                          └─ all guessed, extraTime > 0: offer (5 s) ─("Let me Paint!")→ paint (extraTime) → end
```

- `nextTurn()` rotates the drawer; every player draws once per round. `choices` fresh words are
  offered (content tracking, no word twice per game); without a choice after 15 s a random one is
  taken. Small custom lists run out: then words may repeat.
- `hint()` reveals letters over the drawing time in `hintOrder(word)`, never all of them (at most
  all but two, or half of short words); `maskWord` builds the `_ _ e _` view.
- `onGuess`: correct guesses (`sameAnswer` with the alternatives) score and are hidden in the feed;
  near misses return "knapp daneben!" to the guesser only. The audience guesses along without
  points (`onAudience`).
- `checkDone()`: everybody guessed → with `extraTime` (select `'0'`/`'10'`/`'30'`/`'60'`, default
  10 s) the turn stays in `draw` with `extra: 'offer'` for 5 s; the drawer's `{ a: 'paintOn' }`
  (`paintOn()`) switches to `extra: 'paint'` and moves `endsAt` by the extra time. Hints and the
  moderator's looks stop. Guess points use the drawing time (`total`), never the moved `endsAt`.
- `save(pid)`: VIPs can save the finished picture (`server/drawings.ts`, 768×576 PNG).

## Rules in code

- `guessPoints(left, total, order)` = 50 + 250 × remaining share of the time + 50 for the first
  correct guess.
- `drawerPoints(guesserPoints, possible)` = average of the guessers' points × (0.5 + 0.5 × share of
  players who got it).

## Bots

No AI model, no tokens: a bot only sees the phone views (and `close` events), like a player.

- **Drawing.** Of the words on offer it takes one that is in its sketchbook (`sketches.ts`: lines
  and fills in a 192×144 frame, looked up by any of its `names`, case-insensitive). `place()` scales
  it to 80–100 % of the canvas, moves and maybe mirrors it; the bot sends it op by op over about
  half the drawing time, a short pause after every stroke. A fill that would leak (checked on its
  own copy of the picture) is left out. None of the words is in there: random scribbles. Everybody
  guessed before it was done: it takes "Let me Paint!" and finishes.
- **Guessing.** It knows the word lists: those of the chosen sets (the phones' intro view carries
  `sets`, only for this), else every set but 18+. It keeps the words that fit the mask, crosses out
  every wrong guess in the feed (the game's own `sameAnswer` check) and the words drawn before in
  this game, and guesses among the rest – the fewer are left, the likelier (`odds()`), hardly at
  all in the first third of the time (there's no picture yet), more after a new letter or when
  others got it.
- **Like a human.** Every bot has its own skill (how soon it dares, how many words it doesn't think
  of at first, how many guesses per turn) and its own typo rate (`typo()`: always "knapp
  daneben!"); after "knapp daneben!" it types the word again right away. In the audience it stops
  once only one word is left: it never hears whether it was right.

Adding a sketch: a `sk([names…], steps)` entry in `sketches.ts`, outlines before the fills next to
them. `test/draw-bot.test.ts` places every sketch at the extremes of `randomPlacement()` and fails
on ops the server would change and on fills that leak.

## AI moderator

Kritzeln is the moderator's main game: `turnStart`, two looks at the picture per turn
(`moderateDrawing`, with `image` = a lazily rendered PNG and `wrongGuesses`), `firstGuess` and
`turnEnd`. The word and its alternatives are passed as `secrets` – the spoiler filter removes them
from every comment.

## Tests

[`test/games.test.ts`](../../../test/games.test.ts) (scoring, hints, parser),
[`test/draw-bot.test.ts`](../../../test/draw-bot.test.ts) (sketchbook, word-list solver, bot as
drawer and guesser), [`test/moderator.test.ts`](../../../test/moderator.test.ts) (secrets never
spoken).
