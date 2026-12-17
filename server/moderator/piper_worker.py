"""Speaks with Piper voices for server/moderator/piper.ts (package piper-tts, OHF-Voice/piper1-gpl).

One JSON object per line: {"model": "/voices/tom.onnx", "text": "...", "rate": 1.0} on stdin,
{"wav": "<base64>"} or {"error": "..."} on stdout. Ends when stdin is closed.
"""

import base64
import io
import json
import os
import sys
import wave
from collections import OrderedDict

from piper_tts import PiperVoice, SynthesisConfig

MAX_LOADED = 2  # a medium voice takes about 150 MB
SENTENCE_SILENCE = 0.2

loaded: "OrderedDict[tuple, PiperVoice]" = OrderedDict()


def voice_of(model: str) -> PiperVoice:
    # with the modification time: a replaced model is loaded again
    key = (model, os.stat(model).st_mtime_ns)
    voice = loaded.pop(key, None) or PiperVoice.load(model)
    loaded[key] = voice
    while len(loaded) > MAX_LOADED:
        loaded.popitem(last=False)
    return voice


def speak(model: str, text: str, rate: float) -> bytes:
    voice = voice_of(model)
    config = SynthesisConfig(
        length_scale=voice.config.length_scale / rate, sentence_silence=SENTENCE_SILENCE
    )
    with io.BytesIO() as out:
        with wave.open(out, "wb") as wav:
            # up front: closing a WAV without a format would hide the real error
            wav.setframerate(voice.config.sample_rate)
            wav.setsampwidth(2)
            wav.setnchannels(1)
            voice.synthesize_wav(text, wav, syn_config=config)
        return out.getvalue()


def main() -> None:
    # libraries may print: only the answers go to stdout
    answers = os.fdopen(os.dup(1), "w", encoding="utf-8")
    os.dup2(2, 1)
    if hasattr(os, "nice"):
        os.nice(5)  # the games come first
    for line in sys.stdin.buffer:
        try:
            req = json.loads(line)
            wav = speak(req["model"], req["text"], float(req["rate"]))
            answer = {"wav": base64.b64encode(wav).decode("ascii")}
        except Exception as e:  # the next line may work
            answer = {"error": f"{type(e).__name__}: {e}"}
        print(json.dumps(answer), file=answers, flush=True)


if __name__ == "__main__":
    main()
