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

1. **Set up the paddle.** Hold the phone **across in front of your chest**, like the shaft of a
   paddle, and hold still. Then tilt it to the **left** as for a stroke on the left and hold still,
   then the same to the **right**. Each pose is taken once the phone is held still (a ring fills
   up). The race starts when everybody is ready (or when the host presses _Weiter_).
2. **Paddle.** Tilting over to a side is one stroke on that side; bring the phone back towards the
   middle before the same side counts again. A stroke on the **left turns the bow to the right**
   and vice versa – alone you have to alternate to go straight, a crew has to agree on who paddles
   where. A crew isn't faster by numbers: every stroke moves the boat by 1/crew of a solo stroke,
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

## Settings

| Setting              | Default | Range    |
| -------------------- | ------- | -------- |
| Rennen               | 2       | 1–5      |
| Streckenlänge        | 140 m   | 60–400 m |
| Zeitlimit pro Rennen | 150 s   | 60–300 s |
| Trainingsmodus       | off     |          |

**Trainingsmodus:** the phones record their raw sensor data in every race (in
`/data/kanu-training/`). With **⚡ Das war falsch!** a player marks the moments when the paddle did
something else than they did; after each race everybody says how paddling felt. The admin page
lists the races and downloads them all at once – to tune the stroke detection.

## Achievements

- 🛶 **Einzelkämpfer** – won a race alone in a boat against a team
- 🎯 **Saubere Linie** – through the gate without touching a buoy or the log
- 🪵 **Holzkopf** (secret) – ran into the log five times in one race

---

Developers: [how Kanu-Cup is built](../dev/games/kanu.md).
