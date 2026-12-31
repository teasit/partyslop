# Song Quiz – design

Game id `songs` · [Player docs](../../games/song-quiz.md) · general module contract:
[Writing a game](../../../server/games/README.md)

## Files

| File                                                                  |                                                                                                                                           |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`shared/games/songs.ts`](../../../shared/games/songs.ts)             | contract: `SongHostView` (`intro`, `listen`, `reveal`), `SongPlayerView` (`place`, `year`, `rival`, `reveal` …), `SongSource`, `SongCard` |
| [`server/games/songs/index.ts`](../../../server/games/songs/index.ts) | `SongQuiz`, `slotCorrect`, `yearPoints`                                                                                                   |
| [`server/games/songs/match.ts`](../../../server/games/songs/match.ts) | forgiving title/artist matching                                                                                                           |
| [`server/music.ts`](../../../server/music.ts)                         | `MusicLibrary` (`ctx.music`): song lists, yt-dlp downloads, `library.json`                                                                |
| [`client/games/songs/`](../../../client/games/songs/)                 | `host.ts`, `player.ts` (timeline / year input), `song-player.ts` (audio file or YouTube embed)                                            |

## The music library

The song lists (`/songs` + built-in [`content/de/songs/`](../../../content/de/songs/)) are only metadata. `MusicLibrary`
turns every song into a playable source (`SongSource`): a downloaded file in `/music`, an own
audio file, or – in stream mode – a resolved YouTube video id that `song-player.ts` plays with the
YouTube embed in the host browser. Preloading (`MUSIC_PRELOAD=1`, off by default) runs in the background on start and
whenever the lobby opens; `MusicLibrary.stop()` (admin **Stop**) empties the queue and aborts the running yt-dlp processes; the settings' `library` info field shows `ready/total`. Audio is served
to host screens only.

Starting the game kicks off downloads for the selected lists, so the next attempt works even if
few songs were ready. Downloaded songs come first, streamed (YouTube) songs only after them; within
both, songs the VIP has not heard yet come first (content tracking).

## Flow

```
intro (14 s) → listen: cue (≤ 10 s) → clip (clipTime) ─(all done)→ reveal (9 s) → listen … → finish
```

- **Prefetch:** the next round's song is drawn when the intro / reveal starts (`queueNext()`),
  together with its start offset, and named in that host view as `next`. The TV loads the file
  into a hidden `<audio>`, already at the clip's start (`SongPlayer.prefetch`), so a TV on a slow
  line far from the server still plays right away. For YouTube only the IFrame API is loaded ahead.
- **Cue:** `listen` begins with `endsAt: null`. The phones stay on their last screen until the host
  screen sends `{ a: 'playing', round }` (the clip is audible); then the countdown starts and the
  phones get the answer screen. `CUE_MAX_MS` (10 s) caps the wait (autoplay blocked, YouTube ad,
  only read-only `/tv/` views, which can't send); "Weiter" skips it.
- Starting cards and round songs are drawn from the same deck (`draw()`), so a song never comes
  up twice in a game.
- `startOffset()`: the song file's start, or `auto` ≈ a third into the song (usually the chorus),
  `start` or `random`.
- Phone messages: `place` (slot in the timeline) or `year`, `name` (title + artist, once), `buy`
  (3 coins, timeline only), `decade` (1 coin hint); with teams also `skip`, `steal` and `pass`.

## Teams

`teams: TEAM_PLAY` ([team play](../../../server/games/README.md#team-play)): with teams in the lobby, `players` holds one `SongPlayer` per team
(key `team<id>`) instead of one per person, so timeline, coins and answers are shared.

- `turn` is the key of the team whose song it is (`nextTurn()` skips teams with nobody online). Its
  phones show `place` / `year`, the others `rival`; `onPlayer` ignores everything but `name`,
  `steal` and `pass` from the others.
- The answer of the team at turn starts the **closing** phase (`CLOSING_MS`, 12 s, still the `listen`
  screen): the last chance to name or steal. It ends early when every online team is done (named
  and nothing left to bet, or `pass`).
- `skip` (1 coin) draws another song for the same turn and round; the view keys count `played`
  songs, so the TV starts the new clip.
- `steal` (setting, timeline mode): bets are kept in `steals`, one per gap. At the reveal the first
  bet on a right gap gets the card, but only if the team at turn was wrong.

## Rules in code

- `slotCorrect(timeline, slot, year)` – a slot is correct if the year fits between its neighbours
  (equal years count on either side).
- `yearPoints(diff)`: 5 / 3 / 2 / 1 / 0 for 0 / ≤1 / ≤3 / ≤5 / more years.
- Coins: start 2, max 5, +1 for title _and_ artist right.
- Timeline mode ends as soon as somebody has `target` cards (`winners()`); the final score is
  `cards × 10 + coins`, so coins break ties.
- `matches()` normalises case, accents and punctuation, accepts bracket parts and long enough
  partial titles, and uses the shared Levenshtein similarity for typos.

## AI moderator

`ctx.moderate` moments: `reveal` (the song and how the players did). Besides these, the core offers a welcome and the podium.

## Tests

[`test/songs.test.ts`](../../../test/songs.test.ts) (song file parsing, YouTube ids, fuzzy
matching, timeline slots and year points, team mode), plus the e2e and demo suites
([`test/helpers.ts`](../../../test/helpers.ts) starts servers with temporary mount folders).
