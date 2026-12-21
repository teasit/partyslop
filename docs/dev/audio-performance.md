# Audio performance

The chiptune engine (`client/js/common/audio.ts`) synthesizes every note while it plays: no audio
files. That makes it cheap to load and lets tempo and suspense follow the game, but the browser's
audio thread pays for every note. On a slow TV box (Android TV) the main menu and the games lagged
with the music on and ran smoothly with it off.

## Where the time goes

Every note builds its own small WebAudio graph: `tone()` an oscillator and a gain (plus an LFO for
vibrato), `synth()` a lowpass, a gain and 2–3 detuned oscillators, `noise()` a buffer source, a
biquad and a gain. Behind them sit the track bus with a soft clipper (2× oversampled), the
convolution reverbs `hall`/`room`, a lowpass and a compressor on the master.

A track creates 20–130 nodes per second. Handing them over costs the main thread little (about
1–2 ms per second of music on a desktop); **the audio thread rendering them is the cost**.

Measured on a desktop (Chromium, `OfflineAudioContext`, 20 s of each track at intensity 0.5, render
time only, Dec 2026):

| Tracks                                                    | Render time per 20 s | One desktop core |
| --------------------------------------------------------- | -------------------- | ---------------- |
| menu: sunny, groove, boogie, dreamy                       | 190–400 ms           | 1–2 %            |
| `rave` (also in the `menu` rotation)                      | 900–2300 ms          | 5–12 %           |
| heaviest: rainyWaltz, cafeBossa, frontline (ages, puzzle) | 2300–2800 ms         | 12–14 %          |

A TV box's ARM cores are roughly 10–15× slower: the heavy tracks need close to a whole core, and
the TV box shares its 2–4 cores with the PixiJS rendering.

What the cheaper variants saved (same benchmark):

| Change                                               | Render time        |
| ---------------------------------------------------- | ------------------ |
| 24 kHz instead of 48 kHz                             | −50 %, every track |
| no compressor                                        | 0–10 %             |
| no convolution reverb (hall/room tracks only)        | −25 to −50 %       |
| no 2× oversampling in the clipper                    | ~0                 |
| pre-filtered noise (no biquad per drum hit)          | −5 to −30 %        |
| all of the above + one oscillator per `synth()` note | −65 % (≈ 3× less)  |

To measure again: bundle `audio.ts` with esbuild into a page, replace `window.AudioContext` with a
function returning an `OfflineAudioContext`, call `new Chip().unlock()`, feed `song.step()` for
20 s of steps and time `startRendering()`. Swap `createConvolver` / `createDynamicsCompressor` for
`createGain`, or wrap `noise` / `synth`, for the variants. Run it in headless Chromium via
`playwright-core`.

## Done

