// SFW lobbies: 18+ content sets and shop items disappear, worn 18+ items come off, player texts are
// only censored in SFW lobbies, the moderator keeps it clean, and the admin can lock a VIP to SFW.
// Kids lobbies are SFW too, and their content sets start with only the kids content selected (it
// is left out everywhere else); the admin can mark a VIP as a kid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  openHost,
  newDevice,
  newHost,
  req,
  adminReq,
  setupTable,
  schemaOf,
  Client,
  type TestServer,
  type Msg,
} from './helpers.ts';
import { playerText } from '../server/text.ts';
import { systemPrompt, DEFAULT_PREFS } from '../server/moderator/persona.ts';
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_SHOP } from '../server/items.ts';
import { loadPromptSets } from '../server/games/quip/index.ts';
import { loadSets } from '../server/games/quiz/questions.ts';
import { loadWordSets } from '../server/games/draw/index.ts';
import { builtinDir } from '../server/content.ts';
import { nextRating } from '../shared/protocol.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer({ env: { START_GOLD: '10000' } });
});
after(async () => {
  await srv?.stop();
});

const NSFW_ITEM = 'glasses-mustache';
const sfwOf = (m: Msg) => m.t === 'room' && typeof m.sfw === 'boolean';
const ratingOf = (rating: string) => (m: Msg) => m.t === 'room' && m.rating === rating;
const setsOf = async (host: Client, gameId: string) =>
  (await schemaOf(host, gameId)).find((f: Msg) => f.key === 'sets');
const values = (opts: Msg[]) => opts.map((o: Msg) => o.value).sort();

test('player texts: censored only when asked to (SFW lobbies)', () => {
  assert.match(playerText('so ein Wichser!'), /★/, 'censored by default');
  assert.match(playerText('so ein Wichser!', 80, true), /★/);
  assert.equal(playerText('so ein Wichser!', 80, false), 'so ein Wichser!');
});

test('moderator: clean in SFW lobbies, may swear in 18+ lobbies', () => {
  const sfw = systemPrompt(DEFAULT_PREFS, 'Kritzeln', 'draw', { sfw: true });
  const adult = systemPrompt(DEFAULT_PREFS, 'Kritzeln', 'draw', { sfw: false });
  assert.match(sfw, /keine Schimpfwörter/);
  assert.doesNotMatch(sfw, /ab 18/);
  assert.match(adult, /ab 18/);
  assert.match(adult, /Flüche/);
  assert.match(
    systemPrompt(DEFAULT_PREFS, 'Kritzeln', 'draw'),
    /keine Schimpfwörter/,
    'SFW unless told otherwise',
  );
});

test('built-in 18+ content and items are marked', () => {
  const meta = (file: string) =>
    JSON.parse(fs.readFileSync(path.join(BUILTIN_SHOP, file), 'utf8')) as { nsfw?: boolean };
  assert.ok(meta(`brille/${NSFW_ITEM}.json`).nsfw);
  assert.ok(!meta('hut/hat-party.json').nsfw);
  assert.ok(
    loadPromptSets(null).some((s) => s.nsfw),
    'Pointen Duell has an 18+ set',
  );
});

