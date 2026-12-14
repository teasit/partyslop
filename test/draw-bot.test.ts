// The Kritzeln bot: its sketchbook (every sketch draws cleanly wherever it lands), the word-list
// solver and how it behaves as drawer and guesser (a fake BotKit, ticks run by hand).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAW_W, DRAW_H, PALETTE_PX, paintOp, sanitizeOp } from '../shared/draw-core.ts';
import { closeAnswer, sameAnswer } from '../server/text.ts';
import { loadWordSets } from '../server/games/draw/words.ts';
import { SKETCHES, place, randomPlacement, sketchFor } from '../server/games/draw/sketches.ts';
import {
  dictionary,
  drawBot,
  fillStays,
  fitsMask,
  odds,
  ruledOut,
  strokes,
  typo,
} from '../server/games/draw/bot.ts';
import type { BotKit } from '../server/types.ts';

const SETS = loadWordSets(null);
const ALLTAG = 'builtin/01-alltag';

/** A seeded Math.random for the length of `fn` – the bots roll a lot of dice. */
function seeded<T>(seed: number, fn: () => T): T {
  const real = Math.random;
  let s = seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = real;
  }
}

/** A BotKit whose timers run when the test says so: `run(n)` = n ticks of every loop. */
function fakeKit() {
  const sent: any[] = [];
  let loops: ((() => boolean) | null)[] = [];
  const later: (() => void)[] = [];
  const kit: BotKit = {
    send: (m) => void sent.push(m),
    later: (fn) => void later.push(fn),
    every: (fn) => void loops.push(fn),
    once: (_key, fn) => void later.push(fn),
    fresh: () => true,
    pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
    list: (_name, fallback) => fallback,
    stopped: () => false,
  };
  return {
    kit,
    sent,
    run(n = 1) {
      for (let i = 0; i < n; i++) {
        for (const fn of later.splice(0)) fn();
        loops = loops.map((fn) => (fn && fn() ? fn : null));
      }
    },
    running: () => loops.filter(Boolean).length,
  };
}

const intro = (sets: string[], drawTime = 80) => ({
  screen: 'intro',
  key: 'intro',
  rounds: 3,
  drawTime,
  sets,
});

function turn(o: Record<string, any>) {
  return {
    screen: 'turn',
    key: 't1',
    phase: 'draw',
    round: 1,
    rounds: 3,
    drawer: 'd',
    endsAt: Date.now() + 40_000,
    mask: null,
    feed: [],
    extra: null,
    role: 'guesser',
    solved: null,
    word: null,
    score: 0,
    ...o,
  };
}

const maskOf = (word: string, show: (i: number) => boolean) =>
  [...word].map((ch, i) => (/[\p{L}\p{N}]/u.test(ch) && !show(i) ? null : ch));

const guesses = (sent: any[]) => sent.filter((m) => m.a === 'guess').map((m) => m.text);

// ------------------------------------------------------------------ sketchbook

test('every sketch is named after a word of the built-in lists', () => {
  const words = new Set(SETS.flatMap((s) => s.words.map((w) => w.word.toLowerCase())));
  for (const sk of SKETCHES)
    assert.ok(
      sk.names.some((n) => words.has(n.toLowerCase())),
      `${sk.names[0]}: no word list has it`,
    );
  assert.equal(sketchFor('  sONNE ')?.names[0], 'Sonne');
  assert.equal(sketchFor('Bauchschmerzen'), null);
});

test('every sketch draws cleanly wherever it lands: valid ops, no fill leaks', () => {
  // the extremes of the random placement (smallest + top left + mirrored, biggest + bottom right)
  // and a few in between
  const dice = [() => 0, () => 0.999, () => 0.5];
  for (let i = 0; i < 5; i++) {
    let s = i * 7919 + 1;
    dice.push(() => ((s = (s * 48271) % 2147483647) / 2147483647) % 1);
  }
  for (const sk of SKETCHES)
    for (const rnd of dice) {
      const at = randomPlacement(sk, rnd);
      const px = new Uint32Array(DRAW_W * DRAW_H).fill(PALETTE_PX[0]);
      const ops = strokes(place(sk, at), 0, rnd).filter((o) => o !== null);
      assert.ok(ops.length > 0 && ops.length <= 200, `${sk.names[0]}: ${ops.length} ops`);
      for (const op of ops) {
        assert.deepEqual(sanitizeOp(op), op, `${sk.names[0]}: op the server would change`);
        if (op.t === 'f')
          assert.ok(fillStays(px, op), `${sk.names[0]}: fill at ${op.x},${op.y} leaks`);
        paintOp(px, op);
      }
    }
});

