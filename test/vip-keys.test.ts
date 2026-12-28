// A VIP's own API keys (server/vip-keys.ts): stored encrypted, only for the lobbies this VIP hosts,
// with their own limits and usage; keys of the server come first. And how many lobbies a VIP may open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { config as base, moderatorConfig } from '../server/config.ts';
import { ModeratorService } from '../server/moderator/index.ts';
import { Store } from '../server/store.ts';
import { VipKeys, type KeyCheck } from '../server/vip-keys.ts';
import { allGames } from '../server/games/index.ts';
import type { Deps } from '../server/types.ts';
import {
  newDevice,
  newHost,
  openHost,
  req,
  adminReq,
  schemaOf,
  startServer,
  type Msg,
} from './helpers.ts';

const CLAUDE = 'sk-ant-api03-abcdefghijklmnop-WXYZ';
const OPENAI = 'sk-proj-abcdefghijklmnop1234';
const GOOGLE = 'AIzaSyabcdefghijklmnopqrstuvwxyz_12345';

function setup({ env = {}, server = {} }: { env?: NodeJS.ProcessEnv; server?: object } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-keys-'));
  const store = new Store(dataDir);
  const config = {
    ...base,
    dataDir,
    googleMapsKey: '',
    moderator: moderatorConfig(env),
    ...server,
  };
  const vip = store.createProfile({ name: 'Ada', color: '#fff' });
  const other = store.createProfile({ name: 'Bo', color: '#fff' });
  for (const p of [vip, other]) p.vip = { salt: '', hash: '' } as typeof p.vip;
  let answer: KeyCheck = 'ok';
  const make = (e = env) => new VipKeys(config, store, { env: e, check: async () => answer });
  const deps = {
    config,
    store,
    games: allGames,
    moderator: new ModeratorService(config.moderator, store),
  } as unknown as Deps;
  return {
    dataDir,
    store,
    deps,
    vip: vip.id,
    other: other.id,
    make,
    say: (a: KeyCheck) => (answer = a),
  };
}

test('an own key works for its VIP only and is stored encrypted', async () => {
  const s = setup();
  const keys = s.make();
  assert.equal(keys.depsFor(s.vip, s.deps), s.deps, 'no key: the shared services');
  assert.equal(await keys.set(s.vip, 'anthropic', ` ${CLAUDE} `), 'ok');
  assert.equal(await keys.set(s.vip, 'google', GOOGLE), 'ok');
  const mine = keys.depsFor(s.vip, s.deps);
  assert.equal(mine.moderator!.enabled, true);
  assert.equal(mine.moderator!.cfg.apiKey, CLAUDE);
  assert.equal(mine.moderator!.cfg.model, 'claude-haiku-5-5', 'the cheap model unless chosen');
  assert.equal(mine.config.googleMapsKey, GOOGLE);
  assert.equal(mine.store, s.deps.store, 'the rest is shared');
  assert.equal(keys.depsFor(s.vip, s.deps), mine, 'made once');
  assert.equal(keys.depsFor(s.other, s.deps), s.deps);
  assert.equal(keys.depsFor(null, s.deps), s.deps);

  const raw = fs.readFileSync(keys.file, 'utf8');
  for (const k of [CLAUDE, GOOGLE]) assert.ok(!raw.includes(k.slice(8, 20)));
  assert.equal(fs.statSync(keys.file).mode & 0o077, 0, 'readable by the server only');
  assert.equal(fs.statSync(path.join(s.dataDir, 'vip-keys.secret')).mode & 0o077, 0);
  const info = keys.info(s.vip, s.deps);
  assert.equal(info.keys.anthropic.hint, '…WXYZ');
  assert.ok(!JSON.stringify(info).includes(CLAUDE.slice(0, 20)));

  // after a restart they are still there; with another secret they can't be read
  assert.equal(s.make().depsFor(s.vip, s.deps).config.googleMapsKey, GOOGLE);
  assert.equal(s.make({ VIP_KEYS_SECRET: 'x' }).depsFor(s.vip, s.deps), s.deps);
  // an entry copied to another VIP can't either
  const all = JSON.parse(raw);
  all[s.other] = all[s.vip];
  fs.writeFileSync(keys.file, JSON.stringify(all));
  assert.equal(s.make().depsFor(s.other, s.deps), s.deps);

  keys.remove(s.vip, 'anthropic');
  assert.equal(keys.depsFor(s.vip, s.deps).moderator, s.deps.moderator);
  keys.remove(s.vip);
  assert.equal(keys.depsFor(s.vip, s.deps), s.deps);
});

