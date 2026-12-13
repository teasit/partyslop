# 🔤 Schrabbelen

> Lay letters, doubt words! A word tile game without a dictionary – the table decides.

| Players | Teams | Audience           | Pause |
| ------- | ----- | ------------------ | ----- |
| 2–6     | –     | late joiners watch | ✔    |

## How to play

Everyone has **seven letter tiles** on their phone. Take turns laying a word on the 15×15 board on
the TV: all new tiles in one row or column, without gaps, joined to the tiles already there. The
first word goes across the middle ★.

Every word the new tiles form counts: the main word and every cross word. Coloured squares under a
new tile double or triple its letter (**2B / 3B**) or the whole word (**2W / 3W**); the middle
square doubles the first word. All seven tiles in one turn: **+50**. A **blank** (joker, shown
with a `?`) stands for any letter you pick and is worth nothing.

Instead of laying you may **swap** tiles (while the bag still holds at least seven) or **pass**.

On the phone: tap a tile, then a square (tap a laid tile to take it back). The phone shows what the
play would score and why it isn't allowed yet; the TV shows what you lay out while you do it.
🔍 zooms the board.

### Real word? The table votes

There is no dictionary. After every play the other players see the new words and get a few
seconds (_Zeit zum Anzweifeln_, 5 s by default) to **doubt** them. Nobody doubts → the play counts at once.

- If **more than half** of the other players doubt a word, it is thrown out: the tiles go back to
  the rack and the player **tries again**. The turn clock stands still while the others look, and
  it is **not reset** after a rejection – it goes on with the time that was left (at least 5 s).
- Not enough doubts → the play counts (the player gets the _Echt jetzt!_ achievement).

### With an AI (optional)

When the server has an AI key ([AI moderator](../ai-moderator.md)), the host can switch on:

- **KI prüft angezweifelte Wörter** – as soon as _any_ player doubts a word, the AI checks it and
  decides. If the AI doesn't answer within 20 s, the vote decides as above.
- **Spieler können die KI überstimmen** – the AI's verdict is only a suggestion: everybody votes
  on the doubted words with the AI's verdict pre-selected, and the majority decides (who doesn't
  vote goes with the AI).

### The end

By default the game ends when the bag is empty and somebody has laid their last tile (or after a
chosen number of rounds), or after two rounds in which nobody scored. Tiles left on a rack count against their
player; whoever went out gets everybody's leftovers on top.

## Letters

The letter set follows the language picked by its **flag** in the lobby (the name shows as a
tooltip; default: the server's `GAME_LANG`). The tile counts and
points are the standard distributions listed on
[Wikipedia](https://en.wikipedia.org/wiki/Scrabble_letter_distributions):

German (102 tiles), English (100), French (102), Spanish (100, with CH, LL and RR tiles), Italian
(120), Dutch (102), Portuguese (120, three blanks), Polish (100), Swedish (100), Danish (101),
Norwegian (100), Finnish (101), Czech (100) and Turkish (100).

## Settings

| Setting                           | Default                | Range                        |
| --------------------------------- | ---------------------- | ---------------------------- |
| Sprache der Buchstaben            | the server's language  | 14 languages, picked by flag |
| Länge                             | until the bag is empty | 5, 8 or 12 rounds            |
| Zeit pro Zug                      | 60 s                   | 30–300 s                     |
| Zeit zum Anzweifeln               | 5 s                    | 3–30 s                       |
| KI prüft angezweifelte Wörter     | off                    | only with an AI key          |
| Spieler können die KI überstimmen | off                    | only with an AI key          |

---

Developers: [how Schrabbelen is built](../dev/games/schrabbelen.md).
