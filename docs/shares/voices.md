# Own voices (`/voices`)

Voices for the [AI moderator](../ai-moderator.md), trained with
[Piper](https://github.com/OHF-Voice/piper1-gpl). Two files per voice, as Piper exports them:

```
voices/
  tom.onnx        the model
  tom.onnx.json   its config (exactly this name: model file + .json)
```

```yaml
volumes:
  - ./voices:/voices:ro
```

The file name is the name of the voice: `tom` appears under 🎙️ → _Eigene Stimmen_ (TV and remote).
The folder is rescanned every few seconds, no restart needed; _Probe-Spruch_ tries the voice out.

- **No GPU, no other service:** Piper is part of the Docker image and runs on the CPU. A comment
  takes a fraction of a second on a desktop CPU; the first one also loads the model. Piper takes about
  250 MB of memory once a voice has spoken, more with a second voice.
- **No OpenAI key needed:** with only an `ANTHROPIC_API_KEY` the own voices are the moderator's voice,
  at no cost per comment. With an OpenAI key you choose between both, and OpenAI steps in when an own
  voice fails.
- **The mood only changes the tempo.** Piper reads the text; it can't act, sigh or whisper like the
  OpenAI voices.
- Reimschlacht and Deine Mutter Battle keep their own OpenAI voices; without an OpenAI key the first
  own voice (by name) raps and reads there.
- The admin page (🎙️ KI-Moderator) lists the voices found, models without their `.onnx.json` and the
  last error.

Ready-made voices to try: [Piper voices](https://huggingface.co/rhasspy/piper-voices/tree/main/de/de_DE)
(check the licence of each). Voices whose config has a `phoneme_type` other than `espeak` or `text`
(e.g. Chinese, Japanese) need extra packages and are not supported.

## Training your own

Training happens outside partyslop and does need a GPU, once:
[Piper's training guide](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/TRAINING.md). Use
`--data.espeak_voice de` for German and start from an existing German `medium` checkpoint
(`--model.warmstart_ckpt`). Export the result to ONNX and put it here with its config.

Only clone people who agreed to it.

## Without Docker

Set `PIPER_PYTHON` to a Python that has the package `piper-tts`:

```bash
python3 -m venv data/piper && data/piper/bin/pip install piper-tts==1.9.2
PIPER_PYTHON=$PWD/data/piper/bin/python npm run dev
```
