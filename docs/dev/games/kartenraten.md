# Kartenraten – design

Game id `geo` · [Player docs](../../games/kartenraten.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                              |                                                                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [`shared/games/geo.ts`](../../../shared/games/geo.ts)             | contract: `GeoHostView`, `GeoPlayerView`, `MapInfo`, `XY` (map position as 0…1 of width/height), `RegionId`     |
| [`server/games/geo/index.ts`](../../../server/games/geo/index.ts) | `Geo`, `parsePlaceFile`                                                                                         |
| [`server/geo.ts`](../../../server/geo.ts)                         | `REGIONS`, pixel map rendering from Natural Earth (`world-atlas` topojson), projection, distances, `geoPoints`  |
| [`client/games/geo/`](../../../client/games/geo/)                 | `host.tsx`, `player.tsx`, `map.ts` (pixel map with pins), `street.ts` and `street-box.tsx` (Google Street View) |

## Maps

`REGIONS` defines the three maps: longitude/latitude window, pixel width, `waterRank` and
`scoreKm`. The server makes two files of each map, once (cached in `/data/cache/maps`), and sends
`MapInfo` (region, their URLs, size, aspect):

- a small pixel image of the whole map: the TV, and phones until they zoom in;
- `MapDetail`, the outlines in full detail (`mapDetail()`: 1:10m borders cut to the region, SVG path
  data on a grid of 12,000 units, 15–370 KB compressed). A zoomed-in phone draws the part in view
  from it on a canvas over the image (`PinMap`'s `detail` option), so borders are thin at every zoom.

Both are made from the same outlines; raise `MAP_VERSION` when either changes. With the setting
`rivers` they also have rivers and lakes from `server/geo-water.json` (made by
[`scripts/geo-water.ts`](../../../scripts/geo-water.ts) from Natural Earth). Every river and lake has
the `zoom` it shows up at: up to the region's `waterRank` always, then 1.5 ranks more per doubling.

Pins travel as `XY`
fractions of the map, so TV and phones of any size agree; the server's projection converts them
back to longitude/latitude for the distance.

## Flow

```
intro → question (guessTime) ─(all pinned)→ reveal (10 s) → scores (6 s) → question …
```

- A place file's `@karte:` header sets the region of all its places; the round uses that map.
- Street View mode (`GOOGLE_MAPS_KEY`; `mixed`: the odd rounds only): instead of the name the views carry `street`, the place's
  coordinates. `StreetBox` shows the nearest panorama; the server never talks to Google
  and nothing of Google's is stored. The name stays off the screens until the reveal (the
  coordinates are in the page's data, as in every Street View game).
- A device that can't show it sends `nostreet`. From the TV: no panorama → a spare place, Street View
  broken → the name for everybody. From a phone: the name for this phone; no panorama on any of them
  → a spare place.
- The key is not in the views: a page asks for it before its first panorama (`sync` with a random id of
  the page), the server counts the page against the month's limit (`QUOTA`, `server/kit/quota.ts`)
  and answers with a `key` event – or `null` at the limit, then this device gets the name.
- `streetView()` is one panorama object per page, moved from question to question: Google bills each
  object. A TV picture nobody sees (`data-hidden`) and the preview load nothing.
- Phones send `{ a: 'pin', x, y }` once (0…1, validated); when every online player has pinned, the
  reveal follows.

## Rules in code

`geoPoints(km, scoreKm)` = `1000 × 0.5^(km / scoreKm)`, 1000 within 1 % of `scoreKm` (bullseye).
Achievements use the result: `bullseye` (1000), `navi` (rounds ≥ 500 points), `lost` (more than
`max(5 × scoreKm, 2000)` km off).

## AI moderator

`reveal` moments with the distances of the players.

## Tests

[`test/games.test.ts`](../../../test/games.test.ts) (parser, scoring, projection, shapes),
[`test/browser.test.ts`](../../../test/browser.test.ts) (drawing while zoomed in),
[`test/browser-geo.test.ts`](../../../test/browser-geo.test.ts) (Street View mode, with a stand-in for Google).
