import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PokerTable } from '../server/games/poker/engine.ts';
import poker from '../server/games/poker/index.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hintRange, hintsFor, autoHints, answerBounds } from '../server/games/poker/hints.ts';
import { parseQuestionFile, parseNumber } from '../server/games/quiz/questions.ts';

const mk = (n, chips = 1000) =>
  new PokerTable(['a', 'b', 'c', 'd', 'e'].slice(0, n), {
    startChips: chips,
    smallBlind: 25,
    bigBlind: 50,
  });
const chips = (t) => Object.fromEntries(t.seats.map((s) => [s.pid, s.chips]));
const sum = (t) => t.seats.reduce((x, s) => x + s.chips + s.total, 0);

test('blinds, button and action order (3 players)', () => {
  const t = mk(3);
  assert.ok(t.startHand());
  assert.equal(t.dealer, 0);
  assert.equal(t.seats[1].bet, 25);
  assert.equal(t.seats[2].bet, 50);
  t.seats.forEach((s, i) => {
    s.guess = i;
  });
  assert.equal(t.beginStreet(0), false);
  assert.equal(t.seats[t.toAct].pid, 'a', 'UTG = after big blind');
  assert.equal(t.act('b', 'call').ok, false, 'not your turn');
  assert.equal(t.act('a', 'call').result, 'next');
  assert.equal(t.act('b', 'call').result, 'next');
  assert.equal(t.seats[t.toAct].pid, 'c', 'big blind gets the option');
  assert.equal(t.act('c', 'check').result, 'street');
  assert.equal(t.pot(), 150);
  // postflop: first after dealer
  t.beginStreet(1);
  assert.equal(t.seats[t.toAct].pid, 'b');
  // next hand moves the button
  t.settle(0);
  t.startHand();
  assert.equal(t.dealer, 1);
  assert.equal(sum(t), 3000);
});

test('heads-up: dealer posts small blind and acts first preflop, last postflop', () => {
  const t = mk(2);
  t.startHand();
  assert.equal(t.sbIdx, t.dealer);
  t.seats.forEach((s) => {
    s.guess = 1;
  });
  t.beginStreet(0);
  assert.equal(t.toAct, t.dealer);
  t.act(t.seats[t.toAct].pid, 'call');
  assert.equal(t.act(t.seats[t.toAct].pid, 'check').result, 'street');
  t.beginStreet(1);
  assert.equal(t.toAct, t.bbIdx);
});

test('raise rules and re-opening the action', () => {
  const t = mk(3);
  t.startHand();
  t.seats.forEach((s) => {
    s.guess = 1;
  });
  t.beginStreet(0);
  assert.equal(t.act('a', 'raise', 80).error, 'raise_too_small', 'min raise = big blind');
  assert.equal(t.act('a', 'raise', 150).result, 'next');
  assert.equal(t.minRaise, 100);
  assert.deepEqual(t.options('b'), {
    toCall: 125,
    canCheck: false,
    canRaise: true,
    minTarget: 250,
    maxTarget: 1000,
    highest: 150,
    bet: 25,
    chips: 975,
  });
  assert.equal(t.act('b', 'check').error, 'cannot_check');
  t.act('b', 'fold');
  t.act('c', 'raise', 400);
  assert.equal(t.seats[t.toAct].pid, 'a', 'raise re-opens action for a');
  assert.equal(t.act('a', 'call').result, 'street');
  assert.equal(t.pot(), 25 + 400 + 400);
});

test('everybody folds → last player wins without showdown', () => {
  const t = mk(3);
  t.startHand();
  t.seats.forEach((s) => {
    s.guess = 1;
  });
  t.beginStreet(0);
  t.act('a', 'fold');
  assert.equal(t.act('b', 'fold').result, 'win');
  const res = t.settle(null);
  assert.deepEqual(res[0].winners, ['c']);
  assert.deepEqual(chips(t), { a: 1000, b: 975, c: 1025 });
});