- **24 kHz context** (`MUSIC_RATE`). The master lowpass sits at 9 kHz, so nothing audible is lost.
  Recorded audio through the engine (the KI-Moderator's Piper voices, 22 kHz) loses nothing either.
  Clips that must keep their quality play outside the engine, in an `<audio>` element or the YouTube
  player, like the Song Quiz clips (`client/games/songs/song-player.ts`).
- **`latencyHint: 'playback'` on the TV** (`Chip.latency`, set in `client/js/host/main.ts`).
  Android otherwise gives the smallest buffers: the audio thread wakes very often and a slow box
  gets dropouts and load. Phones keep `'interactive'` for instant tap feedback. The TV's sound
  comes later by its `outputLatency`, so `position` and `place()` count what is heard, not what is
  scheduled: phones playing the TV's music stay in sync.

## To do, if a TV box still lags

1. **Measure on the device first.** Open the TV page via `chrome://inspect` (USB or network
   debugging on the TV). The WebAudio panel shows the context's _Render Capacity_; the
   Performance panel shows the frame rate with music on and off.
2. **A custom synth in an AudioWorklet** (the structural fix). One node renders all voices
   (pulse, triangle, saw, noise, simple filters, a cheap echo for the reverb) in its own code,
   instead of hundreds of short-lived WebAudio nodes. Songs keep calling `tone`, `noise`, `synth`,
   `punch`, `kick`, `riser` and the buses, so `step()` functions don't change. Native nodes are
   fast per sample, and JS on a slow ARM core may not be, so prototype it on one heavy track and
   benchmark it against the engine before rewriting. If it wins, it makes step 3 unnecessary.
3. **Otherwise, a light sound mode** for slow devices: one oscillator per `synth()` note and no
   vibrato, cached pre-filtered noise buffers, a feedback delay instead of the convolver, no
   compressor, no oversampling. Switch it on automatically, from a short offline test render at
   unlock or frame drops while music plays, with an override in the sound panel.
4. ~~**Not an option:** pre-rendering the tracks to audio files.~~ Decided otherwise (Dec 2026):
   the music is pre-rendered, see below. Tempo following the intensity note by note and step-exact
   phone sync are no longer requirements.

## Pre-rendered music

Every song is rendered to audio files at build time; the client will play them in `<audio>`
elements, and the live engine keeps only the sound effects (this switch is in progress: so far the
files are made, served and shipped, the client still synthesizes live).

```bash
npm run music                      # every song – only what changed since the last run
npm run music -- tension hotSeat   # only these songs
npm run music -- --force           # everything again
npm run music -- --zip music.zip   # afterwards the files and the manifest in a ZIP
npm run music -- --hash            # the input hash (CI's cache key)
```

[`scripts/render-music.ts`](../../scripts/render-music.ts) bundles the songs and the synth
([`client/js/common/audio/`](../../client/js/common/audio/): `songs.ts`, `synth.ts`, and `plan.ts`
for what is rendered how long) into a blank page of headless Chromium (playwright-core; the
browser of the tests, `CHROMIUM_PATH`) and renders each song in an `OfflineAudioContext` at
**48 kHz stereo**, through the engine's whole chain (music volume, master gain, 9 kHz lowpass,
compressor). ffmpeg (on the `PATH`, with libopus) encodes **Opus in WebM** (96 kbit/s constrained
VBR; Chrome, Firefox and Safari play Opus in WebM, and Safari did so years before Ogg) and
**AAC in MP4** (`.m4a`, 128 kbit/s, ffmpeg's own encoder) for the browsers without Opus. Out come
`public/music/<song>[.<variant>].<hash>.webm|m4a` and `public/music/manifest.json` – the type is
`MusicManifest` in [`shared/music-manifest.ts`](../../shared/music-manifest.ts), which also
describes the layout of a file. The server serves them at `/music/` (`serveMusic` in
`server/web.ts`): the audio with HTTP ranges and cached for good (the hash is in the name), the
manifest revalidated. `public/music/` is not in git.

- **Length:** a song lasts as long as it plays before its playlist moves on (`Song.bars` or the
  playlist's `bars`, as `trackSteps` counts), else (standalone songs, `stakes`, `countdown`) 32
  bars – a whole number of every such song's patterns. After a pre-roll of 50 ms (some songs play a
  note a little before its step) the music runs from `loopStart` to `loopEnd`, then only its tail
  rings out (cut where it stays below −70 dBFS, at most 8 s, faded out at the end).
- **Loops:** any file can loop: a second element starts the file when the first is at
  `loopEnd − loopStart` and the first plays its tail out underneath. The overlap means no gap and
  no click, even if the second one starts a little late.
- **Intensity:** fixed-tempo songs are rendered once. The suspense songs (`stakes`, `countdown`,
  including `tension`) build up layer by layer, so they get a `calm` (intensity 0.35, used from 0) and a `tense` render (0.9, used from 0.6). The techno songs (tempo + 10 bpm × i², a few
  layers) are rendered once at intensity 0.3. Every track records its tempo at intensity 0, 0.1, …
  1 (`bpm`), every render its own: playbackRate = bpm(intensity) / render bpm follows the tempo.
- **Level:** the files are the engine's output × `gain` (1: the engine's level). A render that
  peaks above −1 dBFS fails the run instead of being written (the loudest is at about −6 dBFS);
  lower `RENDER.gain` in `plan.ts` then – one gain for every song keeps their balance.
- **Incremental:** each render stores the hash of its input (the bundled, comment-free page code:
  songs, synth, settings – plus the encoder settings). Unchanged renders are skipped, files of old
  renders deleted. The Nordic and Mars tracks are seeded, other randomness (noise, the reverb's
  impulse) differs from run to run: a new render is never bit-identical.
- **Cost:** all 88 songs (99 renders, about 172 minutes of music) take about 2 minutes on 16 cores
  (Dec 2026); Opus 122 MB, AAC 161 MB in all.
- **CI:** [`music.yml`](../../.github/workflows/music.yml) renders (cached by the input hash with
  `actions/cache`, so usually it only restores) and hands `public/music/` on as an artifact: to
  every test job (`tests.yml` → `test-file.yml`), into the build context of the images
  (`docker.yml`, `pr-image.yml`; the Dockerfile copies `public/`), and to every release as
  `partyslop-music-<version>.zip` (`docker.yml`, job `music-release`). An image built without it
  (`docker build` of a fresh checkout) has no music files.

The notes are handed to the `OfflineAudioContext` a second ahead, between `suspend()` points, like
the live engine does: a note's nodes are processed from the moment they are connected, so handing
over a whole track up front made a two-minute techno track take minutes instead of a second. The
benchmark above fed 20 s at once, so its absolute times are on the high side.
