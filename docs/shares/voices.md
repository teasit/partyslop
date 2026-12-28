# Own voices (`/voices`)

Voices for the [AI moderator](../ai-moderator.md), of two kinds, side by side:

|                                | [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) | [Piper](https://github.com/OHF-Voice/piper1-gpl) |
| ------------------------------ | ------------------------------------------------------- | ------------------------------------------------ |
| A new voice needs              | a recording of up to 30 s, seconds on a CPU             | training on a GPU                                |
| Files                          | `name.german.safetensors`                               | `name.onnx` + `name.onnx.json`                   |
| Time per comment (desktop CPU) | about a second                                          | a fraction of a second                           |
| Memory                         | about 650 MB, only while it speaks                      | about 250 MB once a voice has spoken             |

```
voices/
  anna.german.safetensors   Pocket TTS: the voice, with the language model it was exported with
  tom.onnx                  Piper: the model
  tom.onnx.json             its config (exactly this name: model file + .json)
```

```yaml
volumes:
  - ./voices:/voices:ro
```

The file name is the name of the voice: `tom` appears under 🎙️ → _Eigene Stimmen_ (TV and remote).
The folder is rescanned every few seconds, no restart needed; _Probe-Spruch_ tries the voice out.

- **No GPU, no other service:** both are part of the Docker image and run on the CPU. Pocket TTS
  downloads the model of a language (about 210 MB, public, no Hugging Face account) to
  `/data/pocket-tts` when the server starts with such a voice, or with the first comment. It needs a
  CPU with AVX2 (Intel Core since 2013, AMD since 2015) or arm64.
- **No OpenAI key needed:** with only an `ANTHROPIC_API_KEY` the own voices are the moderator's voice,
  at no cost per comment. With an OpenAI key you choose between both, and OpenAI steps in when an own
  voice fails.
- **The mood only changes the tempo.** They read the text; they can't act, sigh or whisper like the
  OpenAI voices.
- Reimschlacht and Deine Mutter Battle keep their own OpenAI voices; without an OpenAI key the first
  own voice (by name) raps and reads there.
- The admin page (🎙️ KI-Moderator) lists the voices found, files it ignores and the last error.
- The server must be allowed to read the files. Copied with `scp` they may belong to root only: `chmod 644` them.

Ready-made Piper voices to try: [Piper voices](https://huggingface.co/rhasspy/piper-voices/tree/main/de/de_DE)
(check the licence of each). Voices whose config has a `phoneme_type` other than `espeak` or `text`
(e.g. Chinese, Japanese) need extra packages and are not supported.

## The voice the server gets itself

When the moderator starts and there is neither an OpenAI key nor an own voice, the server downloads a
Piper voice in its language, once (about 60 MB, to `/data/piper-voices`). If that fails, it tries again
every ten minutes; until then there are subtitles.

| Language | Voice      | Recordings                                                              | Licence |
| -------- | ---------- | ----------------------------------------------------------------------- | ------- |
| `de`     | `thorsten` | [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice)     | CC0     |
| `en`     | `joe`      | [OHF-Voice/voice-datasets](https://github.com/OHF-Voice/voice-datasets) | CC0     |

Both were trained on a CC0 base model, so a public or paid server may use them, too. A voice for another
language goes into `server/moderator/default-voice.ts`; check its `MODEL_CARD` first, many are not for
commercial use. A file of the same name in `/voices` replaces the voice, `MODERATOR_DEFAULT_VOICE=0`
switches it off.

One comment takes about 0.4 s of one CPU core. With 80 comments in two hours, 45 lobbies need about a
fifth of a core.

## A Pocket TTS voice from a recording

This happens outside partyslop, on any computer with [uv](https://docs.astral.sh/uv/). Only this step
needs a Hugging Face account: accept the conditions of
[kyutai/pocket-tts](https://huggingface.co/kyutai/pocket-tts), then

```bash
uvx hf auth login
uvx --index https://download.pytorch.org/whl/cpu pocket-tts@4.0.1 export-voice anna.wav anna.german.safetensors --language german
chmod 644 anna.german.safetensors
```

The language in the file name must be the one of `--language`: a voice only works with the model that
exported it. Possible are `english`, `german`, `french`, `italian`, `spanish`, `portuguese` and `dutch`;
all but `english` also as `…_24l`, which is better but about three times slower and bigger.

## Training a Piper voice

Training happens outside partyslop and does need a GPU, once:
[Piper's training guide](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/TRAINING.md). Use
`--data.espeak_voice de` for German and start from an existing German `medium` checkpoint
(`--model.warmstart_ckpt`). Export the result to ONNX and put it here with its config.

Only clone people who agreed to it.

## Without Docker

Piper: set `PIPER_PYTHON` to a Python that has the package `piper-tts`:

```bash
python3 -m venv data/piper && data/piper/bin/pip install piper-tts==1.9.2
PIPER_PYTHON=$PWD/data/piper/bin/python npm run dev
```

Pocket TTS: set `POCKET_TTS_PATH` to the program `pocket-tts` from its
[releases](https://github.com/kyutai-labs/pocket-tts/releases).
