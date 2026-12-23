# ⛏️ Buddelfunk (beta)

> One word, one number – and don't wake the badger!

| Players | Teams                            | Audience | Pause |
| ------- | -------------------------------- | -------- | ----- |
| 4–16    | 2 teams, at least 2 players each | –        | ✔     |

Playable without a TV, on phones and on PCs: every screen shows the whole field.

## How to play

Two crews of moles look for treasure in a field of 24 hills, each with a word on it.

1. In every crew one player is the **navigator** (another one each round). Only the navigators see
   the treasure map: the treasures of both crews, stones, and the one hill where the **badger** sleeps.
2. The navigator radios **one word and a number**: how many hills the word fits.
3. The others of the crew **point** at a hill (everybody sees who points where) and then **dig** it up.
   They may dig once more than the number says, must dig at least once and can stop after that.
4. A stone or a treasure of the other crew ends the turn. The badger ends the whole round.

The crew that starts has 8 treasures, the other one 7; the crews take turns at starting.

A clue is a single word (a hyphen is fine). It can't be on an open hill, part of such a word, or
contain one.

## Scoring

|                                           | Points (for the crew) |
| ----------------------------------------- | --------------------- |
| Treasure dug up – no matter by which crew | +1 for its owners     |
| All own treasures found (ends the round)  | +3                    |
| Woke the badger (ends the round)          | −3                    |

The crew with the most points after all rounds wins. Every player gets their crew's score.

## On a PC

The field fills the window; click a hill, then _ausgraben_. With the keyboard: arrow keys choose a
hill, **Enter** points at it and, pressed again, digs it up, **Esc** takes the pointer back, **P**
stops digging. The navigator types the clue and sends it with Enter.

## Settings

| Setting                 | Default      | Range                 |
| ----------------------- | ------------ | --------------------- |
| Runden                  | 2            | 1–6                   |
| Zeit für den Funkspruch | 90 s         | 30–240 s              |
| Zeit zum Buddeln        | 90 s         | 30–240 s              |
| Wörter                  | all built-in | built-in and own sets |

## Own words (`/content/buddelfunk/`)

```
# Wort | Stichwörter (optional)
@titel: Unsere WG
@icon: 🏠
Putzplan | Küche, Streit
Balkon
```

A word has at most 14 characters; the chosen sets need at least 24 words together. The keywords are
optional: bots use those of the built-in sets as clues.

General rules (headers, comments, folders): [Content files](../shares/content.md). Examples:
[`mounts/content/buddelfunk/`](../../mounts/content/buddelfunk/).

---

Developers: [how Buddelfunk is built](../dev/games/buddelfunk.md).
