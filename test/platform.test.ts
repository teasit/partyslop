// End-to-end tests of the platform features: VIP profiles (PIN, remote control), teams, audience.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  setupTable,
  joinPhone,
  Client,
  req,
  newDevice,
  schemaOf,
  openHost,
  setVip,
  adminReq,
  hostCookie,
} from './helpers.ts';
import { balanceTeams, shuffleTeams, teamRange } from '../server/teams.ts';
import { hashPin, verifyPin } from '../server/auth.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { SLOTS, SLOT_FOLDERS, FACE_EMOTIONS, DEFAULT_PRICES, type Item } from '../shared/items.ts';
import { BUILTIN_SHOP, prepareItems } from '../server/items.ts';
import { withDefaults } from '../shared/itemfiles.ts';
import { tvFavicon, tvFrame, tvSvg, TV_FRAMES, TV_PALETTE } from '../shared/tvbuddy.ts';
import { itemFileMeta, itemPrice } from '../shared/itemfiles.ts';
import { socialPreviewSvg, SVG_FILE } from '../scripts/social-preview.ts';
import { discordBannerSvg, BANNER_SVG } from '../scripts/discord-banner.ts';
import { parseEmojiEmote, imageEmoteEmotion, imageEmoteName } from '../server/emotes.ts';

let srv;
before(async () => {
  srv = await startServer({
    async prepare(tmp) {
      // a custom shop item (hat) – scaled down to pixel size by the server
      const dir = path.join(tmp, 'content', 'shop', 'hut');
      fs.mkdirSync(dir, { recursive: true });
      await sharp({ create: { width: 120, height: 60, channels: 4, background: '#ffd23f' } })
        .png()
        .toFile(path.join(dir, 'Goldene Krone.png'));
      // its back side (seen from behind)
      await sharp({ create: { width: 120, height: 60, channels: 4, background: '#ff0000' } })
        .png()
        .toFile(path.join(dir, 'Goldene Krone.back.png'));
      fs.writeFileSync(path.join(dir, 'kaputt.png'), 'not an image');
      // glasses without a back side: invisible from behind
      const glasses = path.join(tmp, 'content', 'shop', 'brille');
      fs.mkdirSync(glasses, { recursive: true });
      await sharp({ create: { width: 36, height: 8, channels: 4, background: '#3366ff' } })
        .png()
        .toFile(path.join(glasses, 'Lupe.png'));
      // its settings (shared/itemfiles.ts): name, rarity, placement – and a key glasses don't use
      fs.writeFileSync(
        path.join(glasses, 'Lupe.json'),
        JSON.stringify({
          name: { de: 'Große Lupe', en: 'Big magnifier' },
          tier: 'epic',
          y: 10,
          sink: 3,
        }),
      );
    },
  });
});
after(() => srv?.stop());

test('team balancing keeps choices and evens out sizes', () => {
  const pids = ['a', 'b', 'c', 'd', 'e'];
  const of = balanceTeams(
    pids,
    new Map([
      ['a', 0],
      ['b', 0],
      ['c', 0],
      ['d', 0],
    ]),
    2,
  );
  const sizes = [0, 1].map((t) => [...of.values()].filter((x) => x === t).length);
  assert.deepEqual(sizes.sort(), [2, 3]);
  assert.equal(of.get('a'), 0, 'early choices are kept');
  const sh = shuffleTeams(pids, 3);
  assert.equal(sh.size, 5);
  assert.ok([0, 1, 2].every((t) => [...sh.values()].includes(t)));
  assert.equal(balanceTeams(['x'], new Map(), 4).get('x'), 0, 'fewer players than teams');
});

test('how many teams: as the game says, and enough that none is too big', () => {
  assert.deepEqual(teamRange({ min: 2, max: 4 }, 8), { min: 2, max: 4 });
  assert.deepEqual(teamRange(undefined, 8), { min: 2, max: 4 });
  assert.deepEqual(teamRange({ min: 2, max: 9 }, 1), { min: 2, max: 4 }, 'four colours');
  const pairs = { min: 1, max: 4, maxPerTeam: 2 };
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((n) => teamRange(pairs, n).min),
    [1, 1, 1, 2, 2],
  );
  assert.deepEqual(teamRange(pairs, 20), { min: 4, max: 4 }, 'never more than the game allows');
});

test('PIN hashing', () => {
  const rec = hashPin('4711');
  assert.ok(verifyPin('4711', rec));
  assert.ok(!verifyPin('4712', rec));
  assert.ok(!verifyPin('47', rec));
  assert.ok(!verifyPin(null, rec));
  assert.ok(!JSON.stringify(rec).includes('4711'));
});