test('keys of the server come first, MODERATOR=0 forbids the moderator', async () => {
  const s = setup({ env: { OPENAI_API_KEY: 'sk-server' }, server: { googleMapsKey: 'server' } });
  const keys = s.make();
  await keys.set(s.vip, 'anthropic', CLAUDE);
  await keys.set(s.vip, 'google', GOOGLE);
  assert.equal(keys.depsFor(s.vip, s.deps), s.deps);
  const { anthropic, google } = keys.info(s.vip, s.deps).keys;
  assert.deepEqual([anthropic.needed, google.needed], [false, false]);
  const off = setup({ env: { MODERATOR: '0' } });
  const k = off.make();
  await k.set(off.vip, 'openai', OPENAI);
  assert.equal(k.depsFor(off.vip, off.deps), off.deps);
  assert.equal(k.info(off.vip, off.deps).keys.openai.needed, false);
});

test('only API keys of the right provider that it accepts', async () => {
  const s = setup();
  const keys = s.make();
  for (const [which, bad] of [
    ['anthropic', OPENAI],
    ['anthropic', 'sk-ant-oat01-abcdefghijklmnop'],
    ['anthropic', undefined],
    ['anthropic', `${CLAUDE}\nx`],
    ['openai', CLAUDE],
    ['google', 'short'],
    ['google', { a: 1 }],
  ] as const)
    assert.equal(await keys.set(s.vip, which, bad), 'format', `${which} ${bad}`);
  s.say('rejected');
  assert.equal(await keys.set(s.vip, 'openai', OPENAI), 'rejected');
  s.say('unreachable');
  assert.equal(await keys.set(s.vip, 'openai', OPENAI), 'unreachable');
  assert.equal(keys.info(s.vip, s.deps).keys.openai.hint, null, 'nothing was stored');
});

test('limits and usage are the VIP’s own', async () => {
  const s = setup();
  const keys = s.make();
  await keys.set(s.vip, 'anthropic', CLAUDE);
  for (const bad of [
    { model: 'gpt-4o' },
    { limits: { perDay: 0 } },
    { limits: { perDay: 1.5 } },
    { limits: { perDay: '5' } },
    { limits: { perDay: 1e9 } },
    { limits: { other: 5 } },
    { limits: 5 },
    { limits: null },
  ])
    assert.equal(keys.setOptions(s.vip, bad), false, JSON.stringify(bad));
  assert.equal(keys.setOptions(s.vip, { model: 'claude-opus-5-5', limits: { perDay: 2 } }), true);
  const mod = keys.depsFor(s.vip, s.deps).moderator!;
  assert.equal(mod.cfg.model, 'claude-opus-5-5');
  assert.deepEqual([mod.take(), mod.take(), mod.take()], [true, true, false]);
  assert.equal(keys.info(s.vip, s.deps).used.today, 2);
  assert.equal(s.deps.moderator!.usage.data().dayCount, 0, 'not counted for the server');
  // a change doesn't start the count again
  keys.setOptions(s.vip, { limits: { perHour: 50 } });
  assert.equal(keys.depsFor(s.vip, s.deps).moderator!.limited, true);
  keys.remove(s.vip);
  assert.equal(s.store.data.moderatorUsageOf?.[s.vip], undefined, 'deleted with the profile');
});

test('public server: no notes and pictures of the players unless the operator wants them', () => {
  const pub = moderatorConfig({ PUBLIC_SERVER: '1' });
  assert.deepEqual([pub.memory, pub.pictures], [false, false]);
  const on = moderatorConfig({ PUBLIC_SERVER: '1', MODERATOR_MEMORY: '1' });
  assert.deepEqual([on.memory, on.pictures], [true, false]);
  const own = moderatorConfig({});
  assert.deepEqual([own.memory, own.pictures], [true, true]);
});

