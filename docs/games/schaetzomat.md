# 🔢 Schätzomat

> Numeric estimation quiz – the closest answer wins, an exact answer gets a bonus.

| Players | Teams               | Audience | Pause |
| ------- | ------------------- | -------- | ----- |
| 1–24    | optional: 2–4 teams | –        | ✔     |

## How to play

1. A question appears on the TV and on every phone ("Wie hoch ist die Zugspitze?").
2. Everybody types a number on their phone before the timer runs out (a typed but unsent number is
   sent automatically). The music speeds up as the timer runs down.
3. The reveal shows every guess next to the correct answer, with an optional fun fact, then the
   standings.

Year questions (no unit, a whole number and "Jahr" in the question) are shown as years, without thousands separators.

## Scoring

|                                       | Points   |
| ------------------------------------- | -------- |
| Closest answer (ties share)           | +3       |
| Second closest (only with 3+ answers) | +1       |
| Exact answer ("Volltreffer")          | +2 bonus |

## In teams

Switch the lobby to teams and each team plays as one: talk it over, then one phone answers –
the first answer sent counts for everybody in the team ([more](../features.md#teams-and-audience)).

## Settings

| Setting          | Default | Range                          |
| ---------------- | ------- | ------------------------------ |
| Runden           | 10      | 1–50                           |
| Antwortzeit      | 30 s    | 10–180 s                       |
| Fragenkategorien | all     | built-in and own question sets |

The built-in _Ab 18_ sets are hidden in [SFW lobbies](../features.md#18-and-sfw-lobbies); mark own 18+ files with `@nsfw: ja`.
The built-in _Kinderquiz_ sets (simple questions) are only selected in [kids lobbies](../features.md#kids-lobbies); mark own kids files with `@kinder: ja`.

Questions asked recently (by the hosting VIP) are only reused once all others have been played.

## Own questions

Schätzomat reads the `/questions` share – the same files as [Quiz Poker](quiz-poker.md). Format:
[Question files](../shares/questions.md).

---

Developers: [how Schätzomat is built](../dev/games/schaetzomat.md).
