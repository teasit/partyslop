# Performance

The games should run on a **Raspberry Pi 4** as the TV and on cheap phones. Two rules follow:

- **The server does as little as possible.** It checks input and decides; the TV and the phones
  simulate, interpolate and draw. A message goes out when something changed.
- **No latency is traded for smoothness.** No jitter buffers, no delayed input. A slow device gets
  fewer pixels and, as the last step, every second frame.

Sound has its own page: [audio-performance.md](audio-performance.md).

## Measuring

`scripts/perf.ts` starts a real server, fills a room with bots, opens the real TV and phone pages in
headless Chromium and prints what they cost:

```sh
node scripts/build-web.ts                    # measure the bundles that ship (--dev: readable profiles)
node scripts/perf.ts blast kart --phone      # TV and phone of two games, 8 players
node scripts/perf.ts --all --out before.json
node scripts/perf.ts --compare before.json after.json     # a Markdown table
node scripts/perf.ts snake --profile         # the functions that take the time
node scripts/perf.ts golf --server-only      # the server's CPU and the bytes it sends
```

How to read it:

- **fps slow** is the frame rate with the main thread slowed down six times: about one core of a
  Pi 4. The goal is 60, at least a steady 30.
- Without `--hw` WebGL is drawn by the CPU. **gpu ms/frame** then stands for the pixels a weak
  graphics chip has to fill; frame rates of WebGL games mean nothing in this mode.
- With `--hw` WebGL runs on the graphics card and **fps slow** is the CPU's side alone.
- **tex/s** and **buf KB/s** should be near 0 in a calm scene: pictures and shapes belong on the
  graphics chip once.
- **shaders** counts programs built during play. Each one can stop the picture of a weak device for
  a moment.
- Bots play at random. Run a measurement twice before you believe a difference below 15 %.

It is an estimate, not a Pi: memory bandwidth, heat and the video driver are not in it.

## What costs, and what to do instead

| Costs                                                                           | Instead                                                                          |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| painting what did not change                                                    | `Stage2D.frame()` returns `false`: the canvas keeps its picture                  |
| a canvas with a picture per pixel of a 4K TV                                    | pixel art in its own size, CSS makes it bigger                                   |
| uploading a canvas in every frame (`texture.source.update()`)                   | a texture per picture, switch between them (avatars: `avatarTexture` of the kit) |
| paths, text, shadows and blurs on a 2D canvas per frame                         | paint once into a small canvas, then `drawImage`                                 |
| new arrays and objects per frame                                                | pools and loops: a garbage collection is a dropped frame                         |
| a `Sprite` as big as the screen (its shader picks one of 16 textures per pixel) | `Picture` (`/js/common/picture.js`): a shader with one texture                   |
| lit materials over the whole screen in 3D                                       | light baked into the vertices, `FlatMaterial`                                    |
| an empty particle system: a draw call with its own shader                       | `BurstParticles` of the 3D kit sleep while they are empty                        |
| a canvas per view that is copied from an offscreen one                          | one canvas, every view draws into its part (`multiview.ts`)                      |
| the whole state in every message                                                | what changed; positions as short numbers                                         |
| CSS animations of anything but `transform` and `opacity`                        | those two; `steps()` where it is pixel art                                       |
| a loop that measures the page (`getBoundingClientRect` …)                       | measure once, again on `ResizeObserver`                                          |

## Quality on its own

`Stage2D` and `Stage3D` (`scale: 'auto'`) watch their frames
([`quality.ts`](../../client/js/common/quality.ts)): while frames are missing they give up pixels
step by step, then every second frame – an even 30 steers better than 60 with holes. The level is
kept for a day per stage. A game asks `stage.quality.lean` to leave out what nobody misses (half the
particles). A stage with its own loop uses `Quality` directly.

Two things keep a phone from a coarse picture for nothing:

- **Fewer pixels must help.** A device whose frames are as slow with the leanest picture as with all
  pixels (within 15 %) is not slow because of them: a browser that saves the battery at 30 pictures a
  second, a slow processor. It gets all pixels back, keeps them for the day and is not put on every
  second frame. A steady 45 a second – every second picture of a 90 Hz screen – does not count as
  slow at all.
- **A floor.** `Stage3D` never draws fewer than 252 pixels on the short side of its element
  (`keepSharp`): 0.42 × a phone held sideways would be 384 × 173. A TV never gets that low.
