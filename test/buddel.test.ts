// Buddelfunk: the treasure map, what a clue may be, the bots' clues, and a game over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { schemaOf, setupTable, startServer, type Phone, type TestServer } from './helpers.ts';
import { checkClue, drawMap } from '../server/games/buddel/field.ts';
import { loadBuddelSets, parseWordFile } from '../server/games/buddel/words.ts';
import { botClue } from '../server/games/buddel/bot.ts';
import { HILLS, WORD_MAX, type Under } from '../shared/games/buddel.ts';

test('buddel: the map has 8 + 7 treasures, one badger, else stones', () => {
  const map = drawMap(3, 5);
  const n = (u: Under) => map.filter((x) => x === u).length;
  assert.equal(map.length, HILLS);
  assert.deepEqual([n(3), n(5), n('badger'), n('stone')], [8, 7, 1, 8]);
});

test('buddel: a clue is one word that is not on the field', () => {
  const open = ['Apfelbaum', 'Ei', 'Straße'];
  const error = (word: unknown, n: unknown = 1) => {
    const r = checkClue(word, n, open, 4);
    return r.ok ? null : r.error;
  };
  assert.deepEqual(checkClue('  Obst ', 2, open, 4), { ok: true, word: 'Obst', n: 2 });
  assert.equal(error('Hals-Nasen'), null, 'a hyphen is fine');
  assert.equal(error('Reise'), null, 'very short words are in everything');
  assert.equal(error(''), 'empty');
  assert.equal(error({ evil: 1 }), 'empty');
  assert.equal(error('zwei Wörter'), 'oneWord');
  assert.equal(error('x'.repeat(21)), 'oneWord');
  assert.equal(error('apfelbaum'), 'onField');
  assert.equal(error('Apfel'), 'onField', 'part of a word');
  assert.equal(error('Strassenbahn'), 'onField', 'contains "Strasse"');
  for (const n of [0, 5, 1.5, '2', null, NaN]) assert.equal(error('Obst', n), 'number', `n ${n}`);
});

test('buddel: word files, built-in words', () => {
  const r = parseWordFile(`@titel: Test\nHaus | wohnen, Dach\nBoot\n${'x'.repeat(WORD_MAX + 1)}`);
  assert.deepEqual(
    r.words.map((w) => [w.word, w.tags]),
    [
      ['Haus', ['wohnen', 'Dach']],
      ['Boot', []],
    ],
  );
  assert.equal(r.errors.length, 1);
  for (const lang of ['de', 'en']) {
    const sets = loadBuddelSets(null, lang);
    const words = sets.flatMap((s) => s.words.map((w) => w.word.toLowerCase()));
    assert.ok(words.length >= HILLS * 6, `${lang}: enough for the longest game (${words.length})`);
    assert.equal(new Set(words).size, words.length, `${lang}: no word twice`);
    assert.deepEqual(
      sets.flatMap((s) => s.errors),
      [],
    );
    for (const s of sets) for (const w of s.words) assert.ok(w.tags.length, `${w.word}: keywords`);
  }
});

test('buddel: a bot navigator avoids the badger', () => {
  const words = ['Igel', 'Kaktus', 'Wespe', 'Pfanne'];
  const hills = words.map((word) => ({ word, under: null }));
  const good = botClue(hills, [1, 1, 'stone', 'badger'], 1);
  assert.ok(good && good.n >= 1);
  const risky = botClue(hills, [1, 'badger', 'badger', 'stone'], 1);
  assert.notEqual(risky?.word, 'Stachel', 'fits the badger, too');
});

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

/** Four phones in two teams, the game past its intro. */
async function table(names: string[], rounds = 1) {
  const { host, phones, by } = await setupTable(srv, names);
  host.send({ t: 'select', gameId: 'buddel' });
  await host.wait((m) => m.t === 'room' && m.selectedGame === 'buddel');
  phones.forEach((p, i) => p.ws.send({ t: 'team', team: i < 2 ? 0 : 1 }));
  await host.wait((m) => m.t === 'room' && m.teams.of[phones[3].pid] === 1, 3000, 'teams');
  const schema = await schemaOf(host, 'buddel');
  const sets = schema.find((f: any) => f.key === 'sets').default;
  host.send({
    t: 'start',
    gameId: 'buddel',
    settings: { rounds, clueTime: 90, digTime: 90, sets },
  });
  await host.game('intro');
  host.send({ t: 'next' });
  const first = await host.game('field');
  /** the navigator and the digger of a team */
  const crew = (team: number, f: any = first) => {
    const nav = by(f.navigators[team]);
    const pids = f.teams.find((x: any) => x.id === team).members;
    return { nav, digger: phones.find((p) => pids.includes(p.pid) && p !== nav)! };
  };
  const close = () => {
    host.send({ t: 'lobby' });
    for (const p of phones) p.ws.close();
    host.close();
  };
  return { host, phones, first, crew, close };
}

const game = (p: Phone, msg: object) => p.ws.send({ t: 'game', ...msg });

