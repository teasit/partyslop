/**
 * Cloned voices for the moderator: RVC models in the /voices mount (VOICES_DIR), one folder each.
 *
 *   voices/<id>/  *.pth         the RVC model (required)
 *                 *.index       feature index (optional, sounds closer to the original)
 *                 voice.json    optional: { "name", "base", "pitch" }
 *
 * OpenAI speaks the line as always (tempo, breaths, acting note) in the model's base voice, then a
 * voice service (VOICE_SERVICE_URL) swaps the timbre. The service is the HTTP API of rvc-python
 * (github.com/daswer123/rvc-python), which reads the same folder – no Python in this process.
 * Without the service, or when it fails, the base voice is heard: a comment is never lost over it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PREFS, VOICES } from './persona.ts';
import type { SpeakOpts, Tts } from './providers.ts';

/** prefix of cloned voices in ModeratorPrefs.voice ("clone:teasit") */
export const CLONE_PREFIX = 'clone:';
/** folder names that are safe in a URL path and a log line */
const ID = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u;
const MAX_NAME = 40;
/** semitones (two octaves each way) */
const MAX_PITCH = 24;

export interface CloneVoice {
  /** folder name = model name of the voice service */
  id: string;
  name: string;
  /** the OpenAI voice that speaks before the conversion */
  base: string;
  /** semitones up or down, e.g. 12 for a high voice on a low base */
  pitch: number;
  /** has an .index file */
  index: boolean;
}

/** The models in the voices folder (rescanned every few seconds at most, no restart needed). */
export class CloneLibrary {
  dir: string;
  rescanMs = 5000;
  private scanned: { at: number; voices: CloneVoice[]; loose: string[] } | null = null;

  constructor(dir: string) {
    this.dir = dir;
  }

  private scan() {
    if (this.scanned && Date.now() - this.scanned.at < this.rescanMs) return this.scanned;
    const voices: CloneVoice[] = [];
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(this.dir).sort((a, b) => a.localeCompare(b));
    } catch {
      // no folder: no cloned voices
    }
    for (const id of entries) {
      if (!ID.test(id)) continue;
      let files: string[];
      try {
        files = fs.readdirSync(path.join(this.dir, id));
      } catch {
        continue; // a file, or not readable
      }
      if (!files.some((f) => f.endsWith('.pth'))) continue;
      const meta = files.includes('voice.json') ? readMeta(path.join(this.dir, id)) : {};
      voices.push({
        id,
        name: (typeof meta.name === 'string' && meta.name.trim().slice(0, MAX_NAME)) || id,
        base:
          typeof meta.base === 'string' && VOICES.includes(meta.base)
            ? meta.base
            : DEFAULT_PREFS.voice,
        pitch:
          typeof meta.pitch === 'number' && Number.isFinite(meta.pitch)
            ? Math.max(-MAX_PITCH, Math.min(MAX_PITCH, Math.round(meta.pitch)))
            : 0,
        index: files.some((f) => f.endsWith('.index')),
      });
    }
    this.scanned = { at: Date.now(), voices, loose: entries.filter((f) => f.endsWith('.pth')) };
    return this.scanned;
  }

  list(): CloneVoice[] {
    return this.scan().voices;
  }

  /** *.pth files next to the folders: a common mistake, the voice service doesn't find them */
  loose(): string[] {
    return this.scan().loose;
  }

  /** The values ModeratorPrefs.voice may have besides VOICES. */
  prefIds(): string[] {
    return this.list().map((v) => CLONE_PREFIX + v.id);
  }

  /** "clone:<id>" → the voice (null: the folder is gone) */
  find(voice: string): CloneVoice | null {
    return this.list().find((v) => CLONE_PREFIX + v.id === voice) ?? null;
  }
}

function readMeta(dir: string): { name?: unknown; base?: unknown; pitch?: unknown } {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'voice.json'), 'utf8'));
    return meta && typeof meta === 'object' ? meta : {};
  } catch {
    return {}; // broken file: the model still works with the defaults
  }
}

