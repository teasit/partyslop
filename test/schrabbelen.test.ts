// Schrabbelen: board and letter sets, placing and scoring, the engine, the bot, and the review of
// words over the network (vote, AI decides, players overrule the AI).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable, schemaOf, sleep, type Msg } from './helpers.ts';
import { SchrabbelenEngine } from '../server/games/schrabbelen/engine.ts';
import { parseVerdicts } from '../server/games/schrabbelen/index.ts';
import { botWords, findPlays } from '../server/games/schrabbelen/bot.ts';
import {
  analyze,
  BINGO,
  CENTER,
  LANGS,
  LETTER_SETS,
  PREMIUM,
  SIZE,
  idx,
  setSize,
  type Cell,
  type Placed,
} from '../shared/games/schrabbelen.ts';

const empty = (): (Cell | null)[] => Array(SIZE * SIZE).fill(null);
const row = (w: string, x: number, y: number, v = 1): Placed[] =>
  [...w].map((l, i) => ({ x: x + i, y, l, v }));
const col = (w: string, x: number, y: number, v = 1): Placed[] =>
  [...w].map((l, i) => ({ x, y: y + i, l, v }));
const lay = (b: (Cell | null)[], ps: Placed[]) => {
  for (const p of ps) b[idx(p.x, p.y)] = { l: p.l, v: p.v, pid: 'x' };
  return b;
};

test('schrabbelen: the board is symmetric, the start is in the middle', () => {
  assert.equal(PREMIUM.length, SIZE * SIZE);
  assert.equal(PREMIUM[idx(CENTER, CENTER)], '*');
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const p = PREMIUM[idx(x, y)];
      assert.equal(PREMIUM[idx(SIZE - 1 - x, y)], p);
      assert.equal(PREMIUM[idx(x, SIZE - 1 - y)], p);
      assert.equal(PREMIUM[idx(y, x)], p);
    }
  const count = (c: string) => PREMIUM.filter((p) => p === c).length;
  assert.equal(count('W'), 8);
  assert.ok(count('w') >= 12 && count('l') >= 12 && count('L') >= 8);
});

test('schrabbelen: the letter sets add up to Wikipedia’s totals', () => {
  const totals: Record<string, number> = {
    de: 102,
    en: 100,
    fr: 102,
    es: 100,
    it: 120,
    nl: 102,
    pt: 120,
    pl: 100,
    sv: 100,
    da: 101,
    no: 100,
    fi: 101,
    cs: 100,
    tr: 100,
  };
  assert.deepEqual(LANGS.sort(), Object.keys(totals).sort());
  for (const [code, n] of Object.entries(totals)) assert.equal(setSize(code), n, code);
  const de = LETTER_SETS.de.tiles;
  assert.deepEqual(
    de.find(([l]) => l === 'E'),
    ['E', 15, 1],
  );
  assert.ok(
    LETTER_SETS.es.tiles.some(([l]) => l === 'CH'),
    'Spanish has digraph tiles',
  );
  assert.equal(LETTER_SETS.pt.blanks, 3);
});

test('schrabbelen: placing rules', () => {
  assert.deepEqual(analyze(empty(), []), { ok: false, error: 'empty' });
  assert.deepEqual(analyze(empty(), row('AB', 0, 0)), { ok: false, error: 'center' });
  assert.deepEqual(analyze(empty(), row('A', 7, 7)), { ok: false, error: 'short' });
  assert.deepEqual(analyze(empty(), [...row('A', 7, 7), ...row('B', 8, 8)]), {
    ok: false,
    error: 'line',
  });
  assert.deepEqual(analyze(empty(), [...row('A', 7, 7), ...row('B', 9, 7)]), {
    ok: false,
    error: 'gap',
  });
  const b = lay(empty(), row('HAUS', 5, 7));
  assert.deepEqual(analyze(b, row('XY', 0, 0)), { ok: false, error: 'detached' });
  assert.deepEqual(analyze(b, row('X', 5, 7)), { ok: false, error: 'occupied' });
  // a gap filled by a tile on the board is fine: H _ _ S → laying in column 5 around H
  const through = analyze(b, [
    { x: 5, y: 6, l: 'O', v: 1 },
    { x: 5, y: 8, l: 'T', v: 1 },
  ]);
  assert.ok(through.ok);
  assert.deepEqual(
    through.words.map((w) => w.w),
    ['OHT'],
  );
});

