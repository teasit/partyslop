// Whose profile is it: a profile belongs to the phones that played with it (Auth.mayTake), a PIN
// takes it to another phone, the admin can free it, OPEN_PROFILES turns the protection off.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  startServer,
  openHost,
  newDevice,
  req,
  adminReq,
  type TestServer,
  type Msg,
} from './helpers.ts';
import { sha256 } from '../server/util.ts';

const servers: TestServer[] = [];
after(async () => {
  for (const s of servers) await s.stop();
});

/** A server with an open lobby and calls as one of its phones. */
async function party(o: Parameters<typeof startServer>[0] = {}) {
  const srv = await startServer(o);
  servers.push(srv);
  const host = await openHost(srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const post = (cookie: string, url: string, body: object = {}) =>
    req('POST', `${srv.P}/api${url}`, { cookie, body });
  return {
    srv,
    host,
    code: code as string,
    post,
    device: () => newDevice(srv, code),
    claim: (cookie: string, id: string) => post(cookie, '/profile/claim', { id }),
    free: async (cookie: string) =>
      (await req('GET', `${srv.P}/api/profiles/free`, { cookie })).json as {
        profiles: Msg[];
        hidden: boolean;
      },
    /** a new profile that nobody plays right now, and its phone */
    make: async (name: string) => {
      const cookie = await newDevice(srv, code);
      const r = await post(cookie, '/profiles', { name });
      assert.equal(r.status, 200, r.text);
      await post(cookie, '/profile/release');
      return { cookie, id: r.json.profile.id as string };
    },
  };
}

test('a profile belongs to its phone; a PIN takes it to another one', async () => {
  const p = await party();
  const anna = await p.make('Anna');
  const other = await p.device();

  // somebody else's: not listed (the picker only hears that there are some), not to be taken
  let free = await p.free(other);
  assert.ok(!free.profiles.some((x) => x.id === anna.id));
  assert.equal(free.hidden, true);
  const no = await p.claim(other, anna.id);
  assert.equal(no.status, 403);
  assert.equal(no.json.error, 'owned');
  // without a PIN there is no way in through the PIN login either
  assert.equal((await p.post(other, '/profile/vip', { id: anna.id, pin: '1234' })).status, 404);

  // its own phone: first in the list, without a PIN
  free = await p.free(anna.cookie);
  assert.equal(free.profiles[0].id, anna.id);
  assert.equal(free.profiles[0].needsPin, false);
  assert.equal((await p.claim(anna.cookie, anna.id)).status, 200);

  // the first PIN needs no old one, the next one does
  assert.equal((await p.post(anna.cookie, '/profile/pin', { pin: '12' })).status, 400);
  assert.equal((await p.post(anna.cookie, '/profile/pin', { pin: '1234' })).status, 200);
  assert.equal((await p.post(anna.cookie, '/profile/pin', { pin: '5678' })).status, 403);
  const change = { current: '1234', pin: '5678' };
  assert.equal((await p.post(anna.cookie, '/profile/pin', change)).status, 200);
  await p.post(anna.cookie, '/profile/release');

  const listed = (await p.free(other)).profiles.find((x) => x.id === anna.id);
  assert.equal(listed?.needsPin, true);
  assert.equal(listed?.vip, false);
  assert.equal((await p.claim(other, anna.id)).json.error, 'pin');
  // no PIN at all is a wrong one (only a VIP's host login goes without)
  assert.equal((await p.post(other, '/profile/vip', { id: anna.id })).status, 403);
  assert.equal((await p.post(other, '/profile/vip', { id: anna.id, pin: '1234' })).status, 403);
  assert.equal((await p.post(other, '/profile/vip', { id: anna.id, pin: '5678' })).status, 200);
  // a player's PIN makes nobody a VIP
  assert.equal((await p.post(other, '/host/lobby')).status, 401);

  // now it belongs to both phones
  await p.post(other, '/profile/release');
  assert.equal((await p.claim(anna.cookie, anna.id)).status, 200);
  await p.post(anna.cookie, '/profile/release');
  assert.equal((await p.claim(other, anna.id)).status, 200);
  p.host.close();
});

test('signed out by the host: the phone comes back with its profile', async () => {
  const p = await party();
  const bert = await p.make('Bert');
  await p.claim(bert.cookie, bert.id);
  p.host.send({ t: 'revokeAll' });
  // it signs everybody out and gives the lobby a new code
  const { code } = await p.host.wait((m) => m.t === 'room' && m.code !== p.code);
  const me = await req('GET', `${p.srv.P}/api/me`, { cookie: bert.cookie });
  assert.equal(me.json.authed, false, 'signed out');
  const back = await req('POST', `${p.srv.P}/api/auth`, {
    cookie: bert.cookie,
    body: { code },
  });
  assert.equal(back.status, 200);
  assert.equal((await p.claim(bert.cookie, bert.id)).status, 200, 'same token, still its owner');
  // a token nobody owns anything with is not taken over
  const made = await req('POST', `${p.srv.P}/api/auth`, {
    cookie: 'pp_token=made-up',
    body: { code },
  });
  assert.equal(made.status, 200);
  assert.equal((await p.claim('pp_token=made-up', bert.id)).status, 401);
  p.host.close();
});

test('the admin frees a profile; a VIP keeps the PIN', async () => {
  const p = await party();
  const cleo = await p.make('Cleo');
  await p.claim(cleo.cookie, cleo.id);
  await p.post(cleo.cookie, '/profile/pin', { pin: '1234' });
  const release = (id: string) => adminReq(p.srv, 'POST', `/api/admin/profiles/${id}/release`);
  const row = async () =>
    (await adminReq(p.srv, 'GET', '/api/admin/overview')).json.profiles.find(
      (x: Msg) => x.id === cleo.id,
    );
  assert.equal((await row()).owned, true);
  assert.equal((await release(cleo.id)).status, 200);
  assert.equal((await row()).owned, false);
  assert.equal((await release('nobody')).status, 404);

  // the next phone gets it, the old one is out
  const next = await p.device();
  assert.equal((await p.claim(next, cleo.id)).status, 200);
  await p.post(next, '/profile/release');
  assert.equal((await p.claim(cleo.cookie, cleo.id)).json.error, 'owned');

  await adminReq(p.srv, 'POST', '/api/admin/vip', { id: cleo.id, pin: '4321' });
  assert.equal((await release(cleo.id)).status, 409);
  assert.equal((await p.claim(next, cleo.id)).json.error, 'vip', 'a VIP always needs the PIN');
  p.host.close();
});

test('older data: the signed-in phone owns its profile, the rest is free for the first', async () => {
  const profile = (id: string, name: string) => ({
    id,
    name,
    color: '#ff4f9a',
    image: 0,
    createdAt: 1,
    stats: { gamesPlayed: 0, gamesWon: 0, games: {} },
    achievements: {},
  });
  const p = await party({
    prepare: (tmp) =>
      fs.writeFileSync(
        path.join(tmp, 'data', 'db.json'),
        JSON.stringify({
          version: 1,
          profiles: { dora: profile('dora', 'Dora'), emil: profile('emil', 'Emil') },
          devices: {
            [sha256('doras-phone')]: { profileId: 'dora', room: null, createdAt: 1, lastSeen: 1 },
          },
          hostSessions: {},
          gameData: {},
        }),
      ),
  });
  const a = await p.device();
  const b = await p.device();
  assert.deepEqual(
    (await p.free(a)).profiles.filter((x) => !x.vip).map((x) => x.id),
    ['emil'],
  );
  assert.equal((await p.claim(a, 'dora')).json.error, 'owned');
  assert.equal((await p.claim(a, 'emil')).status, 200);
  await p.post(a, '/profile/release');
  assert.equal((await p.claim(b, 'emil')).json.error, 'owned');
  p.host.close();
});

test('OPEN_PROFILES: every phone takes every profile without a PIN', async () => {
  const p = await party({ env: { OPEN_PROFILES: '1' } });
  const fritz = await p.make('Fritz');
  const other = await p.device();
  assert.equal((await p.free(other)).hidden, false);
  assert.equal((await p.claim(other, fritz.id)).status, 200);
  await p.post(other, '/profile/pin', { pin: '1234' });
  await p.post(other, '/profile/release');
  const third = await p.device();
  assert.equal((await p.claim(third, fritz.id)).json.error, 'pin');
  p.host.close();
});
