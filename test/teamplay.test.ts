// Team play: games in which a team plays as one player (server/kit/teamplay.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, startServer, type TestServer } from './helpers.ts';
import { allGames } from '../server/games/index.ts';
import { TeamPlay } from '../server/kit/teamplay.ts';
import type { GameCtx } from '../server/types.ts';
import type { RankingInput } from '../shared/protocol.ts';

let srv: TestServer;
let t: Awaited<ReturnType<typeof setupTable>>;
before(async () => {
  srv = await startServer();
  t = await setupTable(srv, ['Ann', 'Ben', 'Cem', 'Dea']);
});
after(() => srv.stop());

/** The room's side: red (a1, a2, a bot), blue (a bot alone). */
function room() {
  const teams = [
    { id: 0, name: 'Rot', color: '#f00', members: ['a1', 'a2', 'bot1'] },
    { id: 1, name: 'Blau', color: '#00f', members: ['bot2'] },
  ];
  const online = new Set(teams.flatMap((tm) => tm.members));
  const log: string[] = [];
  let finished: unknown = null;
  const ctx = {
    disposed: false,
    teams: () => teams,
    teamOf: (pid: string) => teams.find((tm) => tm.members.includes(pid))?.id ?? null,
    isOnline: (pid: string) => online.has(pid),
    isBot: (pid: string) => pid.startsWith('bot'),
    elapsed: (pid: string) => (pid === 'a2' ? 200 : 100),
    player: (pid: string, d: unknown) => log.push(`view ${pid} ${d}`),
    playerEvent: (pids: Iterable<string>, d: unknown) => log.push(`event ${[...pids]} ${d}`),
    unlock: (pid: string, id: string) => log.push(`unlock ${pid} ${id}`),
    stat: (pid: string, key: string, n = 1) => log.push(`stat ${pid} ${key} ${n}`),
    profile: () => null,
    finish: (ranking: RankingInput[], extra: unknown) => (finished = { ranking, extra }),
  };
  const play = new TeamPlay(ctx as unknown as GameCtx<any>);
  const take = () => log.splice(0);
  return { play, ctx: play.ctx, raw: ctx, online, take, finished: () => finished };
}

test('team play: a game sees one player per team, the team gets what is for it', () => {
  const { play, ctx, raw, online, take, finished } = room();
  assert.deepEqual(ctx.participants(), ['team0', 'team1']);
  assert.equal(ctx.profile('team0')?.name, 'Rot');
  assert.deepEqual(ctx.people('team0'), ['a1', 'a2', 'bot1']);

  // whoever acts, it counts for the team – and their clock does
  assert.equal(play.act('a2'), 'team0');
  assert.equal(ctx.actor('team0'), 'a2');
  assert.equal(ctx.elapsed('team0', 0), 200);

  ctx.allPlayers((id) => id as never);
  assert.deepEqual(take(), [
    'view a1 team0',
    'view a2 team0',
    'view bot1 team0',
    'view bot2 team1',
  ]);
  ctx.playerEvent('team0', 'x' as never);
  ctx.unlock('team1', 'champ');
  ctx.unlock('a1', 'typed_it');
  ctx.stat('team1', 'won');
  assert.deepEqual(take(), [
    'event a1,a2,bot1 x',
    'unlock bot2 champ',
    'unlock a1 typed_it',
    'stat bot2 won 1',
  ]);

  // a team is there as long as one of it is
  online.delete('a1');
  assert.equal(play.left('a1'), null);
  assert.ok(ctx.isOnline('team0'));
  online.delete('bot2');
  assert.equal(play.left('bot2'), 'team1');
  assert.deepEqual(ctx.onlineParticipants(), ['team0']);

  // everybody gets the place of their team
  ctx.finish([
    { id: 'team1', score: 5 },
    { id: 'team0', score: 3 },
  ]);
  assert.deepEqual(finished(), {
    ranking: [
      { id: 'bot2', score: 5 },
      { id: 'a1', score: 3 },
      { id: 'a2', score: 3 },
      { id: 'bot1', score: 3 },
    ],
    extra: {
      teams: [
        { id: 1, score: 5 },
        { id: 0, score: 3 },
      ],
    },
  });

  // the room ends the game: the game's ctx knows
  raw.disposed = true;
  assert.equal(ctx.disposed, true);
});

