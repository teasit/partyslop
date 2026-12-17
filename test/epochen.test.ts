// Epochenschlacht: the rules (age-up shares, turrets), the battle (stacks, auto-send, votes, the
// front line, wallets, the clock), the AI, a whole AI battle, and a game over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageUpPrice,
  ageUpShares,
  baseMaxHp,
  turretNext,
  turretPrice,
  turretSellValue,
  turretUpgradeCost,
  walletCap,
  BASE_FRONT,
  ESCALATION,
  REFILL_MS,
  SPECIAL_CD,
  TICK_MS,
  UNIT_CAP,
  VOTE_MS,
} from '../shared/games/epochen.ts';
import { World, type WorldEvent } from '../server/games/epochen/world.ts';
import { aiPlan } from '../server/games/epochen/ai.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;

/** two teams: humans h0…, then AIs */
function world(humans: [number, number], ais: [number, number] = [0, 0]) {
  const teams = [0, 1].map((t) => [
    ...Array.from(
      { length: humans[t] },
      (_, i) => [`h${t}${i}`, `H${t}${i}`, false] as [string, string, boolean],
    ),
    ...Array.from(
      { length: ais[t] },
      (_, i) => [`ai:${t}:${i}`, `KI ${i}`, true] as [string, string, boolean],
    ),
  ]);
  return new World({
    teams,
    escalateAt: [240_000, 480_000, 720_000],
    roles: true,
    start: 0,
    random: () => 0.5,
  });
}

function run(w: World, from: number, ms: number) {
  const ev: WorldEvent[] = [];
  let now = from;
  for (let t = 0; t < ms; t += TICK_MS) {
    now += TICK_MS;
    ev.push(...w.step(DT, now));
  }
  return { now, ev };
}

describe('epochen: rules', () => {
  test('age-up shares: equal, the rich cover who cannot, null when too poor', () => {
    assert.deepEqual(ageUpShares([500, 500], 600), [300, 300]);
    const s = ageUpShares([100, 400, 700], 900)!;
    assert.equal(s[0], 100, 'pays all they have');
    assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - 900) < 0.1, 'the full price');
    assert.ok(s[2] > s[1], 'the richest covers the most of the rest');
    assert.ok(
      s.every((p, i) => p <= [100, 400, 700][i] + 1e-6),
      'nobody pays more than they have',
    );
    assert.equal(ageUpShares([100, 100], 600), null);
    assert.equal(ageUpPrice(0, 2), 600);
    assert.equal(ageUpPrice(4, 2), 0, 'no age after the future');
  });

  test('turrets: an upgrade costs exactly selling and rebuilding; older ones move up first', () => {
    const t = { age: 0, level: 1 };
    assert.deepEqual(turretNext(t, 0), { age: 0, level: 2 });
    assert.deepEqual(turretNext(t, 2), { age: 2, level: 1 }, 'to the team age first');
    assert.equal(turretNext({ age: 1, level: 2 }, 1), null);
    const next = turretNext(t, 0)!;
    assert.equal(turretUpgradeCost(t, next), turretPrice(next) - turretSellValue(t));
    assert.equal(turretSellValue({ age: 0, level: 0 }), 50);
    assert.ok(
      turretPrice({ age: 0, level: 0 }, 0.25) < turretPrice({ age: 0, level: 0 }),
      'engineer',
    );
  });
});