test(
  'e2e: the key brings moderator and Street View to the VIP’s lobby, not to another one',
  { timeout: 30_000 },
  async () => {
    // stands in for Anthropic
    const used: string[] = [];
    const api = http.createServer((q, res) => {
      const key = String(q.headers.authorization ?? q.headers['x-api-key']).replace('Bearer ', '');
      used.push(`${q.method} ${key.slice(-4)}`);
      res.setHeader('content-type', 'application/json');
      if (key !== CLAUDE) {
        res.statusCode = 401;
        return res.end('{"type":"error","error":{"type":"authentication_error","message":"no"}}');
      }
      res.end(
        q.method === 'GET'
          ? '{"data":[],"has_more":false}'
          : JSON.stringify({
              type: 'message',
              role: 'assistant',
              content: [{ type: 'text', text: 'Hallo Runde!' }],
              stop_reason: 'end_turn',
              usage: { input_tokens: 10, output_tokens: 5 },
            }),
      );
    });
    await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
    const srv = await startServer({
      env: {
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
        ANTHROPIC_API_KEY: '',
        OPENAI_API_KEY: '',
        GOOGLE_MAPS_KEY: '',
      },
    });
    const isRoom = (m: Msg) => m.t === 'room';
    try {
      const a = await newHost(srv);
      const b = await newHost(srv);
      const hostA = await openHost(srv, null, a.cookie);
      const hostB = await openHost(srv, null, b.cookie);
      const roomA = await hostA.wait(isRoom);
      assert.equal(roomA.moderator, undefined);
      const roomB = await hostB.wait(isRoom);
      const url = `${srv.P}/api/host/keys`;
      const put = (which: string, key: unknown, cookie?: string) =>
        req('PUT', `${url}/${which}`, { body: { key }, cookie });
      assert.equal((await put('anthropic', CLAUDE)).status, 401, 'no login');
      const guest = await newDevice(srv, roomA.code);
      assert.equal((await put('anthropic', CLAUDE, guest)).status, 401, 'a player');
      const wrong = await put('anthropic', 'sk-ant-api03-wrongwrongwrong', a.cookie);
      assert.deepEqual([wrong.status, wrong.json.error], [400, 'rejected']);
      const ok = await put('anthropic', CLAUDE, a.cookie);
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.json.keys.anthropic.hint, '…WXYZ');

      await hostA.wait((m) => isRoom(m) && !!m.moderator, 3000, 'moderator in the lobby');
      hostA.send({ t: 'moderatorTest' });
      assert.equal((await hostA.wait((m) => m.t === 'mod')).text, 'Hallo Runde!');
      assert.ok(used.includes('POST WXYZ'));
      assert.equal((await req('GET', url, { cookie: a.cookie })).json.used.today, 1);

      const hasStreet = async (h: typeof hostA) =>
        (await schemaOf(h, 'geo')).some((f: Msg) => f.key === 'mode');
      assert.equal(await hasStreet(hostA), false);
      assert.equal((await put('google', GOOGLE, a.cookie)).status, 200);
      assert.equal(await hasStreet(hostA), true);

      assert.equal(await hasStreet(hostB), false, 'the other VIP has none of it');
      const again = await openHost(srv, roomB.code, b.cookie);
      assert.equal((await again.wait(isRoom)).moderator, undefined);
      assert.equal((await req('GET', url, { cookie: b.cookie })).json.keys.google.hint, null);

      assert.equal((await req('DELETE', `${url}/anthropic`, { cookie: a.cookie })).status, 200);
      const back = await openHost(srv, roomA.code, a.cookie);
      assert.equal((await back.wait(isRoom)).moderator, undefined, 'gone with the key');
      const file = path.join(srv.tmp, 'data/vip-keys.json');
      assert.ok(fs.readFileSync(file, 'utf8').includes(a.id));
      const del = await adminReq(srv, 'DELETE', `/api/admin/profiles/${a.id}`);
      assert.equal(del.status, 200, del.text);
      assert.ok(!fs.readFileSync(file, 'utf8').includes(a.id), 'deleted with the profile');
      for (const h of [hostA, hostB, again, back]) h.close();
    } finally {
      await srv.stop();
      api.close();
    }
  },
);

test('MAX_LOBBIES: a VIP can’t open more', { timeout: 30_000 }, async () => {
  const srv = await startServer({ env: { MAX_LOBBIES: '2' } });
  try {
    const a = await newHost(srv);
    const open = (cookie: string) => req('POST', `${srv.P}/api/host/lobby`, { cookie, body: {} });
    assert.equal((await open(a.cookie)).status, 200);
    assert.equal((await open(a.cookie)).status, 200);
    const third = await open(a.cookie);
    assert.deepEqual([third.status, third.json.error], [429, 'too_many_lobbies']);
    assert.equal((await open((await newHost(srv)).cookie)).status, 200, 'another VIP can');
  } finally {
    await srv.stop();
  }
});
