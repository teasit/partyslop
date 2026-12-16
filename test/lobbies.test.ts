// Several lobbies in parallel, lobby addresses, closing lobbies, idle detection, hosting as VIP,
// the admin page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  startServer,
  Client,
  req,
  newDevice,
  schemaOf,
  openHost,
  newHost,
  hostCookie,
  adminReq,
  setVip,
  sleep,
  type Msg,
} from './helpers.ts';

let srv;
let idleSrv;
before(async () => {
  srv = await startServer({
    // a small song list (Song Quiz): the clips are never played here
    prepare(tmp) {
      const songs = Array.from(
        { length: 8 },
        (_, i) => `Band ${i} | Lied ${i} | ${1980 + i} | ${i}.mp3`,
      );
      for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(tmp, 'music', `${i}.mp3`), 'x');
      fs.writeFileSync(path.join(tmp, 'songs', 'mini.txt'), `@titel: Mini\n${songs.join('\n')}\n`);
    },
  });
  // a second server with short idle timeouts
  idleSrv = await startServer({ env: { IDLE_TIMEOUT: '2', AWAY_TIMEOUT: '3' } });
});
after(async () => {
  await srv?.stop();
  await idleSrv?.stop();
});

const hostWs = (s, code = null) => openHost(s, code);
const phoneWs = (s, cookie, code = null) =>
  new Client(`ws://127.0.0.1:${s.PP}/ws${code ? `?room=${code}` : ''}`, cookie);

async function player(s, code, name) {
  const cookie = await newDevice(s, code);
  const prof = (await req('POST', `${s.P}/api/profiles`, { cookie, body: { name } })).json.profile;
  return { cookie, prof };
}

test('every TV gets its own lobby, its code is the address', async () => {
  const h1 = await hostWs(srv);
  const h2 = await hostWs(srv);
  await Promise.all([h1.opened, h2.opened]);
  const r1 = await h1.wait((m) => m.t === 'room');
  const r2 = await h2.wait((m) => m.t === 'room');
  assert.notEqual(r1.code, r2.code);
  // the lobby is played at /<code>, its shared screen is /tv/<code> (the old /join/ and /host/ are gone)
  assert.match((await req('GET', `${srv.P}/tv/${r1.code}`)).text, /js\/host\/main\.js/);
  assert.match((await req('GET', `${srv.P}/${r1.code}`)).text, /js\/player\/main\.js/);
  assert.match(
    (await req('GET', `${srv.P}/${r1.code.toLowerCase()}`)).text,
    /js\/player\/main\.js/,
  );
  assert.equal((await req('GET', `${srv.P}/join/${r1.code}`)).status, 404);
  assert.equal((await req('GET', `${srv.P}/host/${r1.code}`)).status, 404);
  // /tv/<code> is the host screen only on a device with the host login of the lobby's VIP
  const role = async (code: string, cookie?: string) =>
    (await req('GET', `${srv.P}/api/tv?code=${code}`, { cookie })).json.host;
  const { cookie: vipCookie } = await hostCookie(srv);
  assert.equal(await role(r1.code, vipCookie), true, "the lobby's VIP");
  assert.equal(await role(r1.code), false, 'no host login: read-only');
  const otherVip = await newHost(srv, 'OtherTV');
  assert.equal(await role(r1.code, otherVip.cookie), false, "another VIP's lobby: read-only");
  assert.equal(await role('QQQQQ', otherVip.cookie), true, 'a code that is not open: it opens');

  // a player in lobby 1 only shows up there
  const a = await player(srv, r1.code, 'Lobby1Anna');
  const pa = phoneWs(srv, a.cookie);
  await pa.opened;
  await h1.wait(
    (m) => m.t === 'room' && m.players.some((p) => p.id === a.prof.id && p.online),
    3000,
    'anna in lobby 1',
  );
  const me = (await req('GET', `${srv.P}/api/me`, { cookie: a.cookie })).json;
  assert.equal(me.room, r1.code);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!h2.msgs.some((m) => m.t === 'room' && m.players.length), 'lobby 2 stays empty');

  // the TV reloads /<code>: same lobby, same players
  h1.close();
  const h1b = await hostWs(srv, r1.code);
  await h1b.opened;
  const again = await h1b.wait((m) => m.t === 'room');
  assert.equal(again.code, r1.code);
  assert.ok(again.players.some((p) => p.id === a.prof.id));

  // a phone can only be in one lobby: joining lobby 2 throws it out of lobby 1
  assert.equal(
    (await req('POST', `${srv.P}/api/auth`, { cookie: a.cookie, body: { code: r2.code } })).status,
    200,
  );
  assert.equal(await pa.closed, 4002);
  const pb = phoneWs(srv, a.cookie);
  await pb.opened;
  await h2.wait(
    (m) => m.t === 'room' && m.players.some((p) => p.id === a.prof.id && p.online),
    3000,
    'anna in lobby 2',
  );
  // a device can't connect to a lobby it didn't enter the code for
  assert.equal(await phoneWs(srv, a.cookie, r1.code).closed, 4002);
  pb.close();
  h1b.close();
  h2.close();
});