test('strokes: short pieces that join up, a pause after every stroke', () => {
  const p = Array.from({ length: 40 }, (_, i) => i);
  const ops = strokes(
    [
      { c: 1, s: 2, p },
      { c: 4, x: 5, y: 6 },
      { c: 1, s: 4, p: [9, 9] },
    ],
    7,
  );
  const lines = ops.filter((o) => o?.t === 'l') as any[];
  assert.ok(
    lines.every((o) => o.p.length <= 16),
    'at most 8 points a piece',
  );
  // the pieces of a stroke overlap by one point, so the line has no gaps
  const first = lines.filter((o) => o.g === 7);
  assert.deepEqual(first[0].p.slice(-2), first[1].p.slice(0, 2));
  assert.deepEqual(
    first.flatMap((o, i) => (i ? o.p.slice(2) : o.p)),
    p,
  );
  assert.deepEqual(
    ops.find((o) => o?.t === 'f'),
    { t: 'f', c: 4, x: 5, y: 6, g: 8 },
  );
  assert.deepEqual(lines.at(-1), { t: 'l', c: 1, s: 4, g: 9, p: [9, 9] });
  assert.ok(ops.filter((o) => o === null).length >= 3);
});

// ------------------------------------------------------------------ solver

test('dictionary: the chosen sets, else everything but 18+', () => {
  const alltag = dictionary([ALLTAG], SETS);
  assert.equal(alltag.length, SETS.find((s) => s.id === ALLTAG)!.words.length);
  const all = dictionary(null, SETS);
  const nsfw = SETS.filter((s) => s.nsfw).flatMap((s) => s.words.map((w) => w.word));
  assert.ok(nsfw.length > 0);
  assert.ok(!all.some((k) => nsfw.includes(k.word)), 'no 18+ words unless chosen');
  assert.deepEqual(dictionary(['custom/gone'], SETS), all, 'unknown sets: everything');
  const words = all.map((k) => k.word.toLowerCase());
  assert.equal(new Set(words).size, words.length, 'each word once');
});

test('fitsMask: length, shown letters (any case), spaces and dashes', () => {
  const [k] = dictionary(null, [
    { id: 'x', words: [{ word: 'Rote Bete', alt: ['Rote Rübe'] }] } as any,
  ]);
  assert.ok(fitsMask(k, [null, null, null, null, ' ', null, null, null, null]));
  assert.ok(fitsMask(k, ['R', null, null, 'E', ' ', null, null, null, 'e']));
  assert.ok(!fitsMask(k, [null, null, null, null, null, null, null, null, null]));
  assert.ok(!fitsMask(k, ['R', 'a', null, null, ' ', null, null, null, null]));
  assert.ok(!fitsMask(k, [null, null, null, ' ', null, null, null, null]));
  assert.ok(ruledOut(k, 'rote rübe'), 'a wrong guess crosses out the word and its forms');
  assert.ok(!ruledOut(k, 'Rote Grütze'));
});

test('odds: rarely with many words or early on, often with few', () => {
  assert.ok(odds(1, 0.5) > odds(3, 0.5));
  assert.ok(odds(3, 0.5) > odds(30, 0.5));
  assert.ok(odds(1, 0.9) > odds(1, 0.25));
  assert.equal(odds(1, 0.5, { elapsed: 0 }), 0, 'no picture yet');
  assert.ok(odds(1, 0.5, { elapsed: 0.1 }) < odds(1, 0.5) / 5);
  assert.equal(odds(30, 0.5, { letters: 0 }), odds(30, 0.5) / 2);
  assert.ok(odds(1, 0.9, { alert: true, others: true, late: true }) <= 0.85);
});

