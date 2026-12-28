// ⏸ Real-time games pause, too: the world stands still, the screens count down with the game in
// sight, and it goes on exactly where it was – clocks, positions, laps, bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { allGames } from '../server/games/index.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { RESUME_LEAD_MS } from '../server/games/base.ts';
import { RealtimeLoop } from '../server/kit/loop.ts';
import { Racer } from '../shared/games/kart/racer.ts';
import { NO_INPUT, placeKart, Kart } from '../shared/games/kart/physics.ts';
import { packKart } from '../shared/games/kart/remote.ts';
import { getTrack } from '../shared/games/kart/tracks.ts';
import type { KartMsg } from '../shared/games/kart.ts';
import { schemaOf, setupTable, sleep, startServer, type Msg, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer({ env: { BETA_GAMES: '1' } });
});
after(() => srv.stop());

/** The arena games and the screen of their running round. */
const ARENAS: Record<string, { screen: string; players?: number; settings?: object }> = {
  blast: { screen: 'play' },
  snake: { screen: 'play' },
  horde: { screen: 'play' },
  epochen: { screen: 'play', settings: { roles: false } },
  siege: { screen: 'play' },
  zivten: { screen: 'play', players: 4 },
  snapshot: { screen: 'field' },
  kart: { screen: 'race', settings: { laps: 3 } },
};

const defaults = async (host: Parameters<typeof schemaOf>[0], id: string) =>
  Object.fromEntries((await schemaOf(host, id)).map((f: any) => [f.key, f.default]));

/** What moves in a tick: without the clock of the kart race. */
const world = (m: Msg) => {
  const { t: _, ...rest } = m.data;
  return JSON.stringify(rest);
};

describe('pause in real-time games', { concurrency: true }, () => {
  for (const [id, { screen, players = 2, settings }] of Object.entries(ARENAS))
    test(`${id}: stands still, counts down, goes on`, async () => {
      assert.notEqual(allGames.get(id)?.pausable, false);
      const names = ['Ada', 'Ben', 'Cem', 'Dia'].slice(0, players).map((n) => `${n}${id}`);
      const { host, phones } = await setupTable(srv, names);
      host.send({
        t: 'start',
        gameId: id,
        settings: { ...(await defaults(host, id)), ...settings },
      });
      const room = await host.wait((m) => m.t === 'room' && m.phase === 'game', 5000, 'game');
      assert.equal(room.pausable, true);
      // through the intro (and the roles) into the round
      const isRound = (m: Msg) => m.t === 'view' && m.view?.data?.screen === screen;
      let view: Msg | null = null;
      for (let i = 0; i < 4 && !view; i++) {
        host.send({ t: 'next' });
        view = await host.wait(isRound, 1500, 'round').catch(() => null);
      }
      assert.ok(view, 'the round runs');
      const isTick = (m: Msg) => m.t === 'gameEvent' && m.data.e === 'tick';
      const ticks = id !== 'zivten';
      if (ticks) await host.wait(isTick, 3000, 'tick');
      await sleep(300);

      host.send({ t: 'pause' });
      await host.wait((m) => m.t === 'room' && m.paused, 3000, 'paused');
      await phones[0].ws.wait((m) => m.t === 'room' && m.paused, 3000, 'paused (phone)');
      host.msgs = [];
      await sleep(700);
      assert.ok(!host.msgs.some(isTick), 'nothing moves in a pause');

      const at = Date.now();
      host.send({ t: 'resume' });
      const after = await host.wait(isRound, 3000, 'the round again');
      const go = await host.wait((m) => m.t === 'room' && !m.paused, 3000, 'goes on');
      assert.ok(Math.abs(go.resumeAt - at - RESUME_LEAD_MS) < 400, 'three seconds to get ready');
      const phone = await phones[0].ws.wait(
        (m) => m.t === 'room' && !m.paused && m.resumeAt,
        3000,
        'goes on (phone)',
      );
      assert.equal(phone.resumeAt, go.resumeAt);
      // the clock of the round moved by the pause and the countdown
      for (const k of ['endsAt', 'goAt', 'startedAt', 'phaseEndsAt'])
        if (view.view.data[k]) {
          const moved = after.view.data[k] - view.view.data[k];
          assert.ok(moved >= 700 + RESUME_LEAD_MS - 50 && moved < 5000, `${k} moved by ${moved}`);
        }
      host.msgs = [];
      await sleep(1000);
      if (ticks) {
        // the countdown shows the game, but nothing moves in it
        const still = host.msgs.filter(isTick);
        assert.ok(still.length > 5, `the picture is there (${still.length} ticks)`);
        const seen = new Set(still.filter((m) => !m.data.st && !m.data.full).map(world));
        assert.ok(seen.size <= 2, `${seen.size} different pictures`);
      }
      // paused again during the countdown: the rest of it is not lost time
      host.send({ t: 'pause' });
      await host.wait((m) => m.t === 'room' && m.paused, 3000, 'paused again');
      host.send({ t: 'resume' });
      host.msgs = [];
      const again = await host.wait(isRound, 3000, 'the round once more');
      const end = again.view.data.endsAt && again.view.data.endsAt - after.view.data.endsAt;
      if (end) assert.ok(end > 900 && end < 1600, `only the time that passed (${end} ms)`);
      host.send({ t: 'abort' });
      await host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'lobby');
      host.close();
      for (const p of phones) p.ws.close();
    });

  test('a held stick counts from the first step after the countdown', async () => {
    const { host, phones } = await setupTable(srv, ['Eva', 'Finn']);
    host.send({ t: 'start', gameId: 'horde', settings: await defaults(host, 'horde') });
    await host.view('intro');
    host.send({ t: 'next' });
    await host.view('play');
    await host.wait(
      (m) => m.t === 'view' && m.view?.data?.phase === 'fight',
      10_000,
      'the first wave',
    );
    await sleep(1500);
    host.send({ t: 'pause' });
    await host.wait((m) => m.t === 'room' && m.paused, 3000, 'paused');
    host.send({ t: 'resume' });
    const { resumeAt } = await host.wait((m) => m.t === 'room' && m.resumeAt, 3000, 'countdown');
    const pos = async () => {
      host.msgs = [];
      const m = await host.wait((x) => x.t === 'gameEvent' && x.data.e === 'tick', 2000, 'tick');
      return JSON.stringify(m.data.p[0].slice(0, 2));
    };
    // (what the phone shows is heard at once, the stick waits)
    phones[0].ws.send({ t: 'game', a: 'view', on: true });
    for (const { ws } of phones) ws.send({ t: 'game', a: 'in', mx: 0.7, my: 0.7, ax: 0, ay: 0 });
    const before = await pos();
    await sleep(500);
    assert.equal(await pos(), before, 'nobody walks during the countdown');
    await phones[0].ws.wait(
      (m) => m.t === 'gameEvent' && m.data.e === 'tick' && m.data.z.length > 0,
      1500,
      'the arena on the phone',
    );
    assert.ok(Date.now() < resumeAt, 'still counting down');
    await sleep(resumeAt - Date.now() + 500);
    assert.notEqual(await pos(), before, 'the stick held during the countdown moves them');
    host.close();
    for (const p of phones) p.ws.close();
  });
});