test('a new code keeps the phones, closing the lobby sends everybody home', async () => {
  const host = await hostWs(srv);
  await host.opened;
  const room = await host.wait((m) => m.t === 'room');
  const b = await player(srv, room.code, 'Schliesser');
  const ws = phoneWs(srv, b.cookie);
  await ws.opened;
  await host.wait((m) => m.t === 'room' && m.players.some((p) => p.online), 3000, 'online');
  host.send({ t: 'newCode' });
  const r2 = await host.wait((m) => m.t === 'room' && m.code !== room.code, 3000, 'new code');
  assert.equal(
    (await req('GET', `${srv.P}/api/me`, { cookie: b.cookie })).json.room,
    r2.code,
    'the phone moved along',
  );
  assert.equal(
    (await req('POST', `${srv.P}/api/auth`, { body: { code: room.code } })).status,
    403,
    'the old code is gone',
  );

  host.send({ t: 'closeLobby' });
  assert.equal(await ws.closed, 4004);
  assert.equal(await host.closed, 4004);
  assert.equal(
    (await req('GET', `${srv.P}/api/me`, { cookie: b.cookie })).json.authed,
    false,
    'back to the code entry',
  );
  assert.equal((await req('POST', `${srv.P}/api/auth`, { body: { code: r2.code } })).status, 403);
  // opening the old address again gives a fresh, empty lobby
  const h2 = await hostWs(srv, r2.code);
  await h2.opened;
  const fresh = await h2.wait((m) => m.t === 'room');
  assert.equal(fresh.code, r2.code);
  assert.equal(fresh.players.length, 0);
  h2.close();
});

test(
  'idle detection: unresponsive and background phones leave the lobby, active ones stay',
  { timeout: 30_000 },
  async () => {
    const host = await hostWs(idleSrv);
    await host.opened;
    const room = await host.wait((m) => m.t === 'room');
    const mk = async (name) => {
      const p = await player(idleSrv, room.code, name);
      const ws = phoneWs(idleSrv, p.cookie);
      await ws.opened;
      return { ...p, ws };
    };
    const active = await mk('Wachsam');
    const silent = await mk('Schlafmütze');
    const hidden = await mk('Hintergrund');
    const beat = setInterval(() => {
      active.ws.send({ t: 'hb', v: true });
      hidden.ws.send({ t: 'hb', v: false });
    }, 500);
    const t0 = Date.now();
    const [silentCode, hiddenCode] = await Promise.all([silent.ws.closed, hidden.ws.closed]);
    assert.equal(silentCode, 4003, 'no heartbeat → out');
    assert.equal(hiddenCode, 4003, 'in the background too long → out');
    assert.ok(Date.now() - t0 < 8000);
    const r = await host.wait(
      (m) => m.t === 'room' && m.players.filter((p) => p.online).length === 1,
      3000,
      'only the active one',
    );
    assert.equal(r.players.find((p) => p.online).id, active.prof.id);
    // coming back works
    const back = phoneWs(idleSrv, silent.cookie);
    await back.opened;
    await host.wait(
      (m) => m.t === 'room' && m.players.filter((p) => p.online).length === 2,
      3000,
      'back again',
    );

    // in a running game nobody is thrown out (phones may sleep while waiting)
    const sets = (await schemaOf(host, 'quiz'))
      .find((f) => f.key === 'sets')
      .options.map((o) => o.value);
    host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 3, answerTime: 60, sets } });
    await host.game('intro');
    const kicked = await Promise.race([
      back.closed,
      new Promise((r) => setTimeout(() => r(null), 4500)),
    ]);
    assert.equal(kicked, null, 'a silent player in a running game stays');
    clearInterval(beat);
    host.send({ t: 'abort' });
    back.close();
    active.ws.close();
    host.close();
  },
);