test('typo: one slip of the finger the game still calls close (or right)', () => {
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) % 1;
  let slips = 0;
  for (const k of dictionary(null, SETS))
    for (let i = 0; i < 5; i++) {
      const t = typo(k.word, rnd);
      if (t === k.word) continue;
      slips++;
      assert.ok(
        sameAnswer(t, k.word, 0.88) || closeAnswer(t, k.word),
        `${k.word} → ${t} is too far off`,
      );
    }
  assert.ok(slips > 3000, `${slips} slips`);
  assert.equal(typo('Eis', rnd), 'Eis', 'too short to slip');
});

// ------------------------------------------------------------------ the bot

test('drawer: picks a word it can draw, draws it and finishes after everybody guessed', () => {
  const { kit, sent, run, running } = fakeKit();
  const bot = drawBot(kit);
  bot.view(intro([ALLTAG]), false);
  const choices = [
    { key: 'a', word: 'Bauchschmerzen' },
    { key: 'b', word: 'Sonne' },
    { key: 'c', word: 'Lampenfieber' },
  ];
  const drawer = { role: 'drawer', choices, word: null, guessedCount: 0 };
  bot.view(turn({ ...drawer, phase: 'choose' }), false);
  bot.view(turn({ ...drawer, phase: 'choose' }), false);
  run();
  assert.deepEqual(
    sent.filter((m) => m.a === 'choose'),
    [{ a: 'choose', key: 'b' }],
  );
  const drawing = { ...drawer, choices: null, word: 'Sonne' };
  bot.view(turn(drawing), false);
  run(5);
  const early = sent.filter((m) => m.a === 'draw').length;
  assert.ok(early > 0 && early <= 5, 'one op per tick');
  // everybody guessed before it was done: it takes "Let me Paint!" and draws on
  bot.view(turn({ ...drawing, extra: 'offer' }), false);
  run();
  assert.equal(sent.filter((m) => m.a === 'paintOn').length, 1);
  bot.view(turn({ ...drawing, extra: 'paint' }), false);
  run(400);
  const ops = sent.filter((m) => m.a === 'draw').flatMap((m) => m.ops);
  assert.ok(ops.length > 10, `${ops.length} ops`);
  assert.ok(
    ops.some((o) => o.t === 'f'),
    'the sun is filled in',
  );
  for (const op of ops) assert.deepEqual(sanitizeOp(op), op);
  assert.equal(running(), 0, 'done drawing');
});

test('drawer: without a drawable word it scribbles, and stops when the turn ends', () => {
  const { kit, sent, run, running } = fakeKit();
  const bot = drawBot(kit);
  bot.view(intro([ALLTAG]), false);
  const choices = [{ key: 'a', word: 'Bauchschmerzen' }];
  bot.view(turn({ role: 'drawer', phase: 'choose', choices, word: null }), false);
  run();
  assert.deepEqual(sent.at(-1), { a: 'choose', key: 'a' });
  bot.view(turn({ role: 'drawer', choices: null, word: 'Bauchschmerzen' }), false);
  run(3);
  assert.ok(sent.some((m) => m.a === 'draw'));
  bot.view({ screen: 'end', key: 't1', word: 'Bauchschmerzen' }, false);
  const before = sent.length;
  run(50);
  assert.equal(sent.length, before, 'nothing after the turn');
  assert.equal(running(), 0);
});

