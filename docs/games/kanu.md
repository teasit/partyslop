# 🛶 Kanu-Cup

> Paddle in rhythm – and hit the narrow gate!

| Players               | Teams                     | Audience | Pause         |
| --------------------- | ------------------------- | -------- | ------------- |
| 1–32 (up to 8 a boat) | 1–4 (one team = one boat) | –        | ✘ (real time) |

Uses the phones' **motion sensors** – browsers only deliver them on secure pages, see
[HTTPS](../../README.md#https-microphone--motion-sensors). Without them a player paddles with two
buttons.

## How to play

Every team sits in one canoe, every phone is a paddle. The host sets the number of boats (1–4) in
the lobby, every player picks their team there; one player alone in a boat is fine.

The intro shows it as an animation on the TV and the phones: the phone turns sideways, both hands
hold it across like a paddle's shaft, it tilts 45° to the left and is pulled towards you a few
times – then the same on the right.

1. **Set up the paddle.** Hold the phone **across in front of your chest**, like the shaft of a
   paddle, and hold still. Then tilt it to the **left** as for a stroke on the left and hold still,
   then the same to the **right**. Each pose is taken once the phone is held still (a ring fills
   up). The race starts when everybody is ready (or when the host presses _Weiter_).
2. **Paddle.** Tilt the phone to a side, then **pull it back towards you** and reach forward again.
   The tilt only chooses the side, the pull moves the boat: the further, the more. Short quick pulls
   get as far as long slow ones, long quick pulls get the furthest. Held level, or just tilted, the
   phone does nothing. A stroke on the **left turns the bow to the right**
   and vice versa – alone you have to alternate to go straight, a crew has to agree on who paddles
   where. A crew isn't faster by numbers: every pull moves the boat by 1/crew of a solo pull,
   so the rhythm counts.
3. **Stay in your lane** between the red and white buoys – touching them slows you down.
4. **Hit the gate.** A log boom blocks the river at the finish. Only a **3 m gate** per lane lets
   you through; anywhere else the boat bounces off (_BONK!_) and you have to line up again.

The phone shows the place, metres to go, speed and where to steer (_target on the right → paddle
left_). The TV is split into one third-person view per boat (1 boat: full screen, 2: side by side,
3–4: 2×2, with three boats the fourth corner shows the course), with every crew member as their
avatar in the boat, each paddle following its phone.

Points per race: 10 / 7 / 5 / 3 by place through the gate, nothing for a boat that didn't make it
in time. The host can end a race early with _Weiter_.

Without sensors (desktop, no HTTPS, permission denied) the phone shows two big buttons **Links** /
**Rechts** (on a computer also A/D or ←/→). _Neu einstellen_ repeats the setup at any time.

The phone is held **sideways** the whole game: upright it only shows a hint to turn it (never in the
middle of a stroke). On Android the first tap goes full screen and locks it that way.

## Settings

| Setting              | Default | Range    |
| -------------------- | ------- | -------- |
| Rennen               | 2       | 1–5      |
| Streckenlänge        | 140 m   | 60–400 m |
| Zeitlimit pro Rennen | 150 s   | 60–300 s |
| Trainingsmodus       | off     |          |

**Trainingsmodus:** collects paddle data to tune the paddle. There is no race and there
are no teams: **one person** tests (the host if they play, otherwise the first with a phone), the
lobby hides the team selection and everybody else watches. After the usual setup the boat lies on
its spot and only turns with the strokes. A round has three tests: **only left**, **only right**,
**in turns**. For each one a small animation shows how to move the phone, then the tester paddles
like that for 10 seconds. After each test they **confirm** the recording (it is saved in
`/data/kanu-training/`) or **delete** it and do the test again. _Weiter_ on the TV goes on without
saving. The admin page lists the recordings, downloads them all at once and can delete them all.

## Achievements

- 🛶 **Einzelkämpfer** – won a race alone in a boat against a team
- 🎯 **Saubere Linie** – through the gate without touching a buoy or the log
- 🪵 **Holzkopf** (secret) – ran into the log five times in one race

---

Developers: [how Kanu-Cup is built](../dev/games/kanu.md).