test(
  'hosting needs a VIP login, a lobby belongs to the VIP that opened it',
  { timeout: 30_000 },
  async () => {
    // no host login: the host screen is refused, the start page still lists the VIPs
    assert.equal(await new Client(`ws://127.0.0.1:${srv.PP}/ws/host`).closed, 4401);
    assert.equal((await req('POST', `${srv.P}/api/host/lobby`)).status, 401);
    assert.equal((await req('GET', `${srv.P}/api/host/qr.svg?url=x`)).status, 401);
    assert.equal(
      (await req('GET', `${srv.P}/media/songs/x.mp3`)).status,
      401,
      'songs only for host screens',
    );

    const anna = await newHost(srv, 'HostAnna', '2580');
    const vips = (await req('GET', `${srv.P}/api/host/vips`, { cookie: anna.cookie })).json;
    assert.ok(vips.vips.some((p) => p.id === anna.id && p.vip));
    assert.equal(vips.current, anna.id, 'the session is still valid');
    assert.equal((await req('GET', `${srv.P}/api/host/vips`)).json.current, null);
    // a valid session logs in again without the PIN
    assert.equal(
      (await req('POST', `${srv.P}/api/host/login`, { cookie: anna.cookie, body: { id: anna.id } }))
        .status,
      200,
    );
    // wrong PIN, not a VIP
    assert.equal(
      (await req('POST', `${srv.P}/api/host/login`, { body: { id: anna.id, pin: '0000' } })).status,
      403,
    );
    assert.equal(
      (await req('POST', `${srv.P}/api/host/login`, { body: { id: 'nobody', pin: '2580' } }))
        .status,
      404,
    );

    const opened = await req('POST', `${srv.P}/api/host/lobby`, { cookie: anna.cookie });
    assert.equal(opened.status, 200);
    const code = opened.json.code;
    const tv = await openHost(srv, code, anna.cookie);
    assert.equal((await tv.wait((m) => m.t === 'room')).code, code);
    assert.equal(
      (await req('GET', `${srv.P}/api/host/qr.svg?url=x`, { cookie: anna.cookie })).status,
      200,
    );
    // the same VIP on a second device (its own login) may show the lobby too
    const second = await req('POST', `${srv.P}/api/host/login`, {
      body: { id: anna.id, pin: '2580' },
    });
    const tv2 = await openHost(srv, code, (second.headers.get('set-cookie') || '').split(';')[0]);
    assert.equal((await tv2.wait((m) => m.t === 'room')).code, code);
    tv2.close();
    // another VIP can't take it over
    const ben = await newHost(srv, 'HostBen', '1470');
    const foreign = new Client(`ws://127.0.0.1:${srv.PP}/ws/host?room=${code}`, ben.cookie);
    assert.equal(await foreign.closed, 4403);

    // hosting doesn't take the VIP's player login: Anna plays in her own lobby from her phone
    const phone = await newDevice(srv, code);
    assert.equal(
      (
        await req('POST', `${srv.P}/api/profile/vip`, {
          cookie: phone,
          body: { id: anna.id, pin: '2580' },
        })
      ).status,
      200,
    );
    const pws = new Client(`ws://127.0.0.1:${srv.PP}/ws`, phone);
    await pws.opened;
    await tv.wait(
      (m) => m.t === 'room' && m.players.some((p) => p.id === anna.id && p.online),
      3000,
      'anna plays',
    );
    // a phone logged in as a VIP may host without the PIN (gets its own host login)
    const fromPhone = await req('POST', `${srv.P}/api/host/login`, {
      cookie: phone,
      body: { id: anna.id },
    });
    assert.equal(fromPhone.status, 200);
    assert.match(fromPhone.headers.get('set-cookie') || '', /^pp_host=/);

    // the admin page sees the lobby with its host and player
    const ov = (await adminReq(srv, 'GET', '/api/admin/overview')).json;
    assert.ok(ov.version);
    const lob = ov.lobbies.find((l) => l.code === code);
    assert.equal(lob.owner.id, anna.id);
    assert.equal(lob.hosts, 1);
    assert.ok(lob.players.some((p) => p.id === anna.id && p.online));
    const prof = ov.profiles.find((p) => p.id === anna.id);
    assert.equal(prof.lobby, code);
    assert.deepEqual(prof.hosting, [code]);

    // losing the VIP status closes the host screen and ends the host login
    assert.equal((await setVip(srv, anna.id, null)).status, 200);
    assert.equal(await tv.closed, 4401);
    assert.equal(
      (await req('GET', `${srv.P}/api/host/vips`, { cookie: anna.cookie })).json.current,
      null,
    );
    assert.equal(
      (await req('POST', `${srv.P}/api/host/lobby`, { cookie: anna.cookie })).status,
      401,
    );

    // the admin ends the lobby: phones go back to the code entry
    assert.equal((await adminReq(srv, 'POST', `/api/admin/lobbies/${code}/close`)).status, 200);
    assert.equal(await pws.closed, 4004);
    assert.equal((await adminReq(srv, 'POST', `/api/admin/lobbies/${code}/close`)).status, 404);
    assert.ok(
      !(await adminReq(srv, 'GET', '/api/admin/overview')).json.lobbies.some(
        (l) => l.code === code,
      ),
    );

    // deleting a VIP closes its host screens too
    const benLobby = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: ben.cookie })).json
      .code;
    const benTv = await openHost(srv, benLobby, ben.cookie);
    await benTv.wait((m) => m.t === 'room');
    assert.equal((await adminReq(srv, 'DELETE', `/api/admin/profiles/${ben.id}`)).status, 200);
    assert.equal(await benTv.closed, 4401);
    assert.ok(
      !(await adminReq(srv, 'GET', '/api/admin/overview')).json.profiles.some(
        (p) => p.id === ben.id,
      ),
    );
    assert.equal((await adminReq(srv, 'DELETE', `/api/admin/profiles/${ben.id}`)).status, 404);
  },
);