test('guesser: waits for a picture, then guesses the one word that fits', () => {
  const alltag = dictionary([ALLTAG], SETS);
  // all letters shown but the first: (nearly always) one word left
  const k = alltag.find(
    (k) =>
      k.chars.length >= 6 &&
      alltag.filter((o) =>
        fitsMask(
          o,
          maskOf(k.word, (i) => i > 0),
        ),
      ).length === 1,
  )!;
  for (const seed of [1, 2, 3, 4, 5])
    seeded(seed, () => {
      const { kit, sent, run } = fakeKit();
      const bot = drawBot(kit);
      bot.view(intro([ALLTAG]), false);
      bot.view(turn({ mask: maskOf(k.word, (i) => i > 0) }), false);
      run(3);
      assert.equal(guesses(sent).length, 0, 'no guess in the first ticks');
      run(1000);
      const [first] = guesses(sent);
      assert.ok(first, `seed ${seed}: no guess`);
      assert.ok(
        sameAnswer(first, k.word, 0.88) || closeAnswer(first, k.word),
        `seed ${seed}: ${first} for ${k.word}`,
      );
      // got it: no more guesses
      bot.view(turn({ mask: maskOf(k.word, () => true), solved: { points: 100 } }), false);
      const n = sent.length;
      run(100);
      assert.equal(sent.length, n);
    });
});

test('guesser: wrong guesses in the feed are crossed out', () => {
  const dict = dictionary([ALLTAG], SETS);
  // two words that differ in a few letters only, nothing else fits the letters they share
  let pair: [string, string, (string | null)[]] | null = null;
  for (const a of dict)
    for (const b of dict) {
      if (pair || a === b || a.chars.length !== b.chars.length) continue;
      const mask = a.chars.map((ch, i) => (ch === b.chars[i] ? [...a.word][i] : null));
      if (mask.filter((m) => m === null).length > 3) continue;
      if (dict.filter((k) => fitsMask(k, mask)).length === 2) pair = [a.word, b.word, mask];
    }
  if (!pair) {
    // no such pair in this list: the same check with a made-up one
    const words = dictionary(null, [
      {
        id: 'x',
        words: [
          { word: 'Mund', alt: [] },
          { word: 'Hund', alt: [] },
        ],
      } as any,
    ]);
    assert.ok(ruledOut(words[0], 'mund') && !ruledOut(words[1], 'mund'));
    return;
  }
  const [a, b, mask] = pair;
  seeded(7, () => {
    const { kit, sent, run } = fakeKit();
    const bot = drawBot(kit);
    bot.view(intro([ALLTAG]), false);
    bot.view(turn({ mask, feed: [{ pid: 'p', text: a }] }), false);
    run(1000);
    const g = guesses(sent);
    assert.ok(g.length > 0);
    assert.ok(!g.some((t) => sameAnswer(t, a, 0.88)), `guessed ${a} again`);
  });
});

test('guesser: after "knapp daneben!" it types the word again, right away', () => {
  const dict = dictionary(['builtin/02-tiere-natur'], SETS);
  const k = dict.find((k) => {
    if (k.chars.length < 6) return false;
    const near = typo(k.word, () => 0.5);
    return dict.filter((o) => o.forms.some((f) => closeAnswer(near, f))).length === 1;
  })!;
  const near = typo(k.word, () => 0.5);
  seeded(3, () => {
    const { kit, sent, run } = fakeKit();
    const bot = drawBot(kit);
    bot.view(intro(['builtin/02-tiere-natur']), false);
    // nothing shown yet: far too many words to dare a guess
    bot.view(turn({ mask: maskOf(k.word, () => false) }), false);
    run(1);
    bot.event!({ e: 'close', text: near });
    run(10);
    const g = guesses(sent);
    assert.ok(g.length > 0, 'no retry');
    assert.ok(sameAnswer(g[0], k.word, 0.88), `${g[0]} for ${k.word}`);
  });
});

test('guesser in the audience: never hears if it was right, so stops once sure', () => {
  const alltag = dictionary([ALLTAG], SETS);
  const mask = (k: { word: string }) => maskOf(k.word, (i) => i > 0);
  const k = alltag.find(
    (k) => k.chars.length >= 6 && alltag.filter((o) => fitsMask(o, mask(k))).length === 1,
  )!;
  seeded(11, () => {
    const { kit, sent, run, running } = fakeKit();
    const bot = drawBot(kit);
    bot.view(intro([ALLTAG]), true);
    bot.view(turn({ role: 'audience', mask: mask(k) }), true);
    run(1000);
    assert.equal(guesses(sent).length, 1);
    assert.equal(running(), 0);
  });
});