test('SFW switch: 18+ sets and shop items vanish, worn items come off', async () => {
  const { host, phones, room } = await setupTable(srv, ['Sa']);
  const [a] = phones;
  assert.equal(room.sfw, false, '18+ is the default');
  assert.equal(room.sfwLocked, false);

  // 18+ lobby: the sets are offered (and selected), the item can be bought and worn
  let sets = (await schemaOf(host, 'quip')).find((f: Msg) => f.key === 'sets');
  const adultSet = sets.options.find((o: Msg) => o.nsfw);
  assert.ok(adultSet, 'the 18+ set is offered');
  assert.ok(sets.default.includes(adultSet.value));
  let shop = (await req('GET', `${srv.P}/api/shop`, { cookie: a.cookie })).json;
  assert.ok(shop.items.some((it: Msg) => it.id === NSFW_ITEM));
  assert.equal(
    (await req('POST', `${srv.P}/api/shop/buy`, { cookie: a.cookie, body: { id: NSFW_ITEM } }))
      .status,
    200,
  );
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: a.cookie,
        body: { slot: 'glasses', id: NSFW_ITEM },
      })
    ).status,
    200,
  );
  await host.wait(
    (m) =>
      m.t === 'room' && m.players.find((p: Msg) => p.id === a.pid)?.equip.glasses === NSFW_ITEM,
    3000,
    'worn',
  );

  // the host switches to SFW: the item comes off, the set and the item are gone
  host.send({ t: 'sfw', on: true });
  const r = await host.wait((m) => sfwOf(m) && m.sfw, 3000, 'sfw on');
  assert.equal(r.players.find((p: Msg) => p.id === a.pid).equip.glasses, undefined, 'taken off');
  await host.wait((m) => m.t === 'settingsChanged', 3000, 'settings reload');
  sets = (await schemaOf(host, 'quip')).find((f: Msg) => f.key === 'sets');
  assert.ok(!sets.options.some((o: Msg) => o.nsfw), 'no 18+ sets in SFW lobbies');
  assert.ok(!sets.default.includes(adultSet.value));
  shop = (await req('GET', `${srv.P}/api/shop`, { cookie: a.cookie })).json;
  assert.ok(!shop.items.some((it: Msg) => it.id === NSFW_ITEM), 'hidden completely');
  assert.equal(shop.equip.glasses, undefined);
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: a.cookie,
        body: { slot: 'glasses', id: NSFW_ITEM },
      })
    ).status,
    400,
    'cannot be worn here',
  );
  const me = (await req('GET', `${srv.P}/api/me`, { cookie: a.cookie })).json;
  assert.equal(me.profile.equip.glasses, undefined);

  // back to 18+: still owned, can be worn again
  host.send({ t: 'sfw', on: false });
  await host.wait((m) => sfwOf(m) && !m.sfw, 3000, 'sfw off');
  shop = (await req('GET', `${srv.P}/api/shop`, { cookie: a.cookie })).json;
  assert.ok(shop.items.find((it: Msg) => it.id === NSFW_ITEM)?.owned, 'still owned');
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: a.cookie,
        body: { slot: 'glasses', id: NSFW_ITEM },
      })
    ).status,
    200,
  );
  host.send({ t: 'closeLobby' });
});

test('joining a SFW lobby takes 18+ items off', async () => {
  const { host, phones } = await setupTable(srv, ['Sj']);
  const [a] = phones;
  await req('POST', `${srv.P}/api/shop/buy`, { cookie: a.cookie, body: { id: NSFW_ITEM } });
  assert.equal(
    (
      await req('POST', `${srv.P}/api/profile/equip`, {
        cookie: a.cookie,
        body: { slot: 'glasses', id: NSFW_ITEM },
      })
    ).status,
    200,
  );
  a.ws.close();
  await host.wait(
    (m) => m.t === 'room' && !m.players.find((p: Msg) => p.id === a.pid)?.online,
    3000,
    'offline',
  );

  // another lobby, already SFW
  const host2 = await openHost(srv);
  const room2 = await host2.wait((m) => m.t === 'room');
  host2.send({ t: 'sfw', on: true });
  await host2.wait((m) => sfwOf(m) && m.sfw);
  assert.equal(
    (await req('POST', `${srv.P}/api/auth`, { cookie: a.cookie, body: { code: room2.code } }))
      .status,
    200,
  );
  await req('POST', `${srv.P}/api/profile/claim`, { cookie: a.cookie, body: { id: a.pid } });
  const ws = new Client(`ws://127.0.0.1:${srv.PP}/ws`, a.cookie);
  await ws.opened;
  const r = await host2.wait(
    (m) => m.t === 'room' && m.players.some((p: Msg) => p.id === a.pid && p.online),
    3000,
    'joined',
  );
  assert.equal(r.players.find((p: Msg) => p.id === a.pid).equip.glasses, undefined);
  const me = (await req('GET', `${srv.P}/api/me`, { cookie: a.cookie })).json;
  assert.equal(me.profile.equip.glasses, undefined, 'unequipped for good');
  ws.close();
  host.send({ t: 'closeLobby' });
  host2.send({ t: 'closeLobby' });
});

