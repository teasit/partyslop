# 🎙️ AI moderator

Optional: a voice that watches the games and comments on them on the TV – cynical, friendly, like a
sports reporter … It uses Claude (Anthropic) or OpenAI with your own API key.

## Setup

Set an API key and the 🎙️ button appears next to the lobby code on the TV:

```yaml
environment:
  ANTHROPIC_API_KEY: 'sk-ant-…' # Claude writes the comments
  OPENAI_API_KEY: 'sk-…' # OpenAI speaks them (alone: OpenAI also writes)
```

| Keys        | Comments written by | Voice                    |
| ----------- | ------------------- | ------------------------ |
| Claude only | Claude              | the server's own (Piper) |
| OpenAI only | OpenAI              | OpenAI                   |
| both        | Claude              | OpenAI                   |

Without an OpenAI key, the server speaks itself, at no cost: with [your own voices](shares/voices.md) (Pocket TTS or
Piper, in `/voices`), or with [one that it downloads](shares/voices.md#the-voice-the-server-gets-itself) (German and English).

`MODERATOR_TTS=browser` tries the TV browser's own speech
synthesis instead – many browsers have none (Linux Firefox/Chromium without speech-dispatcher,
smart TVs).

### A VIP's own key

A key set as an environment variable counts for every lobby of the server. Without one, each VIP can
bring their own: on the phone, open the profile → **Eigene API-Keys**. The server tries the key at
once. It then works in the lobbies this VIP hosts; when another VIP takes a lobby over, theirs is
used, or the moderator is quiet.

- The VIP picks the Claude model (Haiku by default, it costs a fraction of Opus) and sets their own
  limits per hour and day. Their use is counted apart from the server's and shown to them.
- Only API keys work, not the login of a Claude subscription.
- `MODERATOR=0` switches the moderator off for these keys, too.
- A Google key there offers [Street View](games/kartenraten.md#street-view-mode) in the same way.

The keys are stored encrypted in `/data/vip-keys.json`. The secret for it is made once in
`/data/vip-keys.secret`; set `VIP_KEYS_SECRET` instead to keep it out of the backups of `/data`.

## In the lobby

Under 🎙️ the VIP picks:

- the **mood**: _Zynisch_ (default), _Freundlich_, _Sportreporter_, _Kunstkritiker_,
  _Gelangweilt_, _Chaotisch_
- how much it talks
- the voice (OpenAI voices: marin (default), cedar, ash, ballad, coral, sage, verse, echo, alloy,
  shimmer) – or one of your [own voices](shares/voices.md) (Pocket TTS or Piper)
- subtitles on/off
- free-text wishes ("calls everybody Schatzi", up to 300 characters)

The settings are stored per VIP. _Probe-Spruch_ tries it out; _Aus_ switches it off for this VIP.

The lobby owner can change all of this from the phone too: the remote has a 🎙️ submenu with the
same settings and _Probe-Spruch_ – also while a game runs. Other VIPs in the lobby don't get it
(the settings belong to the owner's profile).

## What it comments on

- **[Kritzeln](games/kritzeln.md)** gets the most comments: the moderator looks at the picture
  twice per turn (without giving the word away – the word is filtered out of every comment before
  it is spoken) and judges the finished picture when the word is revealed.
- **[Schätzomat](games/schaetzomat.md)** and **[Preisfieber](games/preisfieber.md)** get comments
  on the question, the reveal and the standings; **[Kartenraten](games/kartenraten.md)** and
  **[Song Quiz](games/song-quiz.md)** on the reveal.
- The other games get their own moments: the lies and the truth in
  **[Lügenbaron](games/luegenbaron.md)**, duels and results in
  **[Pointen Duell](games/pointen-duell.md)** and **[Wortsalat](games/wortsalat.md)**, turns and
  summaries in **[Wortverbot](games/wortverbot.md)**, solved figures in
  **[Wer bin ich?](games/wer-bin-ich.md)**, singers and results in **[Karaoke](games/karaoke.md)**,
  showdowns, wins and busted players in **[Quiz Poker](games/quiz-poker.md)**, the Dummkopf in
  **[Dummkopf](games/dummkopf.md)**, mills and the end of a board in **[Mühle](games/muehle.md)**,
  knock-outs and players coming home in **[Rauswurf!](games/rauswurf.md)**,
  lucky pairs, streaks and forgotten cards in **[Pärchenjagd](games/paerchenjagd.md)**, sevens,
  cities, monopolies, a slain kraken and the winner in **[Besiedeln](games/besiedeln.md)**, big plays
  and rejected words in **[Schrabbeln](games/schrabbeln.md)**. Bowling and
  Schnappschuss Spektakel only get the welcome and the podium.
- Every game gets a welcome and a comment at the podium. How chatty it is depends on the game
  (a lot for Kritzeln and the quizzes, little for card and board games).
- **Lobby small talk:** while no game runs, it makes a remark about the players or the wait every
  `MODERATOR_LOBBY_SECONDS` (default 60) – at most 20 in a row.
- **18+ / SFW / kids:** in an [SFW lobby](features.md#18-and-sfw-lobbies) it keeps it clean (no swear
  words, nothing suggestive); in 18+ lobbies (the default) it may swear; in a
  [kids lobby](features.md#kids-lobbies) it also talks child friendly (short sentences, simple
  words, encouraging).
- **[Reimschlacht](games/reimschlacht.md)**: the same voice raps the verses (one speech call per
  verse, counted on the usage panel as `rap`).
- **[Deine Mutter Battle](games/deine-mutter-battle.md)**: the voice reads the jokes out (one speech
  call per joke, made when it's written; usage `read`). With fewer than two voters the moderator's
  model judges each joke 1–10 (usage `judge`), and with an OpenAI key freestyles are transcribed live
  (Realtime API, `MODERATOR_STT_MODEL`, default `gpt-4o-transcribe`). At the end it sums up the best
  and the worst joke.
- **[Schrabbeln](games/schrabbeln.md)**: if the host allows it, the model checks words a player
  doubts (usage `words`) – and decides, or only suggests while the players vote.

The music ducks while it talks. Demo games stay silent.

## Players can have it say something

While the moderator is on, every player has a 🎙️ button – on the phone in the header, on a PC in the
top bar. For gold (`MODERATOR_SAY_PRICE`, default 50) it
says a text of up to 200 characters on the TV:

- **Vorlesen:** word for word, straight to the voice – the AI model isn't asked.
- **An den Moderator:** a wish ("roast Ada") that the model works into a comment in its own style.
  Its rules of taste still apply. **Anonym** is ticked by default: the model isn't told who sent
  the wish, so it can't give the name away. Without the tick it may name the sender.

Nobody is named for a text that is read out.

Paid texts wait until the moderator has finished speaking and come before its own comments, in any
phase and whatever its chattiness. Each player has one text waiting at a time, a lobby at most five.
If a text can't be said (API error, limit reached, moderator switched off meanwhile), the gold comes
back. In SFW lobbies texts with swear words are refused. Each text counts against the comment limit
and is logged on the admin page (`say` / `wish`).

## It remembers the players

- **Notes:** when something memorable happens – somebody misses a Schätzomat question by
  miles, draws a word beyond recognition, nails a price to the cent – the moderator may keep a
  short note. Each profile gets a small markdown file, `<DATA_DIR>/moderator-memory/<profile id>.md`:

  ```markdown
  # Ada

  - 2026-12-09 · Schätzomat: schätzte den Eiffelturm auf 30 Meter
  - 2026-12-09 · Kritzeln: ihre Giraffe hielten alle für einen Staubsauger
  ```

  When a player is part of a moment, their newest notes go into the prompt, and it brings up old
  disasters now and then. The model asks for a note with an extra line in its answer (never
  spoken); a note that names a still-secret solution is dropped. Guests and lobby bots get no
  notes; deleting a profile deletes its file. At most 30 notes per player (the oldest go first).
  The files are plain text – read, edit or delete them as you like.

- **Looks:** it also knows what the players of a moment wear (hat, glasses, outfit … from the
  shop), their title and what is on their profile picture. Each picture is looked at once (one
  model call with the picture, counted on the usage panel as `look` and against the limit); the
  description is kept with the profile until the picture changes. It may tease about gear, poses,
  props and grimaces – never about body or face.

## Cost and limits

Every comment is one model call (+ one speech call); Kritzeln calls also send a small picture.
Lobbies close when their VIP is gone – no heartbeat from their TV, no phone of theirs, and no other
VIP to take over (`HOST_TIMEOUT`) – so a forgotten lobby doesn't keep talking. A
party evening is typically 30–80 comments. `MODERATOR_MAX_PER_HOUR` / `MODERATOR_MAX_PER_DAY` cap
it (all lobbies together); when the limit is reached, it pauses.

The **admin page** (🎙️ KI-Moderator, three tabs) shows which API keys are set and what they are used for,
_Verbindung testen_ (one tiny real call), the limit, usage today / 30 days / in total (comments, API
calls, tokens, speech characters, errors, dropped spoilers, estimated cost), the last 14 days, per
game and per VIP, and the last comments with latency, tokens and cost. Costs are estimates from a
price table (`MODERATOR_PRICE_*`); the real bill is at the provider.

## Privacy

- The key never leaves the server; phones get nothing from the moderator. (A Google key does: Google's
  script needs it in the browsers.)
- What the moderator comments on goes to the AI provider – player names, the texts players pay it to say, guesses and answers,
  Kritzeln drawings, the notes about the players and what they wear. Switch it off per VIP
  (🎙️ → _Aus_) or leave the key unset.
- **Profile pictures** (selfies!) are sent to the AI provider once each so it can describe them.
  `MODERATOR_PICTURES=0` never sends them; `MODERATOR_MEMORY=0` keeps no notes.
  On a [public server](development.md#public-server) both are off unless set to `1`.

## Environment variables

| Variable                                     | Default                            | Description                                                                                                                                                                                                              |
| -------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`       | –                                  | Switches the moderator on (see the table above).                                                                                                                                                                         |
| `MODERATOR_API_KEY` + `MODERATOR_PROVIDER`   | –                                  | Alternative to the two keys: one key, provider `anthropic` or `openai` (keys starting with `sk-ant-` are detected).                                                                                                      |
| `MODERATOR_MODEL`                            | `claude-opus-5-5` / `gpt-4.1-mini` | Chat model (must understand images for Kritzeln).                                                                                                                                                                        |
| `MODERATOR_EFFORT`                           | `low`                              | Claude only: thinking effort (`low` / `medium` / `high`) – low keeps comments quick.                                                                                                                                     |
| `MODERATOR_TTS`                              | `auto`                             | Voice: `openai` (needs an OpenAI key), `browser` (the TV browser's speech synthesis), `off` (subtitles only). `auto` = OpenAI if there is an OpenAI key, otherwise a local voice, or subtitles only while there is none. |
| `MODERATOR_TTS_MODEL`                        | `gpt-realtime-2.1-mini`            | OpenAI speech model. `gpt-realtime-*` speaks over the Realtime API; `gpt-4o-mini-tts` / `tts-1` use the old speech API (shut down by OpenAI on 2027-01-06).                                                              |
| `MODERATOR_DEFAULT_VOICE`                    | on                                 | `0` = don't download a [voice](shares/voices.md#the-voice-the-server-gets-itself) when there is no other one.                                                                                                            |
| `PIPER_PYTHON`                               | set in the image                   | Python with the package `piper-tts`, speaks the [own voices](shares/voices.md). Empty = no own voices.                                                                                                                   |
| `POCKET_TTS_PATH`                            | set in the image                   | The program `pocket-tts`, speaks the Pocket TTS [own voices](shares/voices.md). Empty = none of them.                                                                                                                    |
| `MODERATOR_LOBBY_SECONDS`                    | `60`                               | In the lobby the moderator makes a remark this often (about the players or the wait); `0` = off. At most 20 in a row.                                                                                                    |
| `MODERATOR_PRICE_IN` / `MODERATOR_PRICE_OUT` | price table                        | Cost estimate: USD per million input / output tokens (needed for models the table doesn't know).                                                                                                                         |
| `MODERATOR_TTS_PRICE`                        | `15`                               | … and USD per million characters of speech.                                                                                                                                                                              |
| `MODERATOR_MAX_PER_HOUR`                     | `120`                              | At most this many comments per hour – all lobbies together, `0` = no limit.                                                                                                                                              |
| `MODERATOR_MAX_PER_DAY`                      | `600`                              | At most this many comments per day (stored in `db.json`, survives restarts), `0` = no limit.                                                                                                                             |
| `MODERATOR_SAY_PRICE`                        | `50`                               | Gold a player pays to [have it say something](#players-can-have-it-say-something); `0` = free, `off` = not offered.                                                                                                      |
| `MODERATOR_MEMORY`                           | `1`                                | `0`: no notes about players (no files written or read).                                                                                                                                                                  |
| `MODERATOR_PICTURES`                         | `1`                                | `0`: profile pictures are never sent to the AI provider (gear and titles are still known).                                                                                                                               |
| `MODERATOR`                                  | `1`                                | `0` switches the moderator off although a key is set.                                                                                                                                                                    |

## How it works

```
game ── ctx.moderate(event) ──▶ RoomModerator (one per lobby)
                                 • speak now? (weights, chattiness of game + VIP, pauses, limits)
                                 • prompt (persona + game + facts [+ picture]
                                   + the players of the moment: gear, picture, notes) → model
                                 • "Merken: …" lines → the player's notes (memory.ts)
                                 • spoiler filter, stale check → speech (OpenAI Realtime/TTS or the TV's voice)
                                 ▼
                               TV: { t: 'mod', text, audio? } → speech bubble + voice
```

The code lives in [`server/moderator/`](../server/moderator/): `index.ts` (when to speak,
limits), `persona.ts` (moods, prompts, per-game chattiness), `providers.ts` (Claude / OpenAI /
mock, speech over the Realtime API or the speech API), `local-voices.ts`, `piper.ts` and `pocket.ts` (own voices: the `/voices`
folder, the Piper process and the Pocket TTS program), `spoiler.ts` (solution filter), `memory.ts` (notes about players), `usage.ts` (the admin page's numbers). Games offer moments
with `ctx.moderate({ kind, what, facts, secrets, weight, image, stale })`, see
[Writing a game](../server/games/README.md#ctx-api-gamectxdrawingtypes).
