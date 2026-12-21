/** Sample TV and phone screens for /preview.html?game=zivten (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  TASK_IDS,
  type Fate,
  type PhoneTick,
  type Row,
  type SabKind,
  type Wall,
  type ZivtenHostView,
  type ZivtenPlayerView,
  type ZivtenTypes,
} from '/shared/games/zivten.js';

const WALLS: Wall[] = [[0, 2], [1, 0], [4, 1], null, [2, 0], [5, 3]];
const fates = (ctx: PreviewCtx): Record<string, Fate> =>
  Object.fromEntries(
    ctx.players.map((p, i) => [p.id, i === 3 ? 'jail' : i === 4 ? 'out' : 'free'] as const),
  );
const sab = (ctx: PreviewCtx, k: SabKind) => ({
  k,
  endsAt: ctx.now + 30_000,
  fixed: [false, false] as [boolean, boolean],
});

const hostPlay = (ctx: PreviewCtx): Extract<ZivtenHostView, { screen: 'play' }> => ({
  screen: 'play',
  key: 'p1-0',
  round: 1,
  rounds: 2,
  endsAt: ctx.now + 312_000,
  done: 9,
  total: 25,
  fates: fates(ctx),
  sab: null,
  cam: null,
  walls: WALLS,
});
const meetBase = (ctx: PreviewCtx) => ({
  key: 'm1',
  call: { by: ctx.players[1].id, slipper: ctx.players[3].id, room: 'parkhaus' as const },
  fates: fates(ctx),
  endsAt: ctx.now + 60_000,
});
const range = { players: 8, min: 4, max: 16 };

export const fixtures: Fixtures<ZivtenTypes> = {
  intro: {
    title: 'Intro',
    ...range,
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 20_000, rounds: 2 }),
  },
  roles: {
    title: 'Roles are dealt',
    ...range,
    view: (ctx) => ({
      screen: 'roles',
      key: 'r',
      endsAt: ctx.now + 9000,
      cops: 2,
      round: 1,
      rounds: 2,
    }),
  },
  play: {
    title: 'The quarter, Oma Gerda and the camera',
    ...range,
    view: (ctx) => ({ ...hostPlay(ctx), cam: 'club' }),
    events: (ctx) => [
      {
        e: 'cam',
        p: [
          [1500, 500],
          [2000, 740],
          [2100, 260],
        ],
      },
      { e: 'oma', r: { k: 'seen', room: 'schrauber', pid: ctx.players[2].id } },
    ],
  },
  raid: {
    title: 'Big raid',
    ...range,
    view: (ctx) => ({ ...hostPlay(ctx), sab: sab(ctx, 'raid') }),
  },
  meet: {
    title: 'Crisis meeting',
    ...range,
    view: (ctx) => ({
      screen: 'meet',
      ...meetBase(ctx),
      voted: ctx.players.slice(0, 2).map((p) => p.id),
    }),
  },
  verdict: {
    title: 'Off to Offenbach',
    ...range,
    view: (ctx) => ({
      screen: 'verdict',
      ...meetBase(ctx),
      votes: Object.fromEntries(
        ctx.players.map((p, i) => [p.id, i % 3 === 2 ? '' : ctx.players[i % 5 ? 0 : 1].id]),
      ),
      out: ctx.players[0].id,
      wasCop: false,
    }),
  },
  end: {
    title: 'Who was who',
    ...range,
    view: (ctx) => ({
      screen: 'end',
      key: 'e',
      endsAt: ctx.now + 16_000,
      round: 1,
      rounds: 2,
      winner: 'cop',
      why: 'time',
      reveal: ctx.players.map((p, i) => ({
        pid: p.id,
        role: i < 1 + ctx.players.length / 6 ? 'cop' : 'crook',
        job: 1 + (i % 14),
        fate: 'free',
        tasks: i % 6,
        busts: i % 3,
        cash: (i % 4) * 150,
        pts: 10 - (i % 7),
      })),
      totals: Object.fromEntries(ctx.players.map((p, i) => [p.id, 20 - i])),
    }),
  },
};

const pad = (
  ctx: PreviewCtx,
  over: Partial<Extract<ZivtenPlayerView, { screen: 'play' }>> = {},
): ZivtenPlayerView => ({
  screen: 'play',
  key: 'p1-0',
  me: ctx.players[0].id,
  order: ctx.players.map((p) => p.id),
  role: 'crook',
  mates: [],
  fate: 'free',
  tasks: [
    { id: 'neon', step: 0 },
    { id: 'snow', step: 1 },
    { id: 'cash', step: 0 },
    { id: 'coke', step: 1 },
    { id: 'tag3', step: 0 },
  ],
  done: 9,
  total: 25,
  endsAt: ctx.now + 312_000,
  sab: null,
  bustAt: 0,
  sabAt: 0,
  meets: 1,
  meetAt: 0,
  cellAt: 0,
  walls: WALLS,
  cash: 230,
  soldAt: {},
  blockAt: 0,
  ...over,
});
const tick = (over: Partial<PhoneTick> = {}): { e: 'tick' } & PhoneTick => ({
  e: 'tick',
  me: [2020, 260],
  seen: [
    [1, 1850, 420],
    [2, 1650, 680],
  ] as Row[],
  slippers: [],
  gully: null,
  bust: null,
  report: false,
  ...over,
});
const wide = { players: 6, min: 5, max: 16 };

export const phone: PhoneFixtures<ZivtenTypes> = {
  intro: { title: 'Intro', ...wide, view: () => ({ screen: 'intro', key: 'intro' }) },
  roles: {
    title: 'Role (hidden)',
    ...wide,
    view: (ctx) => ({
      screen: 'roles',
      key: 'r',
      endsAt: ctx.now + 9000,
      role: 'cop',
      job: 3,
      mates: [ctx.players[2].id],
    }),
  },
  crook: {
    title: 'Crook at an errand',
    ...wide,
    view: (ctx) => pad(ctx),
    events: () => [tick()],
  },
  slipper: {
    title: 'A lonely slipper on the street',
    ...wide,
    view: (ctx) => pad(ctx),
    events: () => [
      tick({
        me: [2650, 2150],
        seen: [[4, 2900, 2200]],
        slippers: [[3, 2500, 2230]],
        report: true,
      }),
    ],
  },
  cop: {
    title: 'Cop with a victim in reach, by a manhole',
    ...wide,
    view: (ctx) => pad(ctx, { role: 'cop', mates: [ctx.players[2].id] }),
    events: () => [tick({ me: [2100, 720], seen: [[1, 2010, 690]], bust: 1 })],
  },
  dark: {
    title: 'Blackout',
    ...wide,
    view: (ctx) => pad(ctx, { sab: sab(ctx, 'dark') }),
    events: () => [tick()],
  },
  doves: {
    title: 'Pigeon plague at the kiosk',
    ...wide,
    view: (ctx) => pad(ctx, { sab: sab(ctx, 'doves') }),
    events: () => [
      tick({
        me: [3400, 2900],
        seen: [
          [1, 3200, 3000],
          [2, 3650, 2950],
        ],
      }),
    ],
  },
  graffiti: {
    title: 'By a wall with graffiti',
    ...wide,
    view: (ctx) => pad(ctx),
    events: () => [tick({ me: [2350, 2110], seen: [[1, 2080, 2190]] })],
  },
  jail: {
    title: 'In the slammer',
    ...wide,
    view: (ctx) => pad(ctx, { fate: 'jail' }),
    events: (ctx) => [{ e: 'busted', by: ctx.players[1].id }],
  },
  games: {
    title: 'Every mini game (pick one)',
    ...wide,
    view: (ctx) => pad(ctx, { fate: 'jail', tasks: TASK_IDS.map((id) => ({ id, step: 0 })) }),
  },
  copOut: {
    title: 'Cop in Offenbach',
    ...wide,
    view: (ctx) => pad(ctx, { fate: 'out', role: 'cop' }),
  },
  meet: {
    title: 'Voting',
    ...wide,
    view: (ctx) => ({
      screen: 'meet',
      ...meetBase(ctx),
      me: ctx.players[0].id,
      fate: 'free',
      vote: null,
      mates: [],
    }),
  },
  verdict: {
    title: 'I have to go',
    ...wide,
    view: (ctx) => ({
      screen: 'verdict',
      key: 'v',
      out: ctx.players[0].id,
      wasCop: false,
      me: ctx.players[0].id,
    }),
  },
  end: {
    title: 'Round won',
    ...wide,
    view: () => ({
      screen: 'end',
      key: 'e',
      role: 'crook',
      won: true,
      why: 'tasks',
      pts: 12,
      total: 24,
    }),
  },
};