test(
  'SFW: an 18+ set sent with start is dropped, player answers are censored',
  { timeout: 30_000 },
  async () => {
    const { host, phones } = await setupTable(srv, ['Ca', 'Cb', 'Cc']);
    const all = (await schemaOf(host, 'quip')).find((f: Msg) => f.key === 'sets').options;
    const adult = all.filter((o: Msg) => o.nsfw).map((o: Msg) => o.value);
    const clean = all.filter((o: Msg) => !o.nsfw).map((o: Msg) => o.value);

    const play = async (sfw: boolean) => {
      host.send({ t: 'sfw', on: sfw });
      await host.wait((m) => sfwOf(m) && m.sfw === sfw);
      // the TV still has the 18+ sets selected from before
      host.send({
        t: 'start',
        gameId: 'quip',
        settings: {
          rounds: 1,
          writeTime: 60,
          voteTime: 60,
          finalRound: false,
          sets: [...adult, clean[0]],
        },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      for (const ph of phones) {
        for (let k = 0; k < 2; k++) {
          const v = await ph.ws.game(
            'write',
            (d: Msg) => d.current && d.answered === k,
            5000,
            `${ph.name} prompt ${k}`,
          );
          ph.ws.send({ t: 'game', a: 'answer', i: v.current.i, text: `du Arschloch ${ph.name}` });
        }
      }
      const v = await host.game('vote', (d: Msg) => d.duel === 1, 8000, 'duel 1');
      host.send({ t: 'abort' });
      await host.wait((m) => m.t === 'room' && m.phase === 'lobby');
      return v;
    };

    const adultPrompts = new Set(
      loadPromptSets(null)
        .filter((x) => x.nsfw)
        .flatMap((x) => x.prompts.map((q) => q.prompt)),
    );
    const sfwVote = await play(true);
    assert.ok(
      sfwVote.prompt && !adultPrompts.has(sfwVote.prompt),
      'SFW: no 18+ prompt although the TV asked for the set',
    );
    assert.ok(
      sfwVote.options.every((o: Msg) => /★/.test(o.text) && !/Arschloch/.test(o.text)),
      'SFW: censored',
    );
    const adultVote = await play(false);
    assert.ok(
      adultVote.options.every((o: Msg) => /Arschloch/.test(o.text)),
      '18+: not censored',
    );
    host.send({ t: 'closeLobby' });
  },
);

test('admin: a VIP limited to SFW has no switch', async () => {
  const vip = await newHost(srv, 'Familie');
  const host = await openHost(srv, null, vip.cookie);
  let room = await host.wait((m) => m.t === 'room');
  assert.equal(room.sfw, false);

  const r = await adminReq(srv, 'POST', '/api/admin/sfw', { id: vip.id, on: true });
  assert.equal(r.status, 200, r.text);
  room = await host.wait((m) => sfwOf(m) && m.sfwLocked, 3000, 'locked');
  assert.equal(room.sfw, true, 'the open lobby follows at once');
  const overview = await adminReq(srv, 'GET', '/api/admin/overview');
  assert.equal(overview.json.profiles.find((p: Msg) => p.id === vip.id).sfwOnly, true);

  // the switch does nothing
  host.send({ t: 'sfw', on: false });
  host.send({ t: 'settings', gameId: 'quip' });
  const s = await host.wait((m) => m.t === 'settings' && m.gameId === 'quip');
  assert.ok(!s.schema.find((f: Msg) => f.key === 'sets').options.some((o: Msg) => o.nsfw));
  const cookie = await newDevice(srv, room.code);
  await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Kind' } });
  assert.ok(
    !(await req('GET', `${srv.P}/api/shop`, { cookie })).json.items.some((it: Msg) => it.nsfw),
  );

  // a new lobby of that VIP is SFW right away
  host.send({ t: 'closeLobby' });
  const host2 = await openHost(srv, null, vip.cookie);
  const room2 = await host2.wait((m) => m.t === 'room');
  assert.equal(room2.sfw, true);
  assert.equal(room2.sfwLocked, true);

  // lifted again
  await adminReq(srv, 'POST', '/api/admin/sfw', { id: vip.id, on: false });
  const free = await host2.wait((m) => sfwOf(m) && !m.sfwLocked, 3000, 'unlocked');
  assert.equal(free.sfw, false);
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/sfw', { id: 'nope', on: true })).status,
    404,
  );
  host2.send({ t: 'closeLobby' });
});

test('the three-state switch: 18+ → SFW → kids → 18+, never below the admin limit', () => {
  assert.equal(nextRating('adult'), 'sfw');
  assert.equal(nextRating('sfw'), 'kids');
  assert.equal(nextRating('kids'), 'adult');
  // limited to SFW: SFW ↔ kids
  assert.equal(nextRating('sfw', 'sfw'), 'kids');
  assert.equal(nextRating('kids', 'sfw'), 'sfw');
  // a kid: always kids
  assert.equal(nextRating('kids', 'kids'), 'kids');
});

test('built-in kids content: quiz questions and drawing words, never 18+', () => {
  const quiz = loadSets(builtinDir('questions'), null).filter((s) => s.kids);
  const draw = loadWordSets(null).filter((s) => s.kids);
  assert.ok(quiz.length >= 3, 'kids question sets');
  assert.ok(draw.length >= 3, 'kids word sets');
  for (const s of [...quiz, ...draw]) assert.ok(!s.nsfw, `${s.title} is not 18+`);
  for (const s of quiz) for (const q of s.questions) assert.equal(q.hints?.length, 2, q.q);
});

test('moderator: child friendly in kids lobbies', () => {
  const kids = systemPrompt(DEFAULT_PREFS, 'Kritzeln', 'draw', { sfw: true, kids: true });
  assert.match(kids, /keine Schimpfwörter/);
  assert.match(kids, /Hier spielen Kinder/);
  assert.doesNotMatch(kids, /ab 18/);
  assert.doesNotMatch(systemPrompt(DEFAULT_PREFS, 'Kritzeln', 'draw', { sfw: true }), /Kinder:/);
});

test(
  'kids lobby: only the kids sets are selected, 18+ ones are gone; elsewhere kids sets are left out',
  { timeout: 30_000 },
  async () => {
    const { host, room } = await setupTable(srv, ['Ki']);
    assert.equal(room.rating, 'adult', '18+ is the default');
    assert.equal(room.ratingFloor, 'adult');

    // 18+ and SFW: kids sets are offered, but not selected
    for (const rating of ['adult', 'sfw']) {
      if (rating !== 'adult') {
        host.send({ t: 'rating', rating });
        await host.wait(ratingOf(rating), 3000, rating);
      }
      for (const gameId of ['quiz', 'draw']) {
        const sets = await setsOf(host, gameId);
        const kids = sets.options.filter((o: Msg) => o.kids);
        assert.ok(kids.length, `${gameId}: kids sets offered (${rating})`);
        assert.ok(
          !kids.some((o: Msg) => sets.default.includes(o.value)),
          `${gameId}: kids sets not selected (${rating})`,
        );
        assert.ok(sets.default.length, `${gameId}: something is selected (${rating})`);
      }
    }

    // kids: SFW, only the kids sets selected and listed first, the others can still be ticked
    host.send({ t: 'rating', rating: 'kids' });
    const r = await host.wait(ratingOf('kids'), 3000, 'kids');
    assert.equal(r.sfw, true, 'kids lobbies are SFW');
    await host.wait((m) => m.t === 'settingsChanged', 3000, 'settings reload');
    for (const gameId of ['quiz', 'draw']) {
      const sets = await setsOf(host, gameId);
      const kids = sets.options.filter((o: Msg) => o.kids);
      assert.deepEqual(
        [...sets.default].sort(),
        values(kids),
        `${gameId}: only kids sets selected`,
      );
      assert.ok(!sets.options.some((o: Msg) => o.nsfw), `${gameId}: no 18+ sets`);
      assert.ok(
        sets.options.some((o: Msg) => !o.kids),
        `${gameId}: the others stay available`,
      );
      assert.ok(
        sets.options.slice(0, kids.length).every((o: Msg) => o.kids),
        'kids sets first',
      );
    }
    // a game without kids content keeps its (SFW) selection
    const quip = await setsOf(host, 'quip');
    assert.ok(quip.default.length && !quip.options.some((o: Msg) => o.nsfw));

    // started without a choice: the kids sets
    host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1 } });
    await host.game('intro');
    host.send({ t: 'abort' });
    await host.wait((m) => m.t === 'room' && m.phase === 'lobby');
    host.send({ t: 'settings', gameId: 'quiz' });
    let s = await host.wait((m) => m.t === 'settings' && m.gameId === 'quiz');
    const kidsQuiz = values(
      s.schema.find((f: Msg) => f.key === 'sets').options.filter((o: Msg) => o.kids),
    );
    assert.deepEqual([...s.values.sets].sort(), kidsQuiz);
    assert.equal(s.values.rounds, 1);

    // back to 18+: the kids choice doesn't carry over, the other settings do
    host.send({ t: 'rating', rating: 'adult' });
    await host.wait(ratingOf('adult'), 3000, 'adult');
    host.send({ t: 'settings', gameId: 'quiz' });
    s = await host.wait((m) => m.t === 'settings' && m.gameId === 'quiz');
    assert.ok(!s.values.sets.some((v: string) => kidsQuiz.includes(v)), 'kids sets left out again');
    assert.equal(s.values.rounds, 1, 'rounds kept');
    host.send({ t: 'closeLobby' });
  },
);

