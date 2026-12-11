# 🎯 Darts

> The phone is the dart – one hundred and eightyyy!

| Players | Teams | Audience | Pause |
| ------- | ----- | -------- | ----- |
| 1–8     | –     | –        | ✔    |

## How to play

Everybody throws **three darts per turn**, one after the other, at the board on the TV. The TV shows
an arena: the board under the spotlights, the thrower at the oche and the crowd in front – the other
players' avatars among them – cheering, clapping and groaning with every dart.

- **Pick a target:** tap the field you go for on the board on your phone (treble 20, double 16,
  the bull …). That's all the aiming there is – where the dart really goes is up to your arm.
- **Grip:** hold the phone like a dart, screen towards you, top towards the TV. Press and hold the
  big button and **hold still** until it turns green.
- **Throw:** throw like a real dart – a short pull back, then the arm forward – and **let go of the
  button during the throw** (keep hold of the phone!). The motion sensors measure the throw:
  - letting go **early** sends the dart **high**, **late** sends it **low**,
  - too **hard** and it rises, too **soft** and it drops,
  - turning the phone **left or right** pulls the dart wide,
  - a shaky hand while holding still scatters it more.

  Even a perfect throw scatters a little – on the default difficulty a perfect throw hits the
  treble 20 about one time in four. After every dart the phone says what went wrong.

- **Without sensors** (no HTTPS, a blocked or missing sensor) the dart is swiped up instead; power
  and direction count, and it scatters more.
- **Fields:** the treble ring counts triple, the double ring double, the outer bull 25, the
  bullseye 50. Outside the double ring scores nothing.

### Games

| Game        |                                                                                                                                                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 301 / 501   | Everybody counts down from 301 or 501. Hit **exactly 0** to check out. Score more than you have left (or 1 left with double out) and you **bust**: the whole turn counts nothing. The TV and the phone suggest a checkout route. |
| Points hunt | The most points after the set number of rounds wins.                                                                                                                                                                             |

In 301/501 the round in which the first player checks out is played to its end, then the game is
over. If nobody checks out within the rounds, the lowest score left wins.

### Settings

| Setting       |                                                                               |
| ------------- | ----------------------------------------------------------------------------- |
| Game          | 301, 501 or points hunt                                                       |
| Rounds        | points hunt: the rounds; 301/501: the most rounds before it ends              |
| Double out    | 301/501: the last dart must be a double (or the bullseye)                     |
| Scatter       | how much even a perfect dart scatters: pub, league, pro                       |
| Time per dart | after that the dart slips out of your hand                                    |
| Caller        | the TV calls the scores with the browser's speech ("One hundred and eighty!") |

### Big moments

180, game shot, the big fish (170 checkout), bullseye, treble 20, three in a bed and a ton (100+)
get the full show: the camera zooms in on the board, then the crowd goes wild – with confetti,
"180" signs, camera flashes and disco lights.

## Achievements

|                          |                                         |
| ------------------------ | --------------------------------------- |
| 💯 Ton 80                | 180 in one turn                         |
| 🎯 Dead centre           | hit the bullseye                        |
| 🏁 High finish           | check out from 100 or more in one turn  |
| 🤪 Madhouse (secret)     | check out on double 1                   |
| 🧱 Hit the wall (secret) | three darts in one turn without a point |

Design: [docs/dev/games/darts.md](../dev/games/darts.md)

### Motion sensors

Most phones (iPhone, recent Chrome) only offer motion sensors over **HTTPS**: start the server with
`HTTPS_PORT` (see the main README). iPhones ask for permission once (the phone shows a button).
