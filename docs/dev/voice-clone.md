# 🧬 Own voice for the AI moderator – architecture sketch

Status: **early sketch, decided differently.** The RVC approach recommended below needs a strong machine
for every comment, not just for the training. Built instead: Piper voices that run on the CPU inside the
partyslop container ([Own voices](../shares/voices.md), `server/moderator/piper.ts`). What is still
open, and why this page is kept: where a training pipeline could live
([three options](#where-does-it-live-three-options)) – it would end in a `.onnx` + `.onnx.json`
instead of the voice pack below.

Goal: the [AI moderator](../ai-moderator.md) speaks with a cloned voice (your own, from recordings
you upload) – ideally with your way of speaking too. Two separate problems:

1. **Speaking** (inference): turn a moderator comment into audio in the cloned voice, fast enough
   for a live comment (today a comment is text → OpenAI Realtime/TTS → WAV/MP3 → TV).
2. **Training**: turn audio or video files of a person into a _voice pack_ that step 1 can load.

Only (1) touches the game. (2) is generic and has nothing to do with partyslop – which is why the
options below are mostly about where (2) lives.

## Three ways to get the voice

| Approach                            | How                                                                                                                                           | Timbre | Way of speaking (tempo, pauses, breaths) | Data needed                        | Runs on                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------- | ---------------------------------- | ---------------------------- |
| **A · OpenAI speaks, RVC converts** | OpenAI Realtime/TTS speaks as today (with tempo, breaths, emotion from the persona instructions), a voice-conversion model swaps the timbre   | yours  | **OpenAI's** (steered by `instructions`) | 10–30 min clean speech             | GPU sidecar (CPU: slow)      |
| **B · Cloning TTS**                 | an open TTS model speaks directly in your voice: zero-shot from a reference clip, or fine-tuned (GPT-SoVITS, F5-TTS, XTTS-v2, Fish Speech, …) | yours  | **yours**, learned from the recordings   | 10 s (zero-shot) – 1 h (fine-tune) | GPU sidecar                  |
| **C · Hosted cloning**              | a cloud service clones from uploaded samples (ElevenLabs, Cartesia, …)                                                                        | yours  | mostly yours                             | 1–30 min                           | their cloud, another API key |

A is exactly the "OpenAI does the tonality, I only deliver the voice" idea, and it keeps the
mood personas (_Zynisch_, _Sportreporter_ …) working as they do now. B sounds more like _you_ but
loses some of OpenAI's acting. C is the least work and the least control (and sends your voice to
another provider). OpenAI's own custom voices exist only for selected customers – not something to
build on.

**Recommendation:** build for A first (RVC `.pth` + `.index` is the de facto community format, so
existing models can be loaded the day it works), keep the interface open for B.

> Check the licences before choosing a model: RVC and GPT-SoVITS are MIT; XTTS-v2 (Coqui Public
> Model License) and the F5-TTS / Fish Speech weights are non-commercial. Fine for a party at home,
> not for a hosted service. And: clone only voices of people who agreed – see [Consent](#consent).

## The voice pack (the one format everything agrees on)

Whatever trains it, the result is a folder (or `.zip`) that partyslop can load:

```
voices/teasit/
  voice.json        manifest
  model.pth         RVC weights            (engine rvc)
  model.index       RVC feature index      (engine rvc, optional)
  ref.wav, ref.txt  reference clip + text  (engine gpt-sovits / f5 / xtts – zero-shot)
  sample.wav        a short demo for the admin page
```

```jsonc
{
  "id": "teasit",
  "name": "Teasit",
  "engine": "rvc", // rvc | gpt-sovits | f5 | xtts
  "base": { "provider": "openai", "voice": "ash" }, // A: what OpenAI speaks before conversion
  "pitchShift": 0, // semitones, RVC only
  "sampleRate": 40000,
  "consent": { "by": "teasit", "at": "2026-12-16" },
  "trainedFrom": { "minutes": 24, "files": 31 },
}
```

A community RVC model (just `.pth` + `.index`) becomes a pack by adding a generated `voice.json`.

## Speaking: what changes in partyslop

The moderator already talks to speech through one interface,
[`Tts`](../../server/moderator/providers.ts) (`speak(text, voice, instructions) → Buffer`), picked
in `createTts`. A cloned voice is just two more implementations behind it – no game changes:

```mermaid
flowchart LR
  G[game<br/>ctx.moderate] --> RM[RoomModerator<br/>server/moderator]
  RM -->|text| LLM[Claude / OpenAI<br/>writes the comment]
  RM -->|text + voice + instructions| T{Tts}
  T -->|voice = marin, ash …| OAI[OpenAI Realtime/TTS]
  T -->|voice = clone:teasit<br/>engine rvc| CONV[ConvertingTts]
  T -->|voice = clone:anna<br/>engine gpt-sovits| VS[VoiceServiceTts]
  CONV -->|1. speak as base voice| OAI
  CONV -->|2. WAV → /convert| SC[(Voice sidecar<br/>Python + GPU)]
  VS -->|/synthesize| SC
  OAI --> TV[TV: speech bubble + audio]
  SC --> TV
```

- `voice` values grow a `clone:<id>` form; the lobby voice picker and the 🎮 remote list the
  loaded packs next to the OpenAI voices (`VOICES` in `persona.ts` becomes OpenAI voices + packs).
- **Latency:** A adds one conversion step after OpenAI (RVC on a consumer GPU: well under a
  second for a sentence; on CPU several seconds). The moderator's existing stale check already
  drops comments that come too late, and the admin page's latency column will show it.
- **Fallback:** sidecar down or slow → speak with the pack's `base` voice, show the
  error on the admin page.
- Reimschlacht raps and Deine-Mutter-Battle readings go through the same `Tts`, but with fixed
  voices of their own: they would have to ask for the cloned one.

partyslop itself stays Node; the sidecar is a separate process/container reached over HTTP
(`VOICE_SERVICE_URL`). That keeps house rule 1 (no new server framework in partyslop) and keeps
CUDA out of the partyslop image.

## Training pipeline

Generic, independent of partyslop:

```mermaid
flowchart LR
  U[Upload<br/>audio / video] --> X[ffmpeg<br/>extract audio,<br/>mono, 48 kHz]
  X --> D[clean up<br/>Demucs / UVR:<br/>music, noise, reverb]
  D --> S[split<br/>VAD, 3–15 s clips]
  S --> SP[keep one speaker<br/>diarization +<br/>speaker embedding]
  SP --> W[Whisper<br/>transcripts]
  W --> Q[QC<br/>loudness, clipping,<br/>minutes total]
  Q --> TR[train<br/>RVC / GPT-SoVITS<br/>fine-tune]
  TR --> E[evaluate<br/>sample sentences,<br/>similarity score]
  E --> P[(voice pack)]
```

- Transcripts are needed for B (TTS fine-tunes), not for A – but cheap, so always made.
- Video: the audio track is all that is used; nothing else of the video is kept.
- Training is a **job** (minutes to an hour on a GPU): queued, with progress, cancellable,
  resumable from checkpoints.
- The dataset (clips + transcripts) is kept, so a pack can be retrained with another engine later.

## Where does it live? Three options

### Option 1 – everything in the partyslop repo

```mermaid
flowchart TB
  subgraph repo[partyslop repo]
    subgraph app[partyslop container – Node]
      MOD[moderator + Tts]
      ADM[admin page: 🎙️ Stimmen<br/>upload, train, test]
    end
    subgraph py[voice/ – Python, own image]
      INF[inference: /convert /synthesize]
      TRN[training jobs]
    end
  end
  ADM --> TRN
  MOD --> INF
  TRN --> VOL[(DATA_DIR/voices)]
  INF --> VOL
```

- **+** one repo, one release, one PR changes both sides; admin UI and pipeline can never drift.
- **−** a Python + CUDA stack (several GB) inside a Node party game repo; CI, tests and
  Dependabot get a second world; release-please would version both together. The pipeline is not
  partyslop specific, so others can't reuse it without taking the games along.

### Option 2 – separate repo, partyslop only loads packs

```mermaid
flowchart TB
  subgraph vrepo[voice repo e.g. voicesmith]
    CLI[CLI: voicesmith train ./recordings]
    SRV[serve: /convert /synthesize]
  end
  subgraph prepo[partyslop repo]
    MOD[moderator + Tts<br/>VoiceServiceTts / ConvertingTts]
    LOAD[pack loader<br/>/voices mount]
  end
  CLI -->|writes| VOL[(./voices)]
  VOL --> LOAD
  VOL --> SRV
  MOD -->|HTTP| SRV
```

- **+** clean split; the voice repo is a normal Python project (CLI + small HTTP server) anyone
  can use; partyslop only learns the pack format and two HTTP calls.
- **−** training happens on a command line (on the GPU machine), packs are copied into
  `./voices` by hand – no buttons in the admin page.

### Option 3 – separate repo, but usable from the admin page (recommended)

Like option 2, but the voice repo's server also exposes training as an HTTP API, and partyslop's
admin page (port 8081, LAN only – the right place for personal recordings) is its UI.

```mermaid
flowchart LR
  subgraph browser[Admin page :8081]
    UI[🎙️ Stimmen<br/>upload · train · progress · listen · delete]
  end
  subgraph ps[partyslop – Node]
    PROXY[admin API<br/>/api/voices/*]
    MOD[moderator Tts]
  end
  subgraph vs[voicesmith container – Python + GPU]
    API[HTTP API]
    Q[job queue]
    ENG[engines: RVC, GPT-SoVITS, …]
  end
  UI --> PROXY
  PROXY -->|datasets, jobs, packs| API
  MOD -->|convert / synthesize| API
  API --> Q --> ENG
  ENG --> VOL[(voices volume)]
```

The contract between the two repos is a small, versioned HTTP API (OpenAPI file in the voice
repo):

| Call                                | What                                          |
| ----------------------------------- | --------------------------------------------- |
| `GET /v1/health`                    | version, engines, GPU yes/no                  |
| `POST /v1/datasets` (multipart)     | upload audio/video → dataset id               |
| `GET /v1/datasets/:id`              | clips, minutes, QC warnings, transcripts      |
| `POST /v1/jobs` `{dataset, engine}` | start training → job id                       |
| `GET /v1/jobs/:id` (or SSE)         | state, progress, log tail, ETA                |
| `GET /v1/voices` / `DELETE …/:id`   | packs with `voice.json` and sample            |
| `POST /v1/voices/import`            | upload an existing pack / community RVC model |
| `POST /v1/convert`                  | WAV + voice id → WAV (approach A)             |
| `POST /v1/synthesize`               | text + voice id (+ style) → WAV (approach B)  |

"Importing" the voice repo into partyslop then means:

- **at runtime:** a second service in `docker-compose.yml` (`image: ghcr.io/…/voicesmith`,
  GPU reservation, shared `./voices` volume, only reachable inside the compose network) and
  `VOICE_SERVICE_URL=http://voicesmith:7860` – not a git submodule or a vendored copy;
- **in code:** partyslop keeps a thin hand-written TypeScript client for the calls above (no
  generated SDK, no new dependency), checked against the API version from `/v1/health`;
- **without it:** no `VOICE_SERVICE_URL` → the 🎙️ Stimmen tab is hidden and only OpenAI voices
  exist, exactly as today.

- **+** reusable pipeline, comfortable UI, the GPU box can be a different machine than the
  partyslop server, partyslop stays plain Node.
- **−** two repos and an API version to keep in step; uploads of large videos pass through the
  admin proxy (stream them, don't buffer).

### Comparison

|                                 | 1 · all in partyslop | 2 · separate, CLI | 3 · separate + admin UI |
| ------------------------------- | -------------------- | ----------------- | ----------------------- |
| Training from the admin page    | ✅                   | ❌                | ✅                      |
| Reusable outside partyslop      | ❌                   | ✅                | ✅                      |
| partyslop image stays small     | ⚠️ separate image    | ✅                | ✅                      |
| Python/CUDA out of partyslop CI | ❌                   | ✅                | ✅                      |
| Work to build                   | medium               | least             | most                    |
| Risk of drift between parts     | none                 | low (pack format) | medium (HTTP API)       |

## Suggested order

1. **Prove the sound:** voice repo with `serve` + `/v1/convert` only, load a community RVC model,
   `ConvertingTts` in partyslop behind `VOICE_SERVICE_URL`. Measure latency and quality with real
   moderator comments. (Decides A vs. B before anything else is built.)
2. **Train from the CLI:** the pipeline above → voice pack (option 2 is a by-product).
3. **Admin page:** datasets, jobs, packs over the API (option 3); voice picker shows packs.
4. **Optional:** engine B (GPT-SoVITS or F5) for "speaks like me", chosen per pack.

## Consent

- Only the admin page (LAN-only port) can upload and train; phones never see recordings.
- Uploading asks to confirm that the speaker agreed; the name goes into `voice.json`.
- Recordings, datasets and packs stay on your machines (with approach A the _text_ still goes to
  OpenAI, the voice never does); deleting a voice deletes its dataset too.
- Approach C would send the recordings to a third party – say so on the admin page if it is ever
  added.
