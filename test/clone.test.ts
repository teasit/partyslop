// Cloned voices: the voices folder, the voice service (a fake of rvc-python's API) – and end to end in the lobby.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { CloneLibrary, CloningTts, VoiceService } from '../server/moderator/clone.ts';
import { MockTts } from '../server/moderator/providers.ts';
import { pcmToWav } from '../server/moderator/realtime.ts';
import { DEFAULT_PREFS, normalizePrefs } from '../server/moderator/persona.ts';
import { moderatorConfig } from '../server/config.ts';
import { adminReq, startServer, setupTable } from './helpers.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-voices-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** voices/<id>/ with the given files */
function model(dir: string, id: string, files: Record<string, string>) {
  fs.mkdirSync(path.join(dir, id), { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, id, f), text);
}

const WAV = pcmToWav(Buffer.alloc(4800));

/** rvc-python's API as far as it is used: one loaded model, 400 without one. */
async function fakeService(models: string[]) {
  const state = { loaded: null as string | null, calls: [] as string[], busy: 0, overlap: false };
  const srv = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : null;
    const route = decodeURIComponent(req.url!);
    const reply = (status: number, data: string | Buffer = '{}') => {
      res.writeHead(status);
      res.end(data);
    };
    if (route.startsWith('/models/')) {
      const id = route.slice('/models/'.length);
      state.calls.push(`load ${id}`);
      if (!models.includes(id)) return reply(400, '{"detail":"Model file not found."}');
      state.loaded = id;
      return reply(200);
    }
    if (route === '/params') {
      state.calls.push(`pitch ${body.params.f0up_key}`);
      return reply(200);
    }
    if (route === '/convert') {
      if (!state.loaded) return reply(400, '{"detail":"No model loaded."}');
      state.calls.push(`convert ${state.loaded}`);
      if (++state.busy > 1) state.overlap = true;
      await new Promise((r) => setTimeout(r, 20));
      state.busy--;
      assert.ok(Buffer.from(body.audio_data, 'base64').length > 0);
      return reply(200, WAV);
    }
    reply(404);
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return {
    state,
    url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`,
    stop: () => new Promise((r) => (srv.close(r), srv.closeAllConnections())),
  };
}

test('voices folder: one folder per model, voice.json is optional and checked', () => {
  const dir = path.join(tmp, 'scan');
  model(dir, 'teasit', {
    'model.pth': '',
    'added.index': '',
    'voice.json': '{"name":"Tom","base":"ash","pitch":-3}',
  });
  model(dir, 'community', { 'x.pth': '' });
  model(dir, 'odd', { 'x.pth': '', 'voice.json': '{"name":7,"base":"onyx","pitch":99}' });
  model(dir, 'broken', { 'x.pth': '', 'voice.json': '{' });
  model(dir, 'empty', { 'readme.txt': '' });
  fs.writeFileSync(path.join(dir, 'loose.pth'), '');
  const lib = new CloneLibrary(dir);
  assert.deepEqual(lib.list(), [
    { id: 'broken', name: 'broken', base: 'marin', pitch: 0, index: false },
    { id: 'community', name: 'community', base: 'marin', pitch: 0, index: false },
    { id: 'odd', name: 'odd', base: 'marin', pitch: 24, index: false },
    { id: 'teasit', name: 'Tom', base: 'ash', pitch: -3, index: true },
  ]);
  assert.deepEqual(lib.loose(), ['loose.pth']);
  assert.equal(lib.find('clone:teasit')?.name, 'Tom');
  assert.equal(lib.find('teasit'), null);
  assert.deepEqual(new CloneLibrary(path.join(tmp, 'missing')).list(), []);
  // a new model shows up without a restart
  lib.rescanMs = 0;
  model(dir, 'new', { 'x.pth': '' });
  assert.ok(lib.prefIds().includes('clone:new'));
});

test('settings: only cloned voices that exist can be picked', () => {
  const ids = ['clone:teasit'];
  const p = normalizePrefs({ voice: 'clone:teasit' }, DEFAULT_PREFS, ids);
  assert.equal(p.voice, 'clone:teasit');
  assert.equal(normalizePrefs({ voice: 'clone:../x' }, p, ids).voice, 'clone:teasit');
  assert.equal(normalizePrefs({ voice: 'clone:teasit' }).voice, 'marin', 'the folder is gone');
});

test('VOICE_SERVICE_URL: http(s) addresses only', () => {
  const url = (v?: string) => moderatorConfig({ VOICE_SERVICE_URL: v }).voiceServiceUrl;
  assert.equal(url('http://rvc:5050/'), 'http://rvc:5050');
  assert.equal(url('rvc:5050'), '');
  assert.equal(url(undefined), '');
});

test('speech: the base voice speaks, the service converts – one line at a time', async () => {
  const dir = path.join(tmp, 'speak');
  model(dir, 'teasit', { 'm.pth': '', 'voice.json': '{"base":"ash","pitch":2}' });
  model(dir, 'ännä b', { 'm.pth': '' });
  const svc = await fakeService(['teasit', 'ännä b']);
  try {
    const inner = new MockTts();
    const tts = new CloningTts(inner, new CloneLibrary(dir), new VoiceService(svc.url, 2000));
    assert.notDeepEqual(await tts.speak('Hallo', 'cedar', ''), WAV);
    assert.deepEqual(svc.state.calls, [], 'an OpenAI voice is not converted');
    assert.deepEqual(await tts.speak('Hallo', 'clone:teasit', ''), WAV);
    assert.deepEqual(
      inner.requests.map((r) => r.voice),
      ['cedar', 'ash'],
    );
    assert.deepEqual(svc.state.calls, ['load teasit', 'pitch 2', 'convert teasit']);

    // two lobbies at once: the models don't get mixed up
    svc.state.calls.length = 0;
    await Promise.all([
      tts.speak('Eins', 'clone:teasit', ''),
      tts.speak('Zwei', 'clone:ännä b', ''),
    ]);
    assert.equal(svc.state.overlap, false);
    assert.deepEqual(svc.state.calls, [
      'pitch 2',
      'convert teasit',
      'load ännä b',
      'pitch 0',
      'convert ännä b',
    ]);

    // the service was restarted: the model is loaded again
    svc.state.loaded = null;
    assert.deepEqual(await tts.speak('Drei', 'clone:ännä b', ''), WAV);
    assert.equal(tts.lastError, null);
  } finally {
    await svc.stop();
  }
});

test('speech: without a working service the base voice is heard', async () => {
  const dir = path.join(tmp, 'fallback');
  model(dir, 'teasit', { 'm.pth': '', 'voice.json': '{"base":"ash"}' });
  const lib = new CloneLibrary(dir);
  const inner = new MockTts();
  const none = new CloningTts(inner, lib, null);
  assert.ok((await none.speak('Hallo', 'clone:teasit', '')).length);
  assert.equal(none.lastError, null);
  assert.ok((await none.speak('Hallo', 'clone:gone', '')).length);
  assert.deepEqual(
    inner.requests.map((r) => r.voice),
    ['ash', 'marin'],
  );

  const svc = await fakeService([]); // doesn't know the model
  const tts = new CloningTts(inner, lib, new VoiceService(svc.url, 2000));
  assert.ok((await tts.speak('Hallo', 'clone:teasit', '')).length);
  assert.match(tts.lastError!.message, /^teasit: .*HTTP 400.*not found/);
  await svc.stop();
  assert.ok((await tts.speak('Hallo', 'clone:teasit', '')).length);
  assert.match(tts.lastError!.message, /ECONNREFUSED/);
});

test('e2e: pick a cloned voice in the lobby, hear it, see it on the admin page', async () => {
  const svc = await fakeService(['teasit']);
  const srv = await startServer({
    env: {
      MODERATOR_PROVIDER: 'mock',
      MODERATOR_MOCK_TTS: '1',
      VOICE_SERVICE_URL: svc.url,
    },
    prepare(dir) {
      model(path.join(dir, 'voices'), 'teasit', { 'm.pth': '', 'voice.json': '{"name":"Tom"}' });
    },
  });
  try {
    const { host } = await setupTable(srv, ['Ada']);
    host.send({ t: 'moderator', prefs: { voice: 'clone:teasit' } });
    const room = await host.wait(
      (m) => m.t === 'room' && m.moderator?.prefs.voice === 'clone:teasit',
    );
    assert.deepEqual(room.moderator.clones, [{ id: 'clone:teasit', name: 'Tom', base: 'marin' }]);
    assert.equal(room.moderator.cloneService, true);
    host.send({ t: 'moderatorTest' });
    const say = await host.wait((m) => m.t === 'mod', 5000, 'test comment');
    assert.deepEqual(Buffer.from(say.audio, 'base64'), WAV);
    const { json: admin } = await adminReq(srv, 'GET', '/api/admin/overview');
    assert.equal(admin.moderator.clones.voices[0].id, 'teasit');
    assert.equal(admin.moderator.clones.lastError, null);
  } finally {
    await srv.stop();
    await svc.stop();
  }
});