test('side pots: short all-in can only win the main pot', () => {
  const t = new PokerTable(['a', 'b', 'c'], { startChips: 1000, smallBlind: 25, bigBlind: 50 });
  t.seats[0].chips = 200; // a is short
  t.startHand(); // dealer a, sb b, bb c
  t.seats[0].guess = 100; // best guess
  t.seats[1].guess = 90;
  t.seats[2].guess = 10;
  t.beginStreet(0);
  t.act('a', 'allin');
  t.act('b', 'raise', 600);
  assert.equal(t.act('c', 'call').result, 'street');
  const pots = t.pots();
  assert.deepEqual(pots, [
    { amount: 600, eligible: ['a', 'b', 'c'] },
    { amount: 800, eligible: ['b', 'c'] },
  ]);
  const res = t.settle(100);
  assert.deepEqual(
    res.map((p) => p.winners),
    [['a'], ['b']],
  );
  assert.deepEqual(chips(t), { a: 600, b: 1200, c: 400 });
  assert.deepEqual(t.eliminate(), []);
});

test('split pot with odd chip, folded money stays in the pot', () => {
  const t = mk(3);
  t.startHand();
  t.seats[0].guess = 50;
  t.seats[1].guess = 150; // same distance to 100
  t.seats[2].guess = 0;
  t.beginStreet(0);
  t.act('a', 'raise', 101);
  t.act('b', 'call');
  t.act('c', 'fold');
  const res = t.settle(100);
  assert.deepEqual(res[0].winners.sort(), ['a', 'b']);
  assert.equal(sum(t), 3000);
  assert.equal(t.seats[0].chips + t.seats[1].chips, 3000 - 950);
});

test('players without guess are folded; busted players are eliminated', () => {
  const t = mk(3, 50);
  t.startHand(); // c posts BB of 50 → all-in
  assert.equal(t.seats[2].allIn, true);
  t.seats[0].guess = 5;
  t.seats[1].guess = 6;
  t.foldMissingGuesses();
  assert.equal(t.seats[2].folded, true, 'no guess → folded');
  t.beginStreet(0);
  t.act('a', 'allin');
  t.act('b', 'call');
  t.settle(5);
  const busted = t.eliminate();
  assert.deepEqual(busted.map((s) => s.pid).sort(), ['b', 'c']);
  assert.equal(t.alive().length, 1);
  assert.equal(t.startHand(), false);
});

test('nobody guessed → nobody is folded, pot is split at showdown', () => {
  const t = mk(3);
  t.startHand();
  t.foldMissingGuesses();
  assert.equal(t.contenders().length, 3);
  t.beginStreet(0);
  t.act('a', 'call');
  t.act('b', 'call');
  t.act('c', 'check');
  const res = t.settle(42);
  assert.equal(res[0].winners.length, 3);
  assert.deepEqual(chips(t), { a: 1000, b: 1000, c: 1000 });
});

test('all-in run-out: no betting when only one player can act', () => {
  const t = mk(2);
  t.startHand();
  t.seats.forEach((s) => {
    s.guess = 1;
  });
  t.beginStreet(0);
  t.act(t.seats[t.toAct].pid, 'allin');
  assert.equal(t.act(t.seats[t.toAct].pid, 'call').result, 'street');
  assert.equal(t.beginStreet(1), true);
  assert.equal(t.beginStreet(2), true);
});

