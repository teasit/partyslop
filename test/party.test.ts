// The Slop-Party: its rules (server/party.ts) and a whole party on the server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Party, botsFor, partyFit, type PartyCrowd, type PartyGame } from '../server/party.ts';
import {
  req,
  startServer,
  setupTable,
  joinPhone,
  type Client,
  type Msg,
  type Phone,
  type TestServer,
} from './helpers.ts';

// ------------------------------------------------------------ the rules

const game = (o: Partial<PartyGame> = {}): PartyGame => ({
  id: 'g',
  minPlayers: 2,
  maxPlayers: 8,
  untranslated: false,
  solo: false,
  motion: false,
  ...o,
});
const crowd = (people: number, o: Partial<PartyCrowd> = {}): PartyCrowd => ({
  people,
  motion: true,
  teams: null,
  teamCount: 2,
  ...o,
});
const single = (id: string) => ({ id, team: null, single: { bots: 0, perTeam: null } });
const inTeams = (id: string) => ({ id, single: null, team: { bots: 0, perTeam: [0, 0] } });
const rank = (...ids: string[]) => ids.map((id, i) => ({ id, rank: i + 1 }));
const noBots = () => false;
const points = (p: Party) => Object.fromEntries(p.standings().map((s) => [s.id, s.points]));

test('points: 3, 2, 1 by place, ties share it, a tie of all gives nothing', () => {
  const p = new Party(5, 0);
  p.score({ ranking: rank('a', 'b', 'c', 'd'), isBot: noBots, teams: null });
  assert.deepEqual(points(p), { a: 3, b: 2, c: 1, d: 0 });
  p.score({
    ranking: [
      { id: 'a', rank: 1 },
      { id: 'b', rank: 1 },
      { id: 'c', rank: 3 },
    ],
    isBot: noBots,
    teams: null,
  });
  assert.deepEqual(points(p), { a: 6, b: 5, c: 2, d: 0 });
  const all = ['a', 'b', 'c'].map((id) => ({ id, rank: 1 }));
  p.score({ ranking: all, isBot: noBots, teams: null });
  assert.deepEqual(points(p), { a: 6, b: 5, c: 2, d: 0 });
  assert.ok(p.standings().every((s) => s.last === 0));
  assert.equal(p.done, 3, 'a round without a winner counts');
});

test('points: bots only fill up, the places are those of the people', () => {
  const p = new Party(5, 0);
  const isBot = (id: string) => id.startsWith('bot');
  p.score({ ranking: rank('bot1', 'a', 'bot2', 'b'), isBot, teams: null });
  assert.deepEqual(points(p), { a: 3, b: 2 });
});

test('table: equal points – more rounds won is better, else the place is shared', () => {
  const p = new Party(5, 0);
  p.score({ ranking: rank('a', 'b', 'c'), isBot: noBots, teams: null });
  p.score({ ranking: rank('d', 'b', 'c'), isBot: noBots, teams: null });
  p.score({ ranking: rank('x', 'y', 'a'), isBot: noBots, teams: null });
  // a 4 points and one win, b 4 points without; d and x 3 points and one win
  assert.deepEqual(
    p.standings().map((s) => [s.id, s.rank]),
    [
      ['a', 1],
      ['b', 2],
      ['d', 3],
      ['x', 3],
      ['c', 5],
      ['y', 5],
    ],
  );
});

test('team games without party teams: the place of the team counts for each member', () => {
  const p = new Party(5, 0);
  const of = (id: string) => (['a', 'b'].includes(id) ? 0 : 1);
  p.score({
    ranking: [
      { id: 'a', rank: 1 },
      { id: 'b', rank: 1 },
      { id: 'c', rank: 3 },
      { id: 'd', rank: 3 },
    ],
    isBot: noBots,
    teams: {
      of,
      scores: [
        { id: 0, score: 9 },
        { id: 1, score: 4 },
      ],
    },
  });
  assert.deepEqual(points(p), { a: 3, b: 3, c: 2, d: 2 });
});