test('admin page: LAN only, new VIPs, protected against cross-site requests', async () => {
  assert.match((await req('GET', `${srv.H}/`)).text, /js\/admin\/main\.js/);
  // the admin page is not on the public port, the host screen not on the admin port
  assert.equal((await req('GET', `${srv.P}/admin.html`)).status, 404);
  assert.notEqual((await req('GET', `${srv.P}/api/admin/overview`)).status, 200);
  assert.equal((await req('GET', `${srv.H}/tv/ABCDE`)).status, 404);
  const adminWs = new Client(`ws://127.0.0.1:${srv.HP}/ws/host`);
  adminWs.opened.catch(() => {});
  assert.equal(await adminWs.closed, 1006, 'no websockets on the admin port');

  // new VIP: name and PIN are checked
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/profiles', { name: '', pin: '1234' })).status,
    400,
  );
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/profiles', { name: 'AdminVip', pin: '12' })).status,
    400,
  );
  const made = await adminReq(srv, 'POST', '/api/admin/profiles', {
    name: 'AdminVip',
    pin: '1234',
  });
  assert.equal(made.status, 200);
  assert.equal(made.json.profile.vip, true);
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/profiles', { name: 'adminvip', pin: '1234' })).status,
    409,
  );

  // changes need JSON from the same origin (no cross-site forms)
  const form = await fetch(`${srv.H}/api/admin/profiles/${made.json.profile.id}`, {
    method: 'DELETE',
  });
  assert.equal(form.status, 403);
  const cross = await fetch(`${srv.H}/api/admin/vip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    body: JSON.stringify({ id: made.json.profile.id, pin: null }),
  });
  assert.equal(cross.status, 403);
  assert.ok(
    (await adminReq(srv, 'GET', '/api/admin/overview')).json.profiles.find(
      (p) => p.id === made.json.profile.id,
    ).vip,
  );
});

test('admin port only answers allowed addresses', async () => {
  const locked = await startServer({ env: { HOST_ALLOW: '10.9.9.9' } });
  try {
    assert.equal((await req('GET', `${locked.H}/api/admin/overview`)).status, 403);
    assert.equal((await req('GET', `${locked.H}/`)).status, 403);
  } finally {
    await locked.stop();
  }
});

test(
  'a lobby without host heartbeats is closed (HOST_TIMEOUT), one with them stays',
  { timeout: 30_000 },
  async () => {
    const s = await startServer({ env: { HOST_TIMEOUT: '1' } });
    try {
      // a TV that beats keeps its lobby
      const live = await hostWs(s);
      const { code: liveCode } = await live.wait((m) => m.t === 'room');
      const beat = setInterval(() => live.send({ t: 'hb' }), 300);
      // a TV that connects and then goes silent (frozen tab, laptop asleep) – a phone alone doesn't keep it open
      const silent = await hostWs(s);
      const { code: deadCode } = await silent.wait((m) => m.t === 'room');
      const { cookie } = await player(s, deadCode, 'Waiting');
      const phone = phoneWs(s, cookie, deadCode);
      await phone.wait((m) => m.t === 'room');
      // … and neither does a read-only TV view (/tv/<CODE>), even if it sends heartbeats
      const viewer = new Client(`ws://127.0.0.1:${s.PP}/ws/tv?room=${deadCode}`, cookie);
      await viewer.wait((m) => m.t === 'room');
      const viewerBeat = setInterval(() => viewer.send({ t: 'hb' }), 300);
      try {
        // the sweep runs every 2 s: within ~3 s the silent lobby is gone, everybody is sent home
        assert.equal(await silent.closed, 4004);
        assert.equal(await phone.closed, 4004);
        assert.equal(await viewer.closed, 4004);
        assert.equal(
          (await req('POST', `${s.P}/api/auth`, { body: { code: deadCode } })).status,
          403,
        );
        // the beating one is still open after the same time
        await new Promise((r) => setTimeout(r, 2500));
        assert.equal(live.ws.readyState, 1);
        const { lobbies } = (await adminReq(s, 'GET', '/api/admin/overview')).json;
        assert.deepEqual(
          lobbies.map((l) => l.code),
          [liveCode],
        );
      } finally {
        clearInterval(beat);
        clearInterval(viewerBeat);
      }
      // a host that was still there opens its lobby again with the same code (like after a restart)
      const back = await hostWs(s, deadCode);
      assert.equal((await back.wait((m) => m.t === 'room')).code, deadCode);
      back.close();
      live.close();
    } finally {
      await s.stop();
    }
  },
);

