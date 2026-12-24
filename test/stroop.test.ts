// Blaumacher: signs and buttons, the time, the points, and a game over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, startServer, type TestServer } from './helpers.ts';
import {
  answerOf,
  drawAsks,
  drawKeys,
  drawSign,
  fellFor,
  limitOf,
  pointsOf,
} from '../server/games/stroop/signs.ts';
import { HEX, PALETTES, type Sign } from '../shared/games/stroop.ts';

const palettes = Object.values(PALETTES);
const times = (n: number, fn: () => void) => {
  for (let i = 0; i < n; i++) fn();
};

test('stroop: every palette has different colours that exist', () => {
  for (const p of palettes) {
    assert.ok(p.length >= 4 && p.length <= 9, 'a key 1–9 for each');
    assert.equal(new Set(p.map((c) => HEX[c])).size, p.length);
  }
});

test('stroop: signs are readable, and in stage 3 every question has one answer', () => {
  for (const colors of palettes)
    times(300, () => {
      const one = drawSign(1, colors);
      assert.equal(one.paper, null);
      const two = drawSign(2, colors);
      assert.ok(two.paper && two.paper !== two.ink, 'letters stand out from the background');
      const three = drawSign(3, colors);
      assert.equal(new Set([three.word, three.ink, three.paper]).size, 3);
    });
});

test('stroop: never the same word in the same colour twice in a row', () => {
  let last: Sign | null = null;
  times(300, () => {
    const s: Sign = drawSign(2, PALETTES.four, last);
    if (last) assert.notDeepEqual([s.word, s.ink], [last.word, last.ink]);
    last = s;
  });
});

test('stroop: the questions of a stage', () => {
  assert.deepEqual(new Set(drawAsks(1, 8)), new Set(['ink']));
  assert.deepEqual(new Set(drawAsks(2, 8)), new Set(['ink']));
  const asks = drawAsks(3, 9);
  for (const a of ['ink', 'word', 'paper']) assert.equal(asks.filter((x) => x === a).length, 3, a);
});

test('stroop: every colour has its button; coloured buttons always lie', () => {
  for (const colors of palettes)
    for (const stage of [1, 2, 3])
      times(100, () => {
        const keys = drawKeys(stage, colors);
        assert.deepEqual(keys.map((k) => k.color).sort(), [...colors].sort());
        if (stage < 3)
          assert.deepEqual(
            keys.map((k) => k.color),
            [...colors],
            'they stay put',
          );
        for (const k of keys)
          if (stage === 1) assert.equal(k.ink, null);
          else assert.ok(k.ink && k.ink !== k.color);
      });
});

test('stroop: answers, traps, time and points', () => {
  const sign: Sign = { word: 'red', ink: 'blue', paper: 'green' };
  assert.equal(answerOf(sign, 'ink'), 'blue');
  assert.equal(answerOf(sign, 'word'), 'red');
  assert.equal(answerOf(sign, 'paper'), 'green');
  assert.ok(fellFor(sign, 'ink', 'red'));
  assert.ok(!fellFor(sign, 'ink', 'blue'), 'right');
  assert.ok(!fellFor(sign, 'ink', 'yellow'), 'not on the sign: just wrong');

  assert.equal(limitOf(4, 0, 8), 4000);
  assert.equal(limitOf(4, 7, 8), 2400);

  assert.equal(pointsOf(0, 4000, 1), 200);
  assert.equal(pointsOf(2000, 4000, 1), 150);
  assert.equal(pointsOf(4000, 4000, 1), 100);
  assert.equal(pointsOf(9999, 4000, 1), 100, 'never less than a right answer is worth');
  assert.equal(pointsOf(2000, 4000, 3), 170);
  assert.equal(pointsOf(2000, 4000, 50), 200, 'the bonus has a limit');
});