test('party teams: team games count for the team only, the others for the players only', () => {
  const p = new Party(5, 2);
  const isBot = (id: string) => id === 'bot';
  const of = (id: string) => (id === 'a' ? 1 : 0);
  const scores = [
    { id: 0, score: 1 },
    { id: 1, score: 8 },
  ];
  p.score({ ranking: rank('a', 'b', 'c'), isBot, teams: { of, scores } });
  assert.deepEqual(points(p), { a: 0, b: 0, c: 0 });
  assert.deepEqual(
    p.teamStandings()!.map((t) => [t.id, t.points]),
    [
      [1, 3],
      [0, 2],
    ],
  );
  p.score({ ranking: rank('b', 'a', 'c'), isBot, teams: null });
  assert.deepEqual(points(p), { a: 2, b: 3, c: 1 });
  assert.deepEqual(
    p.teamStandings()!.map((t) => [t.id, t.points, t.last]),
    [
      [1, 3, 0],
      [0, 2, 0],
    ],
  );
  // nobody of team 1 was in this one: a bot stood in, that is worth nothing
  p.score({
    ranking: rank('bot', 'b'),
    isBot,
    teams: { of: (id) => (id === 'bot' ? 1 : 0), scores },
  });
  assert.deepEqual(
    p.teamStandings()!.map((t) => [t.id, t.points]),
    [
      [0, 5],
      [1, 3],
    ],
  );
});

test('bots: as many as the game needs, none if there are too many people', () => {
  const bots = (g: PartyGame, c: PartyCrowd, team = false) => {
    const r = botsFor(g, c, team);
    return 'unfit' in r ? r.unfit : r.bots;
  };
  assert.equal(bots(game({ minPlayers: 4 }), crowd(2)), 2);
  assert.equal(bots(game({ minPlayers: 1 }), crowd(1)), 1, 'nobody plays alone');
  assert.equal(bots(game({ maxPlayers: 6 }), crowd(6)), 0);
  assert.equal(bots(game({ maxPlayers: 6 }), crowd(7)), 'tooMany');
  const taboo = game({ minPlayers: 4, maxPlayers: 24, teams: { min: 2, max: 4, minPerTeam: 2 } });
  assert.equal(bots(taboo, crowd(5, { teamCount: 3 }), true), 1);
});

test('bots: uneven party teams are filled up, nobody changes teams', () => {
  const two = game({ maxPlayers: 8, teams: { min: 2, max: 2, minPerTeam: 1 } });
  const at = (g: PartyGame, ...teams: number[]) =>
    botsFor(
      g,
      crowd(
        teams.reduce((a, n) => a + n, 0),
        { teams },
      ),
      true,
    );
  assert.deepEqual(at(two, 2, 1), { bots: 0, perTeam: [0, 0] }, 'one person more is fine');
  assert.deepEqual(at(two, 4, 1), { bots: 2, perTeam: [0, 2] });
  assert.deepEqual(at(two, 5, 3), { unfit: 'teams' }, 'no seat for the bot');
  assert.deepEqual(at(two, 2, 2, 2), { unfit: 'teams' }, 'a game for exactly two teams');
  const pairs = game({ maxPlayers: 4, teams: { min: 1, max: 4, maxPerTeam: 2, optional: true } });
  assert.deepEqual(at(pairs, 3, 1), { unfit: 'teams' });
});

test('which games fit: the reason for those that do not', () => {
  const why = (g: PartyGame, c: PartyCrowd) => {
    const r = partyFit(g, c, false);
    return 'unfit' in r ? r.unfit : null;
  };
  assert.equal(why(game(), crowd(3)), null);
  assert.equal(why(game({ untranslated: true }), crowd(3)), 'untranslated');
  assert.equal(why(game({ solo: true }), crowd(3)), 'solo');
  assert.equal(why(game({ motion: true }), crowd(3, { motion: false })), 'motion');
  assert.equal(why(game(), crowd(9)), 'tooMany');
  // teams are the lobby's choice: with three party teams still everybody against everybody
  const memory = game({ maxPlayers: 16, teams: { min: 2, max: 2, optional: true } });
  const fit = partyFit(memory, crowd(6, { teams: [2, 2, 2] }), false);
  assert.ok(!('unfit' in fit) && fit.team === null && fit.single);
});