test('admin: a VIP marked as a kid always hosts kids lobbies', async () => {
  const vip = await newHost(srv, 'Kinderzimmer');
  const host = await openHost(srv, null, vip.cookie);
  let room = await host.wait((m) => m.t === 'room');
  assert.equal(room.rating, 'adult');

  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/rating', { id: vip.id, rating: 'kids' })).status,
    200,
  );
  room = await host.wait(ratingOf('kids'), 3000, 'kids at once');
  assert.equal(room.ratingFloor, 'kids');
  assert.equal(room.sfw, true);
  assert.equal(room.sfwLocked, true);
  const prof = (await adminReq(srv, 'GET', '/api/admin/overview')).json.profiles.find(
    (p: Msg) => p.id === vip.id,
  );
  assert.equal(prof.kid, true);
  assert.equal(prof.sfwOnly, true);

  // no way out of kids
  host.send({ t: 'rating', rating: 'adult' });
  host.send({ t: 'sfw', on: false });
  host.send({ t: 'rating', rating: 'sfw' });
  const sets = await setsOf(host, 'quiz');
  assert.deepEqual(values(sets.options.filter((o: Msg) => o.kids)), [...sets.default].sort());
  host.send({ t: 'closeLobby' });

  // limited to SFW instead: kids may still be chosen, 18+ not
  await adminReq(srv, 'POST', '/api/admin/rating', { id: vip.id, rating: 'sfw' });
  const host2 = await openHost(srv, null, vip.cookie);
  room = await host2.wait((m) => m.t === 'room');
  assert.equal(room.rating, 'sfw');
  assert.equal(room.ratingFloor, 'sfw');
  host2.send({ t: 'rating', rating: 'kids' });
  await host2.wait(ratingOf('kids'), 3000, 'kids chosen');
  host2.send({ t: 'rating', rating: 'adult' });
  host2.send({ t: 'rating', rating: 'sfw' });
  await host2.wait(ratingOf('sfw'), 3000, 'back to SFW, not 18+');

  // lifted: the lobby is what the host chose
  await adminReq(srv, 'POST', '/api/admin/rating', { id: vip.id, rating: 'adult' });
  room = await host2.wait((m) => m.t === 'room' && m.ratingFloor === 'adult', 3000, 'lifted');
  assert.equal(room.rating, 'sfw');
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/rating', { id: vip.id, rating: 'teen' })).status,
    400,
  );
  assert.equal(
    (await adminReq(srv, 'POST', '/api/admin/rating', { id: 'nope', rating: 'kids' })).status,
    404,
  );
  host2.send({ t: 'closeLobby' });
});
