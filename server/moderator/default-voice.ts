/**
 * The voice of a server that has no other one (no OpenAI key, nothing in /voices): a Piper voice in
 * its language. It is downloaded once, when a moderator starts, and kept in <DATA_DIR>/piper-voices.
 *
 * Only voices whose recordings and base model are free for every use (CC0): a public server may earn
 * money one day. Many others on that page are not.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { locale } from '../i18n.ts';
import type { VoiceLibrary } from './local-voices.ts';

export interface DefaultVoice {
  id: string;
  /** below BASE, without .onnx */
  path: string;
  sha256: { model: string; config: string };
}

/** by language of the server */
export const DEFAULT_VOICES: Record<string, DefaultVoice> = {
  // github.com/thorstenMueller/Thorsten-Voice
  de: {
    id: 'thorsten',
    path: 'de/de_DE/thorsten/medium/de_DE-thorsten-medium',
    sha256: {
      model: 'fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f',
      config: 'e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9',
    },
  },
  // github.com/OHF-Voice/voice-datasets
  en: {
    id: 'joe',
    path: 'en/en_US/joe/medium/en_US-joe-medium',
    sha256: {
      model: 'abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2',
      config: '9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56',
    },
  },
};

const BASE =
  'https://huggingface.co/rhasspy/piper-voices/resolve/6992629d6fdfcf57cbf19cae34e747a532a390f6';
const DOWNLOAD_MS = 15 * 60_000;
const RETRY_MS = 10 * 60_000;

type Get = (url: string) => Promise<Buffer>;

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** the downloads on their way, by folder (the services of the VIPs share it) */
const running = new Map<string, Promise<boolean>>();

/** Makes sure that the voice of the server's language is there; false if that failed (tried again later). */
export function getDefaultVoice(
  library: VoiceLibrary,
  { get = download, retryMs = RETRY_MS }: { get?: Get; retryMs?: number } = {},
): Promise<boolean> {
  const dir = library.defaultDir;
  const voice = DEFAULT_VOICES[locale().slice(0, 2)];
  if (!dir || !voice) return Promise.resolve(false);
  let job = running.get(dir);
  if (!job) {
    job = fetchVoice(dir, voice, get)
      .then(() => {
        library.refresh();
        console.log(`[moderator] Stimme ${voice.id} geladen (${dir})`);
        return true;
      })
      .catch((e) => {
        const why = String(e?.cause?.message || e?.message || e);
        console.warn(`[moderator] Stimme ${voice.id} nicht geladen, neuer Versuch später: ${why}`);
        setTimeout(() => void getDefaultVoice(library, { get, retryMs }), retryMs).unref();
        return false;
      })
      .finally(() => running.delete(dir));
    running.set(dir, job);
  }
  return job;
}

async function fetchVoice(dir: string, voice: DefaultVoice, get: Get) {
  fs.mkdirSync(dir, { recursive: true });
  // the model last: without its config it would count as broken
  for (const [ext, sum] of [
    ['.onnx.json', voice.sha256.config],
    ['.onnx', voice.sha256.model],
  ]) {
    const file = path.join(dir, voice.id + ext);
    if (fs.existsSync(file)) continue;
    const data = await get(`${BASE}/${voice.path}${ext}`);
    if (crypto.createHash('sha256').update(data).digest('hex') !== sum)
      throw new Error(`falsche Prüfsumme: ${voice.id}${ext}`);
    // never half a file under its name
    fs.writeFileSync(`${file}.part`, data);
    fs.renameSync(`${file}.part`, file);
  }
}