test('draw: no game twice before the others, never the same one right again', () => {
  for (let seed = 0; seed < 50; seed++) {
    let n = seed;
    const rnd = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
    const p = new Party(15, 0, rnd);
    const pool = ['a', 'b', 'c'].map(single);
    const ids = Array.from({ length: 9 }, () => p.draw(pool)!.gameId);
    for (let i = 0; i < 9; i += 3) assert.equal(new Set(ids.slice(i, i + 3)).size, 3, String(ids));
    for (let i = 1; i < 9; i++) assert.notEqual(ids[i], ids[i - 1], String(ids));
  }
  const p = new Party(3, 0);
  assert.equal(p.draw([single('a')])!.gameId, 'a');
  assert.equal(p.draw([single('a')])!.gameId, 'a', 'the only one comes again');
  assert.equal(p.draw([]), null);
});

test('draw: with party teams, team games and the others take turns', () => {
  const p = new Party(4, 2);
  const pool = [inTeams('t1'), inTeams('t2'), single('s1'), single('s2')];
  const kinds: boolean[] = [];
  for (let i = 0; i < 4; i++) {
    const { team } = p.draw(pool)!;
    kinds.push(team);
    const teams = { of: () => 0, scores: [] };
    p.score({ ranking: rank('a', 'b'), isBot: noBots, teams: team ? teams : null });
  }
  assert.deepEqual(kinds, [true, false, true, false]);
  assert.equal(p.draw(pool), null, 'all rounds are played');
  // only one kind in the pool: that one
  assert.equal(new Party(3, 2).draw([single('s1')])!.team, false);
  // one that can be played either way: in teams
  const either = { ...inTeams('e'), single: single('e').single };
  assert.equal(new Party(3, 2).draw([either])!.team, true);
});

test('honours: extra gold by place, only after the last round and never for one person alone', () => {
  const noTeam = () => null;
  const p = new Party(3, 0);
  const round = (...ids: string[]) =>
    p.score({ ranking: rank(...ids), isBot: noBots, teams: null });
  round('a', 'b', 'c', 'd');
  round('a', 'b', 'c', 'd');
  assert.equal(p.honours(noTeam), null, 'not over yet');
  round('a', 'b', 'c', 'd');
  assert.deepEqual(p.honours(noTeam), {
    winners: ['a'],
    team: null,
    // (no point, no place on the podium)
    gold: new Map([
      ['a', 100],
      ['b', 50],
      ['c', 25],
    ]),
  });

  const alone = new Party(1, 0);
  alone.score({ ranking: rank('a', 'bot'), isBot: (id) => id === 'bot', teams: null });
  assert.equal(alone.honours(noTeam), null);
  const tied = new Party(1, 0);
  tied.score({
    ranking: ['a', 'b'].map((id) => ({ id, rank: 1 })),
    isBot: noBots,
    teams: null,
  });
  assert.deepEqual(tied.honours(noTeam), { winners: [], team: null, gold: new Map() });
});

test('honours: 50 for each member of the winning team, who has a place gets the higher one', () => {
  const p = new Party(2, 2);
  const of = (id: string) => ({ a: 0, b: 1, c: 0, d: 1 })[id] ?? null;
  const ranking = rank('a', 'b', 'c', 'd');
  const scores = [
    { id: 0, score: 5 },
    { id: 1, score: 2 },
  ];
  p.score({ ranking, isBot: noBots, teams: { of, scores } });
  p.score({ ranking, isBot: noBots, teams: null });
  assert.deepEqual(p.honours(of), {
    winners: ['a'],
    team: 0,
    gold: new Map([
      ['a', 100],
      ['b', 50],
      ['c', 50],
    ]),
  });
  // equal teams: none has won
  const even = new Party(1, 2);
  even.score({ ranking, isBot: noBots, teams: null });
  assert.equal(even.honours(of)!.team, null);
});

// ------------------------------------------------------------ on the server

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

const isRoom = (pred: (m: Msg) => boolean) => (m: Msg) => m.t === 'room' && pred(m);
const people = (m: Msg) => m.players.filter((p: Msg) => !p.bot);
const bots = (m: Msg) => m.players.filter((p: Msg) => p.bot);
const between = (round: number) =>
  isRoom(
    (m) => m.phase === 'party' && m.party?.round === round && !!m.party.next && !bots(m).length,
  );

/** What a profile knows about itself. */
const details = async (p: Phone) =>
  (await req('GET', `${srv.P}/api/profile/details`, { cookie: p.cookie })).json;

