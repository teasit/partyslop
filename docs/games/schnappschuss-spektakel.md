# 📸 Schnappschuss Spektakel

> Off to the Black Forest – snap everybody else before they snap you!

| Players | Teams | Audience | Pause         |
| ------- | ----- | -------- | ------------- |
| 2–8     | –     | –        | ✘ (real time) |

Uses the accelerometer (tilt) – browsers only deliver it on secure pages, see
[HTTPS](../../README.md#ports--security). Without sensors the phone shows a slider.

## How to play

Everybody runs through a Black Forest at the same time and photographs the others.

The intro shows how on the TV and the phones: a phone held sideways in both hands, the left thumb
circling on the stick, the right one pressing the shutter.

- **The phone is a game pad** (held sideways): the joystick on the left walks forward and back
  (up/down) and turns you (left/right) – the camera is always behind your shoulder, so up is
  always "where I look". **Swiping** on the picture looks around (sideways turns, up and down tilts
  the camera). The shutter on the right takes the photo – holding it looks through the camera
  (there is no zoom), letting go snaps. While you hold it, a bar at the bottom of the frame shows
  how good the photo would be: empty when nobody new is in the frame, then red, orange, yellow,
  green – the closer and more centered, the fuller.
  **Tilting the phone** also points the camera up or down: the forest is hilly, so a player on the
  slope above you needs the camera tilted up. The small button uses your item.
- **Start:** at the beginning of the round the phone shows a big _Start_ button – hold the phone
  the way you want to play and tap it: that becomes "straight ahead" (on iPhones it also allows the
  motion sensors). Nothing moves before. ⟲ under the tilt gauge levels the camera again during the
  round; it lights up when you have been looking steeply (over 60°) up or down for 5 seconds.
- **Settings** (⚙️ top right): size of the controls, joystick left or right, walking
  (forward/back) and turning (left/right) inverted, each on its own, and how the camera goes up and
  down: _tilt the phone_ (default) or _drag on the shutter_ – then the held shutter is a touchpad
  (sideways turns, up/down points the camera) and the camera otherwise follows the slope of the
  ground. The phone remembers them.
- Trees don't stop you – run right through the forest (rocks, hedges, fences and houses do).
- **Bots** run laps round the manor and snap whoever new they see ahead of them.
- **The phone** shows the forest in 3D from behind your avatar – first person while you hold the
  shutter – and marks on the tilt gauge where the others are.
- **The TV** shows every player's view side by side (split screen) – what their phone shows,
  through their camera while they hold the shutter – with points, time and the latest photos next to it. The
  intro shows the map from above: a timber-framed manor on its plateau with rose garden, kitchen
  garden and hedge maze, shacks with gardens, creek and pond, and where the extras lie.
- A photo flashes; whoever is in the frame and not hidden behind trees, hedges, buildings or the
  hill is caught – and dazzled: 3 seconds without moving or taking photos. Then your flash charges
  (_Blitz lädt_).
- Points are secret until the **slideshow** at the end, where every kept photo is shown (rendered
  from the photographer's camera) with its points. Any player can stop the slideshow at a photo.

## Scoring

Only the **first photo of every player** counts (your album): later photos of the same player score
nothing, and a photo without anybody new on it is discarded.

| Per new player on the photo                                          | Points      |
| -------------------------------------------------------------------- | ----------- |
| Base                                                                 | 10          |
| Distance level 1–5 (closer = higher, tiny players look further away) | + 2 × level |
| Aim level 1–5 (the more central in the frame, the higher)            | + 2 × level |

So one player is worth 14–30 points.

## Extras

Extras lie on the map and come back after _Extras kommen wieder nach_ seconds. Boosts work at
once, items are held (one at a time) and used with the item button.

| Extra         |                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Turbo         | 10 seconds much faster – ideal to get away                                                                                                    |
| Tarnumhang    | 10 seconds invisible to cameras – or until you take a photo yourself                                                                          |
| Mini-Pilz     | 30 seconds tiny: hard to hit, but slower                                                                                                      |
| Granate       | thrown like in Worms (hold the button = throw further): bounces, explodes – whoever is hit is knocked out for 3 seconds, then back at a spawn |
| Bananenschale | dropped behind you: whoever steps on it lies on their back                                                                                    |
| Falle         | placed on the ground: whoever runs into it is stuck for 5 seconds and can't take photos                                                       |

## Settings

| Setting                   | Default | Range                |
| ------------------------- | ------- | -------------------- |
| Spieldauer                | 120 s   | 45–300 s             |
| Blitz lädt                | 5 s     | 2–10 s               |
| Extras auf der Karte      | on      |                      |
| Welche Extras             | all     | any of the six above |
| Extras kommen wieder nach | 30 s    | 10–90 s              |

---

Developers: [how Schnappschuss Spektakel is built](../dev/games/schnappschuss-spektakel.md).
