# Kartenraten – design

Game id `geo` · [Player docs](../../games/kartenraten.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                              |                                                                                                                |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`shared/games/geo.ts`](../../../shared/games/geo.ts)             | contract: `GeoHostView`, `GeoPlayerView`, `MapInfo`, `XY` (map position as 0…1 of width/height), `RegionId`    |
| [`server/games/geo/index.ts`](../../../server/games/geo/index.ts) | `Geo`, `parsePlaceFile`, photo cache                                                                           |
| [`server/geo.ts`](../../../server/geo.ts)                         | `REGIONS`, pixel map rendering from Natural Earth (`world-atlas` topojson), projection, distances, `geoPoints` |
| [`server/wikiimg.ts`](../../../server/wikiimg.ts)                 | `WikiImageCache` – cached Wikipedia pictures (shared with Wer bin ich?)                                        |
| [`client/games/geo/`](../../../client/games/geo/)                 | `host.ts`, `player.ts`, `map.ts` (pixel map with pins)                                                         |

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
- `question()` is `async`: in photo mode it waits for the place's Wikipedia photo
  (`WikiImageCache`, rendered as a small pixel photo – fits the look and hides most text on signs);
  without a photo the name is shown. In photo mode the name stays secret until the reveal.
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
[`test/browser.test.ts`](../../../test/browser.test.ts) (drawing while zoomed in).