test('VIP profiles: hidden, PIN login, remote control', { timeout: 30_000 }, async () => {
  const { host, phones, room } = await setupTable(srv, ['Vera', 'Nils']);
  const [vera, nils] = phones;
  // VIPs are made on the admin page
  assert.equal((await setVip(srv, vera.pid, '12')).status, 400, 'PIN too short');
  assert.equal((await setVip(srv, 'nobody', '2468')).status, 404);
  assert.equal((await setVip(srv, vera.pid, '2468')).status, 200);
  const r = await host.wait(
    (m) => m.t === 'room' && m.players.find((p) => p.id === vera.pid)?.vip,
    3000,
    'vip flag',
  );
  assert.ok(r.players.find((p) => p.id === vera.pid).vip);
  // a VIP in somebody else's lobby plays like everybody else: no remote, no commands
  const vroom = await vera.ws.wait((m) => m.t === 'room', 3000, 'vera room');
  assert.equal(vroom.vip, undefined, "no remote in another VIP's lobby");
  vera.ws.send({ t: 'vip', cmd: { t: 'select', gameId: 'quiz' } });
  vera.ws.send({ t: 'vip', cmd: { t: 'closeLobby' } });
  vera.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'bug' } });
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(
    !host.msgs.some((m) => m.t === 'remote' || (m.t === 'room' && m.selectedGame === 'quiz')),
    'commands of another VIP are dropped',
  );
  assert.ok(!vera.ws.msgs.some((m) => m.t === 'report'), 'no reports from another VIP');

  // the VIP who opened the lobby joins from a phone (PIN login): it gets the remote data
  const owner = await hostCookie(srv);
  const bossDev = await newDevice(srv, room.code);
  const login = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: bossDev,
    body: { id: owner.id, pin: '1357' },
  });
  assert.equal(login.status, 200, login.text);
  const boss = { ws: new Client(`ws://127.0.0.1:${srv.PP}/ws`, bossDev) };
  await boss.ws.opened;
  const vr = await boss.ws.wait((m) => m.t === 'room' && m.vip, 3000, 'vip room');
  assert.equal(vr.vip.code, room.code);
  assert.ok(vr.vip.games.some((g) => g.id === 'bluff'));
  const nr = await nils.ws.wait((m) => m.t === 'room');
  assert.equal(nr.vip, undefined);
  assert.equal(nr.code, undefined, 'normal phones never see the room code');

  // 🚩 problem report in the lobby: display issue with the phone's context
  const client = { screen: 'lobby', ua: 'TestPhone/1.0', size: '390×844 @3x' };
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'ui', client } });
  const ui = new URL(
    (await boss.ws.wait((m) => m.t === 'report' && m.kind === 'ui', 3000, 'ui report')).url,
  );
  assert.equal(ui.searchParams.get('labels'), 'darstellung');
  assert.match(ui.searchParams.get('title') || '', /^\[Darstellung\] Lobby/);
  const uiBody = ui.searchParams.get('body') || '';
  assert.ok(
    uiBody.includes('TestPhone/1.0') &&
      uiBody.includes('390×844') &&
      uiBody.includes('### Was sieht falsch aus?'),
  );
  // content in the lobby: nothing to report
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'content', client } });
  assert.equal(
    (await boss.ws.wait((m) => m.t === 'report' && m.kind === 'content', 3000, 'lobby content'))
      .problem,
    'nothing',
  );

  // the remote: select a game and start it
  boss.ws.send({ t: 'vip', cmd: { t: 'select', gameId: 'quiz' } });
  await host.wait((m) => m.t === 'remote' && m.cmd === 'wake', 3000, 'wake');
  boss.ws.send({ t: 'vip', cmd: { t: 'music' } });
  await host.wait((m) => m.t === 'remote' && m.cmd === 'music', 3000, 'music toggle');
  // the music volume slider: clamped and forwarded to the TV – only from VIP phones
  nils.ws.send({ t: 'vip', cmd: { t: 'musicVol', vol: 10 } });
  boss.ws.send({ t: 'vip', cmd: { t: 'musicVol', vol: 140 } });
  const mv = await host.wait((m) => m.t === 'remote' && m.cmd === 'musicVol', 3000, 'music volume');
  assert.equal(mv.vol, 100, "clamped, and nils' command was dropped");
  // the TV reports its music: the VIP remote shows volume and track, normal phones get nothing
  host.send({ t: 'audio', music: { vol: 40, muted: false, track: 'sunny' } });
  const vm = await boss.ws.wait(
    (m) => m.t === 'room' && m.vip?.music,
    3000,
    'music state on the remote',
  );
  assert.deepEqual(vm.vip.music, { vol: 40, muted: false, track: 'sunny' });
  // the genres of its menu music: known ones only, ticked by the VIP only
  const genres = ['reggae', 'polka', 'techno', 5];
  host.send({ t: 'audio', music: { vol: 40, muted: false, track: 'sunny', genres } });
  const vg = await boss.ws.wait((m) => m.t === 'room' && m.vip?.music?.genres, 3000, 'genres');
  assert.deepEqual(vg.vip.music.genres, ['techno', 'reggae']);
  const tick = (genre: unknown, on: unknown) => ({ t: 'vip', cmd: { t: 'genre', genre, on } });
  nils.ws.send(tick('jazz', true));
  boss.ws.send(tick('polka', true));
  boss.ws.send(tick(['jazz'], true));
  boss.ws.send(tick('jazz', 'yes'));
  boss.ws.send(tick('latin', false));
  const gt = await host.wait((m) => m.t === 'remote' && m.cmd === 'genre', 3000, 'genre');
  assert.deepEqual([gt.genre, gt.on], ['latin', false], 'the wrong ones were dropped');
  // the sound effects the same way: volume and switch
  nils.ws.send({ t: 'vip', cmd: { t: 'sfxVol', vol: 10 } });
  boss.ws.send({ t: 'vip', cmd: { t: 'sfxVol', vol: -5 } });
  const sv = await host.wait((m) => m.t === 'remote' && m.cmd === 'sfxVol', 3000, 'sfx volume');
  assert.equal(sv.vol, 0, "clamped, and nils' command was dropped");
  host.send({
    t: 'audio',
    music: { vol: 40, muted: false, track: 'sunny' },
    sfx: { vol: 130, muted: false },
  });
  const vs = await boss.ws.wait((m) => m.t === 'room' && m.vip?.sfx, 3000, 'sfx on the remote');
  assert.deepEqual(vs.vip.sfx, { vol: 100, muted: false });
  // a VIP phone can't fake the TV's report
  boss.ws.send({ t: 'vip', cmd: { t: 'audio', music: { vol: 1, muted: true, track: 'x' } } });
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(
    !boss.ws.msgs.some((m) => m.t === 'room' && m.vip?.music?.track === 'x'),
    'not taken from a phone',
  );
  boss.ws.send({ t: 'vip', cmd: { t: 'settings', gameId: 'quiz' } });
  const s = await boss.ws.wait(
    (m) => m.t === 'settings' && m.gameId === 'quiz',
    3000,
    'settings on phone',
  );
  const sets = s.schema.find((f) => f.key === 'sets').options.map((o) => o.value);
  // non-VIPs can't use the remote
  nils.ws.send({
    t: 'vip',
    cmd: { t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10, sets } },
  });
  boss.ws.send({ t: 'vip', cmd: { t: 'deleteProfile', id: nils.pid } }); // not a remote command
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(
    !host.msgs.some((m) => m.t === 'view' && m.view?.screen === 'game'),
    'nils could not start',
  );
  boss.ws.send({
    t: 'vip',
    cmd: { t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10, sets } },
  });
  await host.view('intro');
  assert.equal(vr.vip.canReport, true);
  // content report: nothing on screen yet during the intro
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'content' } });
  assert.equal(
    (await boss.ws.wait((m) => m.t === 'report', 3000, 'nothing to report')).problem,
    'nothing',
  );
  host.send({ t: 'next' });
  const q = await host.game('question', () => true, 5000);
  // a function bug during the game names the game
  boss.ws.send({
    t: 'vip',
    cmd: { t: 'report', kind: 'bug', client: { ...client, screen: 'quiz/question' } },
  });
  const bug = new URL(
    (await boss.ws.wait((m) => m.t === 'report' && m.kind === 'bug', 3000, 'bug report')).url,
  );
  assert.equal(bug.searchParams.get('labels'), 'fehler');
  assert.match(bug.searchParams.get('title') || '', /^\[Fehler\] Schätzomat$/);
  assert.ok((bug.searchParams.get('body') || '').includes('quiz/question'));
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'content' } });
  const rep = await boss.ws.wait(
    (m) => m.t === 'report' && m.kind === 'content',
    3000,
    'report link',
  );
  const url = new URL(rep.url);
  assert.equal(`${url.origin}${url.pathname}`, 'https://github.com/teasit/partyslop/issues/new');
  assert.match(url.searchParams.get('title') || '', /^\[Inhalt\] Schätzomat: /);
  const body = url.searchParams.get('body') || '';
  assert.ok(body.includes('**Antwort:**') && body.includes('### Was ist falsch?'));
  assert.ok(
    body.replace(/\\/g, '').includes(q.text.replace(/\s+/g, ' ').slice(0, 30)),
    'the question is in the issue',
  );
  nils.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'bug' } });
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(!nils.ws.msgs.some((m) => m.t === 'report'), 'only VIPs can report');
  boss.ws.send({ t: 'vip', cmd: { t: 'abort' } });
  await host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'aborted');
  // own (mounted) question sets are not reported to GitHub
  const own = s.schema
    .find((f) => f.key === 'sets')
    .options.filter((o) => o.custom)
    .map((o) => o.value);
  assert.ok(own.length, 'the test server has a custom question set');
  boss.ws.msgs = [];
  boss.ws.send({
    t: 'vip',
    cmd: { t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10, sets: own } },
  });
  await host.view('intro');
  host.send({ t: 'next' });
  await host.game('question', () => true, 5000);
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'content' } });
  const refused = await boss.ws.wait((m) => m.t === 'report', 3000, 'custom report');
  assert.equal(refused.problem, 'custom');
  assert.equal(refused.url, undefined);
  // display and function reports still work with an own set
  boss.ws.send({ t: 'vip', cmd: { t: 'report', kind: 'ui' } });
  assert.ok(
    (await boss.ws.wait((m) => m.t === 'report' && m.kind === 'ui', 3000, 'ui with own set')).url,
  );
  boss.ws.send({ t: 'vip', cmd: { t: 'abort' } });
  await host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'aborted');
  const left = await req('GET', `${srv.P}/api/profile/details`, { cookie: nils.cookie });
  assert.equal(left.status, 200, 'nils still exists');

  // listed in the profile picker (with the VIP flag), plain claim refused, PIN login works
  vera.ws.close();
  await host.wait(
    (m) => m.t === 'room' && !m.players.find((p) => p.id === vera.pid)?.online,
    3000,
    'vera offline',
  );
  const dev = await newDevice(srv, room.code);
  const free = (await req('GET', `${srv.P}/api/profiles/free`, { cookie: dev })).json.profiles;
  assert.equal(free.find((p) => p.id === vera.pid)?.vip, true, 'VIP listed with its flag');
  assert.equal(
    (await req('POST', `${srv.P}/api/profile/claim`, { cookie: dev, body: { id: vera.pid } }))
      .status,
    403,
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/vip`, {
        cookie: dev,
        body: { id: vera.pid, pin: '1111' },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/vip`, {
        cookie: dev,
        body: { id: nils.pid, pin: '2468' },
      })
    ).status,
    404,
    'not a VIP',
  );
  const ok = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: dev,
    body: { id: vera.pid, pin: '2468' },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.profile.id, vera.pid);
  assert.equal(ok.json.profile.vip, true);
  // the VIP changes the own PIN: needs the current one and a valid new one
  const changePin = (body: unknown, cookie = dev) =>
    req('POST', `${srv.P}/api/profile/pin`, { cookie, body });
  assert.equal(
    (await changePin({ current: '1111', pin: '8642' })).status,
    403,
    'wrong current PIN',
  );
  assert.equal((await changePin({ current: '2468', pin: '12' })).json.error, 'bad_new_pin');
  assert.equal((await changePin({ current: '2468', pin: '86420' })).status, 200);
  // a player's own first PIN needs no current one – and makes nobody a VIP
  assert.equal((await changePin({ pin: '1234' }, nils.cookie)).status, 200);
  const nilsNow = (await req('GET', `${srv.P}/api/me`, { cookie: nils.cookie })).json.profile;
  assert.deepEqual([nilsNow.vip, nilsNow.pin], [false, true]);
  const dev2 = await newDevice(srv, room.code);
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/vip`, {
        cookie: dev2,
        body: { id: vera.pid, pin: '2468' },
      })
    ).status,
    403,
    'old PIN gone',
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/vip`, {
        cookie: dev2,
        body: { id: vera.pid, pin: '86420' },
      })
    ).status,
    200,
    'new PIN works',
  );
  // the admin can still reset it
  assert.equal((await setVip(srv, vera.pid, '2468')).status, 200);
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/vip`, {
        cookie: dev,
        body: { id: vera.pid, pin: '2468' },
      })
    ).status,
    200,
    'admin reset',
  );
  // removing VIP makes the profile normal again
  assert.equal((await setVip(srv, vera.pid, null)).status, 200);
  await host.wait(
    (m) => m.t === 'room' && m.players.some((p) => p.id === vera.pid && !p.vip),
    3000,
    'vip removed',
  );
  boss.ws.close();
  nils.ws.close();
  host.close();
});

test('VIP PIN guessing locks the profile', async () => {
  const { host, phones } = await setupTable(srv, ['Karla']);
  const [karla] = phones;
  await setVip(srv, karla.pid, '9753');
  await host.wait(
    (m) => m.t === 'room' && m.players.find((p) => p.id === karla.pid)?.vip,
    3000,
    'vip',
  );
  karla.ws.close();
  const dev = karla.cookie;
  // five wrong PINs → the profile is locked, even the right PIN is refused for a while
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await req('POST', `${srv.P}/api/profile/vip`, {
          cookie: dev,
          body: { id: karla.pid, pin: `000${i}` },
        })
      ).status,
      403,
    );
  const locked = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: dev,
    body: { id: karla.pid, pin: '9753' },
  });
  assert.equal(locked.status, 429);
  assert.equal(locked.json.error, 'locked');
  assert.ok(locked.json.retry > 800, 'about 15 minutes');
  host.close();
});

test(
  'teams in the lobby; who comes in during a game watches, then plays',
  { timeout: 30_000 },
  async () => {
    const { host, phones, room } = await setupTable(srv, ['T1', 'T2', 'T3', 'T4']);
    host.send({ t: 'select', gameId: 'taboo' });
    const r = await host.wait(
      (m) => m.t === 'room' && m.selectedGame === 'taboo' && m.teams.enabled,
      3000,
      'team game selected',
    );
    assert.equal(r.teams.count, 2);
    // with a TV the players pick their teams once it went on to the settings ("Weiter")
    assert.equal(r.setup, false);
    assert.equal(r.teams.picking, false);
    const pr = await phones[0].ws.wait(
      (m) => m.t === 'room' && m.selectedGame === 'taboo',
      3000,
      'the phone sees the team game',
    );
    assert.equal(pr.teams.picking, false);
    host.send({ t: 'lobbyStep', setup: true });
    await host.wait((m) => m.t === 'room' && m.setup && m.teams.picking, 3000, 'setup step');
    await phones[0].ws.wait((m) => m.t === 'room' && m.teams.picking, 3000, 'phones may pick');
    phones[0].ws.send({ t: 'team', team: 1 });
    phones[1].ws.send({ t: 'team', team: 1 });
    phones[2].ws.send({ t: 'team', team: 7 }); // invalid
    await host.wait((m) => m.t === 'room' && m.teams.of[phones[1].pid] === 1, 3000, 'teams picked');
    host.send({ t: 'teamCount', n: 3 });
    await host.wait((m) => m.t === 'room' && m.teams.count === 3, 3000, 'three teams');
    host.send({ t: 'teamCount', n: 2 });
    host.send({ t: 'settings', gameId: 'taboo' });
    const s = await host.wait((m) => m.t === 'settings' && m.gameId === 'taboo');
    host.send({
      t: 'start',
      gameId: 'taboo',
      settings: {
        rounds: 1,
        turnTime: 30,
        skipPenalty: false,
        sets: s.schema.find((f) => f.key === 'sets').options.map((o) => o.value),
      },
    });
    const intro = await host.game('intro');
    // T5 comes in during the game: watches (nobody chooses to)
    phones.push(await joinPhone(srv, room.code, 'T5'));
    assert.equal(intro.teams.length, 2);
    assert.deepEqual(intro.teams.map((tm) => tm.members.length).sort(), [2, 2]);
    assert.ok(
      !intro.teams.some((tm) => tm.members.includes(phones[4].pid)),
      'the watcher is not in a team',
    );
    assert.ok(intro.teams.find((tm) => tm.id === 1).members.includes(phones[0].pid), 'choice kept');
    const aud = await phones[4].ws.wait(
      (m) => m.t === 'view' && m.view?.audience,
      3000,
      'audience view',
    );
    assert.equal(aud.view.screen, 'spectate', 'taboo has no audience view');
    host.send({ t: 'abort' });
    // back in the lobby T5 plays the next game
    const lobby = await host.wait((m) => m.t === 'room' && m.phase === 'lobby');
    assert.equal(lobby.players.find((p) => p.id === phones[4].pid)?.watching, false);
    for (const ph of phones) ph.ws.close();
    host.close();
  },
);

test('web app manifest: linked from the pages, served, icons exist', async () => {
  for (const page of ['/', '/ABCDE', '/tv/ABCDE']) {
    const html = await (await fetch(`${srv.P}${page}`)).text();
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"\s*\/?>/, page);
    assert.match(
      html,
      /<link rel="apple-touch-icon" href="\/img\/apple-touch-icon\.png"\s*\/?>/,
      page,
    );
  }
  const res = await fetch(`${srv.P}/manifest.webmanifest`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/manifest+json');
  type Icon = { src: string; sizes: string; type: string; purpose?: string };
  const manifest = (await res.json()) as { start_url: string; display: string; icons: Icon[] };
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  const icons: Icon[] = [
    ...manifest.icons,
    { src: '/img/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  ];
  for (const icon of icons) {
    const img = await fetch(`${srv.P}${icon.src}`);
    assert.equal(img.status, 200, icon.src);
    assert.equal(img.headers.get('content-type'), icon.type, icon.src);
    if (icon.type !== 'image/png') continue;
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    assert.equal(`${meta.width}x${meta.height}`, icon.sizes, icon.src);
  }
});

test('update pending: pages carry their version, every connection starts with the server’s', async () => {
  const versions = new Set<string>();
  for (const page of ['/', '/ABCDE', '/tv/ABCDE']) {
    const html = await (await fetch(`${srv.P}${page}`)).text();
    const v = html.match(/<meta name="ps-version" content="([^"]+)"/)?.[1];
    assert.ok(v, `${page}: ps-version`);
    versions.add(v);
  }
  assert.equal(versions.size, 1, 'one version for every page');
  const [version] = versions;
  const ws = `ws://127.0.0.1:${srv.PP}`;
  // also when the server closes the connection right away (no login, a lobby gone with the
  // restart): the page learns about the update before it shows "closed"
  for (const [url, code] of [
    [`${ws}/ws?room=ZZZZZ`, 4002],
    [`${ws}/ws/tv?room=ZZZZZ`, 4002],
    [`${ws}/ws/host?room=ZZZZZ`, 4401],
  ] as const) {
    const c = new Client(url);
    assert.deepEqual(
      { ...(await c.wait(() => true, 5000, url)), now: 0 },
      { t: 'version', v: version, now: 0 },
      url,
    );
    assert.equal(await c.closed, code, url);
  }
  const host = await openHost(srv);
  assert.equal((await host.wait(() => true)).t, 'version', 'first message of a TV');
  await host.wait((m) => m.t === 'room');
  host.close();
});