test('hint ranges contain the answer and are nested', () => {
  let seed = 1;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const a of [3, 42, 1989, 9.58, 384400, 0.5, 2200000, 0, 12]) {
    for (let k = 0; k < 30; k++) {
      const r1 = hintRange(a, 1.4, rnd, Number.isInteger(a));
      const r2 = hintRange(a, 0.4, rnd, Number.isInteger(a), r1);
      assert.ok(r1[0] <= a && a <= r1[1], `${a} in ${r1}`);
      assert.ok(r2[0] <= a && a <= r2[1], `${a} in ${r2}`);
      assert.ok(r2[0] >= r1[0] && r2[1] <= r1[1]);
      assert.ok(r1[0] < r1[1]);
      if (a >= 0) assert.ok(r1[0] >= 0);
    }
  }
  const t = (k, p) => `${k}:${JSON.stringify(p)}`;
  assert.deepEqual(hintsFor({ a: 1, hints: ['x', 'y'] }, t), ['x', 'y']);
  assert.equal(hintsFor({ a: 1, hints: ['x'] }, t)[0], 'x');
  assert.equal(hintsFor({ a: 100 }, t).length, 2);
});

test('auto hints respect natural limits (hours per day, percent)', () => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const t = (k, p) => JSON.stringify(p);
  const panda = {
    q: 'Wie viele Stunden am Tag verbringt ein Großer Panda ungefähr mit Fressen?',
    a: 14,
    unit: 'Stunden',
  };
  const gurke = { q: 'Wie viel Prozent einer Salatgurke sind Wasser?', a: 96, unit: '%' };
  assert.deepEqual(answerBounds(panda), [0, 24]);
  assert.deepEqual(answerBounds(gurke), [0, 100]);
  assert.equal(answerBounds({ q: 'Wie hoch ist der Mount Everest?', a: 8849, unit: 'm' }), null);
  for (let k = 0; k < 50; k++) {
    for (const q of [panda, gurke]) {
      const [lo0, hi0] = answerBounds(q)!;
      const ranges = autoHints(q, t, rnd)
        .map((h) => JSON.parse(h))
        .filter((h) => h.hi);
      for (const h of ranges) {
        const lo = parseNumber(h.lo);
        const hi = parseNumber(h.hi);
        assert.ok(lo >= lo0 && hi <= hi0 && lo <= q.a && q.a <= hi, `${q.a}: ${h.lo}-${h.hi}`);
        assert.ok(hi - lo < 0.6 * (hi0 - lo0), `useless range ${h.lo}-${h.hi}`);
      }
    }
  }
});

test('every built-in question has two hand-written hints that do not state the answer', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../content/de/questions');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt'))) {
    const { questions } = parseQuestionFile(fs.readFileSync(path.join(dir, f), 'utf8'), f);
    assert.ok(questions.length > 0, f);
    for (const q of questions) {
      assert.equal(q.hints?.length, 2, `${f}: ${q.q}`);
      for (const h of q.hints) {
        const nums = (h.match(/\d[\d.,]*/g) || []).map((s) => parseNumber(s.replace(/[.,]$/, '')));
        assert.ok(!nums.includes(q.a), `${f}: hint states the answer – ${h}`);
      }
    }
  }
});

const schema: any[] = await poker.settingsSchema!({ config: { questionsDir: null } } as any);
const field = (key: string) => schema.find((f) => f.key === key);

/** The game on a fake context: `next()` runs the pending step, views and moderator moments are kept. */
function fakeGame(answerRound: boolean) {
  const pids = ['a', 'b', 'c'];
  const log = { host: null as any, phones: {} as Record<string, any>, said: [] as any[] };
  let timer = () => {};
  const next = () => timer();
  const ctx: any = {
    config: { questionsDir: null },
    content: () => [], // nothing played before
    t: (k: string) => k,
    participants: () => pids,
    isOnline: () => true,
    everyOnline: () => true,
    profile: (pid: string) => ({ name: pid }),
    host: (d: any) => (log.host = d),
    player: (pid: string, d: any) => (log.phones[pid] = d),
    hostEvent() {},
    timer: (_ms: number, fn: () => void) => {
      timer = fn;
      return () => {};
    },
    unlock() {},
    stat() {},
    getStat: () => 0,
    moderate: (m: any) => log.said.push(m),
  };
  const g: any = poker.create(ctx, {
    startChips: 1000,
    bigBlind: 50,
    blindEvery: 0,
    maxHands: 3,
    guessTime: 15,
    actionTime: 10,
    answerRound,
    sets: field('sets').default,
  });
  g.start();
  next(); // intro
  // a is spot on, b close, c far off
  g.onPlayer('a', { a: 'guess', value: g.q.a });
  g.onPlayer('b', { a: 'guess', value: g.q.a + 1 });
  g.onPlayer('c', { a: 'guess', value: g.q.a + 5000 });
  next();
  const act = (action: string, amount?: number) =>
    g.onPlayer(log.host.turn.pid, { a: 'act', action, amount });
  /** everybody calls or checks until the street is over, then the next one starts */
  const street = () => {
    while (log.host.turn) act('call');
    next();
  };
  return { g, log, act, street, next };
}

