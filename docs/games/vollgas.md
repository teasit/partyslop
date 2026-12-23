# 🏎️ Vollgas

> Drift, jump, loop the loop – your phone is the steering wheel!

| Players | Teams | Audience | Pause         |
| ------- | ----- | -------- | ------------- |
| 1–8     | –     | –        | ✘ (real time) |

## How to play

Everybody drives their own kart **on their own phone** (held sideways): the phone shows your kart
from behind in 3D. The TV shows the race behind the leader, the live order and a map of the track.

- **Steering** – the lobby host picks one for everybody:
  - **Tilt**: hold the phone in both hands and turn it like a steering wheel. Level is straight
    ahead; "Hold straight & tap here" makes the current angle straight. iPhones ask once for the
    motion sensors. A phone without sensors switches to the touch stick on its own.
  - **Touch**: a thumb stick on the left (pull it down to brake).
  - Keyboard on a computer: ←/→ steer, ↓ brake, space drift, E item.
- **The kart accelerates by itself.** Brake (button bottom left in tilt mode) to take a tight
  corner or to reverse.
- **Too fast for the corner?** The kart pushes wide, it doesn't spin. It only slides while you hold
  DRIFT.
- **Drift**: press **DRIFT** – the kart hops – and steer while it is in the air: it slides. Steer
  into the slide to tighten it, away from it to widen it. The longer you slide, the bigger the
  **mini turbo** when you let go: the sparks (and the button) go white → blue → orange → purple.
- **Boost pads** (yellow arrows) give a short burst of speed.
- **Jumps**: a sharp crest throws a fast kart into the air.
- **The looping** only holds you with enough speed – too slow and you drop off (back on the track
  a moment later, a bit behind).
- **Rocket start**: press DRIFT in the last half second before GO.
- **Item boxes** (❓): drive through one to get an item, the dice depend on your place – the
  leaders get defence, the back gets speed. The item button (top right) uses it.

| Item      |                                                                      |
| --------- | -------------------------------------------------------------------- |
| ⚡ Turbo  | a burst of speed (sometimes three of them)                           |
| 🚀 Rocket | flies straight along the road ahead and flips the first kart it hits |
| 🛢️ Oil    | dropped behind you, spins out whoever drives into it                 |
| 🛡️ Shield | 8 seconds: the next rocket or oil slick does nothing                 |

Barriers and other karts bounce you off; the grass beside the road slows you down.

After the finish line your kart drives a lap of honour by itself. Players who join during a race
watch and drive from the next race on.

## Scoring

| Place  | 1st | 2nd | 3rd | 4th | 5th | 6th | 7th | 8th |
| ------ | --- | --- | --- | --- | --- | --- | --- | --- |
| Points | 15  | 12  | 10  | 8   | 6   | 4   | 2   | 1   |

Once the first kart is home, the others have 25 seconds; whoever isn't home by then is placed by
how far they got. From the second race on, the leaders in points start at the back of the grid.

## Achievements

| Achievement     |                                                                  |
| --------------- | ---------------------------------------------------------------- |
| Start-Ziel-Sieg | lead a race against at least two others from start to finish     |
| Aufholjagd      | win a race against at least three others from the last grid spot |
| Scharfschütze   | hit three karts with rockets or oil in one race                  |

## Settings

| Setting           | Default      | Range                                 |
| ----------------- | ------------ | ------------------------------------- |
| Steuerung         | Handy neigen | Handy neigen / Touch-Stick            |
| Strecke           | Zufällig     | Zufällig / Sonnenring / Looping-Allee |
| Rennen            | 2            | 1–6                                   |
| Runden pro Rennen | 3            | 1–5                                   |
| Items             | on           | on / off                              |

## How it works (for developers)

The game is built for real party Wi-Fi with high and jittery ping:

| What                                          | Where                       | Why                                    |
| --------------------------------------------- | --------------------------- | -------------------------------------- |
| own kart: physics (240 Hz), drift, boost pads | the own phone               | no input lag at any ping               |
| kart vs kart                                  | each phone for its own kart | both push themselves apart, no waiting |
| the other karts                               | coasted along the track     | smooth with 20 updates/s and lag       |
| hit by a rocket / oil                         | the victim's phone          | it knows where it really was           |
| rocket flight                                 | everybody, from the launch  | deterministic: nothing to stream       |
| laps, places, finish, item boxes, item dice   | server                      | one truth; checkpoints stop cheating   |

- **Track** (`shared/games/kart/track.ts`): a closed ribbon written like a turtle drives
  (segments that turn, pitch, bank or loop), closed exactly by tuning two straights. Everything
  lives in track coordinates (s along, d across), which makes curves, banking and loops exact
  and cheap.
- **Physics** (`shared/games/kart/physics.ts`): a dynamic single-track model with magic-formula
  tyres (stiffer and with more grip at the rear: the kart understeers at the limit, even though
  the gas is always on), friction circle, normal load
  from gravity and the bend of the road (the bottom of the loop presses with ~6 g, a crest makes
  the kart weightless), gravity along and across the road, engine with force and power limits,
  drag, rolling resistance, grass. Drifting is a hop plus less rear grip with automatic
  counter-steering, which stops turning in at a deep slip angle; without the drift button a
  stability control damps the yaw rate above what the tyres carry.
- **Network** (`shared/games/kart/remote.ts`): a phone sends its kart ~20×/s stamped with the
  server clock; others coast it to "now" along the track and fade corrections out over 150 ms.
- **Bots** are virtual phones on the server: the same `Racer` (`shared/games/kart/racer.ts`) with
  a driver (`shared/games/kart/driver.ts`) instead of a thumb.