test('social preview: docs/partyslop.svg is up to date (branding, tagline, game count)', () => {
  assert.equal(
    fs.readFileSync(SVG_FILE, 'utf8'),
    socialPreviewSvg(),
    'stale docs/partyslop.svg: run node scripts/social-preview.ts',
  );
});

test('Discord bot banner: docs/discord-banner.svg is up to date (branding, tagline, game count)', () => {
  assert.equal(
    fs.readFileSync(BANNER_SVG, 'utf8'),
    discordBannerSvg(),
    'stale docs/discord-banner.svg: run node scripts/discord-banner.ts',
  );
});

test('TV buddy logo: favicon.svg is up to date, every frame uses the palette', () => {
  const file = path.join(import.meta.dirname, '..', 'public/img/favicon.svg');
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    tvSvg(tvFavicon()),
    'stale favicon.svg: run node scripts/app-icons.ts',
  );
  for (let t = 0; t < TV_FRAMES; t++) {
    const g = tvFrame(t);
    assert.equal(g.px.length, 32 * 32);
    for (const c of g.px) assert.ok(c === '' || c in TV_PALETTE, `frame ${t}: colour ${c}`);
  }
});

test('built-in items: valid pictures and settings (content/shop/)', async () => {
  // every JSON is valid, every picture fits its slot
  const problems: string[] = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'items-'));
  const items = await prepareItems({
    customDir: null,
    dest: tmp,
    lang: 'de',
    log: (m) => problems.push(m),
  });
  assert.deepEqual(problems, []);
  const size = async (url: string | undefined) => {
    const file = path.join(tmp, url!.replace(/^\/media\/items\//, '').replace(/\?.*$/, ''));
    const { info, data } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { w: info.width, h: info.height, data };
  };
  const files = SLOTS.flatMap((s) =>
    fs.readdirSync(path.join(BUILTIN_SHOP, SLOT_FOLDERS[s])).filter((f) => f.endsWith('.json')),
  );
  assert.equal(items.length, files.length, 'one item per JSON');
  const en = new Set<string>();
  for (const it of items) {
    const raw = JSON.parse(
      fs.readFileSync(path.join(BUILTIN_SHOP, SLOT_FOLDERS[it.slot], `${it.id}.json`), 'utf8'),
    );
    if (raw.name?.en) en.add(it.id);
    assert.ok(it.builtin && typeof it.order === 'number', `${it.id}: built-in, ordered`);
    // animated: frames side by side, at least rare
    const n = it.frames || 1;
    assert.equal(!!it.frameMs, n > 1, `${it.id}: frameMs ⇔ frames`);
    if (n > 1) assert.ok(it.tier, `${it.id}: animated items are at least rare`);
    // item format 2 (scripts/items-v2.ts rewrote the built-in JSONs)
    assert.equal(raw.version, 2, `${it.id}: item format 2`);
    if (it.slot === 'pants') assert.ok(it.limb?.legs, `${it.id}: trousers need a leg color`);
    if (it.attach === 'grip') assert.ok(it.pivot, `${it.id}: where is it held?`);
    // arm skins may come without a picture: then they recolor or pattern the arms
    if (!it.url) {
      assert.equal(it.slot, 'arms', `${it.id}: picture missing`);
      assert.ok(it.limb?.sleeve || it.pattern, `${it.id}: needs a sleeve colour or a pattern`);
      continue;
    }
    const front = await size(it.url);
    assert.equal(front.w % n, 0, `${it.id}: ${n} frames of equal width`);
    const fw = front.w / n;
    // outfits cover the 24 × 28 torso (+ wrap columns, + the rows of a skirt), trousers its width
    const wide = 24 + 2 * (it.wrap || 0);
    if (it.slot === 'outfit')
      assert.deepEqual([fw, front.h], [wide, 28 + (it.skirt || 0)], `${it.id}: size`);
    if (it.slot === 'pants') assert.equal(fw, wide, `${it.id}: width`);
    // hats must fit into the 16 art rows above the head
    if (it.slot === 'hat')
      assert.ok(front.h - withDefaults('hat', it).offset![1] <= 16, `${it.id} too tall`);
    // side and top pictures (scripts/item-views.ts): every frame, the anchors stay comparable
    if (it.slot !== 'arms') {
      for (const view of ['side', 'top'] as const) {
        if (it.slot === 'pants' && view === 'top') continue;
        if (it.slot === 'boots' && view === 'side') continue;
        assert.ok(typeof it[view] === 'string', `${it.id}: ${view} picture missing`);
        const pic = await size(it[view] as string);
        assert.equal(pic.w % n, 0, `${it.id}: ${view} picture has ${n} frames`);
        if (view === 'side' && (it.slot === 'hair' || it.slot === 'hat'))
          assert.equal(pic.h, front.h, `${it.id}: side as tall as front`);
      }
    }
    // every item has a back side – only glasses may be invisible from behind
    if (it.back === false) {
      assert.equal(it.slot, 'glasses', `${it.id}: only glasses may be invisible from behind`);
      continue;
    }
    assert.ok(it.back, `${it.id}: back side missing`);
    const back = await size(it.back);
    // hair and hats keep their anchor: same height, so the back sits where the front does
    if (it.slot === 'hair' || it.slot === 'hat')
      assert.equal(back.h, front.h, `${it.id}: back as tall as front`);
    if (it.slot === 'hair')
      assert.ok(!back.data.equals(front.data), `${it.id}: hair looks different from behind`);
  }
  assert.equal(en.size, items.length, 'English names');
  // the shop's filters: every slot has something for women, for men and for everybody
  const women = items.filter((it) => it.gender === 'female');
  assert.ok(women.length >= 100, `${women.length} items for women`);
  for (const slot of SLOTS) {
    assert.ok(women.filter((it) => it.slot === slot).length >= 4, `${slot}: for women`);
    assert.ok(items.filter((it) => it.slot === slot && !it.gender).length >= 4, `${slot}: for all`);
  }
  for (const slot of SLOTS) assert.ok(items.filter((it) => it.slot === slot).length >= 4, slot);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('custom items as files: a JSON next to the picture sets name, price and placement', async () => {
  const { phones } = await setupTable(srv, ['Itemfan']);
  const shop = (await req('GET', `${srv.P}/api/shop`, { cookie: phones[0].cookie })).json;
  const lupe = shop.items.find((it: Item) => it.id === 'c-glasses-lupe');
  assert.equal(lupe.name, 'Große Lupe', 'the name in the server language');
  assert.equal(lupe.tier, 'epic');
  assert.equal(lupe.price, DEFAULT_PRICES.epic, 'priced by its rarity');
  // a format-1 JSON ("y": 10) is translated to format 2
  assert.deepEqual(lupe.offset, [0, 10]);
  // the catalog for the avatars: built-in and custom items, revalidated (changes after a restart)
  const r = await fetch(`${srv.P}/media/items.json`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  const catalog = (await r.json()) as Item[];
  const inCatalog = catalog.find((it) => it.id === 'c-glasses-lupe')!;
  assert.deepEqual(inCatalog.offset, [0, 10]);
  assert.equal(inCatalog.back, false, 'glasses without a back picture: invisible from behind');
  assert.equal(inCatalog.price, undefined, 'prices are the shop’s business');
  assert.ok(catalog.find((it) => it.id === 'hat-party')?.builtin);
  const again = await fetch(`${srv.P}/media/items.json`, {
    headers: { 'if-modified-since': r.headers.get('last-modified')! },
  });
  assert.equal(again.status, 304);
  // pictures carry a content hash: cached for good
  const pic = await fetch(`${srv.P}${inCatalog.url}`);
  assert.equal(pic.status, 200);
  assert.match(inCatalog.url!, /\?v=[0-9a-f]{10}$/);
  assert.match(pic.headers.get('cache-control')!, /immutable/);
  phones[0].ws.close();
});

test('the character: picked with the profile, changed and cleared, seen by everybody', async () => {
  const { host, phones } = await setupTable(srv, ['Charlie']);
  const [ph] = phones;
  assert.equal(ph.prof.gender, undefined, 'nothing picked: neutral');
  const patch = async (gender: unknown) => {
    const r = await req('PATCH', `${srv.P}/api/profile`, { cookie: ph.cookie, body: { gender } });
    assert.equal(r.status, 200);
    return r.json.profile.gender;
  };
  assert.equal(await patch('female'), 'female');
  await host.wait(
    (m) =>
      m.t === 'room' && m.players.some((p: any) => p.name === 'Charlie' && p.gender === 'female'),
    3000,
    'the TV knows the character',
  );
  for (const bad of ['robot', 1, {}, ['male'], ''])
    assert.equal(await patch(bad), 'female', `${JSON.stringify(bad)} is ignored`);
  assert.equal(await patch('male'), 'male');
  assert.equal(await patch(null), undefined, 'neutral again');
  // straight with the new profile
  const create = async (body: Record<string, unknown>) =>
    (
      await req('POST', `${srv.P}/api/profiles`, {
        cookie: await newDevice(srv, (await host.wait((m) => m.t === 'room')).code),
        body,
      })
    ).json.profile;
  assert.equal((await create({ name: 'Frauke', gender: 'female' })).gender, 'female');
  assert.equal((await create({ name: 'Unfug', gender: 'x' })).gender, undefined);
  assert.equal((await create({ name: 'Gast', guest: true, gender: 'male' })).gender, 'male');
  // the shop says who an item is made for; it only sorts: everybody can buy everything
  const shop = (await req('GET', `${srv.P}/api/shop`, { cookie: ph.cookie })).json;
  const genderOf = (id: string) => shop.items.find((it: Item) => it.id === id).gender;
  assert.equal(genderOf('hair-pixie'), 'female');
  assert.equal(genderOf('hair-manbun'), 'male');
  assert.equal(genderOf('hat-party'), undefined);
  ph.ws.close();
});

test('admin: item gallery and prices of common items and tiers', async () => {
  const before = (await adminReq(srv, 'GET', '/api/admin/items')).json;
  assert.deepEqual(before.prices, DEFAULT_PRICES);
  assert.deepEqual(before.defaults, DEFAULT_PRICES);
  assert.ok(before.items.some((it: Item) => it.id === 'c-glasses-lupe' && !it.builtin));
  assert.ok(before.items.filter((it: Item) => it.builtin).length >= 100);
  // whole numbers only; the rest is ignored
  const set = await adminReq(srv, 'POST', '/api/admin/items/prices', {
    normal: 40,
    rare: 'cheap',
    epic: -5,
    legendary: 999,
  });
  assert.equal(set.status, 200);
  assert.deepEqual(set.json.prices, { ...DEFAULT_PRICES, normal: 40, legendary: 999 });
  // the shop sells at the new prices (own prices and rewards stay)
  const { phones } = await setupTable(srv, ['Preisfan']);
  const shop = (await req('GET', `${srv.P}/api/shop`, { cookie: phones[0].cookie })).json;
  const price = (id: string) => shop.items.find((it: Item) => it.id === id).price;
  assert.equal(price('hat-party'), 40);
  assert.equal(price('c-hat-goldene-krone'), 40);
  assert.equal(price('c-glasses-lupe'), DEFAULT_PRICES.epic);
  assert.equal(price('hat-propeller'), 0, 'a reward');
  phones[0].ws.close();
  // back to the defaults for the other tests
  await adminReq(srv, 'POST', '/api/admin/items/prices', DEFAULT_PRICES);
  assert.deepEqual((await adminReq(srv, 'GET', '/api/admin/items')).json.prices, DEFAULT_PRICES);
});

test('custom item settings: what is checked', () => {
  const ok = itemFileMeta(
    { name: 'Krone', price: 12, unlock: 'quiz:streak', sink: -2, nsfw: true, order: 5 },
    'hat',
    'de',
  );
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.meta, {
    name: 'Krone',
    price: 12,
    unlock: { achievement: 'quiz:streak' },
    nsfw: true,
    order: 5,
    // format 1 ("sink") is read as format 2
    anchors: { offset: [0, -2] },
  });
  assert.equal(itemPrice(ok.meta, DEFAULT_PRICES), 0, 'a reward is not for sale');
  assert.equal(itemPrice({}, DEFAULT_PRICES), DEFAULT_PRICES.normal);
  assert.equal(itemPrice({ tier: 'legendary' }, DEFAULT_PRICES), DEFAULT_PRICES.legendary);
  assert.equal(
    itemPrice({ tier: 'rare' }, { ...DEFAULT_PRICES, rare: 7 }),
    7,
    'the admin’s prices',
  );
  const bad = itemFileMeta(
    { price: -1, tier: 'mythic', unlock: 'nope', arms: 'red', wrap: 99, extra: 1 },
    'outfit',
    'de',
  );
  assert.deepEqual(bad.meta, { anchors: {} });
  assert.equal(bad.problems.length, 6);
  assert.deepEqual(
    itemFileMeta({ name: { en: 'Crown' } }, 'hat', 'fr').meta.name,
    'Crown',
    'falls back to English',
  );
  assert.deepEqual(itemFileMeta([], 'hat', 'de').problems, ['not a JSON object']);
  // animation, back side and the nested specs of arm skins and trousers
  const arm = itemFileMeta(
    {
      frames: 4,
      frameMs: 150,
      bevel: true,
      back: false,
      arm: { place: 'gadget', grip: [7, 9], over: true, wobble: 1, hold: 'up' },
      patternBevel: true,
    },
    'arms',
    'de',
  );
  assert.deepEqual(arm.meta, {
    hidden: { back: true },
    anchors: {
      frames: 4,
      frameMs: 150,
      bevel: true,
      patternBevel: true,
      // the gadget is held at its grip point, in front of the hand
      attach: 'grip',
      pivot: [7, 9],
      depth: 'front',
    },
  });
  assert.deepEqual(arm.problems, ['arm.wobble: unknown', 'arm.hold: one of low, high']);
  assert.deepEqual(itemFileMeta({ pants: { shorts: 2 } }, 'pants', 'de').problems, [
    'pants.legs: the colour of the trousers is needed',
  ]);
  assert.deepEqual(itemFileMeta({ arm: {} }, 'hat', 'de').problems, [
    'arm: not used for hat items',
  ]);
});

test('emotion selfies, accessory shop, custom items and titles', { timeout: 30_000 }, async () => {
  const { host, phones } = await setupTable(srv, ['Mode']);
  const [ph] = phones;
  const png = await sharp({
    create: { width: 200, height: 200, channels: 3, background: '#33aa55' },
  })
    .png()
    .toBuffer();
  // a selfie for "laughing" only
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/image?face=evil`, {
        cookie: ph.cookie,
        raw: true,
        body: png,
      })
    ).status,
    400,
  );
  const up = await req('POST', `${srv.P}/api/profile/image?face=laughing`, {
    cookie: ph.cookie,
    raw: true,
    body: png,
  });
  assert.equal(up.status, 200);
  assert.match(up.json.profile.faces.laughing, /\/media\/avatars\/.+-laughing\.png\?v=\d+$/);
  assert.equal(up.json.profile.avatar, null, 'the normal face is untouched');
  assert.equal((await fetch(`${srv.P}${up.json.profile.faces.laughing}`)).status, 200);
  assert.ok(FACE_EMOTIONS.includes('laughing'));
  const del = await req('DELETE', `${srv.P}/api/profile/image?face=laughing`, {
    cookie: ph.cookie,
  });
  assert.deepEqual(del.json.profile.faces, {});
  const again = await req('POST', `${srv.P}/api/profile/image?face=laughing`, {
    cookie: ph.cookie,
    raw: true,
    body: png,
  });
  assert.notEqual(
    again.json.profile.faces.laughing,
    up.json.profile.faces.laughing,
    'no cached URL reused after removal',
  );
  await req('DELETE', `${srv.P}/api/profile/image?face=laughing`, { cookie: ph.cookie });

  // selfies for the other views: from the side and from behind
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/image?view=top`, {
        cookie: ph.cookie,
        raw: true,
        body: png,
      })
    ).status,
    400,
    'only side and back',
  );
  const side = await req('POST', `${srv.P}/api/profile/image?view=side`, {
    cookie: ph.cookie,
    raw: true,
    body: png,
  });
  assert.equal(side.status, 200);
  assert.match(side.json.profile.views.side, /\/media\/avatars\/.+-side\.png\?v=\d+$/);
  assert.equal(side.json.profile.views.back, undefined);
  assert.equal(side.json.profile.avatar, null, 'the normal face is untouched');
  assert.equal((await fetch(`${srv.P}${side.json.profile.views.side}`)).status, 200);
  const noSide = await req('DELETE', `${srv.P}/api/profile/image?view=side`, {
    cookie: ph.cookie,
  });
  assert.equal(noSide.json.profile.views, undefined, 'no views without pictures');

  // where the eyes and the mouth are on a selfie: with the upload, or later for the same picture
  const fit = {
    eyes: [
      [14, 18.1],
      [25, 19],
    ],
    mouth: [20, 28],
  };
  const saved = {
    eyes: [
      [14, 18],
      [25, 19],
    ],
    mouth: [20, 28],
  };
  const upload = (query: string) =>
    req('POST', `${srv.P}/api/profile/image?${query}`, { cookie: ph.cookie, raw: true, body: png });
  const setFit = (body: unknown) =>
    req('POST', `${srv.P}/api/profile/fit`, { cookie: ph.cookie, body });
  const q = (x: unknown) => encodeURIComponent(JSON.stringify(x));
  assert.equal((await setFit({ face: 'happy', fit })).status, 409, 'no such picture');
  assert.equal((await upload(`face=happy&fit=${q({ eyes: [], mouth: [1, 1] })}`)).status, 400);
  assert.equal((await upload('face=happy&fit=nonsense')).status, 400);
  const lined = await upload(`face=happy&fit=${q(fit)}`);
  assert.deepEqual(lined.json.profile.fits, { happy: saved }, 'rounded to quarter pixels');
  assert.equal((await setFit({ face: '__proto__', fit })).status, 400);
  assert.equal((await setFit({ face: 'back', fit })).status, 400);
  assert.equal((await setFit({ face: 'happy', fit: { ...fit, mouth: [99, 0] } })).status, 400);
  const moved = await setFit({ face: 'happy', fit: { ...fit, mouth: [21, 30] } });
  assert.deepEqual(moved.json.profile.fits.happy.mouth, [21, 30]);
  assert.equal(moved.json.profile.faces.happy, lined.json.profile.faces.happy, 'same picture');
  const fresh = await upload('face=happy');
  assert.equal(fresh.json.profile.fits, undefined, 'a new picture forgets the old marks');
  await setFit({ face: 'happy', fit });
  const gone = await req('DELETE', `${srv.P}/api/profile/image?face=happy`, { cookie: ph.cookie });
  assert.equal(gone.json.profile.fits, undefined, 'gone with the picture');

  // the shop: built-in + custom items for gold, the propeller hat is a secret achievement reward
  const shop = (await req('GET', `${srv.P}/api/shop`, { cookie: ph.cookie })).json;
  assert.deepEqual(shop.slots, SLOTS);
  assert.equal(shop.gold, 100, 'START_GOLD');
  const prop = shop.items.find((it) => it.id === 'hat-propeller');
  assert.equal(prop.kind, 'achievement');
  assert.equal(prop.hidden, true);
  assert.equal(prop.name, '', 'name is a secret');
  assert.ok(
    shop.items
      .filter((it) => it.kind !== 'achievement')
      .every(
        (it) =>
          it.kind === 'gold' &&
          it.price === DEFAULT_PRICES[(it.tier as 'rare') || 'normal'] &&
          !it.owned,
      ),
  );
  assert.ok(
    shop.items.some((it) => it.tier === 'rare' && it.price === DEFAULT_PRICES.rare),
    'animated items are rare',
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/shop/buy`, {
        cookie: ph.cookie,
        body: { id: 'hat-propeller' },
      })
    ).json.error,
    'not_for_sale',
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: ph.cookie,
        body: { slot: 'hat', id: 'hat-propeller' },
      })
    ).status,
    403,
  );
  const custom = shop.items.find((it) => !it.builtin && it.slot === 'hat');
  assert.equal(custom.id, 'c-hat-goldene-krone');
  assert.deepEqual(
    shop.items
      .filter((it) => !it.builtin)
      .map((it) => it.id)
      .sort(),
    ['c-glasses-lupe', 'c-hat-goldene-krone'],
    'broken image skipped, the back side is no item',
  );
  const img = await fetch(`${srv.P}${custom.url}`);
  const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
  assert.ok(meta.width <= 48 && meta.height <= 20, `pixel size ${meta.width}x${meta.height}`);
  // back sides: the own picture for the crown, none for the glasses (invisible from behind)
  assert.match(custom.back, /^\/media\/items\/c-hat-goldene-krone--back\.png\?v=/);
  const back = await fetch(`${srv.P}${custom.back}`);
  assert.equal(back.status, 200);
  const px = await sharp(Buffer.from(await back.arrayBuffer()))
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.deepEqual([...px.data.subarray(0, 3)], [255, 0, 0], 'the red back picture');
  assert.equal(shop.items.find((it) => it.id === 'c-glasses-lupe').back, false);
  // equip
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: ph.cookie,
        body: { slot: 'hat', id: 'boots-clown' },
      })
    ).status,
    400,
    'wrong slot',
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: ph.cookie,
        body: { slot: 'hat', id: 'nope' },
      })
    ).status,
    400,
  );
  // not bought yet → can't wear it; buying costs the price of a common item once
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: ph.cookie,
        body: { slot: 'hat', id: custom.id },
      })
    ).status,
    403,
  );
  const bought = await req('POST', `${srv.P}/api/shop/buy`, {
    cookie: ph.cookie,
    body: { id: custom.id },
  });
  assert.equal(bought.status, 200);
  assert.equal(bought.json.shop.gold, 100 - DEFAULT_PRICES.normal);
  assert.equal(bought.json.shop.items.find((it) => it.id === custom.id).owned, true);
  assert.equal(
    (await req('POST', `${srv.P}/api/shop/buy`, { cookie: ph.cookie, body: { id: custom.id } }))
      .json.error,
    'owned',
  );
  const eq = await req('POST', `${srv.P}/api/profile/equip`, {
    cookie: ph.cookie,
    body: { slot: 'hat', id: custom.id },
  });
  assert.equal(eq.json.profile.equip.hat, custom.id);
  assert.equal(
    (await req('POST', `${srv.P}/api/shop/buy`, { cookie: ph.cookie, body: { id: 'boots-clown' } }))
      .status,
    200,
  );
  assert.equal(
    (await req('POST', `${srv.P}/api/shop/buy`, { cookie: ph.cookie, body: { id: 'boots-gold' } }))
      .status,
    200,
  );
  const broke = await req('POST', `${srv.P}/api/shop/buy`, {
    cookie: ph.cookie,
    body: { id: 'hat-top' },
  });
  assert.equal(broke.json.error, 'not_enough', '100 gold = three items');
  await req('POST', `${srv.P}/api/profile/equip`, {
    cookie: ph.cookie,
    body: { slot: 'boots', id: 'boots-clown' },
  });
  const r = await host.wait(
    (m) => m.t === 'room' && m.players.find((p) => p.id === ph.pid)?.equip?.boots === 'boots-clown',
    3000,
    'equip on TV',
  );
  assert.equal(r.players.find((p) => p.id === ph.pid).equip.hat, custom.id);
  const off = await req('POST', `${srv.P}/api/profile/equip`, {
    cookie: ph.cookie,
    body: { slot: 'hat', id: null },
  });
  assert.deepEqual(off.json.profile.equip, { boots: 'boots-clown' });
  // titles: only unlocked achievements
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/title`, {
        cookie: ph.cookie,
        body: { key: 'core:first_win' },
      })
    ).status,
    403,
  );
  host.send({ t: 'settings', gameId: 'quiz' });
  const s = await host.wait((m) => m.t === 'settings' && m.gameId === 'quiz');
  host.send({
    t: 'start',
    gameId: 'quiz',
    settings: {
      rounds: 1,
      answerTime: 10,
      sets: s.schema.find((f) => f.key === 'sets').options.map((o) => o.value),
    },
  });
  await host.game('intro');
  host.send({ t: 'next' });
  await host.game('question');
  host.send({ t: 'next' }); // reveal
  host.send({ t: 'next' }); // scores
  await host.game('scores', () => true, 8000);
  host.send({ t: 'next' });
  await host.view('podium', 8000); // first game → "Frischling"
  host.send({ t: 'lobby' });
  const mine = (await req('GET', `${srv.P}/api/profile/details`, { cookie: ph.cookie })).json;
  assert.ok(mine.achievements.some((x) => x.key === 'core:first_game' && x.unlocked));
  const tt = await req('POST', `${srv.P}/api/profile/title`, {
    cookie: ph.cookie,
    body: { key: 'core:first_game' },
  });
  assert.equal(tt.json.profile.title.key, 'core:first_game');
  assert.ok(tt.json.profile.title.text.length > 2);
  ph.ws.close();
  host.close();
});

