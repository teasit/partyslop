# Old TV browsers

The TV page (`/tv`) also runs in the browser of a smart TV. Such a browser is part of the
firmware and is never updated, so the model year decides what it understands:

| TVs of   | LG webOS            | Samsung Tizen        |
| -------- | ------------------- | -------------------- |
| 2020     | 5: Chromium 68      | 5.5: Chromium 69     |
| 2021     | 6: Chromium 79      | 6.0: Chromium 76     |
| 2022     | 22: Chromium 87     | 6.5: Chromium 85     |
| **2023** | **23: Chromium 94** | **7.0: Chromium 94** |
| 2024     | 24: Chromium 108    | 8.0: Chromium 108    |
| 2025     | 25: Chromium 120    | 9.0: Chromium 120    |

(From the [LG](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine) and
[Samsung](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
developer pages.)

## What the build is made for: Chromium 94

`TARGET` in [`scripts/build-web.ts`](../../scripts/build-web.ts) is the oldest browser esbuild writes
code for. Going down to 94 added nothing to the bundles. `test/web-build.test.ts` checks that no file,
PixiJS and `@pixi/3d` included, has newer syntax. The functions that are missing there are added by
[`old-browsers.ts`](../../client/js/common/old-browsers.ts); a new one that is used on the TV page
needs a line in it (or don't use it).

None of this has been tried on a real TV: the tests only have today's Chromium, one of them with
those functions taken away. 3D games are not expected to run on a TV's own graphics chip.

CSS that Chromium 94 ignores, where a game looks different there:

- `cqw`, `cqh` (105) on the TV screens of Besiedeln (the board), Pärchenjagd (the cards), Tretstart
  (the slides), Blaumacher and Übergepäck (text): the size is dropped or inherited. Besiedeln,
  Pärchenjagd and Tretstart need a `vw`/`vh` size for browsers without them.
- `color-mix()` (111): tinted backgrounds are transparent.
- `:has()` (105), `dvh` (108): only on phones, except the see-through picture beside a PC's game.

## What Chromium 85–87 (the TVs of 2022) would need

1. **No import map** (89). Pages find the hashed files through one. The build knows all names: it
   could write the hashed URL into the static imports (`pixi.js`, `/vendor/…`, also inside the copied
   `@pixi/3d` files), and the few `import('/games/<id>/…')` could go through `asset()`.
2. **No top-level `await`** (89) in `client/js/host/main.ts` (and `demo`): the page's start has to
   move into a function in front of a dynamic import. esbuild can't do this by itself.
3. **`TARGET` 85**: private fields and methods and static class fields are rewritten.
4. **Functions**: `Array.at` (92, in more than 30 files), `Object.hasOwn` (93), `replaceChildren` (86).
5. **CSS**: `aspect-ratio` (88) in the lobby (QR code) and several games. esbuild already rewrites
   `inset`.

Chromium 68–79 (2020 and 2021) also has no `gap` in flex boxes (84), which nearly every screen
uses, and no `?.`/`??` (80, rewritten by esbuild). That is a second stylesheet for everything, not a
build option.
