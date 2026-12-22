# 🎵 Song Quiz

> A song plays on the TV – sort it into your timeline or guess the release year.

| Players | Teams               | Audience | Pause |
| ------- | ------------------- | -------- | ----- |
| 1–16    | optional: 2–4 teams | –        | ✔     |

## How to play

A clip of a song plays on the TV. Everybody can additionally type **title and artist**.

**Zeitstrahl** (timeline) mode: everybody starts with one card in their own timeline. Place the
song between the right neighbours; a correct placement adds the card. The first to _Karten zum
Sieg_ cards wins (otherwise most cards after _Max. Runden_).

- **Coins** 🪙: you start with 2 (max. 5). Naming title _and_ artist correctly earns a coin.
- Spend 3 coins to **buy** the card without placing it, or 1 coin for the **decade** hint.
- Final score: cards × 10 + coins.

**Jahr schätzen** (year) mode: type the release year.

| Difference           | Points  |
| -------------------- | ------- |
| exact                | 5       |
| ±1 year              | 3       |
| ±3 years             | 2       |
| ±5 years             | 1       |
| title / artist right | +1 each |

### Teams

The lobby chooses free-for-all or **teams** (2–4); everybody picks their team there. The rules
follow the board game Hitster:

- The teams **take turns**, each song belongs to one team. A team shares one timeline (or score) and
  its coins. Talk it over: any phone of the team can answer, the first answer counts. Teams without
  anybody online are skipped.
- Only the team at turn gets the card (or, in _Jahr schätzen_, the points).
- The **other teams guess along**: naming title _and_ artist earns them a coin. Each team has one try
  per song. After the team at turn has answered, everybody has 12 more seconds; _Weiter_ on the phone
  of every team ends them early.
- The team at turn can spend 1 coin on **another song**, besides the decade hint and buying the card.
- **Karten klauen** (setting, off by default, timeline mode only): once the card is placed, another
  team can bet a coin on a different gap, one team per gap. If the card was misplaced and their gap
  is right, they get it. The coin is gone either way.
- _Max. Runden_ counts one song per team as a round.

Typed titles and artists are matched forgivingly: case, accents, small typos, bracket parts
("(I Can't Get No) Satisfaction") and long enough partial titles count.

## Settings

| Setting                      | Default    | Range                                                                   |
| ---------------------------- | ---------- | ----------------------------------------------------------------------- |
| Spielmodus                   | Zeitstrahl | Zeitstrahl / Jahr schätzen                                              |
| Max. Runden                  | 15         | 3–60                                                                    |
| Karten zum Sieg (Zeitstrahl) | 8          | 3–20                                                                    |
| Hörzeit                      | 30 s       | 10–90 s                                                                 |
| Ausschnitt                   | auto       | auto (about a third into the song, usually the chorus) / start / random |
| Karten klauen (Teams)        | off        | on / off                                                                |
| Songlisten                   | all        | built-in and own lists                                                  |

The _Musik_ line shows how many songs are playable per list (`ready/total`) and the download
progress. Songs this VIP has not heard yet come first.

## Song lists (`/songs`)

Plain UTF-8 text files (`*.txt`) in `/songs`, one song per line:

```
@titel: Partyklassiker
@icon: 🪩
Interpret | Titel | Jahr | Quelle (optional) | Start in Sekunden (optional)
ABBA | Dancing Queen | 1976
Queen | Bohemian Rhapsody | 1975 | https://www.youtube.com/watch?v=fJ9rUzIMcZQ | 60
Unsere Band | Proberaum-Hit | 2019 | proberaum/hit.mp3
```

- **Quelle** empty → yt-dlp searches YouTube for "Interpret - Titel audio" (works well for known
  songs). A YouTube link/id pins the exact video, a file name refers to an audio file in `/music`.
- **Start** sets where the clip begins; otherwise the _Ausschnitt_ setting decides.
- Built-in lists ship with the image (international and German hits, rock, film songs …, see
  [`content/de/songs/`](../../content/de/songs/)). Example: [`mounts/songs/beispiel.txt`](../../mounts/songs/beispiel.txt).
- Header lines and comments work like in all content files, see
  [Content files](../shares/content.md#common-format).

## Music (`/music`)

Downloaded songs (~4 MB each) and `library.json` live in `/music` (writable). Your own audio
files (mp3/m4a/ogg/…) can be placed here as well and referenced from a song list. Downloaded
audio is only served to host screens (a VIP's host login), never to phones.

Where the audio comes from is set with `MUSIC_MODE`:

| Mode             |                                                                          |
| ---------------- | ------------------------------------------------------------------------ |
| `download`       | yt-dlp downloads the audio into `/music`                                 |
| `stream`         | the YouTube embed plays in the host browser; only video ids are resolved |
| `auto` (default) | download, stream if a download fails                                     |

Downloaded songs are played first; streamed ones only when there aren't enough. During the intro
and each reveal the TV already loads the next clip, and the countdown on the phones starts only
once the clip plays on the TV (at most 10 s later) – a TV far away from the server doesn't cost
anybody guessing time. Streamed songs play in the TV's browser: log in to YouTube there (Premium →
no ads), otherwise an ad can hold up the clip.

Songs are fetched when a Song Quiz starts (`MUSIC_PRELOAD=0`, default). `MUSIC_PRELOAD=1` downloads/resolves
all songs of all lists in the background, on start and whenever the lobby is opened – on a small CPU
that many yt-dlp runs can make the server stop answering. The admin page's music panel has
**Load missing** to do that once, and **Stop** to abort the running downloads and empty the queue.
`YTDLP_UPDATE=1` runs `yt-dlp -U` on every start (recommended, YouTube changes often),
`YTDLP_ARGS` passes extra arguments (e.g. `--extractor-args youtube:player_client=web`).

## YouTube cookies

Not required. If downloads fail with _"Sign in to confirm you're not a bot"_, or you want
age-restricted songs and the higher-bitrate Premium audio formats, export the cookies of a
(Premium) YouTube account in Netscape format:

```bash
# on a computer where you are logged in to YouTube in Firefox:
yt-dlp --cookies-from-browser firefox --cookies youtube-cookies.txt --skip-download "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
```

Then upload or paste the file on the **admin page** (section _Song Quiz – YouTube downloads_);
it is stored as `DATA_DIR/youtube-cookies.txt`. There you can also test the cookies (does YouTube
offer the Premium audio formats?), see when they expire, update yt-dlp, and retry, re-search or
pick another video for single songs.

Cookies expire from time to time; re-export and upload them again when downloads start failing.
In **stream** mode no cookies are needed on
the server: the YouTube player runs in the host's browser, so whoever is logged in there (e.g.
with Premium → no ads) is used.

Please respect YouTube's terms of service and copyright: downloads are meant for private use at
your own party (see [License & legal](../../README.md#license--legal)).

---

Developers: [how Song Quiz is built](../dev/games/song-quiz.md).
