// A character on several servers (server/transfer.ts): two real servers, a phone carries what one
// signs to the other. Progress only from trusted servers, nothing counts twice, VIPs never travel.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  startServer,
  openHost,
  newDevice,
  req,
  adminReq,
  type Client,
  type TestServer,
  type Msg,
} from './helpers.ts';
import { sha256 } from '../server/util.ts';
import { mergeProgress, originOf, ownPart } from '../server/transfer.ts';
import type { Profile } from '../server/types.ts';

const profile = (id: string, o: Partial<Profile> = {}): Profile => ({
  id,
  name: id,
  color: '#ff4f9a',
  image: 0,
  createdAt: 1,
  stats: { gamesPlayed: 0, gamesWon: 0, games: {} },
  achievements: {},
  ...o,
});

/** A server (START_GOLD off) with Anna, 12 games old, on the phone with the token "phone". */
interface Side {
  srv: TestServer;
  host: Client;
  code: string;
}
const COOKIE = 'pp_token=phone';
let old: Side;
let neu: Side;

async function side(prepare?: (tmp: string) => unknown): Promise<Side> {
  const srv = await startServer({ env: { START_GOLD: '0' }, prepare });
  const host = await openHost(srv);
  const { code } = await host.wait((m) => m.t === 'room');
  return { srv, host, code };
}

before(async () => {
  const anna = profile('anna', {
    name: 'Anna',
    gold: 100,
    owned: ['boots-clown'],
    equip: { boots: 'boots-clown' },
    owners: [sha256('phone')],
    stats: {
      gamesPlayed: 12,
      gamesWon: 3,
      games: { poker: { played: 5, won: 1, biggestPot: 900 } },
    },
    achievements: { 'core:first_win': { at: 5, count: 1 } },
    arcade: { duck: 700 },
  });
  const boss = profile('boss', {
    name: 'Boss',
    owners: [sha256('phone')],
    vip: { salt: '00', hash: '00' },
  });
  const png = await sharp({
    create: { width: 40, height: 40, channels: 4, background: '#00ff00' },
  })
    .png()
    .toBuffer();
  [old, neu] = await Promise.all([
    side((tmp) => {
      anna.image = 7;
      fs.mkdirSync(path.join(tmp, 'data', 'avatars'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'data', 'avatars', 'anna.png'), png);
      fs.writeFileSync(
        path.join(tmp, 'data', 'db.json'),
        JSON.stringify({
          version: 2,
          profiles: { anna, boss },
          devices: {},
          hostSessions: {},
          gameData: {},
        }),
      );
    }),
    side(),
  ]);
});
after(async () => {
  await old?.srv.stop();
  await neu?.srv.stop();
});

const post = (s: Side, cookie: string, url: string, body: object) =>
  req('POST', `${s.srv.P}/api${url}`, { cookie, body });
/** What the phone does: number from `to`, signature from `from`, back to `to`. */
async function carry(
  from: Side,
  to: Side,
  o: { fromCookie: string; toCookie: string; id: string; into?: string; name?: string },
) {
  const start = await post(to, o.toCookie, '/transfer/start', { origin: to.srv.P });
  assert.equal(start.status, 200, start.text);
  const give = await post(from, o.fromCookie, '/transfer/give', {
    id: o.id,
    to: to.srv.P,
    nonce: start.json.nonce,
  });
  assert.equal(give.status, 200, give.text);
  const body = { signed: give.json, into: o.into ?? 'new', name: o.name };
  return { body, take: await post(to, o.toCookie, '/transfer/take', body) };
}
const shopOf = async (s: Side, cookie: string) =>
  (await req('GET', `${s.srv.P}/api/shop`, { cookie })).json;
const detailsOf = async (s: Side, cookie: string) =>
  (await req('GET', `${s.srv.P}/api/profile/details`, { cookie })).json;

