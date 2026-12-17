// Local voices (Piper models): the voices folder, phoneme ids, who speaks – and the settings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Speaker,
  VoiceLibrary,
  parseConfig,
  type LocalVoice,
} from '../server/moderator/local-voices.ts';
import { ModeratorService, RoomModerator } from '../server/moderator/index.ts';
import { MockTts } from '../server/moderator/providers.ts';
import { DEFAULT_PREFS, normalizePrefs } from '../server/moderator/persona.ts';
import { moderatorConfig } from '../server/config.ts';
import { Store } from '../server/store.ts';
import { PiperSynth } from '../server/moderator/piper.ts';
import { pcmToWav } from '../server/moderator/realtime.ts';
import { adminReq, schemaOf, setupTable, startServer } from './helpers.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-voices-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const CONFIG = {
  audio: { sample_rate: 22050 },
  espeak: { voice: 'de' },
  phoneme_id_map: { _: [0], '^': [1], $: [2], a: [10] },
};

function folder(name: string, files: Record<string, string>): string {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
  return dir;
}
const voice = (id: string) => ({ [`${id}.onnx`]: '', [`${id}.onnx.json`]: JSON.stringify(CONFIG) });

class FakeSynth {
  said: { id: string; text: string; rate: number }[] = [];
  fail = false;
  async speak(v: LocalVoice, text: string, rate: number) {
    if (this.fail) throw new Error('kaputt');
    this.said.push({ id: v.id, text, rate });
    return Buffer.from('local');
  }
}

test('voices folder: *.onnx with its *.onnx.json', () => {
  const dir = folder('scan', {
    ...voice('tom'),
    'alone.onnx': '',
    'bad.onnx': '',
    'bad.onnx.json': '{"audio":{}}',
    'notes.txt': '',
  });
  const lib = new VoiceLibrary(dir);
  assert.deepEqual(
    lib.list().map((v) => v.id),
    ['tom'],
  );
  assert.deepEqual(lib.broken(), ['alone.onnx', 'bad.onnx']);
  assert.deepEqual(new VoiceLibrary(path.join(tmp, 'missing')).list(), []);
  // a new model shows up without a restart
  lib.rescanMs = 0;
  folder('scan', voice('anna'));
  assert.equal(lib.list().length, 2);
});

test('piper config: only what the base package can speak', () => {
  assert.equal(parseConfig('{'), null);
  assert.equal(parseConfig('null'), null);
  const c = parseConfig(JSON.stringify(CONFIG))!;
  assert.equal(c.espeak.voice, 'de');
  assert.equal(parseConfig(JSON.stringify({ ...CONFIG, phoneme_type: 'japanese' })), null);
});

test('settings: only local voices that exist can be picked', () => {
  assert.equal(
    normalizePrefs({ voice: 'local:tom' }, DEFAULT_PREFS, ['local:tom']).voice,
    'local:tom',
  );
  assert.equal(normalizePrefs({ voice: 'local:tom' }).voice, 'marin', 'the file is gone');
});

test('who speaks: the picked local voice, else OpenAI – which also steps in when one fails', async () => {
  const lib = new VoiceLibrary(folder('speak', voice('tom')));
  const openai = new MockTts();
  const synth = new FakeSynth();
  const s = new Speaker(openai, lib, synth);
  assert.equal((await s.say('Hallo', 'local:tom', '', { rate: 1.2 })).local, true);
  assert.deepEqual(synth.said, [{ id: 'tom', text: 'Hallo', rate: 1.2 }]);
  assert.equal((await s.say('Hallo', 'cedar', '')).local, false);
  synth.fail = true;
  assert.equal((await s.say('Hallo', 'local:tom', '')).local, false);
  assert.match(s.lastError!.message, /^tom: kaputt/);
  assert.deepEqual(
    openai.requests.map((r) => r.voice),
    ['cedar', 'marin'],
  );
  const alone = new Speaker(null, lib, synth);
  await assert.rejects(alone.say('Hallo', 'local:tom', ''), /kaputt/);
  synth.fail = false;
  assert.equal((await alone.say('Hallo', 'marin', '')).local, true, 'no OpenAI key');
  assert.equal(new Speaker(null, lib, null).available, false);
});

