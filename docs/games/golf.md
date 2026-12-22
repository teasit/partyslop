# ⛳ Golf

> Your phone is the club – swing, strike, follow through!

| Players | Teams | Audience | Pause         |
| ------- | ----- | -------- | ------------- |
| 1–8     | –     | –        | ✘ (real time) |

Needs the phones' **motion sensors** – browsers only deliver them on secure pages, see
[HTTPS](../../README.md#ports--security).

## How to play

The phone is the grip of the club (gyroscope, accelerometer and compass).

1. **Driving range** before the round: the TV shows a lane for every player and the three steps,
   acted out by a pixel golfer – _club down_ (phone in both hands pointing at the ball, thumb on
   the circle, still until it buzzes), _swing back_, _swing through_ into the finish. Three swings
   calibrate the phone (swing plane, right- or left-handed, the browser's gyro axes, the compass
   direction of the target; saved on the phone). Every swing is a ball on the range, with its
   length and what went wrong. Then hit balls with any club and tap **Ready** – the round starts
   when everybody is ready.
2. **Your shot:** pick the club (◀ ▶, the recommendation is marked) and the direction (◀ ▶; a tap
   on it aims straight again – at the flag, or the middle of the fairway when the flag is out of
   reach). The TV looks down the target line with the landing zone marked, the minimap shows the
   line too. With _Kompass-Zielen_ on, turning your body turns the aim as well. Thumb on the circle,
   hold still until it turns green (the address), then swing back and **through the ball**.
3. The TV shows your own pixel avatar on a 3D pixel course swinging the club live with your phone,
   then follows the ball: flight with backspin, slice and hook, wind, bounces, rolling on slopes,
   trees, bunkers, water and out of bounds, the cup (lip-outs included).

After every shot the phone and the TV say how far off the ball is (right/left, short/long) and
why – the swing fault behind it, with a tip (face turned right at impact, slice, backswing too
short, slowed down at the ball, hit fat …).

What counts, as on a real course:

- **club speed** in the impact zone → distance (a full swing is about the club's carry)
- **club face** open/closed at impact → start direction and curve (slice, hook)
- **swing path** from the inside/outside → start direction and curve
- **contact**: a shaft that isn't back at the address angle hits thin or fat
- **follow-through**: stopping at the ball costs distance
- **tempo** (backswing : downswing, about 3 : 1 is ideal) → consistency

On the green the putter swings like a pendulum: the speed of the putter head is the speed of the
ball. Balls closer than 60 cm are given. After par + 4 the ball is picked up.

**Penalties and the drop on the fairway.** A ball in the water costs one stroke and is dropped behind
the water; a ball out of bounds costs one stroke and is played again from the old spot. At the next
turn the phone offers **Drop on the fairway** instead – in the middle of the fairway, never nearer
to the hole:

| The ball is …              | Penalty for the drop, in all | After                     |
| -------------------------- | ---------------------------- | ------------------------- |
| in the water               | 1 stroke (already counted)   | Rule 17 (penalty areas)   |
| out of bounds              | 2 strokes (1 more)           | Model Local Rule E-5      |
| in the deep rough (forest) | 1 stroke                     | Rule 19 (unplayable ball) |

The real rules measure the drop area in club lengths; here it is always the middle of the fairway.
There is no offer short of the start of the fairway, or when the extra stroke would end the hole.

Phones without sensors play with the classic three-tap **swing meter** (start, power, accuracy).
Offline players shoot automatically. When the shot clock runs out, the shot is played
automatically too (a bit worse than a good swing).

## Settings

| Setting         | Default | Range   |
| --------------- | ------- | ------- |
| Löcher          | 3       | 1–9     |
| Zeit pro Schlag | 45 s    | 20–90 s |
| Wind            | on      |         |
| Kompass-Zielen  | on      |         |

---

Developers: [how Golf is built](../dev/games/golf.md).
