# Audio performance

The game's sound comes in two parts:

| What                                       | Where it plays                                                        | Code                                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **music** (the chiptune tracks)            | pre-rendered files (`npm run music`) in `<audio>` elements            | `client/js/common/audio/music-player.ts`, driven by `Chip` in `client/js/common/audio.ts` |
| **sound effects** (`ding`, `fanfare`, …)   | synthesized live in one WebAudio context, at the device's sample rate | `Chip` (`audio.ts`) on the synth's instruments (`audio/synth.ts`)                         |
| **speech** (AI moderator, `rap`, `mutter`) | an `<audio>` element of its own, from a blob, at full quality         | `Chip.playVoice`                                                                          |
| Song Quiz clips, karaoke backing           | their own elements / players (unchanged)                              | `client/games/songs/song-player.ts`, `client/games/karaoke/backing.ts`                    |

Vollgas is the one game with sounds that go on all the time: the karts' engines and tyres
(`client/games/kart/sound.ts`). One oscillator and one filter per kart, one noise for all of them,
at most four karts, nothing while the sound effects are off: about 125 ms of render time per 20 s,
measured like the tracks below (0.6 % of a desktop core).

The public API (`playMusic`, `switchMusic`, `setIntensity`, `followMusic`, `duck`, the volume
settings …) is the same as when the music was synthesized live; the games did not change.

## Why: the music was synthesized live

Until Dec 2026 the engine synthesized every note while it played: every note built its own small
WebAudio graph (oscillators, gains, filters, an LFO for vibrato), behind them track buses with a
soft clipper, convolution reverbs, a lowpass and a compressor. A track created 20–130 nodes per
second, and the **audio thread rendering them** was the cost. On a slow Android TV box the menu and
the games lagged with the music on and ran smoothly with it off; a Pixel 7 phone crackled; on
headphones the 24 kHz context (a measure to halve that cost) sounded dull.

Measured then on a desktop (Chromium, `OfflineAudioContext`, 20 s of each track at intensity 0.5):

| Tracks                                                    | Render time per 20 s | One desktop core |
| --------------------------------------------------------- | -------------------- | ---------------- |
| menu: sunny, groove, boogie, dreamy                       | 190–400 ms           | 1–2 %            |
| `rave` (also in the `menu` rotation)                      | 900–2300 ms          | 5–12 %           |
| heaviest: rainyWaltz, cafeBossa, frontline (ages, puzzle) | 2300–2800 ms         | 12–14 %          |

A TV box's ARM cores are roughly 10–15× slower: the heavy tracks needed close to a whole core,
shared with the PixiJS rendering. 24 kHz instead of 48 kHz halved it, cheaper variants (no
convolver, one oscillator per voice …) saved up to 3× – not enough. So the owner decided: **the
music is pre-rendered** and plays through the device's media pipeline, the cheapest path on a TV;
tempo following the intensity note by note and step-exact phone sync are no longer required.

## The music player