test(
  "the lobby's VIP keeps it open from a phone; when they leave, a random VIP takes over",
  { timeout: 40_000 },
  async () => {
    const s = await startServer({ env: { HOST_TIMEOUT: '1', AWAY_TIMEOUT: '1' } });
    const beats: NodeJS.Timeout[] = [];
    try {
      // a VIP opens a lobby without a TV and plays on a phone
      const owner = await newHost(s, 'Olga');
      const opened = await req('POST', `${s.P}/api/host/lobby`, { cookie: owner.cookie });
      assert.equal(opened.status, 200, opened.text);
      const { code } = opened.json;
      const olgaDev = await newDevice(s, code);
      const login = await req('POST', `${s.P}/api/profile/vip`, {
        cookie: olgaDev,
        body: { id: owner.id, pin: '1357' },
      });
      assert.equal(login.status, 200, login.text);
      const olga = phoneWs(s, olgaDev, code);
      await olga.wait((m) => m.t === 'room' && m.vip, 3000, 'remote on the VIP phone');
      // the app goes into the background: without a TV it isn't taken out for being away
      olga.send({ t: 'hb', v: false });

      // two more VIPs and a normal player join (they keep beating)
      const join = async (name: string, vip: boolean) => {
        const p = await player(s, code, name);
        if (vip) assert.equal((await setVip(s, p.prof.id, '2468')).status, 200);
        const ws = phoneWs(s, p.cookie, code);
        await ws.wait((m) => m.t === 'room', 3000, `${name} in`);
        beats.push(setInterval(() => ws.send({ t: 'hb' }), 300));
        return { ...p, ws };
      };
      const vera = await join('Vera', true);
      const wim = await join('Wim', true);
      const paul = await join('Paul', false);
      // the VIPs also watch on /tv/ (their phones carry their VIP login): read-only for now
      const tvOf = (p: { cookie: string }) =>
        new Client(`ws://127.0.0.1:${s.PP}/ws/tv?room=${code}`, p.cookie);
      const veraTv = tvOf(vera);
      const wimTv = tvOf(wim);
      for (const tv of [veraTv, wimTv]) await tv.wait((m) => m.t === 'room', 3000, 'tv view');
      const role = async (cookie: string) =>
        (await req('GET', `${s.P}/api/tv?code=${code}`, { cookie })).json.host;
      assert.equal(await role(vera.cookie), false, 'not the lobby of vera');
      await new Promise((r) => setTimeout(r, 3500));
      assert.equal(olga.ws.readyState, 1, "the VIP's phone is still connected");
      assert.equal(paul.ws.ws.readyState, 1, 'the lobby is still open');
      for (const p of [vera, wim, paul])
        assert.ok(!p.ws.msgs.some((m) => m.t === 'room' && m.vip), `${p.prof.name}: no remote`);

      // the VIP leaves: one of the other VIPs (never the normal player) gets the remote
      olga.close();
      const heir = await Promise.race(
        [vera, wim].map((p) =>
          p.ws
            .wait((m) => m.t === 'room' && m.vip, 6000, 'handed over')
            .then(
              () => p,
              () => null,
            ),
        ),
      );
      assert.ok(heir, 'a VIP took over');
      const other = heir === vera ? wim : vera;
      await new Promise((r) => setTimeout(r, 300));
      assert.ok(!other.ws.msgs.some((m) => m.t === 'room' && m.vip), 'only one VIP takes over');
      assert.ok(!paul.ws.msgs.some((m) => m.t === 'room' && m.vip), 'never a normal player');
      // the new VIP's /tv/ view may become the host screen now (the page reloads), the other's not
      const [heirTv, otherTv] = heir === vera ? [veraTv, wimTv] : [wimTv, veraTv];
      await heirTv.wait((m) => m.t === 'room' && m.hostable, 3000, 'hostable');
      assert.ok(!otherTv.msgs.some((m) => m.t === 'room' && m.hostable), 'only the new VIP');
      assert.equal(await role(heir.cookie), true, 'the new VIP hosts on /tv/');
      heirTv.close();
      otherTv.close();
      assert.equal(paul.ws.ws.readyState, 1, 'the lobby stays open');

      // the old VIP may not show the host screen any more, the new one may
      const oldTv = await openHost(s, code, owner.cookie);
      assert.equal(await oldTv.closed, 4403);
      const heirLogin = await req('POST', `${s.P}/api/host/login`, {
        body: { id: heir.prof.id, pin: '2468' },
      });
      assert.equal(heirLogin.status, 200, heirLogin.text);
      const heirCookie = (heirLogin.headers.get('set-cookie') || '').split(';')[0];
      const tv = await openHost(s, code, heirCookie);
      assert.equal((await tv.wait((m) => m.t === 'room', 3000, 'host screen')).code, code);
      tv.close();

      // the last VIPs leave: nobody can take over, the lobby closes
      for (const b of beats.splice(0)) clearInterval(b);
      beats.push(setInterval(() => paul.ws.send({ t: 'hb' }), 300));
      heir.ws.close();
      other.ws.close();
      assert.equal(await paul.ws.closed, 4004);
    } finally {
      for (const b of beats) clearInterval(b);
      await s.stop();
    }
  },
);

test('hosting from a phone: one PIN, then the phone plays in its lobby as the VIP', async () => {
  // HOST on the phone: the PIN gives the host login, the lobby opens without a TV
  const vip = await newHost(srv, 'PhoneHost');
  const opened = await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie });
  assert.equal(opened.status, 200, opened.text);
  const { code } = opened.json;
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  assert.equal(auth.status, 200, auth.text);
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  assert.match(dev, /^pp_token=/);
  const vipLogin = (cookie: string) =>
    req('POST', `${srv.P}/api/profile/vip`, { cookie, body: { id: vip.id } });
  // without the VIP's host login (none, or another VIP's) the PIN is still needed
  const other = await newDevice(srv, code);
  assert.equal((await vipLogin(other)).status, 403, 'no host login');
  const someone = await newHost(srv, 'OtherPhoneHost');
  assert.equal((await vipLogin(`${someone.cookie}; ${other}`)).status, 403, "another VIP's login");
  // the same phone: its host login is the proof, no second PIN
  const ok = await vipLogin(`${vip.cookie}; ${dev}`);
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.profile.id, vip.id);
  const phone = phoneWs(srv, dev, code);
  const r = await phone.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  assert.equal(r.vip.code, code);
  // the remote can invite without a TV: the address the phone uses (as the TV's QR code would)
  assert.match(r.vip.joinUrl, new RegExp(`:${srv.PP}$`));
  phone.close();
});

