# Own voices (`/voices`)

Voices for the [AI moderator](../ai-moderator.md), cloned with
[RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI). One folder per voice:

```
voices/
  teasit/
    model.pth      the RVC model (any file name, required)
    added.index    its feature index (any file name, optional – sounds closer to the original)
    voice.json     optional, see below
```

Every folder with a `.pth` file appears under 🎙️ → _Eigene Stimmen_ (TV and remote). The folder is
rescanned every few seconds, no restart of partyslop needed. A `.pth` file directly in `/voices` is
ignored; the admin page points it out.

`voice.json` (all fields optional):

```json
{ "name": "Tom", "base": "ash", "pitch": 0 }
```

| Field   | Default         | Meaning                                                                                          |
| ------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `name`  | the folder name | What the voice is called in the settings.                                                        |
| `base`  | `marin`         | The OpenAI voice that speaks before the conversion. Pick one close to the pitch of the original. |
| `pitch` | `0`             | Semitones up (`12` = one octave) or down, if the base voice is too low or too high (−24 … 24).   |

## The voice service

partyslop itself can't run RVC models. OpenAI speaks the line as usual (tempo, breaths, mood), then
a **voice service** turns it into your voice:

```
comment ──▶ OpenAI (base voice) ──▶ voice service (RVC model) ──▶ TV
```

So you need an `OPENAI_API_KEY` and [rvc-python](https://github.com/daswer123/rvc-python) (MIT)
running somewhere in your LAN, ideally on a machine with an NVIDIA GPU. It must see **the same
folder**. Its README covers the installation (Python 3.10, CUDA build of PyTorch); then:

```bash
python -m rvc_python api -p 5050 -l -md /path/to/voices -de cuda:0   # or -de cpu:0 (slow)
```

and for partyslop:

```yaml
environment:
  VOICE_SERVICE_URL: 'http://192.168.1.50:5050'
volumes:
  - ./voices:/voices:ro
```

_Probe-Spruch_ in the 🎙️ settings tries it out.

- **Restart rvc-python after adding or replacing a model** – it reads its folder only on start.
- **Without the service, or when it fails,** the comment is spoken in the base voice. The admin page
  (🎙️ KI-Moderator) shows the models found and the last error.
- The conversion may take as long as `MODERATOR_TIMEOUT_MS` (default 15 s), then the base voice is
  used. The service converts one line at a time; don't share it with other programs, they would
  switch its model.

## Safety

- **Only use models you trust:** a `.pth` file can contain code that runs when the service loads it.
- The API of rvc-python has no password. Keep it in your LAN, never on the internet.
- Only clone people who agreed to it.
