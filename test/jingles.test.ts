// The jingles that say how something ended: only one sounds at a time, whatever a game plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chip } from '../client/js/common/audio.ts';
import { roundEnd } from '../client/js/common/round-end.ts';
import { SFX_NAMES } from '../shared/protocol.ts';

interface FakeGain {
  cutAt: number | null;
  gain: { setTargetAtTime: (v: number, t: number) => void };
  connect: () => void;
  disconnect: () => void;
}

/** An engine that notes on which jingle's bus its notes play, with a clock the test sets. */
function engine() {
  const chip = new Chip();
  const ctx = {
    currentTime: 1,
    state: 'running',
    createGain(): FakeGain {
      const g: FakeGain = {
        cutAt: null,
        gain: { setTargetAtTime: (_v, t) => (g.cutAt = t) },
        connect() {},
        disconnect() {},
      };
      return g;
    },
  };
  const played: { t: number; bus: FakeGain }[] = [];
  Object.assign(chip, {
    ctx,
    tone: (o: { t: number; bus: FakeGain }) => played.push(o),
    noise: (o: { t: number; bus: FakeGain }) => played.push(o),
  });
  /** what a jingle started: its bus (null: it was left out) and when its first note comes */
  const play = (fn: () => void) => {
    const n = played.length;
    fn();
    const mine = played.slice(n);
    assert.ok(new Set(mine.map((p) => p.bus)).size <= 1, 'one jingle, one bus');
    return mine.length ? { bus: mine[0].bus, t: Math.min(...mine.map((p) => p.t)) } : null;
  };
  return { chip, ctx, play };
}

test('jingles: winning cuts losing, and nothing lighter plays over it', () => {
  const { chip, ctx, play } = engine();
  const lost = play(() => chip.oops())!;
  ctx.currentTime += 0.01;
  const won = play(() => chip.win())!;
  assert.equal(lost.bus.cutAt, ctx.currentTime, 'the lighter one is cut');
  assert.ok(won);
  assert.equal(won.bus.cutAt, null);
  assert.equal(
    play(() => chip.oops()),
    null,
    'left out while the win jingle sounds',
  );
  assert.equal(
    play(() => chip.buzzer()),
    null,
  );
  assert.ok(play(() => chip.fanfare()));
  assert.equal(won.bus.cutAt, ctx.currentTime, 'the fanfare is heavier');
  ctx.currentTime += 5;
  assert.ok(
    play(() => chip.oops()),
    'over: the next one plays',
  );
});

test('jingles: the same one twice in a moment is one, later it starts again', () => {
  const { chip, ctx, play } = engine();
  const first = play(() => chip.win())!;
  ctx.currentTime += 0.1;
  assert.equal(
    play(() => chip.win()),
    null,
    'two boards finish together',
  );
  ctx.currentTime += 0.4;
  assert.ok(play(() => chip.win()));
  assert.equal(first.bus.cutAt, ctx.currentTime);
});

test('jingles: they can wait for the explosion before them', () => {
  const { chip, ctx, play } = engine();
  assert.ok(play(() => chip.win(0.35))!.t >= ctx.currentTime + 0.35);
});

test('jingles: other sound effects neither cut nor wait', () => {
  const { chip, play } = engine();
  const won = play(() => chip.win())!;
  assert.ok(play(() => chip.thud()));
  assert.ok(play(() => chip.coin()));
  assert.equal(won.bus.cutAt, null);
});

test('jingles: the phones hear them and the thud too', () => {
  for (const name of ['win', 'roundOver', 'oops', 'thud'] as const)
    assert.ok(SFX_NAMES.includes(name), name);
});

test('the end of a round: a win only if one side beat another', () => {
  const end = (winners: string[], players: number, teams: Record<string, number> = {}) => {
    const said: string[] = [];
    roundEnd(
      { win: (s) => said.push(`win ${s}`), roundOver: (s) => said.push(`over ${s}`) },
      { winners, players, teamOf: (pid) => (pid in teams ? { id: teams[pid] } : undefined) },
      0.35,
    );
    return said.join();
  };
  assert.equal(end(['a'], 3), 'win 0.35');
  assert.equal(end(['a'], 1), 'over 0.35', 'playing alone: nobody was beaten');
  assert.equal(end([], 3), 'over 0.35');
  assert.equal(end(['a', 'b'], 3), 'over 0.35', 'a draw');
  assert.equal(end(['a', 'b'], 4, { a: 0, b: 0, c: 1, d: 1 }), 'win 0.35', 'a team wins together');
  assert.equal(end(['a', 'c'], 4, { a: 0, b: 0, c: 1, d: 1 }), 'over 0.35');
  assert.equal(end(['a', 'b'], 2, { a: 0, b: 0 }), 'over 0.35', 'one team alone');
});

test('a sound that starts in the past starts now (t: 0 in a running game was silent)', () => {
  // Node has no WebAudio: the synth only asks whether a wave is one of these
  (globalThis as { PeriodicWave?: unknown }).PeriodicWave ??= class {};
  const chip = new Chip();
  const starts: number[] = [];
  const param = {
    value: 0,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
  };
  const node = () => ({
    gain: param,
    frequency: param,
    connect: (to: unknown) => to,
    setPeriodicWave() {},
    start: (t: number) => starts.push(t),
    stop() {},
  });
  Object.assign(chip, {
    ctx: {
      currentTime: 30,
      createBufferSource: node,
      createBiquadFilter: node,
      createGain: node,
      createOscillator: node,
    },
  });
  chip.noise({ t: 0, dur: 0.4 });
  chip.tone({ freq: 440, t: 0, dur: 0.1 });
  chip.noise({ dur: 0.4 });
  chip.tone({ freq: 440, t: 31, dur: 0.1 });
  assert.deepEqual(starts, [30, 30, 30, 31]);
});