test('moderator without an OpenAI key speaks with a local voice, at no speech cost', async () => {
  const dir = folder('service', voice('tom'));
  const synth = new FakeSynth();
  const systems: string[] = [];
  const llm = {
    comment: async (r: { system: string }) => {
      systems.push(r.system);
      return { text: 'Yikes.', inTokens: 1, outTokens: 1 };
    },
  };
  const make = (env = {}) =>
    new ModeratorService(
      moderatorConfig({ MODERATOR_PROVIDER: 'mock', VOICES_DIR: dir, ...env }),
      new Store(null),
      { llm, tts: null, synth },
    );
  const svc = make();
  const info = svc.info(DEFAULT_PREFS, (id) => id);
  assert.deepEqual(
    [info.speech, info.voices, info.prefs.voice, info.localVoices],
    ['local', null, 'local:tom', [{ id: 'local:tom', name: 'tom' }]],
  );
  const said: (string | undefined)[] = [];
  const mod = new RoomModerator(svc, {
    prefs: () => ({ ...DEFAULT_PREFS, mood: 'gelangweilt' }),
    gameId: () => 'draw',
    gameName: () => 'Kritzeln',
    send: (m) => said.push(m.audio),
    alive: () => true,
    lobby: () => 'ABCDE',
    vip: () => null,
  });
  mod.offer({ kind: 'x', what: 'etwas', weight: 1 });
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(said, [Buffer.from('local').toString('base64')]);
  assert.equal(synth.said[0].rate, 0.9, 'the mood sets the tempo');
  assert.doesNotMatch(systems[0], /Vortrag:/, 'no acting note for a voice that cannot act');
  assert.equal(svc.usage.data().total?.ttsChars, 0);
  assert.equal(make({ MODERATOR_TTS: 'off' }).speech, 'off');
});

// ------------------------------------------------------------------ the Piper process

const WAV = pcmToWav(Buffer.alloc(4800));

/** Stands in for Python: answers like piper_worker.py; the text picks what happens. */
function fakePython(dir: string): string {
  const file = path.join(dir, 'fake-python');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    file,
    `#!${process.execPath}
let n = 0;
const wav = (b) => console.log(JSON.stringify({ wav: b.toString('base64') }));
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { text } = JSON.parse(line);
  if (text === 'hang') return;
  if (text === 'crash') { console.error('Segfault'); process.exit(1); }
  if (text === 'error') return console.log(JSON.stringify({ error: 'ValueError: no' }));
  wav(text === 'count' ? Buffer.from(String(++n)) : Buffer.from('${WAV.toString('base64')}', 'base64'));
});
`,
    { mode: 0o755 },
  );
  return file;
}

test('piper process: stays, answers in order, and is started again after a crash', async () => {
  const [v] = new VoiceLibrary(folder('process', voice('tom'))).list();
  const synth = new PiperSynth(fakePython(path.join(tmp, 'bin')), 2000);
  const say = (text: string) => synth.speak(v, text, 1);
  const counted = await Promise.all([say('count'), say('Hallo'), say('count')]);
  assert.deepEqual(counted, [Buffer.from('1'), WAV, Buffer.from('2')]);
  await assert.rejects(say('error'), /ValueError: no/);
  assert.equal(String(await say('count')), '3', 'an error does not end it');
  const both = await Promise.allSettled([say('crash'), say('count')]);
  assert.match(String((both[0] as PromiseRejectedResult).reason), /Segfault/);
  assert.equal(both[1].status, 'rejected');
  assert.equal(String(await say('count')), '1', 'a new process');
  synth.timeoutMs = 100;
  await assert.rejects(say('hang'), /100 ms/);
  synth.timeoutMs = 2000;
  assert.deepEqual(await say('Hallo'), WAV);
  await assert.rejects(new PiperSynth('/nonexistent/python', 2000).speak(v, 'x', 1), /ENOENT/);
});

