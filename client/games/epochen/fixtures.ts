/** Sample TV and phone screens for /preview.html?game=epochen (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  ageUpPrice,
  baseMaxHp,
  BASE_FRONT,
  ROLES,
  SHOT_TURRET,
  U_FIGHT,
  U_HURT,
  U_SQUAD,
  type EpochenHostEvent,
  type EpochenHostView,
  type EpochenPlayerView,
  type EpochenTypes,
  type Me,
  type ShotRow,
  type TeamInfo,
  type UnitRow,
} from '/shared/games/epochen.js';

type Play = Extract<EpochenHostView, { screen: 'play' }>;
const COLORS = ['#4a8cff', '#ff4057'];

function teams(ctx: PreviewCtx, ages: [number, number], hp: [number, number] = [1, 1]): TeamInfo[] {
  const half = Math.ceil(ctx.players.length / 2);
  const split = [ctx.players.slice(0, half), ctx.players.slice(half)];
  const size = Math.max(1, ...split.map((s) => s.length));
  return [0, 1].map((t) => {
    const cmds = split[t].map((p, i) => ({ id: p.id, ai: false, name: p.name }));
    let n = 1;
    while (cmds.length < size)
      cmds.push({ id: `ai:${t}:${cmds.length}`, ai: true, name: `KI ${n++}` });
    const age = ages[t];
    return {
      id: t,
      name: t === 0 ? 'Team Blau' : 'Team Rot',
      color: COLORS[t],
      age,
      hp: Math.round(baseMaxHp(age) * hp[t]),
      maxHp: baseMaxHp(age),
      commanders: cmds.map((c, slot) => ({
        ...c,
        slot,
        role: ROLES[(slot + t) % 4],
        turret:
          slot % 3 === 1 ? null : { age: Math.max(0, age - (slot === 2 ? 1 : 0)), level: slot % 3 },
        upgrade: slot % 4,
        score: 40 + slot * 25,
      })),
      gold: Math.round(ageUpPrice(age, size) * (t === 0 ? 0.6 : 1.05)),
      ageUpPrice: ageUpPrice(age, size),
    };
  });
}

function play(ctx: PreviewCtx, ages: [number, number], v: Partial<Play> = {}): Play {
  return {
    screen: 'play',
    key: 'play',
    teams: teams(ctx, ages, [0.8, 0.55]),
    level: 1,
    startedAt: ctx.now - 312_000,
    nextAt: ctx.now + 168_000,
    votes: [],
    winner: null,
    ...v,
  };
}

/** two armies meeting a bit right of the middle */
function tick(ages: [number, number]): EpochenHostEvent[] {
  const u: UnitRow[] = [];
  let id = 1;
  const meet = 350;
  const kinds = [2, 0, 0, 1, 1, 0, 1];
  // the archers stack on one spot (where the first of them stands)
  const pile = meet - 10 - kinds.indexOf(1) * 18;
  kinds.forEach((k, i) => {
    const x = k === 1 ? pile : meet - 10 - i * 18 - (k === 2 ? 10 : 0);
    u.push([
      id++,
      0,
      k,
      ages[0],
      x * 10,
      100 - i * 9,
      (i < 2 ? U_FIGHT : 0) | (i < 4 ? U_SQUAD : 0),
    ]);
  });
  [0, 0, 1, 1, 0, 2].forEach((k, i) => {
    const x = meet + 10 + i * 18 + (k === 2 ? 12 : 0);
    u.push([id++, 1, k, ages[1], x * 10, 90 - i * 10, i < 2 ? U_FIGHT : 0]);
  });
  return [
    {
      e: 'tick',
      u,
      b: [Math.round(baseMaxHp(ages[0]) * 0.8), Math.round(baseMaxHp(ages[1]) * 0.55)],
      s: [
        [0, meet - 46, meet + 28, 1, ages[0]],
        [1, BASE_FRONT[1], meet + 10, SHOT_TURRET, ages[1]],
      ],
    },
  ];
}

/** a full lane: 22 troops a side, most of them hurt, every turret and half the troops shooting */
function crowd(age: number): EpochenHostEvent[] {
  const u: UnitRow[] = [];
  const s: ShotRow[] = [];
  let id = 1;
  for (const team of [0, 1]) {
    const dir = team === 0 ? 1 : -1;
    for (let i = 0; i < 22; i++) {
      const kind = i % 9 === 0 ? 2 : i % 2;
      // the ranged ones in piles of four
      const x = 320 - dir * (12 + (kind === 1 ? Math.floor(i / 8) * 40 + 30 : i * 9));
      const flags = (i < 12 ? U_FIGHT : 0) | (i % 5 === 1 ? U_HURT : 0);
      u.push([id++, team, kind, age, x * 10, 100 - ((i * 13) % 90), flags]);
      if (i < 12) s.push([team, x, 320 + dir * 14, kind, age]);
    }
    for (let i = 0; i < 4; i++) s.push([team, BASE_FRONT[team], 320, SHOT_TURRET, age]);
  }
  return [{ e: 'tick', u, b: [baseMaxHp(age), baseMaxHp(age)], s }];
}