test('schrabbelen: scoring – premiums only for new tiles, cross words, bingo', () => {
  // first play over the start (double word): H A U S at 5..8 → (2+1+1+1) × 2
  const first = analyze(empty(), [
    { x: 5, y: 7, l: 'H', v: 2 },
    { x: 6, y: 7, l: 'A', v: 1 },
    { x: 7, y: 7, l: 'U', v: 1 },
    { x: 8, y: 7, l: 'S', v: 1 },
  ]);
  assert.ok(first.ok);
  assert.equal(first.score, 10);
  // the start counts no more once covered: a word through it scores plain
  const b = lay(empty(), row('HAUS', 5, 7));
  const down = analyze(b, [
    { x: 7, y: 8, l: 'N', v: 1 },
    { x: 7, y: 9, l: 'D', v: 1 },
  ]);
  assert.ok(down.ok);
  assert.deepEqual(
    down.words.map((w) => [w.w, w.score]),
    [['UND', 3]],
  );
  // one tile next to two words: both count
  const c = lay(lay(empty(), row('AB', 7, 7)), col('C', 8, 8));
  const two = analyze(c, [{ x: 7, y: 8, l: 'D', v: 1 }]);
  assert.ok(two.ok);
  assert.deepEqual(two.words.map((w) => w.w).sort(), ['AD', 'DC']);
  // a double letter under a new tile: (0,7) is 'l'
  assert.equal(PREMIUM[idx(0, 7)], 'l');
  const dl = analyze(lay(empty(), row('B', 1, 7)), [{ x: 0, y: 7, l: 'A', v: 3 }]);
  assert.ok(dl.ok && dl.score === 3 * 2 + 1);
  // a blank is worth nothing
  const blank = analyze(lay(empty(), row('B', 1, 7)), [{ x: 0, y: 7, l: 'A', v: 0, b: true }]);
  assert.ok(blank.ok && blank.score === 1);
  // all seven: +50
  const seven = analyze(empty(), row('ABCDEFG', 4, 7));
  assert.ok(seven.ok && seven.bingo && seven.score === 7 * 2 + BINGO);
});

test('schrabbelen: engine – racks, blanks, swapping', () => {
  const g = new SchrabbelenEngine('de', ['a', 'b']);
  assert.equal(g.rack('a').length, 7);
  assert.equal(g.bag.length, 102 - 14);
  const r = g.rack('a');
  r[0] = { id: 900, l: '', v: 0 };
  r[1] = { id: 901, l: 'X', v: 8 };
  assert.deepEqual(g.check('a', [{ id: 999, x: 7, y: 7 }]), { ok: false, error: 'not_yours' });
  assert.deepEqual(
    g.check('a', [
      { id: 900, x: 7, y: 7 },
      { id: 901, x: 8, y: 7 },
    ]),
    { ok: false, error: 'blank' },
  );
  const c = g.check('a', [
    { id: 900, x: 7, y: 7, l: 'e' },
    { id: 901, x: 8, y: 7 },
  ]);
  assert.ok(c.ok);
  assert.deepEqual(
    c.a.words.map((w) => [w.w, w.score]),
    [['EX', 16]],
  );
  g.apply('a', c.placed, c.ids);
  assert.equal(g.board[idx(7, 7)]?.b, true);
  assert.equal(g.rack('a').length, 7);
  assert.ok(!g.rack('a').some((t) => t.id === 900 || t.id === 901));
  const before = g.bag.length;
  assert.equal(
    g.swap(
      'b',
      g
        .rack('b')
        .slice(0, 3)
        .map((t) => t.id),
    ),
    3,
  );
  assert.equal(g.bag.length, before);
  g.bag = g.bag.slice(0, 6);
  assert.equal(g.canSwap(), false);
  assert.equal(g.swap('b', [g.rack('b')[0].id]), 0);
});

test('schrabbelen: reading the AI’s verdicts', () => {
  assert.equal(parseVerdicts(null, ['A']), null);
  assert.equal(parseVerdicts('no idea', ['A']), null);
  const m = parseVerdicts(
    'Sure: {"words":[{"word":"quak","valid":false,"note":"Lautmalerei"},{"word":"HAUS","valid":true}]}',
    ['QUAK', 'HAUS'],
  )!;
  assert.deepEqual(m.get('QUAK'), { valid: false, note: 'Lautmalerei' });
  assert.equal(m.get('HAUS')?.valid, true);
  // a word it spelled differently is matched by position
  assert.equal(
    parseVerdicts('{"words":[{"word":"x","valid":true}]}', ['ZOO'])!.get('ZOO')?.valid,
    true,
  );
});

