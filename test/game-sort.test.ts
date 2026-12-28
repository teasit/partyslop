// The order of the lobby's game list (client/js/common/game-sort.ts), and what the games say about
// themselves for it (GameDef.minutes / difficulty).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sortGames, type GameSort } from '../client/js/common/game-sort.ts';
import type { GameInfo } from '../shared/protocol.ts';
import { openHost, startServer, type Msg, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

const game = (name: string, minutes: number, difficulty: GameInfo['difficulty']) => ({
  name,
  minutes,
  difficulty,
});
const games = [
  game('Zeitstrahl', 12, 2),
  game('Übergepäck', 8, 2),
  game('Besiedeln', 60, 3),
  game('Vollgas', 8, 1),
];
const names = (by: GameSort['by'], down = false) =>
  sortGames(games, { by, down }, 'de').map((g) => g.name);

test('game sort: standard keeps the order of the server', () => {
  assert.deepEqual(
    names('standard'),
    games.map((g) => g.name),
  );
});

test('game sort: by name, umlauts in their place, both ways', () => {
  const up = ['Besiedeln', 'Übergepäck', 'Vollgas', 'Zeitstrahl'];
  assert.deepEqual(names('name'), up);
  assert.deepEqual(names('name', true), up.reverse());
});

test('game sort: by length and difficulty, equal ones A to Z in both directions', () => {
  assert.deepEqual(names('minutes'), ['Übergepäck', 'Vollgas', 'Zeitstrahl', 'Besiedeln']);
  assert.deepEqual(names('minutes', true), ['Besiedeln', 'Zeitstrahl', 'Übergepäck', 'Vollgas']);
  assert.deepEqual(names('difficulty'), ['Vollgas', 'Übergepäck', 'Zeitstrahl', 'Besiedeln']);
  assert.deepEqual(names('difficulty', true), ['Besiedeln', 'Übergepäck', 'Zeitstrahl', 'Vollgas']);
});

test('game sort: every game in the lobby says how long and how hard it is', async () => {
  const room = await (await openHost(srv)).wait((m) => m.t === 'room');
  assert.ok(room.games.length > 20);
  for (const g of room.games as Msg[]) {
    assert.ok(Number.isInteger(g.minutes) && g.minutes > 0, `${g.id}: minutes`);
    assert.ok([1, 2, 3].includes(g.difficulty), `${g.id}: difficulty`);
  }
});