test('the answer is revealed before a last betting round, the guesses only at the showdown', () => {
  const { g, log, act, street, next } = fakeGame(true);
  for (let i = 0; i < 2; i++) {
    street();
    assert.equal(log.host.answer, null, 'still secret');
    assert.equal(log.phones.a.answer, null);
  }
  assert.equal(log.host.hints.length, 2);
  while (log.host.turn) act('call');
  assert.equal(log.host.phase, 'reveal');
  assert.equal(log.host.answer, g.q.a);
  next();
  assert.equal(log.host.phase, 'bet');
  assert.equal(log.host.turn.pid, 'b', 'first after the dealer');
  assert.equal(log.phones.b.answer, g.q.a, 'the phones know the answer');
  assert.ok(log.phones.b.options, 'and can bet');
  assert.ok(
    log.host.seats.every((s) => s.guess === null),
    'the guesses stay secret',
  );
  act('check');
  act('fold');
  act('raise', 300);
  assert.equal(log.host.turn.pid, 'b', 'b has to answer the raise');
  act('call');
  next();
  assert.equal(log.host.phase, 'showdown');
  assert.deepEqual(log.host.result.won, { a: 750 });
  assert.match(log.said.at(-1).what, /schon bekannt/);
});

test('a bluff in the last betting round wins without a showdown', () => {
  const { g, log, act, street, next } = fakeGame(true);
  for (let i = 0; i < 3; i++) street();
  act('check'); // b
  act('allin'); // c, far off
  act('fold'); // a
  act('fold'); // b
  assert.equal(log.host.phase, 'win');
  assert.deepEqual(log.host.result.won, { c: 1100 });
  assert.ok(log.host.seats.every((s) => s.guess === null));
  assert.equal(log.said.at(-1).facts.antwort, g.q.a, 'the answer is no secret any more');
  // the next hand starts with everything face down
  next();
  assert.equal(log.host.phase, 'guess');
  assert.equal(log.host.answer, null);
});

test('answer round switched off: the answer comes with the showdown', () => {
  const { g, log, street, next } = fakeGame(false);
  for (let i = 0; i < 2; i++) street();
  while (log.host.turn) {
    assert.equal(log.host.answer, null);
    g.onPlayer(log.host.turn.pid, { a: 'act', action: 'call' });
  }
  assert.equal(log.host.answer, null);
  next();
  assert.equal(log.host.phase, 'showdown');
  assert.equal(log.host.answer, g.q.a);
});

test('everybody all-in: no last betting round, the showdown reveals the answer', () => {
  const { log, act, next } = fakeGame(true);
  act('allin');
  act('call');
  act('call');
  const phases: string[] = [];
  for (let i = 0; i < 10 && log.host.phase !== 'showdown'; i++) {
    assert.equal(log.host.answer, null);
    phases.push(log.host.phase);
    next();
  }
  assert.equal(log.host.phase, 'showdown');
  assert.ok(phases.every((p) => p === 'runout'));
});

test('the answer round is on by default', () => {
  assert.deepEqual(field('answerRound'), { key: 'answerRound', type: 'bool', default: true });
});