const python = (() => {
  try {
    return execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return null;
  }
})();

test(
  'piper_worker.py: loads each model once, tempo, errors – with a stub of piper-tts',
  { skip: python ? false : 'no python3' },
  async () => {
    const lib = path.join(tmp, 'pylib');
    fs.mkdirSync(lib);
    fs.writeFileSync(
      path.join(lib, 'piper_tts.py'),
      `
from types import SimpleNamespace as NS
SynthesisConfig = NS
loads = 0
class PiperVoice:
    config = NS(length_scale=1.5, sample_rate=8000)
    @staticmethod
    def load(model):
        global loads
        loads += 1
        print("library noise")
        return PiperVoice()
    def synthesize_wav(self, text, wav, syn_config):
        if text == "boom": raise ValueError("böse")
        wav.setframerate(8000); wav.setsampwidth(2); wav.setnchannels(1)
        wav.writeframes(bytes([loads, int(syn_config.length_scale * 10), len(text), 0]))
`,
    );
    const before = process.env.PYTHONPATH;
    process.env.PYTHONPATH = lib;
    try {
      const [v] = new VoiceLibrary(folder('worker', voice('tom'))).list();
      const synth = new PiperSynth(python!, 10_000);
      const data = async (text: string, rate: number) => [
        ...(await synth.speak(v, text, rate)).subarray(44),
      ];
      assert.deepEqual(await data('Schön', 1), [1, 15, 5, 0]);
      assert.deepEqual(await data('Hi', 1.5), [1, 10, 2, 0], 'same model, faster');
      await assert.rejects(synth.speak(v, 'boom', 1), /ValueError: böse/);
      fs.utimesSync(v.file, 1, 1);
      assert.deepEqual(await data('Hi', 1), [2, 15, 2, 0], 'a replaced model is loaded again');
    } finally {
      if (before === undefined) delete process.env.PYTHONPATH;
      else process.env.PYTHONPATH = before;
    }
  },
);

test('e2e: without an OpenAI key, a model in the folder speaks on the TV', async () => {
  const srv = await startServer({
    env: { MODERATOR_PROVIDER: 'mock', PIPER_PYTHON: fakePython(path.join(tmp, 'bin2')) },
    prepare(dir) {
      const voices = path.join(dir, 'voices');
      fs.mkdirSync(voices, { recursive: true });
      for (const [f, text] of Object.entries(voice('tom')))
        fs.writeFileSync(path.join(voices, f), text);
    },
  });
  try {
    const { host } = await setupTable(srv, ['Ada', 'Bo', 'Cy']);
    host.send({ t: 'moderator', prefs: { voice: 'local:tom' } });
    const room = await host.wait((m) => m.t === 'room' && m.moderator?.prefs.voice === 'local:tom');
    assert.deepEqual(room.moderator.localVoices, [{ id: 'local:tom', name: 'tom' }]);
    assert.equal(room.moderator.speech, 'local');
    host.send({ t: 'moderatorTest' });
    const say = await host.wait((m) => m.t === 'mod', 5000, 'test comment');
    assert.deepEqual(Buffer.from(say.audio, 'base64'), WAV);
    const { json } = await adminReq(srv, 'GET', '/api/admin/overview');
    const lv = json.moderator.localVoices;
    assert.deepEqual(lv.voices, [{ name: 'tom', lang: 'de', rate: 22050 }]);
    assert.deepEqual([lv.engine, lv.broken, lv.lastError], [true, [], null]);
    // the games with a voice of their own speak with it too
    for (const id of ['rap', 'mutter'])
      assert.ok(
        (await schemaOf(host, id)).some((f) => f.key === 'voice'),
        `${id}: voice setting`,
      );
    const sets = (await schemaOf(host, 'rap')).find((f) => f.key === 'sets')!.options!;
    host.send({
      t: 'start',
      gameId: 'rap',
      settings: { rounds: 1, voice: true, sets: sets.map((o) => o.value) },
    });
    assert.equal((await host.game('intro')).voice, true, 'the TV raps');
  } finally {
    await srv.stop();
  }
});
