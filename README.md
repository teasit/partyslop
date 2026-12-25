# PARTY <img src="public/img/favicon.svg" alt="📺" height="24"> SLOP

![GitHub Release](https://img.shields.io/github/v/release/teasit/partyslop)
![Docker Build Status](https://img.shields.io/github/actions/workflow/status/teasit/partyslop/docker.yml?logo=docker&label=beta%20build&branch=main)
![Tests](https://img.shields.io/github/actions/workflow/status/teasit/partyslop/tests.yml?logo=nodedotjs&label=tests&branch=main)

<a href="docs/features.md"><img src="docs/partyslop.svg" alt="PARTYSLOP – friendslop for parties: phones as game pads, 19 games, pixel avatars, gold and shop, achievements, chiptune, AI moderator, arcade, VIP remote, teams and audience, Discord bot, self-hosted" width="100%"></a>
All features in detail: [docs/features.md](docs/features.md).

## Games

<img src="https://raw.githubusercontent.com/teasit/partyslop/media/partyslop.gif" alt="Bots playing a few of the games on the PARTYSLOP TV buddy's screen, channel after channel with TV static in between, ending on the PARTYSLOP wordmark" width="100%">

|                                                                           | Game                                 | Docs                                                        |
| ------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| <img src="public/img/games/quiz.svg" alt="" width="24" height="24">       | Schätzomat / Guesstimator            | [schaetzomat.md](docs/games/schaetzomat.md)                 |
| <img src="public/img/games/poker.svg" alt="" width="24" height="24">      | Quiz Poker                           | [quiz-poker.md](docs/games/quiz-poker.md)                   |
| <img src="public/img/games/songs.svg" alt="" width="24" height="24">      | Song Quiz                            | [song-quiz.md](docs/games/song-quiz.md)                     |
| <img src="public/img/games/bluff.svg" alt="" width="24" height="24">      | Lügenbaron / Baron of Lies           | [luegenbaron.md](docs/games/luegenbaron.md)                 |
| <img src="public/img/games/price.svg" alt="" width="24" height="24">      | Preisfieber / Price Fever            | [preisfieber.md](docs/games/preisfieber.md)                 |
| <img src="public/img/games/draw.svg" alt="" width="24" height="24">       | Kritzeln / Doodle                    | [kritzeln.md](docs/games/kritzeln.md)                       |
| <img src="public/img/games/taboo.svg" alt="" width="24" height="24">      | Wortverbot / Forbidden Words         | [wortverbot.md](docs/games/wortverbot.md)                   |
| <img src="public/img/games/geo.svg" alt="" width="24" height="24">        | Kartenraten / Map Guess              | [kartenraten.md](docs/games/kartenraten.md)                 |
| <img src="public/img/games/durak.svg" alt="" width="24" height="24">      | Dummkopf / Durak                     | [dummkopf.md](docs/games/dummkopf.md)                       |
| <img src="public/img/games/quip.svg" alt="" width="24" height="24">       | Pointen Duell / Punchline Duel       | [pointen-duell.md](docs/games/pointen-duell.md)             |
| <img src="public/img/games/mutter.svg" alt="" width="24" height="24">     | Deine Mutter Battle / Yo Mama Battle | [deine-mutter-battle.md](docs/games/deine-mutter-battle.md) |
| <img src="public/img/games/muehle.svg" alt="" width="24" height="24">     | Mühle / Nine Men's Morris            | [muehle.md](docs/games/muehle.md)                           |
| <img src="public/img/games/salad.svg" alt="" width="24" height="24">      | Wortsalat / Word Salad               | [wortsalat.md](docs/games/wortsalat.md)                     |
| <img src="public/img/games/rap.svg" alt="" width="24" height="24">        | Reimschlacht / Rhyme Battle          | [reimschlacht.md](docs/games/reimschlacht.md)               |
| <img src="public/img/games/whoami.svg" alt="" width="24" height="24">     | Wer bin ich? / Who Am I?             | [wer-bin-ich.md](docs/games/wer-bin-ich.md)                 |
| <img src="public/img/games/memory.svg" alt="" width="24" height="24">     | Pärchenjagd / Pair Hunt              | [paerchenjagd.md](docs/games/paerchenjagd.md)               |
| <img src="public/img/games/besiedeln.svg" alt="" width="24" height="24">  | Besiedeln / Colonize                 | [besiedeln.md](docs/games/besiedeln.md)                     |
| <img src="public/img/games/zeitstrahl.svg" alt="" width="24" height="24"> | Zeitstrahl / Timeline                | [zeitstrahl.md](docs/games/zeitstrahl.md)                   |
| <img src="public/img/games/snake.svg" alt="" width="24" height="24">      | Schlangengrube / Snake Pit           | [schlangengrube.md](docs/games/schlangengrube.md)           |

See also the game specific documentation: [docs/games/](docs/games/)

## Languages

How far each language is translated. To add or complete one, see
[translations](docs/development.md#translations).

<!-- lang-status:start (generated by node scripts/lang-status.ts, don't edit) -->

| Language       | UI strings | Playable games |
| -------------- | ---------- | -------------- |
| Deutsch (`de`) | 100 %      | 22 / 22        |
| English (`en`) | 99 %       | 21 / 22        |

Playable games count the games of the release image (`:latest`). Missing UI strings fall back to German.

<details>
<summary>Per game: built-in content entries</summary>

|                                                                           | Game                                                | `de`  | `en` |
| ------------------------------------------------------------------------- | --------------------------------------------------- | ----- | ---- |
| <img src="public/img/games/quiz.svg" alt="" width="24" height="24">       | Schätzomat / Guesstimator                           | 3,825 | 100  |
| <img src="public/img/games/poker.svg" alt="" width="24" height="24">      | Quiz Poker                                          | 3,825 | 100  |
| <img src="public/img/games/songs.svg" alt="" width="24" height="24">      | Song Quiz                                           | 609   | –    |
| <img src="public/img/games/zeitstrahl.svg" alt="" width="24" height="24"> | Zeitstrahl / Timeline                               | 212   | 100  |
| <img src="public/img/games/tretstart.svg" alt="" width="24" height="24">  | Tretstart / Seed Money                              | 180   | 50   |
| <img src="public/img/games/whoami.svg" alt="" width="24" height="24">     | Wer bin ich? / Who Am I?                            | 406   | 38   |
| <img src="public/img/games/zivten.svg" alt="" width="24" height="24">     | Zivtenalarm (beta)                                  | ✓     | ✓    |
| <img src="public/img/games/bluff.svg" alt="" width="24" height="24">      | Lügenbaron / Baron of Lies                          | 545   | 100  |
| <img src="public/img/games/price.svg" alt="" width="24" height="24">      | Preisfieber / Price Fever                           | 223   | 100  |
| <img src="public/img/games/draw.svg" alt="" width="24" height="24">       | Kritzeln / Doodle                                   | 1,021 | 316  |
| <img src="public/img/games/taboo.svg" alt="" width="24" height="24">      | Wortverbot / Forbidden Words                        | 998   | 100  |
| <img src="public/img/games/buddel.svg" alt="" width="24" height="24">     | Buddelfunk / Mole Radio (beta)                      | 268   | 153  |
| <img src="public/img/games/geo.svg" alt="" width="24" height="24">        | Kartenraten / Map Guess                             | 599   | 505  |
| <img src="public/img/games/durak.svg" alt="" width="24" height="24">      | Dummkopf / Durak                                    | ✓     | ✓    |
| <img src="public/img/games/quip.svg" alt="" width="24" height="24">       | Pointen Duell / Punchline Duel                      | 623   | 100  |
| <img src="public/img/games/mutter.svg" alt="" width="24" height="24">     | Deine Mutter Battle / Yo Mama Battle                | 124   | 124  |
| <img src="public/img/games/karaoke.svg" alt="" width="24" height="24">    | Karaoke (beta)                                      | 51    | –    |
| <img src="public/img/games/muehle.svg" alt="" width="24" height="24">     | Mühle / Nine Men's Morris                           | ✓     | ✓    |
| <img src="public/img/games/besiedeln.svg" alt="" width="24" height="24">  | Besiedeln / Colonize                                | ✓     | ✓    |
| <img src="public/img/games/schrabbeln.svg" alt="" width="24" height="24"> | Schrabbeln (beta)                                   | ✓     | ✓    |
| <img src="public/img/games/memory.svg" alt="" width="24" height="24">     | Pärchenjagd / Pair Hunt                             | ✓     | ✓    |
| <img src="public/img/games/koffer.svg" alt="" width="24" height="24">     | Übergepäck / Excess Baggage (beta)                  | ✓     | ✓    |
| <img src="public/img/games/bowling.svg" alt="" width="24" height="24">    | Bowling (beta)                                      | ✓     | ✓    |
| <img src="public/img/games/kanu.svg" alt="" width="24" height="24">       | Kanu-Cup / Canoe Cup                                | ✓     | ✓    |
| <img src="public/img/games/golf.svg" alt="" width="24" height="24">       | Golf (beta)                                         | ✓     | ✓    |
| <img src="public/img/games/snapshot.svg" alt="" width="24" height="24">   | Schnappschuss Spektakel / Snapshot Spectacle (beta) | ✓     | ✓    |
| <img src="public/img/games/salad.svg" alt="" width="24" height="24">      | Wortsalat / Word Salad                              | 180   | 90   |
| <img src="public/img/games/rap.svg" alt="" width="24" height="24">        | Reimschlacht / Rhyme Battle                         | 48    | 50   |
| <img src="public/img/games/blast.svg" alt="" width="24" height="24">      | Bombenstimmung / Blast Party                        | ✓     | ✓    |
| <img src="public/img/games/horde.svg" alt="" width="24" height="24">      | Hordenalarm / Horde Alert (beta)                    | ✓     | ✓    |
| <img src="public/img/games/snake.svg" alt="" width="24" height="24">      | Schlangengrube / Snake Pit                          | ✓     | ✓    |
| <img src="public/img/games/kart.svg" alt="" width="24" height="24">       | Vollgas (beta)                                      | ✓     | ✓    |
| <img src="public/img/games/epochen.svg" alt="" width="24" height="24">    | Epochenschlacht / Age Clash (beta)                  | ✓     | ✓    |
| <img src="public/img/games/wimmel.svg" alt="" width="24" height="24">     | Wimmelbild / Seek & Find (beta)                     | ✓     | ✓    |
| <img src="public/img/games/stroop.svg" alt="" width="24" height="24">     | Blaumacher / Colour Clash (beta)                    | ✓     | ✓    |
| <img src="public/img/games/ludo.svg" alt="" width="24" height="24">       | Rauswurf! / Knock Out! (beta)                       | ✓     | ✓    |
| <img src="public/img/games/halbe.svg" alt="" width="24" height="24">      | Halbe-Halbe / Fifty-Fifty (beta)                    | ✓     | ✓    |
| <img src="public/img/games/tanks.svg" alt="" width="24" height="24">      | Panzerschlacht / Tank Clash (beta)                  | ✓     | ✓    |

✓ needs no content · – not translated yet (greyed out in the lobby, or not enough to start)

</details>

<!-- lang-status:end -->

## Quick start

```bash
docker run -d --name partyslop \
  -p 8080:8080 \
  -p 127.0.0.1:8081:8081 \
  -v ./content:/content:ro \
  -v ./data:/data \
  -v ./emotes:/emotes \
  -v ./music:/music \
  ghcr.io/teasit/partyslop:latest
```

> [!IMPORTANT]
> On first run, open the admin page `http://localhost:8081` on the server
> and create a **VIP** profile. VIP level is required to host a lobby!
> From another computer, tunnel to it (`ssh -L 8081:localhost:8081 <server>`),
> or bind the port to the server's LAN IP instead of `127.0.0.1`.

Once you have a VIP-profile head to `http://<server>:8080` on the TV/laptop,
choose **HOST**, tap your VIP profile and enter the PIN. The TV shows the new
lobby at `/tv/<lobby-code>`; everybody plays at `/<lobby-code>`. The rest should be self-explanatory.
More on hosting: [VIP hosting and Remote Control](docs/features.md#vips-hosting-and-remote-control)

**A TV without mouse and keyboard** (e.g. a Raspberry Pi): open `http://<server>:8080/tv` on it. It
shows a QR code; the VIP who scans it opens the lobby on that TV and runs it from their phone.
To start it with sound and in fullscreen:

```bash
chromium --kiosk --autoplay-policy=no-user-gesture-required 'http://<server>:8080/tv'
```

More: [Pairing a TV](docs/features.md#pairing-a-tv).

See [`docker-compose.yml`](docker-compose.yml) for a complete example. To run it without Docker,
see [Development](docs/development.md#running-without-docker).

## Ports & security

| Port                       | Purpose                                                                                                                   | Exposure                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `8080`                     | App, REST + WebSocket                                                                                                     | Must be published to the internet for Remote Play (ideally behind a reverse proxy) |
| `8081`                     | Admin page. Profile management, lobby management, Discord bot settings, AI moderator usage overview, shop management etc. | **Never** to the internet: `localhost` only (as in the example) or LAN only        |
| `HTTPS_PORT` (e.g. `8443`) | Optional: App with a self-signed certificate, if you don't have/want a reverse proxy.                                     | like `8080`                                                                        |

> [!IMPORTANT]
> Some game mechanics only work over secure web traffic (HTTPS): browsers only give web pages the
> **microphone** ([Karaoke](docs/games/karaoke.md)) and the **motion sensors**
> ([Bowling](docs/games/bowling.md), [Schnappschuss Spektakel](docs/games/schnappschuss-spektakel.md))
> on secure pages. Either put the app behind a reverse proxy with a real certificate
> (`PUBLIC_URL=https://…`, `TRUST_PROXY=1`), or set `HTTPS_PORT` for a self-signed certificate
> (every phone confirms the browser warning once) or pass your own with `TLS_CERT`/`TLS_KEY`.

## Environment variables

| Variable               | Default         | Description                                                                                                                                                                                            |
| ---------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GAME_LANG`            | `de`            | Currently only English `en` and German `de` are available, see [Languages](#languages) for what is translated.                                                                                         |
| `PUBLIC_URL`           | –               | Address phones use to reach the player port, e.g. `https://party.example.com`. Used for the QR code. If unset, it is derived from the address the host screen was opened with.                         |
| `HTTPS_PORT`           | `0` (off)       | Serves the player app on this port over HTTPS as well; the QR code then points there.                                                                                                                  |
| `TLS_CERT` / `TLS_KEY` | –               | Own certificate + key (PEM files). Without them a self-signed certificate is created once in `/data/tls`.                                                                                              |
| `BETA_GAMES`           | `0`             | `1` also offers the games still in testing (marked **BETA** in the game selection) on a release image; `0` hides them on the Docker `:beta` image.                                                     |
| `TRUST_PROXY`          | `0`             | Set to `1` when a reverse proxy sits in front of the player port (uses `X-Forwarded-For/-Proto`, sets `Secure` cookies on HTTPS).                                                                      |
| `DISCORD_TOKEN`        | -               | See also: [Discord bot](docs/discord-bot.md)                                                                                                                                                           |
| `DISCORD`              | `0`             | See also: [Discord bot](docs/discord-bot.md)                                                                                                                                                           |
| `ANTHROPIC_API_KEY`    | -               | Used for live text commentary generation. See also: [AI moderator](docs/ai-moderator.md)                                                                                                               |
| `OPENAI_API_KEY`       | -               | Used for live voiceover of text commentary. See also: [AI moderator](docs/ai-moderator.md)                                                                                                             |
| `PUID` / `PGID`        | `1000` / `1000` | User/group the server runs as. On start the container makes the writable mounts (`/data`, `/music`, `/drawings`) belong to them. **Unraid: `99` / `100`** (nobody:users). Don't combine with `--user`. |

All other settings (ports, timeouts, music, demo mode, limits, Discord, AI moderator, …) are
listed in [Configuration](docs/configuration.md).

## Mounts

Folders mounted into the container to share content with partyslop. Everything except `/data` is
optional. The format of each share is described in its own document:

| Path         | Content                                                                                                                                                                                                                                                          | Format                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `/data`      | Database (`db.json`: profiles, stats, achievements, devices), uploaded avatars, image and map cache, TLS certificate, training data of the motion games (Bowling, Kanu-Cup). **Back this up.** Writable; the container fixes its owner on start (`PUID`/`PGID`). | managed by partyslop                                                                                                                          |
| `/questions` | Your own estimation questions (Schätzomat, Quiz Poker).                                                                                                                                                                                                          | [Question files](docs/shares/questions.md)                                                                                                    |
| `/emotes`    | Emotes: your pictures plus the emoji list and settings from the admin page (writable).                                                                                                                                                                           | [Emotes](docs/shares/emotes.md)                                                                                                               |
| `/music`     | Downloaded songs + `library.json`, and your own audio files (Song Quiz). Writable.                                                                                                                                                                               | [Song Quiz → Music](docs/games/song-quiz.md#music-music)                                                                                      |
| `/drawings`  | Kritzeln pictures saved by VIPs. Writable (e.g. a NAS share).                                                                                                                                                                                                    | [Kritzeln → Saved pictures](docs/games/kritzeln.md#saved-pictures-drawings)                                                                   |
| `/songs`     | Your own song lists (Song Quiz).                                                                                                                                                                                                                                 | [Song Quiz → Song lists](docs/games/song-quiz.md#song-lists-songs)                                                                            |
| `/figures`   | Your own figures for „Wer bin ich?“ (`*.txt` + pictures).                                                                                                                                                                                                        | [Wer bin ich? → Own figures](docs/games/wer-bin-ich.md#own-figures-figures)                                                                   |
| `/content`   | Your own content for the other games (one sub folder per game), Karaoke songs and shop items.                                                                                                                                                                    | [Content files](docs/shares/content.md), [Karaoke songs](docs/games/karaoke.md#songs-contentkaraoke), [Shop items](docs/shares/shop-items.md) |
| `/voices`    | Your own voices for the AI moderator (Pocket TTS, Piper).                                                                                                                                                                                                        | [Own voices](docs/shares/voices.md)                                                                                                           |

Text content is rescanned whenever the lobby is opened (or shows the game) – no restart needed.
Images (emotes, shop items) are read on start; emotes are also managed on the admin page (upload, sticker editor, rescan). Examples of every share:
[`mounts/`](mounts/).

## Documentation

- [Configuration](docs/configuration.md)<br>
  all environment variables
- [Features](docs/features.md)<br>
  profiles, avatars, shop, gold, achievements, arcade, emotes, teams, audience, TV view, VIPs, 18+/SFW/kids, demo mode, security
- [AI moderator](docs/ai-moderator.md)<br>
  a voice that comments on the games (Claude / OpenAI): setup, cost, privacy
- [Discord bot](docs/discord-bot.md)<br>
  posts open lobbies to Discord channels
- [Content files](docs/shares/content.md)<br>
  the common format of all text content
- [Development](docs/development.md)<br>
  running without Docker, debugging, tests, project layout, translations, CI
- [Writing a game](server/games/README.md)<br>
  the game module contract

## License & legal

PARTY SLOP is free software under the [GNU Affero General Public License v3.0 or later](LICENSE)
(© 2026 teasit). If you run a modified version for others over a network, the AGPL requires you
to offer them its source code. The license does not cover the name "PARTY SLOP": forks
please use their own name (see [LICENSE](LICENSE)).

**Independent project.** PARTY SLOP is not affiliated with, endorsed or sponsored by Jackbox
Games, Inc., Sony Interactive Entertainment, Nintendo, Hasbro, GeoGuessr AB, YouTube/Google,
Docker, Inc. or any other company. All product names and trademarks mentioned in the code, docs
and content belong to their owners and are used only to describe or compare.

**Original games and content.** The games are original implementations of common party-game
mechanics and traditional games (Durak, Nine Men's Morris, pairs). Code, pixel art, chiptune
music and the bundled questions, prompts and word lists were written for this project. If you
believe something here infringes your rights, please
[open an issue](https://github.com/teasit/partyslop/issues) and it will be removed.

**Your media, your responsibility.** PARTY SLOP ships no commercial music, videos or karaoke
songs. Song lists only name songs (artist, title, year). Audio comes from files you provide or,
optionally, from YouTube via [yt-dlp](https://github.com/yt-dlp/yt-dlp) or the YouTube embed:
downloading may breach YouTube's terms of service and, depending on your country, copyright law.
Use it only where you are allowed to, for private use at your own party; your own audio files
(`MUSIC_MODE=stream` or files in `/music`) avoid downloads altogether. The same goes for
UltraStar karaoke files and their audio, which you add yourself. Pictures for _Wer bin ich?_ are
loaded from Wikipedia/Wikimedia Commons at runtime and stay under their authors' licenses
(`FACE_LOOKUP=0` turns this off).
