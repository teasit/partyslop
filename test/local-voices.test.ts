// Local voices (Piper models, Pocket TTS voices): the voices folder, who speaks – and the settings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Speaker,
  VoiceLibrary,
  parseConfig,
  type LocalVoice,
} from '../server/moderator/local-voices.ts';
import { DEFAULT_VOICES, getDefaultVoice } from '../server/moderator/default-voice.ts';
import { ModeratorService, RoomModerator } from '../server/moderator/index.ts';
import { MockTts } from '../server/moderator/providers.ts';
import { DEFAULT_PREFS, normalizePrefs } from '../server/moderator/persona.ts';
import { moderatorConfig } from '../server/config.ts';
import { Store } from '../server/store.ts';
import { PiperSynth } from '../server/moderator/piper.ts';
import { PocketSynth } from '../server/moderator/pocket.ts';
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

test('the voice the server got: behind the own ones, in its language only', () => {
  const english = { ...CONFIG, espeak: { voice: 'en-us' } };
  const got = folder('got', {
    ...voice('thorsten'),
    ...voice('tom'),
    'amy.onnx': '',
    'amy.onnx.json': JSON.stringify(english),
  });
  const ids = (dir: string) =>
    new VoiceLibrary(dir, got).list().map((v) => path.basename(path.dirname(v.file)) + v.id);
  assert.deepEqual(ids(path.join(tmp, 'missing')), ['gotthorsten', 'gottom']);
  // an own voice speaks unless another one is picked, and replaces one of the same name
  const own = folder('own', { ...voice('zoe'), ...voice('tom') });
  assert.deepEqual(ids(own), ['owntom', 'ownzoe', 'gotthorsten']);
});