test('schrabbelen: the bot finds plays with its own words', () => {
  assert.ok(botWords('de').length > 200 && botWords('en').length > 400);
  assert.deepEqual(botWords('tr'), []);
  const rack = [...'HAUSXYZ'].map((l, id) => ({ id, l, v: 1 }));
  const plays = findPlays(empty(), rack, botWords('de'));
  assert.ok(plays.length, 'a first play');
  for (const p of plays) assert.ok(p.tiles.some((t) => t.x === CENTER && t.y === CENTER));
  assert.ok(plays.some((p) => p.words.includes('HAUS')));
  // later plays join the board and only form known words
  const b = lay(empty(), row('HAUS', 5, 7));
  const later = findPlays(
    b,
    [...'NDEBRTI'].map((l, id) => ({ id, l, v: 1 })),
    botWords('de'),
  );
  assert.ok(later.length);
  const known = new Set(botWords('de'));
  for (const p of later.slice(0, 20))
    assert.ok(
      p.words.every((w) => known.has(w)),
      p.words.join(),
    );
  // a blank stands for what is missing
  const blank = findPlays(
    empty(),
    [
      { id: 1, l: 'O', v: 1 },
      { id: 2, l: '', v: 0 },
    ],
    ['OX'],
  );
  assert.deepEqual(blank[0]?.tiles.find((t) => t.id === 2)?.l, 'X');
  // a word thrown out this turn is not tried again
  assert.ok(!findPlays(empty(), rack, ['HAUS'], new Set(['HAUS'])).length);
});

// -------------------------------------------------------------------- e2e

let srv: Awaited<ReturnType<typeof startServer>>;
before(async () => {
  srv = await startServer({ env: { BETA_GAMES: '1' } });
});
after(() => srv?.stop());

/** Two tiles of `pid`'s rack across the middle (a blank becomes an A). */
function firstPlay(view: Msg) {
  const [a, b] = view.rack;
  return [
    { id: a.id, x: 7, y: 7, ...(a.l ? {} : { l: 'A' }) },
    { id: b.id, x: 8, y: 7, ...(b.l ? {} : { l: 'A' }) },
  ];
}

const SETTINGS = { letters: 'de', rounds: '5', turnTime: 120, reviewTime: 30 };