export const fixtures: Fixtures<EpochenTypes> = {
  intro: {
    title: 'Intro: the rules and the teams',
    players: 3,
    min: 2,
    max: 8,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 20_000,
      length: 'normal',
      roles: true,
      teams: teams(ctx, [0, 0]),
    }),
  },
  roles: {
    title: 'The phones pick their roles',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => {
      const ts = teams(ctx, [0, 0]);
      // half of them still pick
      for (const tm of ts) for (const c of tm.commanders) if (c.slot % 2) c.role = null;
      return { screen: 'roles', key: 'roles', endsAt: ctx.now + 11_000, teams: ts };
    },
  },
  stone: {
    title: 'Stone age against the middle ages',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, [0, 1]),
    events: () => tick([0, 1]),
  },
  late: {
    title: 'Gunpowder against modern, a vote running',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) =>
      play(ctx, [2, 3], {
        level: 2,
        votes: [
          {
            team: 0,
            by: ctx.players[0].id,
            byName: ctx.players[0].name,
            endsAt: ctx.now + 7000,
            votes: {},
          },
        ],
      }),
    events: () => tick([2, 3]),
  },
  future: {
    title: 'The future, last stand',
    players: 8,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, [4, 4], { level: 3, nextAt: null }),
    events: () => tick([4, 4]),
  },
  crowd: {
    title: 'The lane is full (the heaviest picture)',
    players: 8,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, [4, 4], { level: 2 }),
    events: () => crowd(4),
  },
  won: {
    title: 'A base fell',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, [3, 2], { winner: 0 }),
    events: () => tick([3, 2]),
  },
};

function me(ctx: PreviewCtx, v: Partial<Me> = {}): Me {
  return {
    id: ctx.players[0].id,
    team: 0,
    slot: 0,
    role: 'engineer',
    gold: 184,
    cap: 450,
    stacks: 2,
    maxStacks: 3,
    refillAt: ctx.now + 1500,
    refillMs: 4000,
    last: 'melee',
    specialAt: ctx.now + 12_000,
    specialPrice: 150,
    turret: { age: 0, level: 0 },
    turretCost: 105,
    turretSell: 38,
    upgrade: 1,
    upgradeCost: 120,
    age: 0,
    teamGold: 420,
    ageUpPrice: 600,
    canAsk: false,
    askAgainAt: 0,
    vote: null,
    ...v,
  };
}

const pad = (ctx: PreviewCtx, v: Partial<Me> = {}): EpochenPlayerView => ({
  screen: 'play',
  key: 'play',
  me: me(ctx, v),
  color: COLORS[0],
  winner: null,
  level: 0,
});

export const phone: PhoneFixtures<EpochenTypes> = {
  intro: {
    title: 'The rules',
    view: () => ({ screen: 'intro', key: 'intro', team: 0 }),
  },
  roles: {
    title: 'Pick a role (one is taken, mine is the vanguard)',
    view: (ctx) => ({
      screen: 'roles',
      key: 'roles',
      endsAt: ctx.now + 11_000,
      team: 0,
      color: COLORS[0],
      teamName: 'Team Blau',
      role: 'vanguard',
      taken: [
        { role: 'vanguard', pid: ctx.players[0].id },
        { role: 'marksman', pid: ctx.players[1].id },
      ],
    }),
  },
  play: { title: 'Controls', view: (ctx) => pad(ctx) },
  rich: {
    title: 'Rich, age-up ready (medieval)',
    view: (ctx) =>
      pad(ctx, {
        age: 1,
        gold: 640,
        cap: 900,
        stacks: 3,
        specialAt: 0,
        specialPrice: 270,
        turret: null,
        turretCost: 324,
        upgradeCost: 216,
        teamGold: 1400,
        ageUpPrice: 1200,
        canAsk: true,
      }),
  },
  last: {
    title: 'The last age, a full purse, nothing left to buy',
    view: (ctx) =>
      pad(ctx, {
        age: 4,
        gold: 1200,
        cap: 1200,
        stacks: 0,
        last: 'ranged',
        turret: { age: 4, level: 2 },
        turretCost: null,
        turretSell: 420,
        upgrade: 5,
        upgradeCost: null,
      }),
  },
  vote: {
    title: 'A teammate asks for the next age',
    me: 1,
    view: (ctx) =>
      pad(ctx, {
        id: ctx.players[1].id,
        teamGold: 1300,
        ageUpPrice: 1200,
        vote: {
          team: 0,
          by: ctx.players[0].id,
          byName: ctx.players[0].name,
          endsAt: ctx.now + 8000,
          votes: {},
        },
      }),
  },
};