test('emotes carry emotions for the avatars', async () => {
  assert.deepEqual(parseEmojiEmote('😂'), { value: '😂', emotion: 'laughing' });
  assert.deepEqual(parseEmojiEmote('❤️'), { value: '❤️', emotion: 'happy' });
  assert.deepEqual(
    parseEmojiEmote('🦄'),
    { value: '🦄', emotion: null },
    'unknown emoji: no reaction',
  );
  assert.deepEqual(parseEmojiEmote('🦄=angry'), { value: '🦄', emotion: 'angry' });
  assert.deepEqual(parseEmojiEmote('😂=none'), { value: '😂', emotion: null });
  assert.equal(parseEmojiEmote('😂=dancing').emotion, null, 'unknown emotions are ignored');
  assert.equal(imageEmoteEmotion('lol@laughing'), 'laughing');
  assert.equal(imageEmoteEmotion('angry/grr'), 'angry');
  assert.equal(imageEmoteEmotion('party parrot'), null);
  assert.equal(imageEmoteName('angry/grr@angry'), 'grr');
  // the room sends them to the TV (the tests' emotes.json: 😂,🔥)
  const host = await openHost(srv);
  await host.opened;
  const room = await host.wait((m) => m.t === 'room');
  assert.deepEqual(
    room.emotes.map((e) => e.emotion),
    ['laughing', 'proud'],
  );
  host.close();
});