test('team play: a bot only answers for a team without people', () => {
  const { play, online } = room();
  assert.equal(play.act('bot1'), null);
  assert.equal(play.act('bot2'), 'team1');
  online.delete('a1');
  online.delete('a2');
  assert.equal(play.act('bot1'), 'team0', 'its people are gone');
});

/** Starts a game in teams: Ann and Ben are red, Cem and Dea blue. */
async function start(gameId: string, settings: object) {
  const { host, phones } = t;
  host.send({ t: 'select', gameId });
  await host.wait((m) => m.t === 'room' && m.selectedGame === gameId && m.teams.optional);
  host.send({ t: 'teamMode', on: true });
  await host.wait((m) => m.t === 'room' && m.teams.enabled, 3000, 'teams on');
  phones.forEach((p, i) => p.ws.send({ t: 'team', team: i < 2 ? 0 : 1 }));
  await host.wait(
    (m) => m.t === 'room' && phones.every((p, i) => m.teams.of[p.pid] === (i < 2 ? 0 : 1)),
    3000,
    'teams picked',
  );
  host.send({ t: 'start', gameId, settings });
  await host.wait((m) => m.t === 'room' && m.phase === 'game' && m.teams.together);
}
const toLobby = async () => {
  t.host.send({ t: 'lobby' });
  await t.host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'the lobby');
};

test('schätzomat in teams: the first answer is the answer of the team', async () => {
  await start('quiz', { rounds: 1, answerTime: 60 });
  const { host, phones } = t;
  const [ann, ben, cem] = phones.map((p) => p.ws);
  await host.view('intro');
  host.send({ t: 'next' });
  const q = (await host.view('question')).view.data;
  assert.deepEqual(q.waiting, ['team0', 'team1']);
  await ann.game('question');
  ann.send({ t: 'game', a: 'answer', value: 12 });
  const seen = await ben.wait((m) => m.t === 'view' && m.view.data?.submitted, 3000, 'Ben sees it');
  assert.equal(seen.view.data.value, 12);
  ben.send({ t: 'game', a: 'answer', value: 99 });
  cem.send({ t: 'game', a: 'answer', value: 1e9 });
  // both teams have answered: on it goes, nobody waits for Dea
  const r = (await host.view('reveal')).view.data;
  assert.deepEqual(
    r.guesses.map((g: any) => [g.pid, g.value]).sort(),
    [
      ['team0', 12],
      ['team1', 1e9],
    ],
    'the second answer of a team is ignored',
  );
  host.send({ t: 'next' });
  const s = (await host.view('scores')).view.data;
  assert.equal(s.standings.length, 2);
  host.send({ t: 'next' });
  const pod = (await host.view('podium')).view;
  assert.equal(pod.teams.length, 2);
  const rank = (i: number) => pod.ranking.find((x: any) => x.id === phones[i].pid).rank;
  assert.equal(rank(0), rank(1));
  assert.equal(rank(2), rank(3));
  assert.notEqual(rank(0), rank(2));
  await toLobby();
});

const games = [...allGames.values()].filter((g) => g.teams?.together);

test('the quiz games can be played in teams', () => {
  const ids = games.map((g) => g.id).sort();
  assert.deepEqual(ids, ['geo', 'price', 'quiz', 'songs', 'whoami', 'zeitstrahl']);
});

// (Song Quiz needs songs: test/songs.test.ts and test/e2e.test.ts)
for (const { id } of games.filter((g) => g.id !== 'songs'))
  test(`${id} in teams: from the intro to the podium`, { timeout: 60_000 }, async () => {
    await start(id, { rounds: id === 'zeitstrahl' ? 3 : 1, figures: 1 });
    const { host } = t;
    let last = '';
    for (;;) {
      const m = await host.wait(
        (x) => x.t === 'view' && JSON.stringify(x.view) !== last,
        8000,
        'the next screen',
      );
      last = JSON.stringify(m.view);
      if (m.view.screen === 'podium') {
        assert.equal(m.view.teams.length, 2);
        assert.equal(m.view.ranking.length, 4);
        break;
      }
      host.send({ t: 'next' });
    }
    await toLobby();
  });
