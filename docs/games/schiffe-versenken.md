# 🚢 Schiffe versenken

> Hide your fleet, aim, fire – and watch them go down!

In English: _Sea Battle_. In beta.

| Players | Teams | Audience | Pause |
| ------- | ----- | -------- | ----- |
| 2–8     | –     | –        | ✔     |

## How to play

Everybody has a square of the sea in front of their own little island, and hides a fleet in it.

- **Hide the fleet** (60 seconds): on your phone, drag a ship to move it, tap it to turn it, or
  shuffle them all. Ships must not touch each other, not even at the corners. A ship you let go of
  slides to the nearest place where it may lie.
- **Two players shoot by turns**, one shot each. Whoever hits shoots again.
- **From three players on, everybody shoots at the same time**: pick your targets in any of the
  other seas, press FEUER, and once everybody is ready the whole salvo flies at once.
- **White rings** are misses, **burning red cells** are hits. The small dots around a sunk ship mark
  water: nothing can lie there.
- **The last hit on a ship uncovers it**: it comes up, blows up and sinks – the big ones break in
  two, the destroyers stand on their bow, the submarines roll over. Its wreck stays visible.
- **Fleet gone?** From three players on you go on from the lifeboat with one shot per salvo.
- **The last fleet afloat** ends the game. The TV then shows where its ships were.

The TV shows all seas; ships that still float are visible only on their owner's phone. Whoever
doesn't aim in time leaves it to the gunner, who fires at random. The game can be played without a TV.

The seas shrink with the number of players:

| Players | Sea   | Fleet (cells) |
| ------- | ----- | ------------- |
| 2       | 10×10 | 5, 4, 3, 3, 2 |
| 3–4     | 8×8   | 4, 3, 3, 2    |
| 5–8     | 7×7   | 3, 3, 2       |

## Scoring

|                       | Points |
| --------------------- | ------ |
| Every hit             | 10     |
| Sinking a ship        | +20    |
| The last fleet afloat | +50    |

The points decide, so the last captain afloat doesn't always win. If two players hit the same cell in
one salvo, both get the points for the hit.

## Achievements

| Achievement       |                                  |
| ----------------- | -------------------------------- |
| Feuerleitoffizier | land four hits in a row          |
| Doppelschlag      | sink two ships with one salvo    |
| Unsinkbar         | win without losing a single ship |
| A secret one      |                                  |

## Settings

| Setting                   | Default   | Range                              |
| ------------------------- | --------- | ---------------------------------- |
| Wer schießt?              | Automatic | Automatic / By turns / All at once |
| Meer und Flotte           | Automatic | Automatic / Small / Medium / Large |
| Schüsse pro Salve         | 2         | 1–5                                |
| Zeit zum Zielen           | 25 s      | 10–60 s                            |
| Versenkte schießen weiter | on        |                                    |

## For developers

- `shared/games/ships.ts` has the rules and the contract. `schedule()` says when each shot of a
  volley lands and when each ship sinks: the screens animate by it, and the server waits just as long.
- While a volley flies, the views carry the seas as they were **before** it, plus the shots with their
  results. `publicSea()` is all that the others ever learn of a sea; a floating ship is in nobody
  else's view.
- TV, phone and PC draw the same scene (`client/games/ships/scene.ts`) with another focus. The ships
  are in `fleet.ts`, each built as a stern and a bow half so that it can break in two.
  `camera.ts` is plain arithmetic: it fits the seas into the picture and finds the cell under a finger.
- Looking at it: `scripts/shoot.sh ships [--phone]`, or just the scene:
  `scripts/browser.sh scripts/scene3d.ts ships [all, one, fly, sink5-2.15 …]`.