test('stroop: achievements wait for the standings, one of each kind per game', async () => {
  const { default: stroop } = await import('../server/games/stroop/index.ts');
  const unlocked: string[] = [];
  const ctx = {
    participants: () => ['a'],
    allPlayers: () => {},
    host: () => {},
    audience: () => {},
    timer: () => () => {},
    unlock: (pid: string, id: string) => unlocked.push(`${pid}:${id}`),
  } as any;
  const game = stroop.create(ctx, { signs: 4, answerTime: 4, colors: 'four' }) as any;
  game.stage = 1;
  game.earn('a', 'lightning');
  game.earn('a', 'lightning');
  assert.deepEqual(unlocked, []);
  game.stageRight.set('a', 4);
  game.endStage();
  assert.deepEqual(unlocked, ['a:lightning', 'a:flawless']);
  game.earn('a', 'lightning');
  game.endStage();
  assert.equal(unlocked.length, 2);
});

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

test('stroop: one try, only for the running sign; the solution only once it is over', async () => {
  const { host, phones } = await setupTable(srv, ['Ada', 'Bo', 'Cy']);
  const [ada, bo, cy] = phones;
  host.send({ t: 'select', gameId: 'stroop' });
  await host.wait((m) => m.t === 'room' && m.selectedGame === 'stroop');
  host.send({
    t: 'start',
    gameId: 'stroop',
    settings: { signs: 4, answerTime: 8, colors: 'four' },
  });
  await host.game('intro');
  host.send({ t: 'next' });
  const stage = await host.game('stage');
  assert.equal(stage.stage, 1);
  assert.notEqual(stage.example.word, stage.example.ink, 'the example shows the trick');
  host.send({ t: 'next' });
  const ready = await host.game('ready');
  assert.equal(ready.sign, undefined, 'the sign is not sent before its time');
  host.send({ t: 'next' });

  const first = await ada.ws.game('sign');
  assert.deepEqual([first.answer, first.mine, first.no], [null, null, 1]);
  const right = first.sign.ink;
  const wrong = first.keys.map((k: any) => k.color).find((c: string) => c !== right);
  const pick = (p: typeof ada, color: unknown, no: unknown = 1) =>
    p.ws.send({ t: 'game', a: 'pick', no, color });

  // nonsense and the wrong sign's number are not taken as the one try
  for (const bad of ['pink', null, { evil: 1 }, 'constructor']) pick(ada, bad);
  pick(ada, wrong, 0);
  pick(ada, wrong, '1');
  pick(ada, right);
  const locked = await ada.ws.game('sign', (d) => !!d.mine);
  assert.equal(locked.mine, right);
  assert.equal(locked.answer, null, 'no solution while the others think');
  assert.equal(locked.rows.find((r: any) => r.pid === ada.pid).right, null);
  pick(ada, wrong); // a second try
  pick(bo, wrong);
  pick(bo, right); // too late to change it
  pick(cy, right);

  const over = await host.game('sign', (d) => !!d.answer);
  assert.equal(over.answer, right);
  const row = (pid: string) => over.rows.find((r: any) => r.pid === pid);
  assert.equal(row(ada.pid).right, true);
  assert.ok(row(ada.pid).points >= 100 && row(ada.pid).points <= 200);
  assert.equal(row(ada.pid).score, row(ada.pid).points);
  assert.deepEqual([row(bo.pid).right, row(bo.pid).points], [false, 0]);
  assert.ok([ada.pid, cy.pid].includes(over.fastest));

  // "Weiter" through the rest: three stages with standings, then the podium
  for (let s = 1; s <= 3; s++) {
    for (let n = s === 1 ? 2 : 1; n <= 4; n++) {
      if (s === 1 || n > 1) host.send({ t: 'next' });
      const r = await host.game('ready');
      assert.deepEqual([r.stage, r.n], [s, n]);
      host.send({ t: 'next' });
      await host.game('sign');
      host.send({ t: 'next' });
      await host.game('sign', (d) => !!d.answer);
    }
    host.send({ t: 'next' });
    const scores = await host.game('scores');
    assert.equal(scores.last, s === 3);
    host.send({ t: 'next' });
    if (s < 3) {
      await host.game('stage', (d) => d.stage === s + 1);
      host.send({ t: 'next' });
    }
  }
  const podium = await host.view('podium');
  assert.ok(podium);
  host.close();
  for (const p of phones) p.ws.close();
});