test(
  'changing the look mid-game (e.g. while waiting in Quiz Poker)',
  { timeout: 60_000 },
  async () => {
    const { host, phones } = await setupTable(srv, ['Pokerface', 'Zocker']);
    const [a, b] = phones;
    const sets = (await schemaOf(host, 'poker'))
      .find((f) => f.key === 'sets')
      .options.map((o) => o.value);
    host.send({
      t: 'start',
      gameId: 'poker',
      settings: {
        startChips: 1000,
        bigBlind: 50,
        blindEvery: 1,
        maxHands: 1,
        guessTime: 30,
        actionTime: 30,
        sets,
      },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    await host.game('table', (d) => d.phase === 'guess', 10000, 'guess phase');
    // Pokerface waits for the others: new selfie, a laughing selfie, a hat and boots
    const png = await sharp({
      create: { width: 160, height: 160, channels: 3, background: '#aa3366' },
    })
      .png()
      .toBuffer();
    assert.equal(
      (await req('POST', `${srv.P}/api/profile/image`, { cookie: a.cookie, raw: true, body: png }))
        .status,
      200,
    );
    assert.equal(
      (
        await req('POST', `${srv.P}/api/profile/image?face=laughing`, {
          cookie: a.cookie,
          raw: true,
          body: png,
        })
      ).status,
      200,
    );
    for (const id of ['hat-top', 'boots-gold'])
      assert.equal(
        (await req('POST', `${srv.P}/api/shop/buy`, { cookie: a.cookie, body: { id } })).status,
        200,
      );
    assert.equal(
      (
        await req('POST', `${srv.P}/api/profile/equip`, {
          cookie: a.cookie,
          body: { slot: 'hat', id: 'hat-top' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await req('POST', `${srv.P}/api/profile/equip`, {
          cookie: a.cookie,
          body: { slot: 'boots', id: 'boots-gold' },
        })
      ).status,
      200,
    );
    const upd = await host.wait(
      (m) =>
        m.t === 'room' &&
        m.phase === 'game' &&
        m.players.find((p) => p.id === a.pid)?.equip?.boots === 'boots-gold',
      3000,
      'looks on the TV mid-game',
    );
    const me = upd.players.find((p) => p.id === a.pid);
    assert.equal(me.equip.hat, 'hat-top');
    assert.match(me.avatar, /v=\d+$/);
    assert.match(me.faces.laughing, /laughing\.png/);
    assert.ok(me.playing, 'still a participant');
    // the hand goes on as usual: both guess and call down to the showdown
    a.ws.send({ t: 'game', a: 'guess', value: 10 });
    b.ws.send({ t: 'game', a: 'guess', value: 20 });
    const done = new Set();
    for (;;) {
      const d = await host.game(
        'table',
        (x) =>
          (x.phase === 'bet' && x.turn && !done.has(`${x.turn.pid}${x.turn.endsAt}`)) ||
          x.phase === 'showdown' ||
          x.phase === 'win',
        15000,
        'turn or result',
      );
      if (d.phase === 'showdown' || d.phase === 'win') break;
      done.add(`${d.turn.pid}${d.turn.endsAt}`);
      phones.find((p) => p.pid === d.turn.pid)!.ws.send({ t: 'game', a: 'act', action: 'call' });
    }
    // the hand was played to the end and the game carries on with the next one
    host.send({ t: 'next' });
    const next = await host.game(
      'table',
      (x) => x.hand === 2 && x.phase === 'guess',
      10000,
      'hand 2',
    );
    assert.ok(
      next.seats.every((x) => x.inHand),
      'both players are dealt in again',
    );
    host.send({ t: 'abort' });
    for (const ph of phones) ph.ws.close();
    host.close();
  },
);

test('pre-rendered music: audio files with ranges, cached for good; unknown names are 404', async () => {
  // a file as npm run music writes it (public/music is not in git: the folder may be empty)
  const dir = path.join(import.meta.dirname, '..', 'public', 'music');
  const name = `zzTest${process.pid}.0123456789.webm`;
  const file = path.join(dir, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, Buffer.from('0123456789'));
  try {
    const part = await fetch(`${srv.P}/music/${name}`, { headers: { range: 'bytes=2-5' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-type'), 'audio/webm');
    assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
    assert.match(part.headers.get('cache-control') ?? '', /immutable/);
    assert.equal(await part.text(), '2345');
    const whole = await fetch(`${srv.P}/music/${name}`);
    assert.equal(whole.status, 200);
    assert.equal(await whole.text(), '0123456789');
  } finally {
    fs.rmSync(file);
  }
  for (const bad of ['nothere.0123456789.webm', '..%2Fpackage.json', '.gitkeep', 'x.mp3'])
    assert.equal((await fetch(`${srv.P}/music/${bad}`)).status, 404, bad);
});
