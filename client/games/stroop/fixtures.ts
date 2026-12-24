/** Sample TV and phone screens for /preview.html?game=stroop (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { ColorId, Key, Row, Sign, StroopTypes } from '/shared/games/stroop.js';

const FOUR: ColorId[] = ['red', 'blue', 'green', 'yellow'];
const plain: Key[] = FOUR.map((color) => ({ color, ink: null }));
const lying: Key[] = FOUR.map((color, i) => ({ color, ink: FOUR[(i + 1) % 4] }));
const mixed: Key[] = [lying[2], lying[0], lying[3], lying[1]];
const six: Key[] = (['white', 'red', 'purple', 'green', 'yellow', 'blue'] as ColorId[]).map(
  (color, i, all) => ({ color, ink: all[(i + 1) % 6] }),
);

const SIGN1: Sign = { word: 'red', ink: 'blue', paper: null };
const SIGN2: Sign = { word: 'green', ink: 'yellow', paper: 'red' };
const SIGN3: Sign = { word: 'yellow', ink: 'red', paper: 'blue' };

/** The players: `pressed` of them did, every fourth one wrong. */
const rows = (ctx: PreviewCtx, pressed: number, over = false): Row[] =>
  ctx.players.map((p, i) => {
    const done = i < pressed;
    const right = done && i % 4 !== 2;
    return {
      pid: p.id,
      score: 1980 - i * 110 + (over && right ? 180 - i * 5 : 0),
      done,
      right: over && done ? right : null,
      ms: over && done ? 870 + i * 90 : null,
      points: over && right ? 180 - i * 5 : 0,
    };
  });

const head = (ctx: PreviewCtx, stage: number, pressed = 0, over = false) => ({
  stage,
  n: 3,
  total: 8,
  ask: 'ink' as const,
  rows: rows(ctx, pressed, over),
});
const stage = (ctx: PreviewCtx, n: number) => ({
  screen: 'stage' as const,
  key: `st${n}`,
  stage: n,
  ask: 'ink' as const,
  example: [SIGN1, SIGN2, SIGN3][n - 1],
  keys: [plain, lying, mixed][n - 1],
  endsAt: ctx.now + 9_000,
});
const ready = (ctx: PreviewCtx) => ({
  screen: 'ready' as const,
  key: 'r19',
  ...head(ctx, 3),
  ask: 'paper' as const,
  buttons: 4,
});
const running = { screen: 'sign' as const, key: 's19', answer: null, fastest: null };
const one = (ctx: PreviewCtx, pressed = 1) => ({
  ...running,
  ...head(ctx, 1, pressed),
  sign: SIGN1,
  keys: plain,
  endsAt: ctx.now + 3_400,
});
const two = (ctx: PreviewCtx, pressed = 2) => ({
  ...running,
  ...head(ctx, 2, pressed),
  sign: SIGN2,
  keys: lying,
  endsAt: ctx.now + 3_000,
});
const three = (ctx: PreviewCtx, pressed = 1) => ({
  ...running,
  ...head(ctx, 3, pressed),
  ask: 'paper' as const,
  sign: SIGN3,
  keys: mixed,
  endsAt: ctx.now + 2_600,
});
const over = (ctx: PreviewCtx) => ({
  ...three(ctx),
  rows: rows(ctx, ctx.players.length, true),
  answer: 'blue' as const,
  fastest: ctx.players[0].id,
});
const nobody = (ctx: PreviewCtx) => ({
  ...two(ctx),
  rows: rows(ctx, 0).map((r, i) => ({ ...r, done: i < 2, right: i < 2 ? false : null })),
  answer: 'yellow' as const,
});
const sixColors = (ctx: PreviewCtx) => ({
  ...three(ctx),
  sign: { word: 'purple', ink: 'white', paper: 'green' } as Sign,
  keys: six,
});
/** The colours everybody can tell apart, with the longest word. */
const clear = (ctx: PreviewCtx) => ({
  ...three(ctx),
  sign: { word: 'black', ink: 'yellow', paper: 'white' } as Sign,
  keys: (['white', 'blue', 'black', 'yellow'] as ColorId[]).map((color, i, all) => ({
    color,
    ink: all[(i + 1) % 4],
  })),
});

export const fixtures: Fixtures<StroopTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({ screen: 'intro', key: 'intro', signs: 8, endsAt: ctx.now + 12_000 }),
  },
  stage1: { title: 'Stage 1: the rule', view: (ctx) => stage(ctx, 1) },
  stage2: { title: 'Stage 2: the rule', view: (ctx) => stage(ctx, 2) },
  stage3: { title: 'Stage 3: the rule', view: (ctx) => stage(ctx, 3) },
  ready: { title: 'Get ready: only the question', max: 16, view: (ctx) => ready(ctx) },
  sign1: { title: 'A sign of stage 1', max: 16, view: (ctx) => one(ctx) },
  sign2: { title: 'A sign of stage 2', max: 16, view: (ctx) => two(ctx) },
  sign3: { title: 'A sign of stage 3', max: 16, view: (ctx) => three(ctx) },
  clear: { title: 'The clear colours, a long word', max: 16, view: (ctx) => clear(ctx) },
  over: { title: 'The solution', max: 16, view: (ctx) => over(ctx) },
  nobody: { title: 'The solution: nobody got it', max: 16, view: (ctx) => nobody(ctx) },
  scores: {
    title: 'Standings after a stage',
    max: 16,
    view: (ctx) => ({
      screen: 'scores',
      key: 'z2',
      last: false,
      standings: ctx.players.map((p, i) => ({
        pid: p.id,
        score: 2460 - i * 140,
        rank: i + 1,
        delta: 1210 - i * 60,
      })),
    }),
  },
};

const phoneOnly = { no: 19, mine: null, streak: 2 };
export const phone: PhoneFixtures<StroopTypes> = {
  intro: { title: 'Intro', view: () => ({ screen: 'intro', key: 'intro', signs: 8 }) },
  stage2: { title: 'Stage 2: the rule', view: (ctx) => stage(ctx, 2) },
  ready: { title: 'Get ready: only the question', view: (ctx) => ready(ctx) },
  sign1: { title: 'A sign of stage 1', view: (ctx) => ({ ...one(ctx, 0), ...phoneOnly }) },
  sign2: { title: 'A sign of stage 2', view: (ctx) => ({ ...two(ctx, 0), ...phoneOnly }) },
  sign3: { title: 'A sign of stage 3', view: (ctx) => ({ ...three(ctx, 0), ...phoneOnly }) },
  six: { title: 'Six colours', view: (ctx) => ({ ...sixColors(ctx), ...phoneOnly }) },
  clear: {
    title: 'The clear colours, a long word',
    view: (ctx) => ({ ...clear(ctx), ...phoneOnly }),
  },
  locked: {
    title: 'Pressed, waiting for the others',
    view: (ctx) => ({ ...three(ctx), ...phoneOnly, mine: 'blue' }),
  },
  right: {
    title: 'The solution: right',
    view: (ctx) => ({ ...over(ctx), ...phoneOnly, mine: 'blue', streak: 3 }),
  },
  wrong: {
    title: 'The solution: fell for the word',
    me: 2,
    view: (ctx) => ({ ...over(ctx), ...phoneOnly, mine: 'yellow', streak: 0 }),
  },
  late: {
    title: 'The solution: too slow',
    me: 3,
    view: (ctx) => ({ ...nobody(ctx), ...phoneOnly, streak: 0 }),
  },
};