test(
  'buddel: only navigators get the map; clue, point, dig, pass',
  { timeout: 30_000 },
  async () => {
    const { host, first, crew, close } = await table(['B1', 'B2', 'B3', 'B4']);
    const team = first.team;
    const other = first.teams.find((x: any) => x.id !== team).id;
    const { nav, digger } = crew(team);
    const nv = await nav.ws.game('field');
    const dv = await digger.ws.game('field');
    const map: Under[] = nv.map;
    assert.equal(map.length, HILLS);
    assert.equal(dv.map, null, 'a digger has no map');
    assert.ok(!('map' in first), 'nor has the TV');
    assert.ok(first.hills.every((h: any) => h.under === null));
    assert.deepEqual([first.left[team], first.left[other]], [8, 7]);

    // the word of a hill is no clue, and a digger can't send one
    game(nav, { a: 'clue', word: first.hills[0].word, n: 1 });
    assert.equal((await nav.ws.event((e) => e.e === 'error')).error, 'onField');
    game(digger, { a: 'clue', word: 'Qwertz', n: 1 });
    game(nav, { a: 'clue', word: 'Xylo', n: 1 });
    let f = await host.game('field', (d) => d.phase === 'dig');
    assert.deepEqual(f.turns.at(-1).clue, { word: 'Xylo', n: 1 });
    assert.equal(f.digs, 2, 'one more than announced');

    const own = map.flatMap((u, i) => (u === team ? [i] : []));
    // passing before the first dig, digging without pointing, and the navigator's taps do nothing
    game(digger, { a: 'pass' });
    game(digger, { a: 'dig', i: own[0] });
    game(nav, { a: 'mark', i: map.indexOf('badger') });
    for (const i of [-1, 24, 1.5, '3']) game(digger, { a: 'mark', i });
    game(digger, { a: 'mark', i: own[0] });
    f = await host.game('field', (d) => Object.keys(d.marks).length > 0);
    assert.equal(f.phase, 'dig');
    assert.deepEqual(f.marks, { [digger.pid]: own[0] });
    assert.ok(f.hills.every((h: any) => h.under === null));
    game(digger, { a: 'dig', i: own[0] });
    f = await host.game('field', (d) => d.hills[own[0]].under === team);
    assert.equal(f.teams.find((x: any) => x.id === team).score, 1);
    assert.equal(f.digs, 1);
    game(digger, { a: 'pass' });
    f = await host.game('field', (d) => d.phase === 'clue' && d.team === other);

    // the others dig up a treasure of the first crew: its point, and the turn is over
    const b = crew(other, f);
    game(b.nav, { a: 'clue', word: 'Ypsilon', n: 1 });
    await host.game('field', (d) => d.phase === 'dig');
    game(b.digger, { a: 'mark', i: own[1] });
    game(b.digger, { a: 'dig', i: own[1] });
    f = await host.game('field', (d) => d.phase === 'clue' && d.team === team);
    assert.equal(f.teams.find((x: any) => x.id === team).score, 2);
    assert.equal(f.left[team], 6);
    close();
  },
);

test('buddel: the badger ends the round, a cleared field pays', { timeout: 30_000 }, async () => {
  const { host, first, crew, close } = await table(['C1', 'C2', 'C3', 'C4'], 2);
  let team = first.team;
  let { nav, digger } = crew(team);
  let map: Under[] = (await nav.ws.game('field')).map;
  const digUp = async (i: number) => {
    game(digger, { a: 'mark', i });
    game(digger, { a: 'dig', i });
  };
  game(nav, { a: 'clue', word: 'Xylo', n: 2 });
  await host.game('field', (d) => d.phase === 'dig');
  await digUp(map.indexOf('badger'));
  let f = await host.game('field', (d) => d.phase === 'over');
  assert.deepEqual([f.result.reason, f.result.team], ['badger', team]);
  assert.equal(f.teams.find((x: any) => x.id === team).score, -3);
  assert.ok(
    f.hills.every((h: any) => h.under !== null),
    'the whole map is shown',
  );

  // round 2: the other crew starts, with another navigator in each crew
  host.send({ t: 'next' });
  f = await host.game('field', (d) => d.round === 2);
  assert.notEqual(f.team, team);
  assert.notDeepEqual(f.navigators, first.navigators);
  assert.equal(
    f.hills.filter((h: any) => first.hills.some((x: any) => x.word === h.word)).length,
    0,
  );
  team = f.team;
  ({ nav, digger } = crew(team, f));
  map = (await nav.ws.game('field', (d) => d.round === 2)).map;
  const own = map.flatMap((u, i) => (u === team ? [i] : []));
  game(nav, { a: 'clue', word: 'Xylo', n: 8 });
  await host.game('field', (d) => d.phase === 'dig');
  for (const i of own) await digUp(i);
  f = await host.game('field', (d) => d.phase === 'over');
  assert.deepEqual([f.result.reason, f.result.team, f.result.points[team]], ['clear', team, 11]);

  host.send({ t: 'next' });
  const pod = await host.view('podium', 5000);
  assert.deepEqual(
    pod.view.teams.map((x: any) => x.score).sort((a: number, b: number) => a - b),
    [-3, 11],
  );
  close();
});