/** Client of the rvc-python API. It holds one loaded model at a time, so lines go one by one. */
export class VoiceService {
  url: string;
  timeoutMs: number;
  /** the model the service has loaded, as far as we know */
  private loaded: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(url: string, timeoutMs: number) {
    this.url = url;
    this.timeoutMs = timeoutMs;
  }

  /** The line in the cloned voice (WAV). The timeout includes the wait for other lines. */
  convert(voice: CloneVoice, audio: Buffer): Promise<Buffer> {
    const signal = AbortSignal.timeout(this.timeoutMs);
    const run = this.queue.then(() => this.run(voice, audio, signal));
    this.queue = run.catch(() => {});
    return run;
  }

  private async run(voice: CloneVoice, audio: Buffer, signal: AbortSignal): Promise<Buffer> {
    const known = this.loaded === voice.id;
    try {
      return await this.attempt(voice, audio, signal);
    } catch (e) {
      this.loaded = null;
      // the service was restarted and has no model any more: load it again, once
      if (known && e instanceof ServiceError && e.status === 400)
        return this.attempt(voice, audio, signal);
      throw e;
    }
  }

  private async attempt(voice: CloneVoice, audio: Buffer, signal: AbortSignal): Promise<Buffer> {
    if (this.loaded !== voice.id) {
      this.loaded = null;
      await this.post(`models/${encodeURIComponent(voice.id)}`, undefined, signal);
      this.loaded = voice.id;
    }
    await this.post('params', { params: { f0up_key: voice.pitch } }, signal);
    const res = await this.post('convert', { audio_data: audio.toString('base64') }, signal);
    const wav = Buffer.from(await res.arrayBuffer());
    if (wav.toString('latin1', 0, 4) !== 'RIFF')
      throw new Error('Stimmdienst: Antwort ist kein WAV');
    return wav;
  }

  private async post(route: string, body: unknown, signal: AbortSignal): Promise<Response> {
    const res = await fetch(`${this.url}/${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ServiceError(route, res.status, text);
    }
    return res;
  }
}

class ServiceError extends Error {
  status: number;

  constructor(route: string, status: number, text: string) {
    super(`Stimmdienst /${route}: HTTP ${status} ${text.slice(0, 200)}`.trim());
    this.status = status;
  }
}

/** Adds the cloned voices to another speech provider; its own voices pass through untouched. */
export class CloningTts implements Tts {
  inner: Tts;
  library: CloneLibrary;
  service: VoiceService | null;
  /** the last conversion failed (admin page); null again after one that worked */
  lastError: { at: number; message: string } | null = null;
  private lastLog = 0;

  constructor(inner: Tts, library: CloneLibrary, service: VoiceService | null) {
    this.inner = inner;
    this.library = library;
    this.service = service;
  }

  async speak(
    text: string,
    voice: string,
    instructions: string,
    opts?: SpeakOpts,
  ): Promise<Buffer> {
    if (!voice.startsWith(CLONE_PREFIX)) return this.inner.speak(text, voice, instructions, opts);
    const clone = this.library.find(voice);
    const audio = await this.inner.speak(
      text,
      clone?.base ?? DEFAULT_PREFS.voice,
      instructions,
      opts,
    );
    if (!clone || !this.service) return audio;
    try {
      const wav = await this.service.convert(clone, audio);
      this.lastError = null;
      return wav;
    } catch (e) {
      this.fail(clone, e);
      return audio;
    }
  }

  private fail(clone: CloneVoice, e: unknown) {
    // fetch hides the reason ("fetch failed") in the cause
    const cause = (e as { cause?: { code?: string; message?: string } })?.cause;
    const reason = cause?.code || cause?.message;
    const message =
      `${clone.name}: ${String((e as Error)?.message || e)}${reason ? ` (${reason})` : ''}`.slice(
        0,
        300,
      );
    this.lastError = { at: Date.now(), message };
    if (Date.now() - this.lastLog < 60_000) return;
    this.lastLog = Date.now();
    console.warn(`[moderator] Geklonte Stimme fehlgeschlagen, Grundstimme spricht: ${message}`);
  }
}
