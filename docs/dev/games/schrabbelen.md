# Schrabbelen – design

Game id `schrabbelen` · [Player docs](../../games/schrabbelen.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                                |                                                                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [`shared/games/schrabbelen.ts`](../../../shared/games/schrabbelen.ts)               | board and premium squares, the letter sets, `analyze()` (placing rules + scoring), the contract  |
| [`server/games/schrabbelen/engine.ts`](../../../server/games/schrabbelen/engine.ts) | `SchrabbelenEngine`: board, bag, racks – checking, applying and swapping                         |
| [`server/games/schrabbelen/index.ts`](../../../server/games/schrabbelen/index.ts)   | turns, clocks, the review of words (votes, AI), the end, views                                   |
| [`server/games/schrabbelen/bot.ts`](../../../server/games/schrabbelen/bot.ts)       | the bot and `findPlays()`; its words in `words/<lang>.txt`                                       |
| [`client/games/schrabbelen/`](../../../client/games/schrabbelen/)                   | `board.tsx` (board, tiles, review words – TV and phone), `host.tsx`, `player.tsx`, `fixtures.ts` |

## Board and letters

`PREMIUM` is built from one eighth of the board (`EIGHTH`, row ≤ col ≤ 7) mirrored to all eight
symmetries – its own layout: triple words off the corners, a diamond of double words. Index =
`y * 15 + x`.

`LETTER_SETS` holds the standard distribution of 14 languages (Wikipedia, December 2026) as
`letter:count:points`. A tile's letter is a string, so Spanish `CH`/`LL`/`RR` are single tiles
(words are the joined letters). The lobby's default set is `config.lang` (else English); the
setting shows each set as its flag only (`iconOnly`, `LANG_FLAG` → the `flag-<country>` UI icons).

## Placing and scoring

`analyze(board, placed)` is shared by server, phone (live score preview) and bot: one row or
column, no holes (tiles already on the board fill them), the first play covers the middle and has
at least two tiles, later plays touch the board. It returns every word formed (main + cross words)
with its score: letter premiums and word premiums only under new tiles, a blank is worth 0, all
seven tiles add `BINGO` (50). Errors are keys for `player.errors.*`.

## Turn and review

One player after the other (`order`, shuffled). A turn has its clock (`turnEndsAt`, `turnTime`;
offline players pass after 4 s). `play` is checked by the engine; a valid play starts a **review**
(`Review` in the views):

```
doubt ──nobody doubts──────────────────────────────► accept
  │ somebody doubts
  ├─ no AI: majority of voters doubts a word ─────────► result → reject / accept
  └─ AI on: ask (20 s, else majority)
        ├─ AI decides ────────────────────────────────► result → reject / accept
        └─ overrule on: vote (AI verdict pre-selected) ► result → reject / accept
```

- Voters are the other players online when the play was made. `waitFor` ends a stage early when
  all of them answered; `reviewTime` is the deadline. Not answering = no doubt / go with the AI.
- "Majority" is _more than half of the voters_ (with two players the opponent alone decides).
- While the review runs the turn clock is frozen (`freezeTurn`: `turnEndsAt = 0`, `turnLeft`
  keeps the rest). A rejection re-arms it with what was left (`MIN_RETRY_MS` at least) – the clock
  is **not reset**. The rejected words go into the turn's log entry.
- The AI is asked once per review with all doubted words (`ctx.ask`, usage `words`), in English,
  naming the language; it answers JSON (`parseVerdicts`, a missing word falls back to the doubts).
  The settings `aiCheck` / `aiOverrule` exist only when the server has an AI
  (`deps.moderator.llm`), otherwise an info line says the vote decides.

## End

After `rounds` rounds (0 = no limit, the default), when a player is out with an empty bag, or after
`SCORELESS_ROUNDS` × players turns without a score. Racks are subtracted, the player who went out
gets them (`final` in the view, shown 8 s), then the podium.

## Bots

`findPlays` tries every word of the bot's list (`words/de.txt`, `words/en.txt` – small lists of
common words) across the middle or through every tile on the board, both directions, with blanks
for missing letters, and keeps plays whose every word is in the list. The bot lays one of its three
best, swaps or passes; it rarely doubts a word it doesn't know and votes with the AI. In languages
without a list it swaps/passes (and still reviews).

## AI moderator

`ctx.moderate` moments: `play` (big plays and bingos weigh more) and `rejected`.

## Tests

[`test/schrabbelen.test.ts`](../../../test/schrabbelen.test.ts) – board symmetry, set totals,
placing rules and scoring, engine (blanks, swapping), AI answers, the bot, and over the network:
rejection by majority with the clock carried over, the AI deciding, the players overruling it.