/** Sets the party up and starts it; the room between the rounds. */
async function startParty(host: Client, setup: object): Promise<Msg> {
  host.send({ t: 'party', a: 'setup', on: true, ...setup });
  await host.wait(isRoom((m) => m.partySetup.on));
  host.send({ t: 'party', a: 'start' });
  return host.wait(between(1), 5000, 'the first draw');
}

/** Plays the drawn quiz to its end: the phones guess in the order of `phones` (the first is right). */
async function playQuiz(host: Client, phones: Phone[]) {
  host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10 } });
  await host.game('intro');
  host.send({ t: 'next' });
  await phones[0].ws.game('question');
  for (const [i, p] of phones.entries())
    p.ws.send({ t: 'game', a: 'answer', value: 10 ** (i * 3) });
}

/** The reveal and the podium come after everybody answered; "next" only skips the waiting. */
async function toPodium(host: Client): Promise<Msg> {
  const skip = setInterval(() => host.send({ t: 'game', a: 'next' }), 300);
  try {
    return await host.wait(
      isRoom((m) => m.phase === 'podium'),
      20_000,
      'podium',
    );
  } finally {
    clearInterval(skip);
  }
}

test('the setup is checked, only the VIP decides', async () => {
  const { host, phones, room } = await setupTable(srv, ['Pia', 'Paul']);
  assert.equal(room.party, null);
  assert.equal(room.partySetup.on, false);
  const beta = room.games.filter((g: Msg) => g.beta).map((g: Msg) => g.id);
  assert.ok(beta.length && !beta.some((id: string) => room.partySetup.pool.includes(id)));
  assert.equal(room.partySetup.pool.length + beta.length, room.games.length);

  phones[0].ws.send({ t: 'party', a: 'setup', on: true });
  phones[0].ws.send({ t: 'vip', cmd: { t: 'party', a: 'setup', on: true } });
  host.send({ t: 'party', a: 'start' });
  host.send({
    t: 'party',
    a: 'setup',
    rounds: 99,
    teams: 7,
    pool: ['quiz', 'nope', 3, 'quiz', 'taboo'],
  });
  const m = await host.wait(isRoom((x) => x.partySetup.rounds === 15));
  assert.equal(m.partySetup.on, false);
  assert.equal(m.party, null);
  assert.equal(m.partySetup.teams, 0);
  assert.deepEqual(m.partySetup.pool, ['quiz', 'taboo']);
  // an empty pool: no party
  host.send({ t: 'party', a: 'setup', on: true, pool: [] });
  host.send({ t: 'party', a: 'start' });
  // the phones know about it, and what the games of the pool need
  host.send({ t: 'party', a: 'setup', rounds: 4, pool: ['quiz', 'golf'] });
  const told = await phones[0].ws.wait(isRoom((x) => x.partyRounds === 4));
  assert.deepEqual(told.selectedNeeds, ['motion']);
  host.send({ t: 'party', a: 'setup', on: false });
  await phones[0].ws.wait(isRoom((x) => !x.partyRounds && !x.selectedNeeds.length));
  const e = await host.wait((x) => x.t === 'error');
  assert.equal(e.key, 'errors.partyNoGame');
  host.close();
});