`MusicPlayer` (`audio/music-player.ts`) plays what `Chip` decides (the playlists' shuffled rotation,
rounds, skips, the TV's track on a phone):

- **Files:** it fetches `/music/manifest.json` (`MusicManifest`, `shared/music-manifest.ts`) on the
  first music and picks the first format of `formats` the browser plays (`canPlayType`): Opus in
  WebM, else AAC.
- **A clock per track:** where in its file the track is heard and how fast it moves. While an
  element plays, the clock follows it; it also runs while nothing sounds (muted, a phone in the
  background, no files), so the music comes back where it would be by now.
- **Loops and track changes:** a track that plays until the round ends (a song, `stakes`,
  `countdown`) loops: at `loopEnd − loopStart` a second element starts the same file from 0 (its
  step 0 sounds at the first one's `loopEnd`) while the first plays out its tail. A playlist moves
  on the same way with the next track's file, a breath (0.35 s) after `loopEnd`. The element for the
  handover is loaded 4 s before (`PRELOAD`); a 25 ms timer (`every()`, which keeps pace in a
  background tab) and a precise timeout for the last milliseconds start it. Elements take a moment
  from `play()` until they sound: the player measures this start lag on every handover
  (`MusicPlayer.lead`, starting from a 50 ms guess) and starts that much early.
- **Intensity:** `playbackRate = bpm(intensity) / render.bpm` from the manifest's tempo curve,
  gliding (time constant 0.3 s), never a seek. `PRESERVE_PITCH` (true) keeps the pitch; set it to
  false and a faster tempo is also higher, like a tape. The suspense tracks have a `calm` and a
  `tense` render: crossing a render's `from` switches over with a 0.3 s crossfade at the same step;
  back to the calmer one only 0.1 below its `from` (`HYSTERESIS`).
- **Volume:** `element.volume` = music slider × ducking × fade, ramped in 10 ms steps (a cut or skip
  fades over 60 ms, ducking over 0.3 s). The files are at the level the live engine had (music ×
  0.55 × master 0.6 → compressor), so volume 1 keeps the old balance with the sound effects
  (× 0.9 × master 0.6 → compressor, unchanged). **iOS Safari** ignores `element.volume` (it reads
  back 1): only there – detected by writing and reading back – the elements play through a
  `MediaElementAudioSourceNode` → gain in the sound effects' context. Nowhere else does the music go
  through WebAudio.
- **Genres:** the `menu` playlist holds the tracks of every genre (`GENRES`); `Chip` shuffles only the
  ticked ones (`setGenre`, kept in localStorage next to the volumes). A phone that plays along needs
  no list: it gets the track.
- **Muted** (or the slider at 0, or a phone in the background, `Chip.hold`): the elements pause
  instead of playing at volume 0. Turned on, the track plays from where its clock is.
- **Autoplay:** mobile browsers let `play()` only on elements started in a gesture. `unlock()`
  (and `autostart()`) start a fixed pool of 6 elements with a moment of silence; they are reused
  for every track. The speech has two such elements.
- **No manifest** (a `docker build` of a fresh checkout, `npm run music` not run) **or a track not
  rendered:** the music is silent with one console warning. Everything else behaves: track names,
  track-change events, skips and rounds; a track without a file has no end, so a playlist stays on
  its track until the round changes or the host skips.

### Phones and PCs that play the TV's music

The TV reports its track with a `MusicSync` (`shared/protocol.ts`): the track, its render
(`variant`), the position in that file (`pos`, seconds) at a server time (`at`), the intensity and
an optional fade – on every track change, when the intensity changes by 0.05, and every 15 s. The
server checks every field (`musicSync` in `server/room.ts`). The phone (`Chip.followMusic`) plays the
TV's render from where the TV is now (seeks once per track change), follows the intensity with the
tempo only, and seeks again only when it drifts more than `DRIFT` (0.3 s) from the TV. A TV track
that ended by itself lets the phone's copy play to its end first; at its end without news from the
TV it waits `HOLD` (1.5 s), then loops.

## Sound effects

Which sound to use when: [Sound design](sound-design.md).

`Chip` keeps the live part: `tone`, `noise`, `seq` and the named effects, `relaySfx`/`playSfx`, the
sound effect volume and mute. Its AudioContext runs at the device's default sample rate (no
resampling) with `latencyHint: 'playback'` on the TV (larger buffers, a slow box keeps up) and
`'interactive'` on phones (a tap answers at once). It builds only the effects' chain: master gain
0.6 → 9 kHz lowpass → compressor, as before. The synth's music buses, the clipper and the reverbs
are for the renderer only. (`drumroll`'s kick, which played on the music bus, is a sound effect now,
at the same level.)

## Measure on a device, if problems remain

1. **Open the page on the device** via `chrome://inspect` (USB or network debugging on the TV, the
   phone). Performance panel: the frame rate with the music on and off (🔊 slider to 0 pauses the
   elements). The music now costs a media decoder per element (one, two during a loop or crossfade).
2. **WebAudio panel:** the sound effects' context: its _Render Capacity_ and sample rate. It is idle
   between effects; a burst (`cashIn`, `drumroll`) is short.
3. **Seams:** the browser test (`test/browser-music.test.ts`) logs where a loop's second element
   starts against `loopEnd − loopStart` (headless Chromium: a few ms). On a device, the measured
   start lag is `MusicPlayer.lead` (a breakpoint in `music-player.ts` after a loop or two shows it);
   if seams are audible, compare it with what you hear.
4. **Stutter only with a fast tempo:** try `PRESERVE_PITCH = false` (no time-stretching).
5. **Phones drifting:** the TV re-reports every 15 s; `DRIFT` sets how far apart they may be before
   a phone seeks.

## Pre-rendered music

Every song is rendered to audio files at build time.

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
**48 kHz stereo**, through the synth's whole chain (music volume, master gain, 9 kHz lowpass,
compressor). ffmpeg (on the `PATH`, with libopus) encodes **Opus in WebM** (96 kbit/s constrained
VBR; Chrome, Firefox and Safari play Opus in WebM, and Safari did so years before Ogg) and
**AAC in MP4** (`.m4a`, 128 kbit/s, ffmpeg's own encoder) for the browsers without Opus. Out come
`public/music/<song>[.<variant>].<hash>.webm|m4a` and `public/music/manifest.json` – the type is
`MusicManifest` in [`shared/music-manifest.ts`](../../shared/music-manifest.ts), which also
describes the layout of a file. The server serves them at `/music/` (`serveMusic` in
`server/web.ts`): the audio with HTTP ranges and cached for good (the hash is in the name), the
manifest revalidated. `public/music/` is not in git.

The pages don't load the notes: for them `scripts/build-web.ts` replaces `songs.ts` by the list of
songs and playlists (80 KB less to load and run on every page).

- **Length:** a song lasts as long as it plays before its playlist moves on (`Song.bars` or the
  playlist's `bars`, as `trackSteps` counts), else (standalone songs, `stakes`, `countdown`) 32
  bars – a whole number of every such song's patterns. After a pre-roll of 50 ms (some songs play a
  note a little before its step) the music runs from `loopStart` to `loopEnd`, then only its tail
  rings out (cut where it stays below −70 dBFS, at most 8 s, faded out at the end).
- **Loops:** any file can loop (see the player above): the overlap of the two elements means no gap
  and no click, even if the second one starts a little late.
- **Intensity:** fixed-tempo songs are rendered once. The suspense songs (`stakes`, `countdown`,
  including `tension`) build up layer by layer, so they get a `calm` (intensity 0.35, used from 0)
  and a `tense` render (0.9, used from 0.6). The techno songs (tempo + 10 bpm × i², a few layers)
  are rendered once at intensity 0.3. Every track records its tempo at intensity 0, 0.1, … 1
  (`bpm`), every render its own: playbackRate = bpm(intensity) / render bpm follows the tempo.
- **Level:** the files are the synth's output × `gain` (1: the level the music always had). A render
  that peaks above −1 dBFS fails the run instead of being written (the loudest is at about −6 dBFS);
  lower `RENDER.gain` in `plan.ts` then – one gain for every song keeps their balance (and lower the
  sound effects by as much).
- **Incremental:** each render stores the hash of its input (the bundled, comment-free page code:
  songs, synth, settings – plus the encoder settings). Unchanged renders are skipped, files of old
  renders deleted. The Nordic and Mars tracks are seeded, other randomness (noise, the reverb's
  impulse) differs from run to run: a new render is never bit-identical. A change to `synth.ts` or
  `songs.ts` code (not comments) renders everything again.
- **Cost:** all 88 songs (99 renders, about 172 minutes of music) take about 2 minutes on 16 cores
  (Dec 2026); Opus 122 MB, AAC 161 MB in all.
- **CI:** [`music.yml`](../../.github/workflows/music.yml) renders (cached by the input hash with
  `actions/cache`, so usually it only restores) and hands `public/music/` on as an artifact: to
  every test job (`tests.yml` → `test-file.yml`), into the build context of the images
  (`docker.yml`, `pr-image.yml`; the Dockerfile copies `public/`), and to every release as
  `partyslop-music-<version>.zip` (`docker.yml`, job `music-release`). An image built without it
  (`docker build` of a fresh checkout) has no music files, and plays no music.

The notes are handed to the `OfflineAudioContext` a second ahead, between `suspend()` points: a
note's nodes are processed from the moment they are connected, so handing over a whole track up
front made a two-minute techno track take minutes instead of a second. The benchmark above fed 20 s
at once, so its absolute times are on the high side.