test("the lobby's VIP adds and removes bots and removes players from the phone remote", async () => {
  // a lobby hosted on a phone (no TV), and a guest
  const vip = await newHost(srv, 'RemoteBots');
  const { code } = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json;
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  const login = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: `${vip.cookie}; ${dev}`,
    body: { id: vip.id },
  });
  assert.equal(login.status, 200, login.text);
  const owner = phoneWs(srv, dev, code);
  await owner.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  const guestDev = await newDevice(srv, code);
  const prof = await req('POST', `${srv.P}/api/profiles`, {
    cookie: guestDev,
    body: { name: 'Kickbar' },
  });
  assert.equal(prof.status, 200, prof.text);
  const guest = phoneWs(srv, guestDev, code);
  await owner.wait((m) => m.t === 'room' && m.players.some((p) => p.id === prof.json.profile.id));
  const remote = (c: typeof owner, cmd: object) => c.send({ t: 'vip', cmd });
  const bots = (m: { players: { id: string; bot?: boolean }[] }) => m.players.filter((p) => p.bot);
  // a guest's phone can't: no bot
  remote(guest, { t: 'addBot' });
  // the owner's remote: a bot comes and goes
  remote(owner, { t: 'addBot' });
  const withBot = await owner.wait((m) => m.t === 'room' && bots(m).length > 0, 3000, 'bot');
  assert.equal(bots(withBot).length, 1, "only the owner's bot");
  remote(owner, { t: 'removeBot', id: bots(withBot)[0].id });
  await owner.wait((m) => m.t === 'room' && bots(m).length === 0, 3000, 'bot gone');
  // a guest can't kick the owner, the owner can't kick their own phone
  remote(guest, { t: 'kick', id: vip.id });
  remote(owner, { t: 'kick', id: vip.id });
  // … but signs the guest out
  remote(owner, { t: 'kick', id: prof.json.profile.id });
  assert.equal(await guest.closed, 4002, 'the guest is signed out');
  const after = await owner.wait(
    (m) => m.t === 'room' && !m.players.some((p) => p.id === prof.json.profile.id && p.online),
    3000,
    'guest gone',
  );
  assert.ok(
    after.players.some((p) => p.id === vip.id && p.online),
    'the owner stays',
  );
  owner.close();
});

test("without a TV the owner's phone is the speaker: its TV view passes the sound on", async () => {
  // a lobby hosted on a phone (no TV), and a guest with 🔊 on
  const vip = await newHost(srv, 'Speaker');
  const { code } = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json;
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  const login = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: `${vip.cookie}; ${dev}`,
    body: { id: vip.id },
  });
  assert.equal(login.status, 200, login.text);
  const owner = phoneWs(srv, dev, code);
  const r = await owner.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  assert.equal(r.vip.speaker, true, 'no TV: the owner is the speaker');
  const guestDev = await newDevice(srv, code);
  const prof = await req('POST', `${srv.P}/api/profiles`, {
    cookie: guestDev,
    body: { name: 'Hörer' },
  });
  assert.equal(prof.status, 200, prof.text);
  const guest = phoneWs(srv, guestDev, code);
  await guest.wait((m) => m.t === 'room');
  guest.send({ t: 'sound', on: true });
  await guest.wait((m) => m.t === 'music', 3000, 'nothing plays yet');
  // the owner's TV view (hidden on the phone) passes its sound on; a guest's TV view can't
  const tvView = (cookie: string) =>
    new Client(`ws://127.0.0.1:${srv.PP}/ws/tv?room=${code}`, cookie);
  const other = tvView(guestDev);
  await other.wait((m) => m.t === 'room');
  other.send({ t: 'sfx', name: 'buzzer', args: [] });
  const speaker = tvView(`${vip.cookie}; ${dev}`);
  await speaker.wait((m) => m.t === 'room');
  speaker.send({ t: 'audio', music: { vol: 0, muted: true, track: null, play: 'lobby' } });
  assert.equal((await guest.wait((m) => m.t === 'music', 3000, 'music')).track, 'lobby');
  speaker.send({ t: 'sfx', name: 'ding', args: [] });
  const sfx = await guest.wait((m) => m.t === 'sfx', 3000, 'sfx');
  assert.equal(sfx.name, 'ding', "only the owner's TV view, not the guest's");
  // … and its music is no TV music for the remote to control
  await sleep(200);
  assert.ok(!owner.msgs.some((m: Msg) => m.t === 'room' && m.vip?.music));
  // a TV comes: it plays the sound, the owner's phone is no speaker anymore
  const tv = await openHost(srv, code, vip.cookie);
  await owner.wait((m) => m.t === 'room' && m.vip && !m.vip.speaker, 3000, 'TV here');
  guest.msgs = [];
  speaker.send({ t: 'sfx', name: 'pop', args: [] });
  tv.send({ t: 'sfx', name: 'tick', args: [] });
  assert.equal((await guest.wait((m) => m.t === 'sfx', 3000, 'tv sfx')).name, 'tick');
  // the TV goes: the speaker again
  tv.close();
  await owner.wait((m) => m.t === 'room' && m.vip?.speaker, 3000, 'TV gone');
  for (const c of [speaker, other, guest, owner]) c.close();
});