test('a server nobody trusts: only the looks come along', async () => {
  const phone = await newDevice(neu.srv, neu.code);
  const { take, body } = await carry(old, neu, {
    fromCookie: COOKIE,
    toCookie: phone,
    id: 'anna',
  });
  assert.equal(take.status, 200, take.text);
  assert.equal(take.json.trusted, false);
  assert.equal(take.json.profile.name, 'Anna');
  assert.match(take.json.profile.avatar, /\/media\/avatars\//, 'with the picture');
  assert.equal(take.json.profile.vip, false);
  const d = await detailsOf(neu, phone);
  assert.equal(d.gold, 0);
  assert.equal(d.stats.find((l: Msg) => l.label === 'Spiele gespielt')?.value, 0);
  assert.ok(!d.achievements.some((a: Msg) => a.unlocked));
  assert.equal(take.json.profile.equip.boots, undefined, 'not bought here');

  // the number worked once
  assert.equal((await post(neu, phone, '/transfer/take', body)).json.error, 'refused');
  // somebody else's phone doesn't get it with a character the server vouches for
  await post(neu, phone, '/profile/release', {});
  const other = await newDevice(neu.srv, neu.code);
  const again = await carry(old, neu, { fromCookie: COOKIE, toCookie: other, id: 'anna' });
  assert.equal(again.take.json.error, 'owned');
});

test('a trusted server: progress counts, once, in both directions', async () => {
  assert.equal(
    (await adminReq(neu.srv, 'POST', '/api/admin/servers', { url: 'nonsense' })).json.error,
    'bad_url',
  );
  assert.equal(
    (await adminReq(neu.srv, 'POST', '/api/admin/servers', { url: neu.srv.P })).json.error,
    'self',
  );
  assert.equal(
    (await adminReq(neu.srv, 'POST', '/api/admin/servers', { url: old.srv.P })).status,
    200,
  );
  assert.equal(
    (await adminReq(old.srv, 'POST', '/api/admin/servers', { url: neu.srv.P })).status,
    200,
  );
  const listed = (await adminReq(neu.srv, 'GET', '/api/admin/overview')).json.servers;
  assert.deepEqual(
    listed.map((s: Msg) => s.url),
    [old.srv.P],
  );

  // the profile from the test before: linked, now with its progress – also on another phone
  const phone = await newDevice(neu.srv, neu.code);
  const there = { fromCookie: COOKIE, toCookie: phone, id: 'anna' };
  const first = await carry(old, neu, there);
  assert.equal(first.take.status, 200, first.take.text);
  const id = first.take.json.profile.id;
  for (let i = 0; i < 2; i++) {
    const d = await detailsOf(neu, phone);
    assert.equal(d.gold, 100);
    assert.equal(d.stats.find((l: Msg) => l.label === 'Spiele gespielt')?.value, 12);
    assert.ok(d.achievements.find((a: Msg) => a.key === 'core:first_win').unlocked);
    // … and again: nothing counts twice
    assert.equal((await carry(old, neu, there)).take.json.profile.id, id);
  }
  const shop = await shopOf(neu, phone);
  assert.ok(shop.items.find((x: Msg) => x.id === 'boots-clown').owned);

  // spent here, back there: the same character, less gold
  const item = shop.items.find((x: Msg) => x.lock?.reason === 'price' && x.lock.price <= 100);
  assert.equal((await post(neu, phone, '/shop/buy', { id: item.id })).status, 200);
  const oldPhone = await newDevice(old.srv, old.code);
  const back = await carry(neu, old, { fromCookie: phone, toCookie: oldPhone, id });
  assert.equal(back.take.status, 200, back.take.text);
  assert.equal(back.take.json.profile.id, 'anna', 'known from before');
  const home = await detailsOf(old, oldPhone);
  assert.equal(home.gold, 100 - item.price);
  assert.equal(home.stats.find((l: Msg) => l.label === 'Spiele gespielt')?.value, 12);
  assert.ok((await shopOf(old, oldPhone)).items.find((x: Msg) => x.id === item.id).owned);

  // one character, one profile
  const dora = await newDevice(neu.srv, neu.code);
  await post(neu, dora, '/profiles', { name: 'Dora' });
  const twice = await carry(old, neu, {
    fromCookie: COOKIE,
    toCookie: dora,
    id: 'anna',
    into: 'mine',
  });
  assert.equal(twice.take.json.error, 'linked');
});

test('what is refused: forged, for another server, for another phone; a VIP needs the PIN', async () => {
  const phone = await newDevice(neu.srv, neu.code);
  const start = async (cookie = phone) =>
    (await post(neu, cookie, '/transfer/start', { origin: neu.srv.P })).json.nonce as string;
  const give = async (to: string, nonce: string) =>
    (await post(old, COOKIE, '/transfer/give', { id: 'anna', to, nonce })).json;
  const take = async (signed: object) =>
    (await post(neu, phone, '/transfer/take', { signed, into: 'new' })).json.error;

  const good = await give(neu.srv.P, await start());
  const rich = JSON.parse(good.data);
  rich.parts[rich.id].gold = 1e6;
  assert.equal(await take({ ...good, data: JSON.stringify(rich) }), 'refused', 'changed');
  assert.equal(await take({}), 'refused');
  assert.equal(await take(await give('https://evil.example', await start())), 'refused');
  const other = await newDevice(neu.srv, neu.code);
  assert.equal(await take(await give(neu.srv.P, await start(other))), 'refused');
  assert.equal(await take(await give(neu.srv.P, 'made-up-number')), 'refused');

  // only the phone's own characters, a VIP with the PIN, and never the PIN itself
  const ask = (cookie: string, body: object) =>
    post(old, cookie, '/transfer/give', { to: neu.srv.P, nonce: 'made-up-number', ...body });
  assert.equal((await ask('pp_token=stranger', { id: 'anna' })).status, 404);
  assert.equal((await ask(COOKIE, { id: 'boss' })).json.error, 'bad_pin');
  assert.equal((await ask(COOKIE, { id: 'anna', to: 'javascript:alert(1)' })).status, 400);
  assert.doesNotMatch(good.data, /"(vip|pin|owners|moderator)"/);

  // the page has to be at the address the server is known by
  const wrong = await post(neu, phone, '/transfer/start', { origin: 'https://evil.example' });
  assert.equal(wrong.json.error, 'address');

  // the lobby's lock on new profiles counts here too
  neu.host.send({ t: 'newProfiles', on: false });
  await neu.host.wait((m) => m.t === 'room' && m.newProfiles === false);
  assert.equal((await post(neu, phone, '/transfer/take', { signed: good })).status, 200, 'known');
  neu.host.send({ t: 'newProfiles', on: true });
});

test('progress: sums per server, records and odd values', () => {
  const key = (c: string) => c.repeat(43);
  const p = profile('p', { gold: 10, stats: { gamesPlayed: 2, gamesWon: 1, games: {} } });
  const part = (at: number, gold: number, played: number) => ({
    at,
    gold,
    played,
    won: 0,
    parties: 0,
    games: { poker: { played, won: 0, biggestPot: 5000 } },
  });
  const pass = (parts: object, more: object = {}) =>
    ({ parts, records: {}, achievements: {}, owned: [], arcade: {}, ...more }) as never;
  const none = () => false;

  mergeProgress(p, pass({ [`${key('a')}:x`]: part(100, 50, 3) }), none);
  mergeProgress(p, pass({ [`${key('b')}:x`]: part(100, -20, 1) }), none);
  assert.deepEqual([p.gold, p.stats.gamesPlayed], [40, 6]);
  // later: only the difference; earlier: nothing
  mergeProgress(p, pass({ [`${key('a')}:x`]: part(200, 60, 4) }), none);
  mergeProgress(p, pass({ [`${key('a')}:x`]: part(150, 999, 99) }), none);
  assert.deepEqual([p.gold, p.stats.gamesPlayed], [50, 7]);
  assert.equal(p.stats.games.poker.biggestPot, undefined, 'a record is not added up');
  mergeProgress(p, pass({}, { records: { poker: { biggestPot: 700, played: 50 } } }), none);
  mergeProgress(p, pass({}, { records: { poker: { biggestPot: 300 } } }), none);
  assert.deepEqual(p.stats.games.poker, { played: 5, won: 0, biggestPot: 700 });
  // this server's own part is what is left
  const own = ownPart(p);
  assert.deepEqual([own.gold, own.played, own.won], [10, 2, 1]);

  // nonsense does nothing
  const before = structuredClone(p);
  mergeProgress(
    p,
    pass(
      { [`${key('c')}:x`]: { at: 'x', gold: '9' }, 'no-key': part(1, 1, 1) },
      {
        records: { poker: { bestWave: Infinity } },
        achievements: JSON.parse('{"__proto__":{"at":1},"no colon":{}}'),
        owned: [7, null, '../x'],
        arcade: { duck: -5, nothing: 9 },
      },
    ),
    none,
  );
  assert.deepEqual(p, before);
  assert.equal(originOf('https://Party.example.com/x?y'), 'https://party.example.com');
  for (const bad of ['ftp://x', 'https://a:b@x.de', '', 5, 'x']) assert.equal(originOf(bad), null);
});
