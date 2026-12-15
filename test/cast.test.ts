// Casting the lobby's TV screen from a VIP phone to a Chromecast (CAST_APP_ID, /cast): the phone gets
// a one-time token, the receiver trades it for its own host login and shows /tv/<CODE> as the host
// screen, the phone joins as the VIP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, newHost, newDevice, req, Client, type TestServer } from './helpers.ts';

let srv: TestServer;
let off: TestServer;
before(async () => {
  [srv, off] = await Promise.all([startServer({ env: { CAST_APP_ID: 'ABC123' } }), startServer()]);
});
after(async () => {
  await srv?.stop();
  await off?.stop();
});

const cookieOf = (r: { headers: Headers }) => (r.headers.get('set-cookie') || '').split(';')[0];

test('cast: without CAST_APP_ID there is no casting (the phone goes straight into the lobby)', async () => {
  const vip = await newHost(off);
  const l = await req('POST', `${off.P}/api/host/lobby`, { cookie: vip.cookie });
  assert.equal(l.status, 200);
  assert.equal(l.json.castAppId, null);
  assert.equal(
    (
      await req('POST', `${off.P}/api/host/cast`, {
        cookie: vip.cookie,
        body: { code: l.json.code },
      })
    ).status,
    404,
  );
});

test('cast: the receiver trades a one-time token for the host screen of the lobby', async () => {
  const vip = await newHost(srv);
  const l = await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie });
  assert.equal(l.json.castAppId, 'ABC123');
  const code = l.json.code;
  assert.equal((await req('GET', `${srv.P}/cast`)).status, 200, 'the receiver page');

  // only the lobby's VIP gets a token
  assert.equal((await req('POST', `${srv.P}/api/host/cast`, { body: { code } })).status, 401);
  const other = await newHost(srv);
  assert.equal(
    (await req('POST', `${srv.P}/api/host/cast`, { cookie: other.cookie, body: { code } })).status,
    403,
  );

  const tok = await req('POST', `${srv.P}/api/host/cast`, { cookie: vip.cookie, body: { code } });
  assert.equal(tok.status, 200);
  assert.ok(tok.json.token);

  assert.equal(
    (await req('POST', `${srv.P}/api/host/cast/claim`, { body: { token: 'nope' } })).status,
    403,
  );
  const claim = await req('POST', `${srv.P}/api/host/cast/claim`, {
    body: { token: tok.json.token },
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.json.code, code);
  const tv = cookieOf(claim);
  assert.match(tv, /^pp_host=/);
  assert.equal(
    (await req('POST', `${srv.P}/api/host/cast/claim`, { body: { token: tok.json.token } })).status,
    403,
    'only once',
  );

  // the Chromecast is now the lobby's TV: /tv/<CODE> is the host screen there, not the read-only view
  assert.equal((await req('GET', `${srv.P}/tv/${code}?cast=1`)).status, 200);
  assert.equal((await req('GET', `${srv.P}/api/tv?code=${code}`, { cookie: tv })).json.host, true);
  const host = new Client(`ws://127.0.0.1:${srv.PP}/ws/host?room=${code}`, tv);
  await host.opened;
  const room = await host.wait((m) => m.t === 'room');
  assert.equal(room.code, code);
  host.close();
});

test('cast: after casting, the phone joins as its VIP without the PIN – a device without the host login needs it', async () => {
  const vip = await newHost(srv);
  const code = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json.code;
  const tok = await req('POST', `${srv.P}/api/host/cast`, { cookie: vip.cookie, body: { code } });
  const tv = cookieOf(
    await req('POST', `${srv.P}/api/host/cast/claim`, { body: { token: tok.json.token } }),
  );
  const host = new Client(`ws://127.0.0.1:${srv.PP}/ws/host?room=${code}`, tv);
  await host.opened;

  const stranger = await newDevice(srv, code);
  assert.equal(
    (await req('POST', `${srv.P}/api/profile/vip`, { cookie: stranger, body: { id: vip.id } }))
      .status,
    403,
  );

  const phone = await newDevice(srv, code);
  const r = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: `${phone}; ${vip.cookie}`,
    body: { id: vip.id },
  });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.profile.id, vip.id);
  host.close();
});

test('cast: a lobby that closed before the TV came is opened again with its code; exit closes it', async () => {
  const vip = await newHost(srv);
  const code = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json.code;
  const tok = await req('POST', `${srv.P}/api/host/cast`, { cookie: vip.cookie, body: { code } });

  // somebody else can't close it
  const other = await newHost(srv);
  await req('POST', `${srv.P}/api/host/lobby/close`, { cookie: other.cookie, body: { code } });
  await newDevice(srv, code);

  // "Exit lobby" on the phone
  assert.equal(
    (await req('POST', `${srv.P}/api/host/lobby/close`, { cookie: vip.cookie, body: { code } }))
      .status,
    200,
  );
  assert.equal((await req('POST', `${srv.P}/api/auth`, { body: { code } })).status, 403, 'closed');

  const claim = await req('POST', `${srv.P}/api/host/cast/claim`, {
    body: { token: tok.json.token },
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.json.code, code);
  await newDevice(srv, code);
});
