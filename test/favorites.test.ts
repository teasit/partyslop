// Favorite games: the lobby's VIP marks games with ♥ (on the TV or the remote) – they come
// first in the game selection, sorted by name, and are stored on the VIP's profile.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  openHost,
  newHost,
  newDevice,
  req,
  setVip,
  Client,
  type TestServer,
  type Msg,
} from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

const ids = (games: Msg[]) => games.map((g: Msg) => g.id);
const byName = (a: Msg, b: Msg) => new Intl.Collator('de').compare(a.name, b.name);

test('favorites: listed first and sorted by name, per VIP, stored on the profile', async () => {
  const owner = await newHost(srv, 'FavHost');
  const host = await openHost(srv, null, owner.cookie);
  const room = await host.wait((m) => m.t === 'room');
  const usual = ids(room.games);
  assert.ok(
    room.games.every((g: Msg) => g.favorite === false),
    'no favorites yet',
  );

  // the TV marks two games for the lobby owner: they come first, by name, the rest keep their order
  const [x, y] = [room.games[usual.length - 1], room.games[1]];
  host.send({ t: 'favorite', gameId: x.id, on: true });
  host.send({ t: 'favorite', gameId: y.id, on: true });
  const r = await host.wait(
    (m) => m.t === 'room' && m.games.filter((g: Msg) => g.favorite).length === 2,
    3000,
    'two favorites',
  );
  const favs = [x, y].sort(byName).map((g) => g.id);
  assert.deepEqual(ids(r.games).slice(0, 2), favs);
  assert.deepEqual(
    ids(r.games).slice(2),
    usual.filter((id: string) => !favs.includes(id)),
  );

  // unknown games are ignored
  host.send({ t: 'favorite', gameId: 'nope', on: true });

  // another VIP in the lobby has no remote and can't mark the owner's favorites
  const cookie = await newDevice(srv, room.code);
  const prof = (await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Vivi' } })).json
    .profile;
  assert.equal((await setVip(srv, prof.id, '2468')).status, 200);
  const other = new Client(`ws://127.0.0.1:${srv.PP}/ws`, cookie);
  await other.opened;
  const om = await other.wait(
    (m) => m.t === 'room' && m.players.some((p: Msg) => p.id === prof.id && p.vip),
    3000,
    'other vip',
  );
  assert.equal(om.vip, undefined, 'no remote for another VIP');
  const z = room.games[2];
  other.send({ t: 'vip', cmd: { t: 'favorite', gameId: z.id, on: true } });
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(
    !host.msgs.some((m) => m.t === 'room' && m.games.some((g: Msg) => g.id === z.id && g.favorite)),
    'ignored',
  );
  other.close();

  // the owner's phone (the remote) marks the same favorites the TV shows
  const ownerDev = await newDevice(srv, room.code);
  const login = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: ownerDev,
    body: { id: owner.id, pin: '1357' },
  });
  assert.equal(login.status, 200, login.text);
  const phone = new Client(`ws://127.0.0.1:${srv.PP}/ws`, ownerDev);
  await phone.opened;
  const pm = await phone.wait((m) => m.t === 'room' && m.vip, 3000, 'vip remote');
  assert.deepEqual(ids(pm.vip.games).slice(0, 2), favs, "the remote shows the owner's favorites");
  phone.send({ t: 'vip', cmd: { t: 'favorite', gameId: z.id, on: true } });
  await host.wait(
    (m) => m.t === 'room' && m.games.some((g: Msg) => g.id === z.id && g.favorite),
    3000,
    'marked from the remote',
  );
  phone.send({ t: 'vip', cmd: { t: 'favorite', gameId: z.id, on: false } });
  const tv = await host.wait(
    (m) => m.t === 'room' && !m.games.some((g: Msg) => g.id === z.id && g.favorite),
    3000,
    'unmarked from the remote',
  );
  assert.deepEqual(ids(tv.games).slice(0, 2), favs);

  // stored on the profile: a new lobby of the same VIP shows them too
  phone.close();
  host.send({ t: 'closeLobby' });
  const host2 = await openHost(srv, null, owner.cookie);
  const r2 = await host2.wait((m) => m.t === 'room', 3000, 'new lobby');
  assert.deepEqual(ids(r2.games).slice(0, 2), favs);

  // unmarking: back to the usual order
  host2.send({ t: 'favorite', gameId: x.id, on: false });
  host2.send({ t: 'favorite', gameId: y.id, on: false });
  const back = await host2.wait(
    (m) => m.t === 'room' && !m.games.some((g: Msg) => g.favorite),
    3000,
    'unmarked',
  );
  assert.deepEqual(ids(back.games), usual);
  host2.send({ t: 'closeLobby' });
});

test('favorites: players without VIP status cannot mark games', async () => {
  const host = await openHost(srv);
  const room = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(srv, room.code);
  await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Nono' } });
  const phone = new Client(`ws://127.0.0.1:${srv.PP}/ws`, cookie);
  await phone.opened;
  await host.wait(
    (m) => m.t === 'room' && m.players.some((p: Msg) => p.name === 'Nono' && p.online),
    3000,
    'online',
  );
  phone.send({ t: 'vip', cmd: { t: 'favorite', gameId: room.games[3].id, on: true } });
  await new Promise((r) => setTimeout(r, 300));
  host.send({ t: 'select', gameId: room.games[0].id });
  const r = await host.wait((m) => m.t === 'room', 3000, 'room');
  assert.ok(!r.games.some((g: Msg) => g.favorite));
  host.send({ t: 'closeLobby' });
});
