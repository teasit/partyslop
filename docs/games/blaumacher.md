# 🎨 Blaumacher (beta)

> It says RED. But it is blue. Quick, press!

| Players | Teams | Audience | Pause |
| ------- | ----- | -------- | ----- |
| 1–16    | –     | –        | ✔     |

Playable without a TV, on phones and on PCs: every screen shows the sign and the buttons.

## How to play

A sign shows the name of a colour, written in another colour. Everybody presses the colour that is
asked for as fast as they can – reading gets in the way of seeing (the
[Stroop effect](https://en.wikipedia.org/wiki/Stroop_effect)).

First only the question appears ("Schrift", "Wort" or "Hintergrund"), a moment later – never after
the same time – the sign. **One try per sign.** On the buttons, what they _say_ counts, not the colour
they are written in.

| Stage                   | Question                                         | Sign                | Buttons                         |
| ----------------------- | ------------------------------------------------ | ------------------- | ------------------------------- |
| 1 – Aufwärmen           | the colour of the letters                        | grey background     | white, always in the same place |
| 2 – Farbrausch          | the colour of the letters                        | coloured background | in wrong colours                |
| 3 – Alles durcheinander | changes: the letters, the word or the background | coloured background | in wrong colours, swap places   |

Within a stage the time per sign shrinks to 60 %.

## Scoring

|                                 | Points                           |
| ------------------------------- | -------------------------------- |
| Right                           | +100                             |
| … and fast                      | up to +100 more                  |
| … and right the last times, too | +10 per sign in a row, up to +50 |
| Wrong or too slow               | 0, and the row starts over       |

Reaction times are measured on each phone, so a slow connection is no disadvantage.

## On a PC

The sign fills the window, the standings are next to it. Click a button or press its number, **1–4**
(or **1–6**).

## Settings

| Setting                     | Default  | Range                                  |
| --------------------------- | -------- | -------------------------------------- |
| Schilder pro Stufe          | 8        | 4–16                                   |
| Zeit pro Schild (am Anfang) | 4 s      | 2–8 s                                  |
| Farben                      | 4 Farben | 4 Farben, 6 Farben, Gut unterscheidbar |

_Gut unterscheidbar_ (blue, yellow, white, black) is for groups in which somebody has a colour vision
deficiency.

---

Developers: [how Blaumacher is built](../dev/games/blaumacher.md).
