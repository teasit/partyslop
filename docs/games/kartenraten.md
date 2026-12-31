# 🗺️ Kartenraten

> Where is that place – or: where in Street View are we?

| Players | Teams               | Audience | Pause |
| ------- | ------------------- | -------- | ----- |
| 1–24    | optional: 2–4 teams | –        | ✔     |

## How to play

A place is named on the TV (or, in Street View mode, shown as Google Street View). Everybody drops
a pin on a pixel map of Germany, Europe or the world on their phone. The reveal shows all pins,
the distances and the place.

In Street View mode the TV slowly looks around by itself. On the phone, **Umsehen** opens the same
spot to look around and walk along the street, **Zur Karte** goes back to the map. Without a TV the
phones start in Street View.

Zoom in with two fingers (or the mouse wheel): borders and coasts are then drawn in full detail.

## Scoring

Up to **1000 points** per round, halving with every _n_ km of distance:

| Map         | Points halve every | 1000 points within |
| ----------- | ------------------ | ------------------ |
| Deutschland | 60 km              | 0.6 km             |
| Europa      | 350 km             | 3.5 km             |
| Welt        | 1500 km            | 15 km              |

## In teams

Switch the lobby to teams and each team plays as one: talk it over, then one phone answers –
the first answer sent counts for everybody in the team ([more](../features.md#teams-and-audience)).

## Settings

| Setting      | Default | Range                                                                                                       |
| ------------ | ------- | ----------------------------------------------------------------------------------------------------------- |
| Runden       | 8       | 1–30                                                                                                        |
| Zeit pro Ort | 30 s    | 10–120 s                                                                                                    |
| Modus        | Name    | Name / Street View / Gemischt (in turns, Street View first); the last two only with a Google key, see below |
| Flüsse       | off     | rivers and lakes on the map; smaller ones appear when zooming in                                            |
| Karten       | all     | built-in and own place sets                                                                                 |

Maps are drawn from [Natural Earth](https://www.naturalearthdata.com/) country borders, rivers
and lakes (public domain; the borders via the `world-atlas` package) and cached in `/data/cache/maps`.

## Street View mode

The mode shows [Google Street View](https://developers.google.com/maps/documentation/javascript/streetview)
and needs a Google key of your own. Without `GOOGLE_MAPS_KEY` the lobby doesn't offer it and the
places are named – unless the VIP who hosts has entered their own Google key (profile → **Eigene
API-Keys**, see [A VIP's own key](../ai-moderator.md#a-vips-own-key)). It is counted apart, with a
limit of its own, and the steps below are the same.

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and link a
   billing account to it.
2. Enable the **Maps JavaScript API** for the project.
3. Create an API key under _Google Maps Platform → Keys & Credentials_.
4. Restrict the key: _Websites_ with the address of your server (e.g. `https://party.example.com/*`),
   and only the _Maps JavaScript API_. The browsers of all players get the key, so this is what
   protects it.
5. Start the container with `GOOGLE_MAPS_KEY=<your key>`. Don't commit the key.

**Costs:** Google bills each panorama object a page creates ("Dynamic Street View"), and
[some are free every month](https://developers.google.com/maps/billing-and-pricing/pricing) (5,000
in December 2026, then $14 per 1,000). A TV or phone creates one and uses it for all rounds until
its page is loaded again; a phone only when _Umsehen_ is opened. The server
counts them and stops at the free 5,000 a month: running games go on where a panorama is already
open, everybody else sees the names, and the lobby offers the mode again next month (Google's month
begins at midnight Pacific time). The admin page (_Webdienste_) shows the count and changes the limit;
its default is `GOOGLE_MAPS_LIMIT`. Only panoramas of this server are counted, not other uses of the
same Google billing account; a budget alert in the console covers those.

**Terms:** Showing Street View next to a map that isn't Google's is only allowed with a billing
address in the [European Economic Area](https://developers.google.com/maps/comms/eea/faq). Google
also asks for terms of use and a privacy policy on your site
([policies](https://developers.google.com/maps/documentation/javascript/policies)). In this mode the
players' browsers load data from Google directly.

If Google has no panorama within 1 km of a place, another place is asked. If Street View doesn't load
(offline, wrong key), the place is named.

## Own places (`/content/kartenraten/`)

```
# Eigene Orte: Ort | Breite | Länge | Info (optional)
# Karte: de (Deutschland), europe oder world. Koordinaten in Dezimalgrad (z.B. aus einer Karten-App).
@titel: Unsere Urlaubsorte
@icon: 🏖️
@karte: europe
Unsere Ferienwohnung auf Rügen | 54.39 | 13.62 | Sommer 2023
```

`@karte:` (or `@map:`) picks the map of the whole file (`de`, `europe` or `world`). General rules (headers,
comments, folders): [Content files](../shares/content.md). Examples:
[`mounts/content/kartenraten/`](../../mounts/content/kartenraten/).

---

Developers: [how Kartenraten is built](../dev/games/kartenraten.md).
