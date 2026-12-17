/**
 * Local voices for the moderator: Piper models (ONNX) in the /voices mount (VOICES_DIR).
 *
 *   voices/tom.onnx        the model
 *   voices/tom.onnx.json   its config, as Piper's export writes it (sample rate, phoneme ids)
 *
 * They are spoken on this machine's CPU (piper.ts), without OpenAI: with only a Claude key the
 * moderator gets a voice too. When a local voice fails, OpenAI speaks (if there is a key).
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PREFS } from './persona.ts';
import type { SpeakOpts, Tts } from './providers.ts';

/** prefix of local voices in ModeratorPrefs.voice ("local:tom") */
export const LOCAL_PREFIX = 'local:';
const MAX_NAME = 60;

/** What is used here of a Piper config (*.onnx.json) – Piper reads the rest. */
export interface PiperConfig {
  audio: { sample_rate: number };
  espeak: { voice: string };
  phoneme_type?: string;
}

export interface LocalVoice {
  /** file name without .onnx */
  id: string;
  /** the model file */
  file: string;
  config: PiperConfig;
}

/** Speaks with a Piper model; `rate` > 1 is faster. */
export interface Synth {
  speak(voice: LocalVoice, text: string, rate: number): Promise<Buffer>;
}

/** A Piper config that can be used – null if it is none, or needs more than the base package. */
export function parseConfig(text: string): PiperConfig | null {
  let c: PiperConfig & { phoneme_id_map?: unknown };
  try {
    c = JSON.parse(text);
  } catch {
    return null;
  }
  const ok =
    Number.isInteger(c?.audio?.sample_rate) &&
    typeof c.espeak?.voice === 'string' &&
    !!c.phoneme_id_map &&
    ['espeak', 'text'].includes(c.phoneme_type ?? 'espeak');
  return ok ? c : null;
}

/** The models in the voices folder (rescanned every few seconds at most, no restart needed). */
export class VoiceLibrary {
  dir: string;
  rescanMs = 5000;
  private scanned: { at: number; voices: LocalVoice[]; broken: string[] } | null = null;

  constructor(dir: string) {
    this.dir = dir;
  }

  private scan() {
    if (this.scanned && Date.now() - this.scanned.at < this.rescanMs) return this.scanned;
    const voices: LocalVoice[] = [];
    const broken: string[] = [];
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.dir).sort((a, b) => a.localeCompare(b));
    } catch {
      // no folder: no local voices
    }
    for (const f of files) {
      if (!f.endsWith('.onnx') || f.startsWith('.')) continue;
      const file = path.join(this.dir, f);
      let config: PiperConfig | null = null;
      try {
        config = parseConfig(fs.readFileSync(`${file}.json`, 'utf8'));
      } catch {
        // no config next to the model
      }
      if (config) voices.push({ id: f.slice(0, -'.onnx'.length), file, config });
      else broken.push(f);
    }
    this.scanned = { at: Date.now(), voices, broken };
    return this.scanned;
  }

  list(): LocalVoice[] {
    return this.scan().voices;
  }

  /** models without a usable .onnx.json next to them */
  broken(): string[] {
    return this.scan().broken;
  }
}

/** The local voices next to another speech provider (OpenAI, or none). */
export class Speaker implements Tts {
  inner: Tts | null;
  library: VoiceLibrary;
  synth: Synth | null;
  /** the last local speech failed (admin page); null again after one that worked */
  lastError: { at: number; message: string } | null = null;

  constructor(inner: Tts | null, library: VoiceLibrary, synth: Synth | null) {
    this.inner = inner;
    this.library = library;
    this.synth = synth;
  }

  /** the local voices that can be heard */
  voices(): { id: string; name: string }[] {
    return this.synth
      ? this.library.list().map((v) => ({ id: LOCAL_PREFIX + v.id, name: v.id.slice(0, MAX_NAME) }))
      : [];
  }

  get available(): boolean {
    return !!this.inner || this.voices().length > 0;
  }

  /** The local voice that speaks for this setting – null: OpenAI does. */
  local(voice: string): LocalVoice | null {
    if (!this.synth) return null;
    const list = this.library.list();
    return (
      list.find((v) => LOCAL_PREFIX + v.id === voice) ?? (this.inner ? null : (list[0] ?? null))
    );
  }

  /** Speaks and says who did: local speech costs nothing. */
  async say(
    text: string,
    voice: string,
    instructions: string,
    { rate = 1, ...opts }: SpeakOpts & { rate?: number } = {},
  ): Promise<{ audio: Buffer; local: boolean }> {
    const local = this.local(voice);
    if (local) {
      try {
        const audio = await this.synth!.speak(local, text, rate);
        this.lastError = null;
        return { audio, local: true };
      } catch (e) {
        const message = `${local.id}: ${String((e as Error)?.message || e)}`.slice(0, 300);
        this.lastError = { at: Date.now(), message };
        if (!this.inner) throw e;
        console.warn(`[moderator] Lokale Stimme fehlgeschlagen, OpenAI spricht: ${message}`);
      }
    }
    if (!this.inner) throw new Error('Keine Stimme vorhanden');
    const named = voice.startsWith(LOCAL_PREFIX) ? DEFAULT_PREFS.voice : voice;
    return { audio: await this.inner.speak(text, named, instructions, opts), local: false };
  }

  async speak(text: string, voice: string, instructions: string, opts?: SpeakOpts) {
    return (await this.say(text, voice, instructions, opts)).audio;
  }
}
