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
4. **Not an option:** pre-rendering the tracks to audio files. Tempo and suspense follow the
   intensity, and the phones play along in sync.
