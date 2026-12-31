# 🕵️ Wer bin ich?

> One hint after the other – who guesses the mystery figure first?

| Players | Teams               | Audience | Pause |
| ------- | ------------------- | -------- | ----- |
| 1–24    | optional: 2–4 teams | –        | ✔     |

## How to play

A mystery figure (pop culture, music, film, politics, fiction, sports legends …) is described
hint by hint while a question-mark avatar waits on the TV.

- Hints come from hard to easy, one every _Zeit pro Hinweis_ seconds. Each player has **one guess
  per hint**. A correct guess is hidden from the others (the TV only shows "hat's erraten") and
  the round goes on. When everybody still guessing has used their try, the next hint comes right
  away.
- After the last hint the name is shown as initials (`F______ M______`) and the remaining letters
  pop in one at a time – one last try per player. If the name is complete and nobody got it,
  nobody scores.
- At the end the figure is revealed: a generic person of its kind in costume – a baroque wig and
  a frock coat for Newton, a microphone for a singer – not a portrait.

Small typos, the surname alone (5+ letters) and aliases count.

## Scoring

|                                                 | Points                                     |
| ----------------------------------------------- | ------------------------------------------ |
| Correct at hint _n_ of _h_ hints                | _h_ − _n_ + 2 (6 for the first of 5 hints) |
| Correct in the letter round                     | 1                                          |
| Speed bonus for the first three correct players | +3 / +2 / +1                               |

## In teams

Switch the lobby to teams and each team plays as one: talk it over, then one phone answers –
the first answer sent counts for everybody in the team ([more](../features.md#teams-and-audience)).

## Settings

| Setting            | Default | Range                        |
| ------------------ | ------- | ---------------------------- |
| Figuren            | 1       | 1–20                         |
| Zeit pro Hinweis   | 15 s    | 5–60 s                       |
| Zeit pro Buchstabe | 3 s     | 1–10 s                       |
| Kategorien         | all     | built-in and own figure sets |

## Own figures (`/figures`)

UTF-8 text files (`*.txt`) in `/figures`, one block per figure, hints from hard to easy:

```
@titel: Musik
@beschreibung: Popstars und Rocklegenden
@icon: 🎤

= Michael Jackson                 name (shown letter by letter in the last round)
auch: Jacko, MJ                   optional: other accepted answers
typ: Sänger, Mann                 optional: the costume at the reveal, then Mann or Frau
bild: mj.png                      optional: image file next to the .txt, shown as the face
ausschnitt: 0.5 0.1 0.6           optional face crop: centre x, top y, size (fractions)
- Ich habe schon als Kind …       hints (at least 2)
- …
```

**Types** (`typ:`, English key `type:`; the second word, `Mann` / `man` or `Frau` / `woman`, may be
missing):

| German         | English       |
| -------------- | ------------- |
| Sänger         | `singer`      |
| Rocker         | `rocker`      |
| Rapper         | `rapper`      |
| DJ             | `dj`          |
| Komponist      | `composer`    |
| Schauspieler   | `actor`       |
| Regisseur      | `director`    |
| Showmaster     | `host`        |
| Komiker        | `comedian`    |
| Model          | `model`       |
| Influencer     | `influencer`  |
| Politiker      | `politician`  |
| Unternehmer    | `boss`        |
| König          | `monarch`     |
| Feldherr       | `general`     |
| Aktivist       | `activist`    |
| Antike         | `ancient`     |
| Renaissance    | `renaissance` |
| Barock         | `baroque`     |
| Rokoko         | `rococo`      |
| Gelehrter      | `scholar`     |
| Forscher       | `scientist`   |
| Autor          | `writer`      |
| Maler          | `painter`     |
| Geistlicher    | `cleric`      |
| Astronaut      | `astronaut`   |
| Pilot          | `pilot`       |
| Abenteurer     | `adventurer`  |
| Fußballer      | `footballer`  |
| Torwart        | `keeper`      |
| Tennis         | `tennis`      |
| Basketball     | `basketball`  |
| Rennfahrer     | `racer`       |
| Boxer          | `boxer`       |
| Schwimmer      | `swimmer`     |
| Wintersport    | `winter`      |
| Champion       | `champion`    |
| Kampfkunst     | `fighter`     |
| Zauberer       | `wizard`      |
| Superheld      | `superhero`   |
| Detektiv       | `detective`   |
| Agent          | `agent`       |
| Pirat          | `pirate`      |
| Cowboy         | `cowboy`      |
| Ritter         | `knight`      |
| Wikinger       | `viking`      |
| Prinzessin     | `princess`    |
| Räuber         | `outlaw`      |
| Sternenkrieger | `spacefarer`  |
| Vampir         | `vampire`     |
| Monster        | `monster`     |
| Schurke        | `villain`     |
| Roboter        | `robot`       |
| Tier           | `animal`      |
| Kind           | `kid`         |
| Handwerker     | `handyman`    |
| Koch           | `chef`        |

**Own pictures:** `bild:` names a picture next to the file. It is cropped to the head (a square of
70 % of the width, a little below the top – `ausschnitt` overrides it) and becomes the figure's
face; of the costume it then keeps what is below the head. A figure with neither gets a plain head.
Nothing is loaded from the internet; the `wiki:` lines of older files are ignored.

Header lines and comments work like in all content files, see
[Content files](../shares/content.md#common-format). Example:
[`mounts/figures/beispiel.txt`](../../mounts/figures/beispiel.txt); built-in sets:
[`content/de/figures/`](../../content/de/figures/).

---

Developers: [how Wer bin ich? is built](../dev/games/wer-bin-ich.md).
