# 🎪 Autoscooter

> Collect boost, ram the others, stay on the platform – the last one up there wins!

In English: _Bumper Cars_. In beta.

| Players | Teams | Audience | Pause |
| ------- | ----- | -------- | ----- |
| 2–8     | –     | –        | ✔     |

## How to play

Everybody drives a bumper car on one round platform in the middle of a funfair at night. The platform
has no barrier.

- **The TV shows the whole platform from straight above.** The picture never moves; the headlamps
  show where everybody is looking. On the right: who is still up there and how many each has pushed
  off.
- **Your phone shows your own car in 3D from behind** (held sideways). The controls lie where they do
  in the kart game: the stick on the left drives, brakes, reverses and steers, the big **SCHUB** button on
  the right boosts, 👀 above it looks back while held. A computer shows the same picture: WASD or the
  arrows, Space, R.
- **The cars are heavy.** They need a second for a quarter turn and to get up to speed, and swing on
  for a moment when you let go of the stick. The brake grips quickly.
- **Chips** lie on the platform. You can carry three; the coins on the back of a car show everybody
  how many it has. SCHUB burns all of them at once: the more, the faster.
- **A hit gives your speed to the other car.** It flies, you stop. **If you miss**, you slide on –
  hardly able to steer, and with three chips far enough to leave the platform yourself.
- **The platform shrinks**: after 45 seconds the outermost ring falls, then another one every 9
  seconds, four in all. A ring blinks for 3 seconds before it goes.
- **Whoever fell** watches the rest of the round from the side on their phone. Emotes work all the
  time: they pop up over the car on the TV and on the phones.
- After 90 seconds at the latest the round is over, and whoever is still up there shares the win.

Whoever joins during a round drives from the next one on. A phone that is gone for 10 seconds takes
its car off the platform.

## Scoring

| Per round                                               | Points        |
| ------------------------------------------------------- | ------------- |
| 1st / 2nd / 3rd / 4th place (who stayed up the longest) | 5 / 3 / 2 / 1 |
| Every car you push off                                  | +1            |

You pushed somebody off if you were the last one to hit them within the 4 seconds before they fell.
Whoever falls at the same moment shares the place.

## Achievements

| Achievement     |                                                                        |
| --------------- | ---------------------------------------------------------------------- |
| Abräumer        | push three others off in one round                                     |
| Ganz ohne Schub | win a round against at least two others without boosting a single time |

## Settings

| Setting             | Default | Range                 |
| ------------------- | ------- | --------------------- |
| Runden              | 5       | 1–10                  |
| Fahrchips           | Normal  | Wenig / Normal / Viel |
| Platte wird kleiner | on      |                       |

## For developers

- `shared/games/scooter.ts` has the rules of driving and crashing. The server moves all cars with them
  (`server/games/scooter/world.ts`); the screens move the server's cars on to "now" with the same
  functions (`client/games/scooter/round.ts`), and a phone its own car with its own thumb at once.
- TV and phones get the same view and the same events, and draw the same scene (`scene.ts`, `arena.ts`)
  with another camera.
- Looking at it: `scripts/shoot.sh scooter`, or just the scene:
  `scripts/browser.sh scripts/scene3d.ts scooter [tv, tvring, phone, out …]`.
- The rides and stalls are the pack [`fairground`](../../shared/models/packs/fairground.ts).
