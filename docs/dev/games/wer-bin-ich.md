# Wer bin ich? – design

Game id `whoami` · [Player docs](../../games/wer-bin-ich.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                                |                                                                                                              |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [`shared/games/whoami.ts`](../../../shared/games/whoami.ts)                         | contract: `WhoAmIHostView` (`intro`, `play`, `reveal`), `WhoAmIPlayerView`, `Guess`, `Solved`, `WhoAmIPhase` |
| [`server/games/whoami/index.ts`](../../../server/games/whoami/index.ts)             | `WhoAmI`, `pointsFor`, `speedBonus`                                                                          |
| [`server/games/whoami/figures.ts`](../../../server/games/whoami/figures.ts)         | figure file parser, answer matching (`answerVariants`, `matchesFigure`), name mask                           |
| [`server/games/whoami/faces.ts`](../../../server/games/whoami/faces.ts)             | `faceOf`: crops a figure's own picture (`bild:`), served at `/media/faces/<id>.png`                          |
| [`client/games/whoami/`](../../../client/games/whoami/)                             | `host.ts` (question-mark avatar, hints, letter tiles), `player.ts`                                           |
| [`client/games/whoami/costumes.ts`](../../../client/games/whoami/costumes.ts)       | what each archetype wears: shop items and own pieces (`COSTUMES`); `figure.ts` makes the avatar of it        |
| [`client/games/whoami/costume-art.ts`](../../../client/games/whoami/costume-art.ts) | the own pieces, drawn in code when a figure wears them                                                       |

## Flow (`WhoAmIPhase`)

```
intro → [figure: hint 1 → hint 2 → … → letters (one per letterTime) → reveal (9 s)] × figures → done
```

- `nextStep()` shows the next hint every `hintTime` seconds. `checkAllTried()` skips ahead (after
  1.2 s) when everybody still guessing has used their try for this hint.
- After the last hint `nameMask(name)` covers the name except the first letter of every word;
  `popLetter()` uncovers one letter at a time (faster once nobody is left to guess). When the name
  is complete and nobody got it, nobody scores.
- The figure always runs to the end, also when everybody solved it.
- A guess (`{ a: 'guess', text }`, max 60 characters) is one try per step. Correct guesses are
  shown without text on the TV (`Guess.ok`), wrong ones with text.

## Rules in code

- `pointsFor(step, hints)` = `hints − step + 2` during the hints, 1 in the letter round.
- `speedBonus(order)` = 3 / 2 / 1 for the first three correct players of a figure.
- `matchesFigure(guess, fig)`: small typos (Levenshtein), extra words around the name ("angela
  dorothea merkel"), aliases (`auch:`) and the surname alone if it has 5+ letters.

## Costumes

The reveal shows a generic person, never a portrait: `typ:` names one of the `ARCHETYPES`
(`shared/games/whoami.ts`) and the server sends it as `look` with the reveal – not earlier, it
would be a hint. `figureLook` (`client/games/whoami/figure.ts`) turns it into an avatar look: shop items by id, plus the game's own
pieces, which `addCostumes` puts into the avatars' catalog without the shop knowing them.
A new archetype is a line in `ARCHETYPES`, one in `COSTUMES` and, if needed, a piece in
`costume-art.ts` (front view only).

A picture next to the figure file (`bild:`) becomes the face: `faceOf` crops it to 96 px while the
intro runs and caches it in `<DATA_DIR>/cache/faces`; hats, hair and glasses are left out then. The
TV uses `avatarEl(p, { head: 'mystery' })` while guessing.

## Content

`loadFigureSets` – built-in [`content/de/figures/`](../../../content/de/figures/) + `/figures`; block format (`= Name`,
`auch:`, `typ:`, `bild:`, `ausschnitt:`, `- hint`). `pickFigures` prefers figures the VIP hasn't
played yet.

## AI moderator

`ctx.moderate` moments: `solved` and `reveal`; the name is passed as a secret, so the spoiler filter keeps it out of comments while others still guess. Besides these, the core offers a welcome and the podium.

## Tests

[`test/whoami.test.ts`](../../../test/whoami.test.ts) – parser, matching, mask, points;
[`test/e2e.test.ts`](../../../test/e2e.test.ts).