test('Song Quiz without a TV: the speaker says that the clip plays, the countdown starts', async () => {
  const vip = await newHost(srv, 'Plattenboss');
  const { code } = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json;
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  const cookie = `${vip.cookie}; ${dev}`;
  await req('POST', `${srv.P}/api/profile/vip`, { cookie, body: { id: vip.id } });
  const owner = phoneWs(srv, dev, code);
  await owner.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  const speaker = new Client(`ws://127.0.0.1:${srv.PP}/ws/tv?room=${code}&panel`, cookie);
  await speaker.wait((m) => m.t === 'room');
  for (let i = 0; i < 3; i++) speaker.send({ t: 'addBot' });
  await owner.wait((m) => m.t === 'room' && m.players.length >= 4, 3000, 'bots');
  const schema = await schemaOf(speaker, 'songs');
  const sets = (schema.find((f) => f.key === 'sets') as Msg).options
    .filter((o: Msg) => o.custom)
    .map((o: Msg) => o.value);
  speaker.send({ t: 'start', gameId: 'songs', settings: { sets, clipTime: 10 } });
  await speaker.wait((m) => m.view?.data?.screen === 'intro', 5000, 'intro');
  speaker.send({ t: 'next' });
  const cue = await speaker.wait((m) => m.view?.data?.screen === 'listen', 8000, 'listen');
  assert.equal(cue.view.data.endsAt, null, 'the countdown waits for the clip');
  speaker.send({ t: 'game', a: 'playing', round: 1 });
  // well before the fallback of 10 s
  await speaker.wait((m) => !!m.view?.data?.endsAt, 3000, 'the countdown');
  speaker.send({ t: 'lobby' });
  for (const c of [speaker, owner]) c.close();
});

test('settings: changed on the TV or on the remote, every screen has them', async () => {
  const vip = await newHost(srv, 'Regler');
  const tv = await openHost(srv, null, vip.cookie);
  const { code } = await tv.wait((m) => m.t === 'room');
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  const login = { cookie: `${vip.cookie}; ${dev}`, body: { id: vip.id } };
  await req('POST', `${srv.P}/api/profile/vip`, login);
  const owner = phoneWs(srv, dev, code);
  await owner.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  const schema = await schemaOf(tv, 'quiz');
  const rounds = schema.find((f) => f.key === 'rounds') as Msg;
  const other = rounds.default + (rounds.step || 1);
  // the TV changes them: the remote shows it, checked like everything else
  tv.send({ t: 'setValues', gameId: 'quiz', values: { rounds: other, answerTime: 1e9 } });
  const shown = await owner.wait((m) => m.t === 'settings' && m.gameId === 'quiz');
  assert.equal(shown.values.rounds, other);
  assert.ok(shown.values.answerTime < 1e9, 'bounded');
  // and back
  const vals = { ...shown.values, rounds: rounds.default };
  owner.send({ t: 'vip', cmd: { t: 'setValues', gameId: 'quiz', values: vals } });
  const back = await tv.wait((m) => m.t === 'settings' && m.values?.rounds === rounds.default);
  assert.deepEqual(back.values, vals);
  // nobody else can
  const guestDev = await newDevice(srv, code);
  await req('POST', `${srv.P}/api/profiles`, { cookie: guestDev, body: { name: 'Fremd' } });
  const guest = phoneWs(srv, guestDev, code);
  await guest.wait((m) => m.t === 'room');
  guest.send({ t: 'vip', cmd: { t: 'setValues', gameId: 'quiz', values: { rounds: other } } });
  await sleep(200);
  tv.msgs = [];
  tv.send({ t: 'settings', gameId: 'quiz' });
  assert.equal((await tv.wait((m) => m.t === 'settings')).values.rounds, rounds.default);
  for (const c of [guest, owner, tv]) c.close();
});

test("the owner's lobby control on a PC: TV lobby commands, no TV", async () => {
  // "Hosten & Spielen" on a PC: the owner plays, its TV pane is the TV lobby with the buttons
  const vip = await newHost(srv, 'PanelBoss');
  const { code } = (await req('POST', `${srv.P}/api/host/lobby`, { cookie: vip.cookie })).json;
  const auth = await req('POST', `${srv.P}/api/auth`, { cookie: vip.cookie, body: { code } });
  const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
  const login = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: `${vip.cookie}; ${dev}`,
    body: { id: vip.id },
  });
  assert.equal(login.status, 200, login.text);
  const owner = phoneWs(srv, dev, code);
  await owner.wait((m) => m.t === 'room' && m.vip, 3000, 'the remote');
  const guestDev = await newDevice(srv, code);
  await req('POST', `${srv.P}/api/profiles`, { cookie: guestDev, body: { name: 'Gast' } });
  const guest = phoneWs(srv, guestDev, code);
  const r0 = await guest.wait((m) => m.t === 'room');
  assert.equal(r0.tv, undefined, 'no TV: a PC plays the sound itself');
  const panelOf = (cookie: string) =>
    new Client(`ws://127.0.0.1:${srv.PP}/ws/tv?room=${code}&panel`, cookie);
  const panel = panelOf(`${vip.cookie}; ${dev}`);
  const sneaky = panelOf(guestDev);
  await panel.wait((m) => m.t === 'room');
  await sneaky.wait((m) => m.t === 'room');
  // the owner's panel picks a game and adds a bot like the TV; a guest's panel can't
  sneaky.send({ t: 'select', gameId: 'muehle' });
  await sleep(200);
  panel.send({ t: 'select', gameId: 'durak' });
  const sel = await guest.wait((m) => m.t === 'room' && m.selectedGame !== r0.selectedGame);
  assert.equal(sel.selectedGame, 'durak');
  panel.send({ t: 'addBot' });
  await guest.wait((m) => m.t === 'room' && m.players.some((p: Msg) => p.bot), 3000, 'a bot');
  // … but the owner can't sign out the device it plays on
  panel.send({ t: 'kick', id: vip.id });
  await sleep(200);
  assert.equal(owner.ws.readyState, 1, 'the owner is still here');
  // it is no TV: the owner stays the speaker, and nothing says a TV is here
  assert.ok(!guest.msgs.some((m: Msg) => m.t === 'room' && m.tv));
  assert.equal(
    owner.msgs.filter((m: Msg) => m.t === 'room' && m.vip).at(-1).vip.speaker,
    true,
    'the panel is no TV',
  );
  // a real TV: everybody learns it (the PCs turn quiet by default)
  const tv = await openHost(srv, code, vip.cookie);
  await guest.wait((m) => m.t === 'room' && m.tv, 3000, 'TV here');
  tv.close();
  await guest.wait((m) => m.t === 'room' && !m.tv, 3000, 'TV gone');
  // the panel starts a game
  panel.send({ t: 'select', gameId: 'besiedeln' });
  panel.send({ t: 'start', gameId: 'besiedeln' });
  await guest.wait((m) => m.t === 'room' && m.phase !== 'lobby', 5000, 'Besiedeln');
  for (const c of [panel, sneaky, guest, owner]) c.close();
});

