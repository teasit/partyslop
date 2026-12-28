/**
 * Local voices for the moderator in the /voices mount (VOICES_DIR): Piper models (ONNX) and voices
 * exported by Pocket TTS.
 *
 *   voices/tom.onnx                  Piper: the model
 *   voices/tom.onnx.json             its config, as Piper's export writes it (sample rate, phoneme ids)
 *   voices/anna.german.safetensors   Pocket TTS: the voice, with the model it was exported with
 *
 * Without any voice, the server gets one itself (default-voice.ts). It stands behind the own ones and
 * is only there while the server speaks its language.
 *
 * They are spoken on this machine's CPU (piper.ts, pocket.ts), without OpenAI: with only a Claude key the
 * moderator gets a voice too. When a local voice fails, OpenAI speaks (if there is a key).
 */
import fs from 'node:fs';
import path from 'node:path';
import { locale } from '../i18n.ts';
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

export type Engine = 'piper' | 'pocket';

export interface LocalVoice {
  /** file name without .onnx / .safetensors */
  id: string;
  /** shown to the players: without the language of a Pocket TTS voice */
  name: string;
  engine: Engine;
  /** the model (Piper) or voice (Pocket TTS) file */
  file: string;
  /** Piper: the eSpeak voice ("de"); Pocket TTS: its model ("german") */
  lang: string;
  /** sample rate in Hz */
  rate: number;
}

/** Speaks with a local voice; `rate` > 1 is faster. */
export interface Synth {
  speak(voice: LocalVoice, text: string, rate: number): Promise<Buffer>;
}
/** The engines that are installed. */
export type Synths = Partial<Record<Engine, Synth>>;

/**
 * A Pocket TTS voice only works with the model that exported it – with another one it speaks
 * gibberish without an error –, so the file name has to say which: name.<language>.safetensors
 */
const POCKET_FILE =
  /^(.+)\.(english|(?:german|french|italian|spanish|portuguese|dutch)(?:_24l)?)\.safetensors$/;
const POCKET_RATE = 24_000;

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

function readable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/** The voices in the voices folder, then the ones the server got itself (rescanned every few seconds at most, no restart needed). */
export class VoiceLibrary {
  dir: string;
  defaultDir: string;
  rescanMs = 5000;
  private scanned: {
    at: number;
    voices: LocalVoice[];
    broken: string[];
    unreadable: string[];
  } | null = null;

  constructor(dir: string, defaultDir = '') {
    this.dir = dir;
    this.defaultDir = defaultDir;
  }

  private scan() {
    if (this.scanned && Date.now() - this.scanned.at < this.rescanMs) return this.scanned;
    const own = this.read(this.dir);
    const defaults = (this.defaultDir ? this.read(this.defaultDir).voices : []).filter(
      (v) =>
        v.lang.split('-')[0] === locale().slice(0, 2) && !own.voices.some((o) => o.id === v.id),
    );
    this.scanned = { ...own, at: Date.now(), voices: [...own.voices, ...defaults] };
    return this.scanned;
  }

  private read(dir: string) {
    const voices: LocalVoice[] = [];
    const broken: string[] = [];
    const unreadable: string[] = [];
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b));
    } catch {
      // no folder: no local voices
    }
    for (const f of files) {
      if (f.startsWith('.')) continue;
      const file = path.join(dir, f);
      if (!f.endsWith('.safetensors') && !f.endsWith('.onnx')) continue;
      if (!readable(file)) {
        unreadable.push(f);
        continue;
      }
      if (f.endsWith('.safetensors')) {
        const [, name, lang] = POCKET_FILE.exec(f) ?? [];
        const id = f.slice(0, -'.safetensors'.length);
        if (name) voices.push({ id, name, engine: 'pocket', file, lang, rate: POCKET_RATE });
        else broken.push(f);
        continue;
      }
      let config: PiperConfig | null = null;
      try {
        config = parseConfig(fs.readFileSync(`${file}.json`, 'utf8'));
      } catch {
        // no config next to the model
      }
      const id = f.slice(0, -'.onnx'.length);
      if (config)
        voices.push({
          id,
          name: id,
          engine: 'piper',
          file,
          lang: config.espeak.voice,
          rate: config.audio.sample_rate,
        });
      else broken.push(f);
    }
    return { voices, broken, unreadable };
  }

  /** Looks again at once: a voice was downloaded. */
  refresh() {
    this.scanned = null;
  }

  list(): LocalVoice[] {
    return this.scan().voices;
  }

  /** Piper models without a usable .onnx.json, Pocket TTS voices without a language in the name */
  broken(): string[] {
    return this.scan().broken;
  }

  /** voices this server may not read (copied with scp, they often keep the mode 600) */
  unreadable(): string[] {
    return this.scan().unreadable;
  }
}

/** The local voices next to another speech provider (OpenAI, or none). */
export class Speaker implements Tts {
  inner: Tts | null;
  library: VoiceLibrary;
  synths: Synths;
  /** the last local speech failed (admin page); null again after one that worked */
  lastError: { at: number; message: string } | null = null;

  constructor(inner: Tts | null, library: VoiceLibrary, synths: Synths = {}) {
    this.inner = inner;
    this.library = library;
    this.synths = synths;
  }

  /** the voices whose engine is there */
  private playable(): LocalVoice[] {
    return this.library.list().filter((v) => this.synths[v.engine]);
  }

  /** the local voices that can be heard */
  voices(): { id: string; name: string }[] {
    const list = this.playable();
    return list.map((v) => {
      // the same name twice (Piper and Pocket TTS, or two languages): the file names tell them apart
      const twice = list.some((o) => o !== v && o.name === v.name);
      return { id: LOCAL_PREFIX + v.id, name: (twice ? v.id : v.name).slice(0, MAX_NAME) };
    });
  }

  get available(): boolean {
    return !!this.inner || this.voices().length > 0;
  }

  /** The local voice that speaks for this setting – null: OpenAI does. */
  local(voice: string): LocalVoice | null {
    const list = this.playable();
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
        const audio = await this.synths[local.engine]!.speak(local, text, rate);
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