describe('epochen: the battle', () => {
  test('stacks: sending uses them, they refill, full stacks march out by themselves', () => {
    const w = world([1, 1]);
    assert.equal(w.byId.get('h00')!.stacks, 3);
    assert.ok(w.send('h00', 'ranged'));
    assert.ok(w.send('h00', 'ranged'));
    assert.ok(w.send('h00', 'ranged'));
    assert.equal(w.send('h00', 'melee'), false, 'no stack left');
    assert.equal(w.units.filter((u) => u.team === 0).length, 3);
    run(w, 0, REFILL_MS + 100);
    assert.equal(w.byId.get('h00')!.stacks, 1, 'one back');
    // team 1 never sent: full stacks send its last kind on every refill
    const before = w.units.filter((u) => u.team === 1).length;
    run(w, REFILL_MS + 100, REFILL_MS);
    assert.equal(w.units.filter((u) => u.team === 1).length, before + 1, 'auto-sent');
    assert.ok(w.units.filter((u) => u.team === 0).every((u) => u.kind === 'ranged'));
  });

  test('a lane cap per team: full stacks wait', () => {
    const w = world([1, 1]);
    const c = w.byId.get('h00')!;
    for (let i = 0; i < UNIT_CAP + 5; i++) {
      c.stacks = 3;
      w.send('h00', 'melee');
    }
    assert.equal(w.units.filter((u) => u.team === 0).length, UNIT_CAP);
  });

  test('specials cost gold and have a cooldown', () => {
    const w = world([1, 1]);
    const c = w.byId.get('h00')!;
    c.gold = 1000;
    assert.ok(w.special('h00'));
    assert.equal(w.special('h00'), false, 'cooldown');
    w.now = SPECIAL_CD + 1;
    assert.ok(w.special('h00'));
    c.gold = 0;
    w.now = 3 * SPECIAL_CD;
    assert.equal(w.special('h00'), false, 'no gold');
  });

  test('troops walk, fight and the turret shoots; a kill pays its bounty', () => {
    const w = world([1, 1]);
    w.byId.get('h10')!.gold = 1000;
    assert.ok(w.turret('h10', 'buy'));
    w.send('h00', 'melee');
    const { ev } = run(w, 0, 40_000);
    const kills = ev.filter((e) => e.e === 'kill');
    assert.ok(kills.length >= 1, 'something fell');
  });

  test('ranged troops stack on one spot and shoot together; melee keeps its spacing', () => {
    const w = world([1, 1]);
    const [a, b] = [w.byId.get('h00')!, w.byId.get('h10')!];
    // only the troops of this test on the lane (no auto-send)
    const tick = () => {
      a.stacks = b.stacks = 0;
      w.step(DT, (w.now += TICK_MS));
    };
    // archers against archers: the front ones stop at their range, the rest walk onto their spot
    for (let i = 0; i < 4; i++) {
      w.spawn(a, 'ranged');
      w.spawn(b, 'ranged');
      for (let t = 0; t < 300; t += TICK_MS) tick();
    }
    const most = [0, 0];
    for (let t = 0; t < 20_000; t += TICK_MS) {
      tick();
      for (const team of [0, 1])
        most[team] = Math.max(
          most[team],
          w.units.filter((u) => u.team === team && u.fighting).length,
        );
    }
    assert.ok(most[0] >= 3 && most[1] >= 3, `piles shoot together, not one by one: ${most}`);
    // melee troops still queue one behind the other
    const w2 = world([1, 1]);
    const a2 = w2.byId.get('h00')!;
    w2.spawn(a2, 'melee');
    w2.spawn(a2, 'melee');
    for (let t = 0; t < 3000; t += TICK_MS) {
      a2.stacks = w2.byId.get('h10')!.stacks = 0;
      w2.step(DT, (w2.now += TICK_MS));
    }
    const [m1, m2] = w2.units;
    assert.ok(Math.abs(m1.x - m2.x) >= 14, 'melee troops keep their spacing');
  });

  test('the age-up: a majority vote, silence and AIs count as yes, a tie is a no', () => {
    // two humans, two AIs: one human says no – 3 : 1, the age comes
    let w = world([2, 2], [2, 2]);
    for (const c of w.sides[0].cmds) c.gold = 400;
    w.byId.get('h00')!.upgrade = 2;
    assert.equal(w.askAgeUp('ai:0:0'), false, 'AIs never ask');
    assert.ok(w.askAgeUp('h00'));
    assert.ok(w.vote('h01', false));
    let { ev } = run(w, 0, 100);
    assert.ok(ev.some((e) => e.e === 'ageup' && e.team === 0 && e.age === 1));
    assert.equal(w.sides[0].age, 1);
    assert.equal(w.byId.get('h00')!.upgrade, 0, 'troop upgrades start over');
    // 4 × 300 = 1200: everybody paid 300 of their 400
    assert.ok(
      w.sides[0].cmds.every((c) => Math.abs(c.gold - 100) < 2),
      'equal shares',
    );
    assert.equal(w.sides[0].hp, baseMaxHp(1));

    // four humans: one says no, two stay silent – 3 : 1 when the time is up
    w = world([4, 4]);
    for (const c of w.sides[0].cmds) c.gold = 400;
    assert.ok(w.askAgeUp('h00'));
    w.vote('h01', false);
    ({ ev } = run(w, 0, 100));
    assert.equal(ev.filter((e) => e.e === 'ageup').length, 0, 'not yet: the others have time');
    ({ ev } = run(w, 100, VOTE_MS));
    assert.ok(
      ev.some((e) => e.e === 'ageup'),
      'silence counts as yes: 3 : 1',
    );

    // two say no, one yes, the asker yes: 2 : 2 is no majority

    w = world([4, 4]);
    for (const c of w.sides[0].cmds) c.gold = 400;
    w.askAgeUp('h00');
    w.vote('h01', false);
    w.vote('h02', false);
    w.vote('h03', true);
    ({ ev } = run(w, 0, 100));
    assert.ok(ev.some((e) => e.e === 'rejected'));
    assert.equal(w.sides[0].age, 0);
    assert.equal(w.askAgeUp('h00'), false, 'asking again has to wait');
  });

  test('gold: faster with the front line on the enemy half; a full wallet feeds a teammate', () => {
    const w = world([2, 2]);
    const [a, b] = w.sides[0].cmds;
    const base = w.income(a);
    w.send('h00', 'melee');
    w.units[0].x = (BASE_FRONT[0] + BASE_FRONT[1]) / 2 + 40;
    assert.ok(Math.abs(w.income(a) - base * 1.3) < 1e-6, '+30 %');
    a.gold = walletCap(0);
    b.gold = 0;
    w.earn(a, 50);
    assert.equal(a.gold, walletCap(0));
    assert.equal(b.gold, 50);
  });

  test('the clock escalates and the last stand ends the game', () => {
    const w = world([1, 1]);
    const { ev } = run(w, 0, 720_000 + w.lastStandMs() + 1000);
    assert.deepEqual(
      ev.filter((e) => e.e === 'escalate').map((e) => (e as { level: number }).level),
      [1, 2, 3],
    );
    assert.equal(w.maxStacks(), ESCALATION[3].stacks);
    assert.notEqual(w.winner, null);
  });
});