test('admin status: only lobbies with a connected phone are busy (for update scripts)', async () => {
  // own server: the other tests leave lobbies open
  const s = await startServer();
  try {
    const status = async () => (await adminReq(s, 'GET', '/api/admin/status')).json;
    assert.deepEqual(await status(), { lobbies: 0, busy: 0, players: 0 });
    // not on the public port
    assert.notEqual((await req('GET', `${s.P}/api/admin/status`)).status, 200);

    // a TV alone – or with bots – doesn't make a lobby busy
    const tv = await hostWs(s);
    const { code } = await tv.wait((m) => m.t === 'room');
    tv.send({ t: 'addBot' });
    await tv.wait((m) => m.t === 'room' && m.players.some((p) => p.bot), 3000, 'a bot');
    assert.deepEqual(await status(), { lobbies: 1, busy: 0, players: 0 });

    // a phone does
    const a = await player(s, code, 'StatusAnna');
    const pa = phoneWs(s, a.cookie);
    await pa.opened;
    await tv.wait(
      (m) => m.t === 'room' && m.players.some((p) => p.id === a.prof.id && p.online),
      3000,
      'anna online',
    );
    assert.deepEqual(await status(), { lobbies: 1, busy: 1, players: 1 });

    // gone again: not busy any more
    pa.close();
    await tv.wait(
      (m) => m.t === 'room' && m.players.some((p) => p.id === a.prof.id && !p.online),
      3000,
      'anna offline',
    );
    assert.deepEqual(await status(), { lobbies: 1, busy: 0, players: 0 });
    tv.close();
  } finally {
    await s.stop();
  }
});

test('a PC and a phone with one profile: motion games start once every player has a phone', async () => {
  const host = await openHost(srv);
  const room = await host.wait((m) => m.t === 'room');
  // a player on a PC only (no dev=phone)
  const pcDev = await newDevice(srv, room.code);
  const prof = (
    await req('POST', `${srv.P}/api/profiles`, { cookie: pcDev, body: { name: 'Desk' } })
  ).json.profile;
  const pc = new Client(`ws://127.0.0.1:${srv.PP}/ws`, pcDev);
  await host.wait(
    (m) => m.t === 'room' && m.players.some((p: Msg) => p.id === prof.id),
    3000,
    'pc',
  );
  host.send({ t: 'select', gameId: 'golf' });
  await host.wait((m) => m.t === 'room' && m.selectedGame === 'golf', 3000, 'golf selected');
  host.send({ t: 'start', gameId: 'golf' });
  const err = await host.wait((m) => m.t === 'error', 3000, 'refused');
  assert.equal(err.key, 'errors.needPhone');
  assert.match(err.params.names, /Desk/);
  assert.ok(!pc.msgs.some((m: Msg) => m.t === 'room' && m.phone), 'no phone yet');

  // the PC's one-time link: a phone takes the profile (online on the PC)
  const pair = await req('POST', `${srv.P}/api/profile/pair`, { cookie: pcDev });
  assert.equal(pair.status, 200);
  assert.match(pair.json.url, new RegExp(`^/${room.code}\\?pair=`));
  const phoneDev = await newDevice(srv, room.code);
  const claim = await req('POST', `${srv.P}/api/profile/pair/claim`, {
    cookie: phoneDev,
    body: { token: pair.json.token },
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.json.profile.id, prof.id);
  // once only – and not for a made-up token
  const other = await newDevice(srv, room.code);
  for (const token of [pair.json.token, 'made-up'])
    assert.equal(
      (await req('POST', `${srv.P}/api/profile/pair/claim`, { cookie: other, body: { token } }))
        .status,
      404,
    );
  // a plain claim of the online profile is still refused
  assert.equal(
    (await req('POST', `${srv.P}/api/profile/claim`, { cookie: other, body: { id: prof.id } }))
      .status,
    409,
  );

  // the phone connects: the PC learns it, the motion game starts
  const phone = new Client(`ws://127.0.0.1:${srv.PP}/ws?dev=phone`, phoneDev);
  await pc.wait((m) => m.t === 'room' && m.phone, 3000, 'the PC learns about its phone');
  host.send({ t: 'start', gameId: 'golf' });
  await host.wait((m) => m.t === 'room' && m.phase === 'game', 5000, 'golf runs');
  for (const c of [pc, phone, host]) c.close();
});
