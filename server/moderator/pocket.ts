/**
 * Pocket TTS voices: the standalone program of kyutai-labs/pocket-tts (no Python), started once per
 * line – between the lines it takes no memory. It downloads the model of a language itself (public
 * weights, no Hugging Face account) the first time a voice needs it, into `home`.
 * In the Docker image POCKET_TTS_PATH is set.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LocalVoice, Synth } from './local-voices.ts';

/** the first line of a language may have to download its model (about 210 MB) */
const PREPARE_MS = 15 * 60_000;

export class PocketSynth implements Synth {
  bin: string;
  home: string;
  timeoutMs: number;
  /** the models that are there (or on their way), by language */
  private models = new Map<string, Promise<void>>();
  /** one line at a time: each uses several CPU cores */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(bin: string, home: string, timeoutMs: number) {
    this.bin = bin;
    this.home = home;
    this.timeoutMs = timeoutMs;
  }

  /** Gets the model of this voice's language; after a failure the next line tries again. */
  prepare(voice: LocalVoice): Promise<void> {
    let model = this.models.get(voice.lang);
    if (!model) {
      model = this.generate(voice, 'Hallo.', PREPARE_MS).then(() => {});
      model.catch(() => this.models.delete(voice.lang));
      this.models.set(voice.lang, model);
    }
    return model;
  }

  async speak(voice: LocalVoice, text: string, rate: number): Promise<Buffer> {
    const deadline = Date.now() + this.timeoutMs;
    await this.inTime(this.prepare(voice));
    const line = this.queue.then(async () => {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`Pocket TTS: keine Antwort nach ${this.timeoutMs} ms`);
      return this.generate(voice, text, left, rate);
    });
    this.queue = line.catch(() => {});
    return line;
  }

  /** A download goes on in the background, but the line doesn't wait for it. */
  private inTime(model: Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Pocket TTS: das Sprachmodell wird noch geladen')),
        this.timeoutMs,
      );
      model.then(resolve, reject).finally(() => clearTimeout(timer));
    });
  }

  private async generate(voice: LocalVoice, text: string, ms: number, rate = 1): Promise<Buffer> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-pocket-'));
    const wav = path.join(dir, 'line.wav');
    try {
      await this.run(
        this.bin,
        // --text=…: a line may start with a dash
        [
          'generate',
          '--language',
          voice.lang,
          '--voice',
          voice.file,
          '--output-path',
          wav,
          `--text=${text}`,
        ],
        ms,
      );
      if (rate !== 1) {
        const paced = path.join(dir, 'paced.wav');
        try {
          await this.run(
            process.env.FFMPEG_PATH || 'ffmpeg',
            ['-v', 'error', '-nostdin', '-i', wav, '-filter:a', `atempo=${rate}`, paced],
            this.timeoutMs,
          );
          return fs.readFileSync(paced);
        } catch {
          // no ffmpeg: the normal tempo
        }
      }
      return fs.readFileSync(wav);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  private run(bin: string, args: string[], timeout: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        bin,
        args,
        {
          timeout,
          killSignal: 'SIGKILL',
          // not the server's environment: it has the API keys
          env: { PATH: process.env.PATH, HOME: this.home, HF_HOME: this.home },
        },
        (err, _out, stderr) => {
          if (!err) return resolve();
          const why = err.killed
            ? `keine Antwort nach ${timeout} ms`
            : String(stderr).trim().split('\n').at(-1) || err.message;
          reject(new Error(`Pocket TTS: ${why.slice(0, 300)}`));
        },
      );
      try {
        if (child.pid) os.setPriority(child.pid, 5); // the games come first
      } catch {
        // it already ended
      }
    });
  }
}