test(
  'schrabbelen: the majority throws a word out, the clock goes on, the next try counts',
  { timeout: 60_000 },
  async () => {
    const { host, phones, by } = await setupTable(srv, ['Ada', 'Ben', 'Cem']);
    const schema = await schemaOf(host, 'schrabbelen');
    assert.ok(
      schema.some((f: Msg) => f.key === 'aiInfo'),
      'no AI: only the note',
    );
    assert.ok(!schema.some((f: Msg) => f.key === 'aiCheck'));
    const letters = schema.find((f: Msg) => f.key === 'letters');
    assert.equal(letters.default, 'de');
    assert.equal(letters.iconOnly, true, 'picked by flag');
    assert.equal(letters.options.find((o: Msg) => o.value === 'en').icon, '🇬🇧');
    assert.equal(letters.options.find((o: Msg) => o.value === 'sv').icon, '🇸🇪');
    const def = (k: string) => schema.find((f: Msg) => f.key === k).default;
    assert.equal(def('turnTime'), 60);
    assert.equal(def('reviewTime'), 5);
    assert.equal(def('rounds'), '0', 'until the bag is empty');
    host.send({ t: 'start', gameId: 'schrabbelen', settings: SETTINGS });
    const intro = await host.game('intro');
    assert.equal(intro.order.length, 3);
    host.send({ t: 'next' });
    const v = await host.game('play');
    const t = v.turn;
    const me = by(t);
    const others = phones.filter((p) => p.pid !== t);
    const pv = await me.ws.game('play', (d) => d.rack.length === 7);
    assert.ok(Math.abs(v.turnEndsAt - Date.now() - 120_000) < 2000);

    // out of turn
    others[0].ws.send({ t: 'game', a: 'pass' });
    assert.equal((await others[0].ws.event((e) => e.e === 'error')).error, 'not_your_turn');
    // an illegal play is refused right away
    me.ws.send({ t: 'game', a: 'play', tiles: [{ id: pv.rack[0].id, x: 0, y: 0, l: 'A' }] });
    assert.equal((await me.ws.event((e) => e.e === 'error')).error, 'center');

    await sleep(1500);
    const tiles = firstPlay(pv);
    me.ws.send({ t: 'game', a: 'play', tiles });
    const rv = await host.game('play', (d) => d.review?.stage === 'doubt');
    assert.equal(rv.turnEndsAt, 0, 'the clock stands still during the review');
    const left = rv.turnLeft;
    assert.ok(left < 119_000 && left > 100_000, `left ${left}`);
    assert.deepEqual(rv.review.voters.sort(), others.map((p) => p.pid).sort());
    // the player can't vote on their own words
    me.ws.send({ t: 'game', a: 'doubt', words: [] });
    // both others doubt the word → majority
    for (const p of others) p.ws.send({ t: 'game', a: 'doubt', words: [0] });
    const res = await host.game('play', (d) => d.review?.stage === 'result', 5000, 'result');
    assert.equal(res.review.accepted, false);
    assert.equal(res.review.words[0].flags, 2);
    assert.equal(res.review.words[0].ok, false);
    const rej = await me.ws.event((e) => e.e === 'rejected', 8000);
    assert.equal(rej.by, 'vote');
    const back = await host.game('play', (d) => !d.review && d.turnEndsAt > 0, 3000, 'back');
    assert.equal(back.turn, t, 'same player tries again');
    assert.equal(back.log.length, 0);
    const remaining = back.turnEndsAt - Date.now();
    assert.ok(
      remaining <= left + 200 && remaining > left - 2000,
      `not reset: ${remaining} vs ${left}`,
    );
    assert.ok(back.board.every((c: Msg) => c === null));

    // again: only one of two doubts → no majority, it counts
    me.ws.send({ t: 'game', a: 'play', tiles });
    await host.game('play', (d) => d.review?.stage === 'doubt');
    others[0].ws.send({ t: 'game', a: 'doubt', words: [0] });
    others[1].ws.send({ t: 'game', a: 'doubt', words: [] });
    const ok = await host.game('play', (d) => d.review?.stage === 'result');
    assert.equal(ok.review.accepted, true);
    assert.equal(ok.review.words[0].ok, true);
    const next = await host.game('play', (d) => d.turn !== t && !d.review, 8000, 'next turn');
    assert.equal(next.log[0].kind, 'play');
    assert.equal(next.log[0].pid, t);
    assert.ok(next.log[0].rejected.length === 1, 'the thrown-out word is in the log');
    assert.equal(next.scores[t], next.log[0].score);
    assert.ok(next.board[7 * 15 + 7] && next.board[7 * 15 + 8]);
    assert.equal(next.racks[t], 7, 'refilled');
    assert.equal(next.bag, 102 - 21 - 2);

    // nobody doubts → counts at once; then pass and swap
    const t2 = next.turn;
    const order: string[] = next.order;
    by(t2).ws.send({ t: 'game', a: 'pass' });
    const n3 = await host.game('play', (d) => d.turn !== t2, 3000, 'after pass');
    assert.equal(n3.log[0].kind, 'pass');
    const t3 = n3.turn;
    assert.equal(t3, order[(order.indexOf(t2) + 1) % 3]);
    const p3 = await by(t3).ws.game('play', (d) => d.turn === t3);
    by(t3).ws.send({ t: 'game', a: 'swap', ids: p3.rack.slice(0, 2).map((x: Msg) => x.id) });
    const n4 = await host.game('play', (d) => d.turn !== t3, 3000, 'after swap');
    assert.equal(n4.log[0].kind, 'swap');
    assert.equal(n4.log[0].swapped, 2);
    assert.equal(n4.round, 2);
    host.send({ t: 'lobby' });
    for (const ph of phones) ph.ws.close();
    host.close();
  },
);

async function aiGame(reply: string, settings: object, play: (r: Msg, voter: Msg) => void) {
  const ai = await startServer({
    env: { BETA_GAMES: '1', MODERATOR_PROVIDER: 'mock', MODERATOR_MOCK_REPLY: reply },
  });
  const { host, phones, by } = await setupTable(ai, ['Fa', 'Fb']);
  const schema = await schemaOf(host, 'schrabbelen');
  assert.ok(
    schema.some((f: Msg) => f.key === 'aiCheck'),
    'AI offered',
  );
  assert.ok(schema.some((f: Msg) => f.key === 'aiOverrule'));
  host.send({ t: 'start', gameId: 'schrabbelen', settings: { ...SETTINGS, ...settings } });
  const intro = await host.game('intro');
  host.send({ t: 'next' });
  const t = intro.order[0];
  const me = by(t);
  const voter = phones.find((p) => p.pid !== t)!;
  const pv = await me.ws.game('play', (d) => d.rack.length === 7);
  me.ws.send({ t: 'game', a: 'play', tiles: firstPlay(pv) });
  const r = await host.game('play', (d) => d.review?.stage === 'doubt');
  play(r, voter);
  return { ai, host, phones, me, voter, t };
}