test('RealtimeLoop: beats without moving anything until the countdown is over', async () => {
  const until = Date.now() + 150;
  const steps: [number, number][] = [];
  const timer = (ms: number, fn: () => void) => {
    const h = setTimeout(fn, ms);
    return () => clearTimeout(h);
  };
  const loop = new RealtimeLoop(
    { timer, loopTimer: timer, heldUntil: () => (Date.now() < until ? until : 0) },
    20,
    (dt, now) => steps.push([dt, now]),
  );
  loop.start();
  await sleep(320);
  loop.stop();
  const held = steps.filter(([dt]) => dt === 0);
  assert.ok(held.length >= 2, `${held.length} beats in the countdown`);
  for (const [, now] of held) assert.equal(now, until);
  const moved = steps.filter(([dt]) => dt > 0);
  assert.ok(moved.length >= 2 && moved.every(([dt]) => dt <= 0.1), JSON.stringify(steps));
});

test('kart: a phone that comes back drives on where its kart was', () => {
  const track = getTrack('sonnenring');
  const k = new Kart();
  placeKart(k, 120, 1);
  k.vx = 20;
  const sent: KartMsg[] = [];
  const r = new Racer({
    track,
    me: 'a',
    order: ['a', 'b'],
    laps: 3,
    items: true,
    boxes: {},
    hazards: [],
    at: 40_000,
    mine: {
      row: packKart(k, 39_970),
      lap: 1,
      sec: 2,
      item: 'boost',
      uses: 1,
      next: 'oil',
      used: 3,
    },
    send: (m) => sent.push(m),
  });
  assert.ok(Math.abs(r.k.s - 120) < 0.1 && Math.abs(r.k.vx - 20) < 0.1);
  assert.deepEqual([r.laps.lap, r.item, r.uses, r.finished], [1, 'boost', 1, false]);
  assert.deepEqual([r.next, r.used], ['oil', 3]);
  // the countdown: the clock stands still, the item can't be used yet
  r.frame(40_000, 0.05, NO_INPUT);
  r.useItem(40_000);
  assert.ok(Math.abs(r.k.s - 120) < 0.1);
  assert.deepEqual([r.item, sent], ['boost', []]);
  r.frame(40_050, 0.05, NO_INPUT);
  assert.ok(r.k.s > 120.5, `drives on (${r.k.s})`);
  assert.equal(sent[0]?.a, 'st');
});

test('bots wait for the end of a pause with what they were about to do', async () => {
  const sent: BotMsg[] = [];
  const bot = createBotBrain({ send: (m) => sent.push(m), speed: 0.02 });
  const room = (paused: boolean) => ({ t: 'room', paused }) as Parameters<typeof bot.onMessage>[0];
  const view = {
    t: 'view',
    view: {
      screen: 'game',
      game: 'quiz',
      data: { screen: 'question', key: 'q1', type: 'number', kind: 'estimate' },
    },
  } as unknown as Parameters<typeof bot.onMessage>[0];
  bot.onMessage(view);
  bot.onMessage(room(true));
  await sleep(400);
  assert.deepEqual(sent, [], 'no answer in a pause (the room would drop it)');
  bot.onMessage(room(false));
  await sleep(400);
  assert.equal(sent.length, 1, 'the answer comes after it');
  bot.stop();
});
