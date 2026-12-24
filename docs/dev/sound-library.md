# The sound library

Guns, explosions, hits, elements, creatures and signals for every game, made by code like all our
sound: no recordings, no licences, nothing to download. **Listen to them all:**
`/preview.html?sounds` (`npm run dev`) – click a tile, its name goes into `audio.fx()`.

```ts
api.audio.fx('ak');
api.audio.fx('explosion', { vol: 0.6, rate: 0.8 }); // softer, deeper
api.audio.fx('shotgun');
api.audio.fx('pumpAction', { wait: 0.35 }); // seconds from now
useEffect(() => api.audio.loadFx('ak', 'explosion'), []); // when the screen opens
```

- **No throttle needed.** The same sound again within its `gap` (mostly 60 ms) is left out: a chain
  of ten bombs is one bang. Every shot sounds a little different (±4 % pitch).
- **On the phones too.** The TV passes the names on to the phones with sound on. Of the `small`
  sounds (shots, hits) only some, so that a machine gun leaves room for the rest.
- **Many players shooting at once** add up: turn single shots down (Hordenalarm: `vol: 0.6`).

## How it works

A recipe (`client/js/common/audio/fx.ts`) adds up layers of noise and tones on a `Sketch`
(`sketch.ts`): a gunshot is a crack, a body that gets duller, and a thump. It is plain arithmetic at
24 kHz, done once per sound (under 1 ms to about 30 ms on a PC, the nuke being the longest), then it
is only played back: one buffer and one gain per shot. `loadFx` spreads that work out before the
first shot.

## A new sound

1. Its name in `shared/fx.ts` (the server lets only these names through to the phones).
2. Its recipe in `fx.ts`: start from the closest one (`shot()` and `bang()` are the bases).
3. Listen on the soundboard, next to the others of its group.
4. `node --test test/fx.test.ts`: not silent, no click at its ends, within its limits.

`vol` sets how loud it is next to the others. Measured through the engine's chain (loudest 0.1 s):
nuke −11 dB, big explosions −13, explosions −14, the podium's fanfare −14, heavy guns −15 to −17, an
AK −19, `ding` −19, a pistol −21, a submachine gun −27, a casing −34.

## What to use it for

| In the library                                                                                | Used by                        |
| --------------------------------------------------------------------------------------------- | ------------------------------ |
| `explosion`, `nuke`, `sizzle`                                                                 | Bombenstimmung                 |
| `pistol`, `smg`, `shotgun`, `sniper`, `launcher`, `grenade`, `splat`, `bite`, `monsterRoar`   | Hordenalarm                    |
| `cannon`, `explosion`, `bigExplosion`, `dirtBurst`, `bounce`, `teleport`, `metalHit`, `laser` | Panzerschlacht                 |
| `grenade`                                                                                     | Schnappschuss                  |
| everything else                                                                               | free for new weapons and games |