test('schrabbelen: the AI decides on a doubted word', { timeout: 60_000 }, async () => {
  const { ai, host, me, voter } = await aiGame(
    '{"words":[{"word":"QQ","valid":false,"note":"kein Wort"}]}',
    { aiCheck: true },
    (_r, v) => v.ws.send({ t: 'game', a: 'doubt', words: [0] }),
  );
  try {
    const res = await host.game('play', (d) => d.review?.stage === 'result', 8000, 'result');
    assert.equal(res.ai.check, true);
    assert.equal(res.review.words[0].ai.valid, false);
    assert.equal(res.review.words[0].ai.note, 'kein Wort');
    assert.equal(res.review.accepted, false);
    assert.equal((await me.ws.event((e) => e.e === 'rejected', 8000)).by, 'ai');
    void voter;
  } finally {
    host.send({ t: 'closeLobby' });
    ai.stop();
  }
});

test('schrabbelen: the players overrule the AI', { timeout: 60_000 }, async () => {
  const { ai, host, me, voter, t } = await aiGame(
    '{"words":[{"word":"QQ","valid":false,"note":"kein Wort"}]}',
    { aiCheck: true, aiOverrule: true },
    (_r, v) => v.ws.send({ t: 'game', a: 'doubt', words: [0] }),
  );
  try {
    const vote = await host.game('play', (d) => d.review?.stage === 'vote', 8000, 'vote');
    assert.equal(vote.review.words[0].ai.valid, false, 'the AI suggests: out');
    const pv = await voter.ws.game('play', (d) => d.review?.stage === 'vote');
    assert.equal(pv.voted, false);
    // the only voter says: it counts
    voter.ws.send({ t: 'game', a: 'vote', invalid: [] });
    const res = await host.game('play', (d) => d.review?.stage === 'result', 5000, 'result');
    assert.equal(res.review.accepted, true);
    const ach = await me.ws.wait((m) => m.t === 'achievement', 5000, 'achievement');
    assert.ok(JSON.stringify(ach.ach).includes('overruled'), JSON.stringify(ach.ach));
    const next = await host.game('play', (d) => d.turn !== t, 8000, 'next turn');
    assert.equal(next.log[0].kind, 'play');
  } finally {
    host.send({ t: 'closeLobby' });
    ai.stop();
  }
});

test(
  'schrabbelen: a whole game with automatic players reaches the podium',
  { timeout: 90_000 },
  async () => {
    const { host, phones } = await setupTable(srv, ['Ida', 'Jan', 'Kim']);
    for (const ph of phones)
      ph.ws.ws.on('message', (raw) => {
        const m = JSON.parse(String(raw));
        const d = m.t === 'view' && m.view?.screen === 'game' ? m.view.data : null;
        if (d?.screen !== 'play' || d.final) return;
        const r = d.review;
        if (r && r.voters.includes(d.me) && !d.voted && r.stage === 'doubt')
          return ph.ws.send({ t: 'game', a: 'doubt', words: [] });
        if (d.turn !== d.me || r) return;
        const plays = findPlays(d.board, d.rack, botWords('de'));
        if (plays.length) ph.ws.send({ t: 'game', a: 'play', tiles: plays[0].tiles });
        else if (d.canSwap) ph.ws.send({ t: 'game', a: 'swap', ids: [d.rack[0].id] });
        else ph.ws.send({ t: 'game', a: 'pass' });
      });
    host.send({ t: 'start', gameId: 'schrabbelen', settings: { ...SETTINGS, rounds: '5' } });
    await host.game('intro');
    host.send({ t: 'next' });
    const end = await host.game('play', (d) => !!d.final, 60_000, 'final count');
    assert.equal(end.final.length, 3);
    assert.ok(
      end.log.some((e: Msg) => e.kind === 'play'),
      'words were laid',
    );
    assert.ok(end.board.filter(Boolean).length >= 4);
    for (const f of end.final) assert.equal(f.score, end.scores[f.pid]);
    host.send({ t: 'next' });
    const podium = await host.view('podium', 10_000);
    assert.equal(podium.view.ranking.length, 3);
    host.send({ t: 'lobby' });
    for (const ph of phones) ph.ws.close();
    host.close();
  },
);