test('a whole party: rounds, table, a broken off game, a late guest, the end', async () => {
  const { host, phones, room } = await setupTable(srv, ['Mia', 'Max']);
  host.send({ t: 'addBot' });
  await host.wait(isRoom((m) => bots(m).length === 1));
  const first = await startParty(host, { rounds: 3, pool: ['quiz'] });
  assert.equal(first.party.next.gameId, 'quiz');
  assert.equal(first.selectedGame, 'quiz');
  assert.equal(first.party.next.bots, 0);
  assert.deepEqual(
    first.party.players.map((s: Msg) => s.points),
    [0, 0],
  );
  await phones[0].ws.wait((m) => m.t === 'view' && m.view.screen === 'party');

  // only the drawn game starts; no other is selected, no bot is added by hand
  host.send({ t: 'start', gameId: 'stroop', settings: {} });
  host.send({ t: 'select', gameId: 'stroop' });
  host.send({ t: 'addBot' });
  host.send({ t: 'lobby' });

  // broken off: the round doesn't count
  host.send({ t: 'start', gameId: 'quiz' });
  const running = await host.wait(isRoom((m) => m.phase === 'game'));
  assert.equal(running.gameId, 'quiz');
  assert.equal(bots(running).length, 0);
  host.send({ t: 'abort' });
  const again = await host.wait(between(1), 5000, 'the same round');
  assert.ok(again.party.players.every((s: Msg) => s.points === 0));

  const mia = phones[0].pid;
  const max = phones[1].pid;
  await playQuiz(host, phones);
  const late = await joinPhone(srv, room.code, 'Lea');
  const podium = await toPodium(host);
  assert.equal(podium.party.round, 1);
  const got = new Map(podium.party.players.map((s: Msg) => [s.id, s.points]));
  assert.deepEqual([got.get(mia), got.get(max)].sort(), [2, 3]);
  host.send({ t: 'next' });
  const second = await host.wait(between(2), 5000, 'round 2');
  const lea = second.party.players.find((s: Msg) => s.id === late.pid);
  assert.equal(lea.points, 0, 'who comes later starts at 0');

  // round 2: the audience of round 1 plays along, the points add up
  await playQuiz(host, [...phones, late]);
  await toPodium(host);
  host.send({ t: 'next' });
  const third = await host.wait(between(3), 5000, 'round 3');
  const sum = (m: Msg) => m.party.players.reduce((n: number, s: Msg) => n + s.points, 0);
  assert.ok(sum(third) >= sum(second) + 5, 'three places: 3 + 2 + 1, or 3 + 3 + 1 …');

  // gone, but still in the table
  phones[1].ws.close();
  const gone = await host.wait(
    isRoom((m) => m.players.some((p: Msg) => p.id === max && !p.online)),
  );
  assert.ok(gone.party.players.some((s: Msg) => s.id === max));

  // the last round: the ceremony with the extra gold, the final table, then back to the lobby
  await playQuiz(host, [phones[0], late]);
  await toPodium(host);
  const before = (await details(phones[0])).gold;
  host.send({ t: 'next' });
  const { view } = await host.wait((m) => m.t === 'view' && !!m.view?.party, 5000, 'the ceremony');
  assert.equal(view.screen, 'podium');
  assert.equal(view.ranking.length, 3, 'also who left');
  const mine = await phones[0].ws.wait((m) => m.t === 'view' && !!m.view?.party);
  assert.equal(mine.view.screen, 'result');
  assert.equal(mine.view.gold, view.party.gold[mia]);
  assert.ok(mine.view.gold > 0);
  const now = await details(phones[0]);
  assert.equal(now.gold, before + mine.view.gold, 'paid on top of the gold of the game');
  assert.equal(
    now.achievements.find((a: Msg) => a.key === 'core:party_win').unlocked,
    mine.view.rank === 1,
    'the achievement is for the winners',
  );
  host.send({ t: 'next' });
  const over = await host.wait(isRoom((m) => m.phase === 'party' && m.party.over));
  assert.equal(over.party.next, null);
  assert.equal(over.party.round, 3);
  assert.equal(over.party.players[0].rank, 1);
  host.send({ t: 'next' });
  const end = await host.wait(isRoom((m) => m.phase === 'lobby'));
  assert.equal(end.party, null);
  assert.equal(end.partySetup.on, true, 'the setup stays');
  assert.equal((await details(phones[0])).gold, now.gold, 'paid once');
  host.close();
});

test('the host ends the party early', async () => {
  const { host, phones } = await setupTable(srv, ['Eva', 'Emil']);
  const gold = () => Promise.all(phones.map(async (p) => (await details(p)).gold));
  const before = await gold();
  await startParty(host, { pool: ['quiz'] });
  host.send({ t: 'start', gameId: 'quiz' });
  await host.wait(isRoom((m) => m.phase === 'game'));
  host.send({ t: 'party', a: 'end' });
  const end = await host.wait(isRoom((m) => m.phase === 'lobby'));
  assert.equal(end.party, null);
  // no prizes for a party that wasn't played to its end
  assert.deepEqual(await gold(), before);
  host.close();
});