describe('epochen: the AI', () => {
  test('votes yes, sends troops, never asks for the next age', () => {
    const w = world([1, 1], [1, 1]);
    for (const c of w.sides[0].cmds) c.gold = 400;
    w.askAgeUp('h00');
    const me = w.me('ai:0:0')!;
    assert.deepEqual(aiPlan({ me, now: 0, saving: false, own: null, voted: false }), {
      a: 'vote',
      yes: true,
    });
    for (let i = 0; i < 200; i++) {
      const plan = aiPlan(
        { me: w.me('ai:1:0')!, now: 0, saving: false, own: null, voted: false },
        Math.random,
      );
      assert.notEqual(plan?.a, 'ageup');
    }
    assert.equal(
      aiPlan({ me: w.me('ai:1:0')!, now: 0, saving: false, own: null, voted: false }, () => 0)?.a,
      'send',
    );
  });

  test('a whole battle of AIs on both sides ends with a winner', () => {
    const w = world([0, 0], [2, 2]);
    let now = 0;
    while (w.winner === null && now < 20 * 60_000) {
      now += TICK_MS;
      for (const s of w.sides)
        for (const c of s.cmds) {
          if (now < c.thinkAt) continue;
          c.thinkAt = now + 900;
          const plan = aiPlan({ me: w.me(c.id)!, now, saving: false, own: null, voted: true });
          if (plan?.a === 'send') w.send(c.id, plan.kind);
          else if (plan?.a === 'special') w.special(c.id);
          else if (plan?.a === 'upgrade') w.upgrade(c.id);
          else if (plan?.a === 'turret') w.turret(c.id, plan.op);
        }
      w.step(DT, now);
    }
    assert.notEqual(w.winner, null);
  });
});

// ------------------------------------------------------------------ over the network