test('the voice the server gets: once, checked, and again after a failure', async () => {
  const good = { ...DEFAULT_VOICES.de };
  const files = { '.json': JSON.stringify(CONFIG), onnx: 'model' };
  const sha = (x: string) => createHash('sha256').update(x).digest('hex');
  DEFAULT_VOICES.de = {
    ...good,
    sha256: { model: sha(files.onnx), config: sha(files['.json']) },
  };
  try {
    const dir = path.join(tmp, 'download');
    const lib = new VoiceLibrary(path.join(tmp, 'missing'), dir);
    assert.deepEqual(lib.list(), []);
    const asked: string[] = [];
    let broken = true;
    const get = async (url: string) => {
      asked.push(url);
      if (url.endsWith('.json')) return Buffer.from(files['.json']);
      return Buffer.from(broken ? 'half a mod' : files.onnx);
    };
    const [a, b] = await Promise.all([
      getDefaultVoice(lib, { get }),
      getDefaultVoice(lib, { get }),
    ]);
    assert.deepEqual([a, b, asked.length], [false, false, 2], 'one download for both');
    assert.deepEqual(lib.list(), [], 'a wrong file is not kept');
    broken = false;
    assert.equal(await getDefaultVoice(lib, { get }), true);
    assert.deepEqual(
      lib.list().map((v) => v.id),
      ['thorsten'],
      'there at once',
    );
    assert.equal(asked.length, 3, 'the config was there already');
    assert.equal(await getDefaultVoice(lib, { get }), true);
    assert.equal(asked.length, 3, 'nothing to download any more');
    // it tries again by itself
    const lib2 = new VoiceLibrary(path.join(tmp, 'missing'), path.join(tmp, 'download2'));
    let down = true;
    const flaky = async (url: string) => {
      if (down) throw new Error('offline');
      return get(url);
    };
    assert.equal(await getDefaultVoice(lib2, { get: flaky, retryMs: 5 }), false);
    down = false;
    for (let i = 0; i < 100 && !lib2.list().length; i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.equal(lib2.list().length, 1);
  } finally {
    DEFAULT_VOICES.de = good;
  }
  assert.equal(moderatorConfig({ MODERATOR_DEFAULT_VOICE: '0' }).defaultVoiceDir, '');
  assert.equal(
    await getDefaultVoice(new VoiceLibrary(tmp), { get: () => assert.fail('switched off') }),
    false,
  );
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
  const s = new Speaker(openai, lib, { piper: synth });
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
  const alone = new Speaker(null, lib, { piper: synth });
  await assert.rejects(alone.say('Hallo', 'local:tom', ''), /kaputt/);
  synth.fail = false;
  assert.equal((await alone.say('Hallo', 'marin', '')).local, true, 'no OpenAI key');
  assert.equal(new Speaker(null, lib, {}).available, false);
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
      { llm, tts: null, synths: { piper: synth } },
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

// ------------------------------------------------------------------ Pocket TTS

test('voices folder: Pocket TTS voices say their language, next to Piper models', async () => {
  const lib = new VoiceLibrary(
    folder('pocket', {
      ...voice('tom'),
      'tom.german.safetensors': '',
      'anna.german_24l.safetensors': '',
      'nolang.safetensors': '',
      'x.klingon.safetensors': '',
    }),
  );
  assert.deepEqual(
    lib.list().map((v) => [v.id, v.name, v.engine, v.lang]),
    [
      ['anna.german_24l', 'anna', 'pocket', 'german_24l'],
      ['tom.german', 'tom', 'pocket', 'german'],
      ['tom', 'tom', 'piper', 'de'],
    ],
  );
  assert.deepEqual(lib.broken(), ['nolang.safetensors', 'x.klingon.safetensors']);
  const [piper, pocket] = [new FakeSynth(), new FakeSynth()];
  const both = new Speaker(null, lib, { piper, pocket });
  assert.deepEqual(
    both.voices().map((v) => v.name),
    ['anna', 'tom.german', 'tom'],
    'the same name twice: the file names',
  );
  await both.say('A', 'local:tom', '');
  await both.say('B', 'local:tom.german', '');
  assert.deepEqual([piper.said[0].text, pocket.said[0].text], ['A', 'B']);
  // without the program its voices can't be picked, and none of them steps in
  const only = new Speaker(null, lib, { piper });
  assert.deepEqual(only.voices(), [{ id: 'local:tom', name: 'tom' }]);
  assert.equal(only.local('local:anna.german_24l')?.id, 'tom');
});

test(
  'voices folder: files the server may not read are listed, not offered',
  { skip: process.getuid?.() === 0 ? 'root reads everything' : false },
  () => {
    const dir = folder('unreadable', {
      ...voice('tom'),
      ...voice('ok'),
      'anna.german.safetensors': '',
    });
    for (const f of ['tom.onnx', 'anna.german.safetensors']) fs.chmodSync(path.join(dir, f), 0);
    const lib = new VoiceLibrary(dir);
    lib.rescanMs = 0;
    assert.deepEqual(
      lib.list().map((v) => v.id),
      ['ok'],
    );
    assert.deepEqual(lib.unreadable(), ['anna.german.safetensors', 'tom.onnx']);
    assert.deepEqual(lib.broken(), []);
    // after a chmod they show up without a restart
    for (const f of lib.unreadable()) fs.chmodSync(path.join(dir, f), 0o644);
    assert.equal(lib.list().length, 3);
    assert.deepEqual(lib.unreadable(), []);
  },
);

/** Stands in for the pocket-tts program: writes its arguments as the "WAV"; the text picks what happens. */
function fakePocket(dir: string): string {
  const file = path.join(dir, 'fake-pocket');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    file,
    `#!${process.execPath}
const fs = require('node:fs');
const a = process.argv.slice(2);
const of = (k) => a[a.indexOf(k) + 1];
const text = a.find((x) => x.startsWith('--text=')).slice(7);
const dir = process.env.HF_HOME;
fs.appendFileSync(dir + '/log', text + '\\n');
if (text === 'Hallo.' && fs.existsSync(dir + '/broken')) { console.error('INFO: x\\nERROR: no network'); process.exit(1); }
if (text === 'hang') return setTimeout(() => {}, 60000);
if (text === 'error') { console.error('ERROR: not a voice'); process.exit(1); }
fs.writeFileSync(of('--output-path'), JSON.stringify({ cmd: a[0], lang: of('--language'), voice: of('--voice'), text, key: process.env.OPENAI_API_KEY }));
`,
    { mode: 0o755 },
  );
  return file;
}

test('pocket program: gets the model once, one process per line, errors and timeouts', async () => {
  const [v] = new VoiceLibrary(folder('pocket2', { 'tom.german.safetensors': '' })).list();
  const home = folder('pocket-home', {});
  const bin = fakePocket(path.join(tmp, 'bin3'));
  const log = () => fs.readFileSync(path.join(home, 'log'), 'utf8').trim().split('\n');
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'secret';
  try {
    const synth = new PocketSynth(bin, home, 5000);
    fs.writeFileSync(path.join(home, 'broken'), '');
    await assert.rejects(synth.speak(v, 'zu früh', 1), /ERROR: no network/);
    fs.rmSync(path.join(home, 'broken'));
    const said = await Promise.all([synth.speak(v, '--Hi "du"', 1), synth.speak(v, 'zwei', 1)]);
    assert.deepEqual(JSON.parse(String(said[0])), {
      cmd: 'generate',
      lang: 'german',
      voice: v.file,
      text: '--Hi "du"',
    });
    assert.deepEqual(log(), ['Hallo.', 'Hallo.', '--Hi "du"', 'zwei'], 'asked again, then once');
    await assert.rejects(synth.speak(v, 'error', 1), /Pocket TTS: ERROR: not a voice/);
    // not a real WAV: ffmpeg fails (or is missing) and the line keeps its tempo
    assert.equal(JSON.parse(String(await synth.speak(v, 'schnell', 1.2))).text, 'schnell');
    synth.timeoutMs = 400;
    const late = await Promise.allSettled([synth.speak(v, 'hang', 1), synth.speak(v, 'nie', 1)]);
    for (const l of late)
      assert.match(String((l as PromiseRejectedResult).reason), /keine Antwort/);
    assert.ok(!log().includes('nie'), 'too late to start');
    await assert.rejects(new PocketSynth('/nonexistent', home, 2000).speak(v, 'x', 1), /ENOENT/);
  } finally {
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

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
    assert.deepEqual(lv.voices, [{ name: 'tom', engine: 'piper', lang: 'de', rate: 22050 }]);
    assert.deepEqual(
      [lv.engines, lv.broken, lv.lastError],
      [{ piper: true, pocket: false }, [], null],
    );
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
