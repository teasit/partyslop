# 🏝️ Besiedeln

> Roll, trade, build – who settles the island?

| Players | Teams | Audience           | Pause |
| ------- | ----- | ------------------ | ----- |
| 2–6     | –     | late joiners watch | ✔     |

## How to play

The classic settling game on an animated pixel island. The TV shows the board – by default a
**hexagon of 19 tiles** (30 with five or six players) – with a number chip on every tile and
harbours around the coast. Five terrains yield five resources: forest → wood, hills → brick,
pasture → wool, fields → grain, mountains → ore. The desert yields nothing; the robber starts
there.

**Setup.** In turn order everybody places a settlement on a free corner and a road next to it;
then the same backwards (the last player places twice in a row). The second settlement brings one
resource of each tile around it. No settlement may stand right next to another one (the
**distance rule**).

**A turn.** Strictly one after the other – only the player on turn may act:

1. **Roll** (a must). Every settlement next to a tile with the rolled number gets 1 of its
   resource, every city 2 – everybody, not only the player on turn. When the bank can't pay all of
   a resource, nobody gets it (unless just one player would). The roll counts once the dice have
   landed on the screens: until then nobody gets cards, a 7 waits and nobody can act.
2. **Trade**: with the bank 4 : 1, at a harbour 3 : 1 (or 2 : 1 for its resource), or offer a
   trade to everybody – the others answer yes or no on their phones, the player on turn picks one
   of the yeses. A switch on the phone ("Angebote automatisch ablehnen") answers no to every offer
   at once; it is off at the start of every game.
3. **Build**:

| Piece            | Costs                       |                                         |
| ---------------- | --------------------------- | --------------------------------------- |
| Road (15)        | wood + brick                | on an edge next to your roads/buildings |
| Settlement (5)   | wood + brick + wool + grain | at the end of your road, distance rule  |
| City (4)         | 2 grain + 3 ore             | replaces your settlement, yields 2      |
| Development card | wool + grain + ore          | a surprise from the deck                |

The TV keeps these costs in a legend at the bottom right. On the phone the four build buttons are
the pieces themselves – a road, a settlement and a city in your colour as they stand on the
island, and a card – with how many you have left.

**A 7.** Nobody harvests. Whoever holds more than 7 resource cards gives half of them back. Then
the player on turn moves the **robber** to another tile – it yields nothing while the robber
stands there – and steals a random card from a player with a building next to it.

**Development cards**: _Ritter_ (move the robber and steal; three or more make the **largest
army**), _Straßenbau_ (two free roads), _Füllhorn_ (two resources of your choice), _Monopol_
(everybody gives you all their cards of one resource), _Siegpunkt_ (1 hidden point). One card per
turn, also before rolling – but not one bought in the same turn.

**Victory points**: settlement 1, city 2, the **longest road** (5+ in a row) 2, the **largest
army** 2, point cards 1 each. The first to reach the goal (10) **on their own turn** wins.

**Five or six players** (paired turns): in every turn a second player – three seats on – plays
along after the first one: they may trade with the bank, build and play one card, but neither roll
nor trade with the others. Then both move on by one seat.

**On a computer or tablet** the phone page uses the big screen like the TV: the island large on
the left; your cards and moves, everybody's seat and the log on the right (the build buttons show
their costs there). A game can be played without a TV – turn on the music and sound effects with
🔊 in the phone's header to hear the game anyway.

Keep an eye on the sea: big ships pass by now and then – and about every five minutes something
else comes up for a few seconds. Be quick. Once a game, a ship that is not like the others sails
by: whoever taps it first on their phone gets a hidden achievement.

Every turn has a time limit. When it runs out (or an offline player is on turn) the turn is played
to the end for them: a roll if still due, the robber moved and a card stolen if needed, then the
turn ends. The setup places the best free corner and a road. On a 7, whoever doesn't give
back in time gives back what they have most of.

## Mars

The setting **Welt** puts the same game on Mars. The rules, the numbers and the costs stay the
same; only the names and the pictures change: the board floats in a starry sky instead of the sea.

| Island                      | Mars                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| forest → wood               | Staubebene (dust plain) → **Regolith**                                                                   |
| hills → brick               | Sonnenplateau (solar plateau) → **Energie**                                                              |
| pasture → wool              | Eiskrater (ice crater) → **Wasser**                                                                      |
| fields → grain              | Methanfeld (methane vents) → **Methan**                                                                  |
| mountains → ore             | Eisenhang (iron slope) → **Eisen**                                                                       |
| desert                      | Sturmbecken (storm basin)                                                                                |
| road · settlement · city    | Trasse · Habitat · Kuppelstadt                                                                           |
| development cards           | research cards: _Rover-Patrouille_, _Tunnelbohrer_, _Versorgungsrakete_, _Exklusivvertrag_, _Entdeckung_ |
| longest road · largest army | longest track network · biggest rover fleet                                                              |
| the robber                  | a dust storm with a dust devil                                                                           |
| harbours                    | landing pads                                                                                             |
| the kraken                  | a UFO – the first to tap it three times takes its photo                                                  |
| the odd ship                | a flying saucer crossing the sky – tap it first                                                          |

The music changes too: instead of the ten Nordic tracks with waves and wind, Mars plays ten slow
electric ambience tracks – analog pads, sequencers with an echo, a theremin, a synth lead, telemetry
beeps, radio static and thin dust wind.

## Settings

| Setting      | Default  | Range / choices                      |
| ------------ | -------- | ------------------------------------ |
| Siegpunkte   | 10       | 5–15                                 |
| Zeit pro Zug | 120 s    | 30–300 s                             |
| Insel        | Sechseck | Sechseck (classic) · zufällige Insel |
| Welt         | Insel    | Insel · Mars                         |

---

Developers: [how Besiedeln is built](../dev/games/besiedeln.md).