describe('epochen over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'epochen: uneven teams are filled with an AI, roles, troops, turrets, a vote',
    { timeout: 40_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Bo', 'Cy']);
      host.send({ t: 'select', gameId: 'epochen' });
      const room = await host.wait((m) => m.t === 'room' && m.selectedGame === 'epochen');
      assert.ok(room.teams.enabled, 'a team game: teams are always on');
      phones[0].ws.send({ t: 'team', team: 0 });
      phones[1].ws.send({ t: 'team', team: 0 });
      phones[2].ws.send({ t: 'team', team: 1 });
      await host.wait(
        (m) => m.t === 'room' && m.teams.of[phones[2].pid] === 1 && m.teams.of[phones[1].pid] === 0,
        3000,
        'teams',
      );
      host.send({ t: 'start', gameId: 'epochen', settings: { length: 'short', roles: true } });
      const intro = await host.game('intro');
      const sizes = intro.teams.map((t: Msg) => t.commanders.length);
      assert.deepEqual(sizes, [2, 2], 'even teams');
      const lone = intro.teams.find((t: Msg) =>
        t.commanders.some((c: Msg) => c.id === phones[2].pid),
      );
      assert.ok(
        lone.commanders.some((c: Msg) => c.ai),
        'an AI joined the smaller team',
      );
      // the intro has no roles: a role sent now is ignored
      phones[0].ws.send({ t: 'game', a: 'role', role: 'marksman' });
      const ph = await phones[0].ws.game('intro');
      assert.equal(ph.role, undefined, 'the intro view carries no roles');
      host.send({ t: 'next' });
      // the roles: a screen of their own, about 15 s
      const roles = await host.game('roles');
      assert.ok(roles.endsAt - Date.now() > 10_000 && roles.endsAt - Date.now() <= 15_500);
      const pr = await phones[0].ws.game('roles');
      assert.equal(pr.role, null, 'the role sent in the intro was ignored');
      assert.equal(typeof pr.color, 'string');
      assert.equal(typeof pr.teamName, 'string');
      // once per team; another free one switches; nonsense is refused
      phones[0].ws.send({ t: 'game', a: 'role', role: 'marksman' });
      await phones[0].ws.game('roles', (d: Msg) => d.role === 'marksman');
      phones[0].ws.send({ t: 'game', a: 'role', role: 'engineer' });
      await phones[0].ws.game('roles', (d: Msg) => d.role === 'engineer');
      phones[1].ws.send({ t: 'game', a: 'role', role: 'engineer' });
      phones[1].ws.send({ t: 'game', a: 'role', role: 'nonsense' });
      const seen = await phones[1].ws.game('roles', (d: Msg) =>
        d.taken.some((x: Msg) => x.role === 'engineer'),
      );
      assert.deepEqual(seen.taken, [{ role: 'engineer', pid: phones[0].pid }]);
      assert.equal(seen.role, null, 'a taken role is refused');
      const after = await host.game('roles', (d: Msg) =>
        d.teams.some((t: Msg) => t.commanders.some((c: Msg) => c.role === 'engineer')),
      );
      const team0 = after.teams.find((t: Msg) =>
        t.commanders.some((c: Msg) => c.id === phones[0].pid),
      );
      assert.equal(team0.commanders.filter((c: Msg) => c.role === 'engineer').length, 1);
      // everybody has one: the battle starts before the time is up, the AI got a free role
      phones[1].ws.send({ t: 'game', a: 'role', role: 'vanguard' });
      phones[2].ws.send({ t: 'game', a: 'role', role: 'vanguard' });
      const play = await host.game('play', undefined, 5000);
      assert.ok(play.teams.every((t: Msg) => t.commanders.every((c: Msg) => c.role)));
      // a role in the battle is ignored
      phones[0].ws.send({ t: 'game', a: 'role', role: 'quartermaster' });
      const pv = await phones[0].ws.game('play');
      assert.equal(pv.me.role, 'engineer');
      assert.equal(pv.me.stacks, 3);
      phones[0].ws.send({ t: 'game', a: 'send', kind: 'bogus' });
      phones[0].ws.send({ t: 'game', a: 'send', kind: 'melee' });
      await phones[0].ws.game('play', (d: Msg) => d.me.stacks === 2, 3000);
      await host.event(
        (e: Msg) => e.e === 'tick' && e.u.some((u: number[]) => u[1] === 0),
        3000,
        'a troop',
      );
      phones[0].ws.send({ t: 'game', a: 'turret', op: 'buy' });
      await host.game('play', (d: Msg) =>
        d.teams.some((t: Msg) => t.commanders.some((c: Msg) => c.id === phones[0].pid && c.turret)),
      );
      phones[1].ws.send({ t: 'game', a: 'ping', p: 'push' });
      await phones[0].ws.event((e: Msg) => e.e === 'ping' && e.p === 'push', 3000, 'the ping');
      // too poor for the next age
      phones[0].ws.send({ t: 'game', a: 'ageup' });
      await phones[0].ws.event((e: Msg) => e.e === 'denied', 3000, 'denied');
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
  test(
    'epochen: without roles the intro leads straight into the battle',
    { timeout: 20_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Dee', 'Eli']);
      host.send({ t: 'select', gameId: 'epochen' });
      await host.wait((m) => m.t === 'room' && m.selectedGame === 'epochen');
      host.send({ t: 'start', gameId: 'epochen', settings: { length: 'short', roles: false } });
      await host.game('intro');
      host.send({ t: 'next' });
      await host.game('play');
      const pv = await phones[0].ws.game('play');
      assert.equal(pv.me.role, null);
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});