test('bots fill up a game that needs more people and go again', async () => {
  const { host } = await setupTable(srv, ['Udo', 'Uta']);
  const m = await startParty(host, { pool: ['taboo'] });
  assert.equal(m.party.next.team, true);
  assert.equal(m.party.next.bots, 2);
  host.send({ t: 'start', gameId: 'taboo' });
  const running = await host.wait(isRoom((x) => x.phase === 'game'));
  assert.equal(bots(running).length, 2);
  assert.equal(people(running).length, 2);
  assert.equal(running.party.players.length, 2, 'no bots in the table');
  host.send({ t: 'abort' });
  await host.wait(between(1), 5000, 'the bots are gone');
  host.close();
});

test('teams for the whole party: they stay, bots join the smaller one', async () => {
  const { host, phones } = await setupTable(srv, ['T1', 'T2', 'T3', 'T4']);
  // (one game only for teams, one never for teams: the team game comes first)
  host.send({ t: 'party', a: 'setup', on: true, teams: 2, pool: ['taboo', 'bluff'] });
  const lobby = await host.wait(isRoom((m) => m.teams.enabled && m.teams.count === 2));
  assert.equal(lobby.partySetup.teams, 2);
  // nobody waits for a game's settings to pick a team
  assert.equal(lobby.teams.picking, true);
  const team = (pid: string) => (pid === phones[3].pid ? 1 : 0);
  for (const p of phones) host.send({ t: 'setTeam', pid: p.pid, team: team(p.pid) });
  const m = await startParty(host, {});
  assert.deepEqual([m.party.next.gameId, m.party.next.team], ['taboo', true]);
  assert.equal(m.party.next.bots, 1);
  assert.equal(m.party.teams.length, 2);
  // a player can't change teams now
  phones[0].ws.send({ t: 'team', team: 1 });
  host.send({ t: 'start', gameId: 'taboo' });
  const running = await host.wait(isRoom((x) => x.phase === 'game'));
  for (const p of phones) assert.equal(running.teams.of[p.pid], team(p.pid));
  assert.deepEqual(
    bots(running).map((b: Msg) => b.team),
    [1],
  );
  host.close();
});

test('a party has settings of its own: presets of the games, the usual ones stay', async () => {
  const { host, phones, room } = await setupTable(srv, ['P1', 'P2', 'P3', 'P4']);
  const values = async (gameId: string) => {
    host.send({ t: 'settings', gameId });
    return host.wait((m) => m.t === 'settings' && m.gameId === gameId, 5000, gameId);
  };
  host.send({ t: 'setValues', gameId: 'quiz', values: { rounds: 12, answerTime: 20 } });
  host.send({ t: 'party', a: 'setup', on: true, teams: 2, pool: ['tanks'] });
  await host.wait(isRoom((m) => m.partySetup.on));
  // every preset is a setting the game has, with a value it takes
  const dir = new URL('../server/games/', import.meta.url);
  for (const g of room.games) {
    const { default: def } = await import(new URL(`${g.id}/index.ts`, dir).href);
    if (!def.party) continue;
    const got = (await values(g.id)).values;
    for (const [k, v] of Object.entries(def.party)) {
      assert.ok(k in got, `${g.id}.${k}`);
      assert.deepEqual(got[k], v, `${g.id}.${k}`);
    }
  }
  const quiz = (await values('quiz')).values;
  assert.deepEqual([quiz.rounds, quiz.answerTime], [5, 20], 'the rest as usual');

  // a game for teams or not: in teams at first, the host can change it before the round
  host.send({ t: 'party', a: 'start' });
  const m = await host.wait(between(1));
  assert.deepEqual([m.party.next.team, m.party.next.either], [true, true]);
  host.send({ t: 'teamMode', on: false });
  await host.wait(isRoom((x) => x.party?.next?.team === false));
  host.send({ t: 'setValues', gameId: 'tanks', values: { rounds: 4 } });
  host.send({ t: 'teamMode', on: true });
  await host.wait(isRoom((x) => x.party?.next?.team === true));
  assert.equal((await values('tanks')).values.rounds, 4, 'chosen in the party');
  host.send({ t: 'party', a: 'end' });
  await host.wait(isRoom((x) => x.phase === 'lobby' && !x.party));
  host.send({ t: 'party', a: 'setup', on: false });
  await host.wait(isRoom((x) => !x.partySetup.on));
  assert.equal((await values('quiz')).values.rounds, 12);
  assert.notEqual((await values('tanks')).values?.rounds, 4);
  host.close();
  for (const p of phones) p.ws.close();
});
