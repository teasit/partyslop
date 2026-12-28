/** Sample TV and phone screens for /preview.html?game=siege (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  along,
  MAPS,
  SOLDIER,
  UNITS,
  wayOf,
  type FieldInfo,
  type HalfResult,
  type MapId,
  type Me,
  type Row,
  type SiegeTick,
  type SiegeTypes,
  type TeamInfo,
  type TowerInfo,
} from '/shared/games/siege.js';

const COLORS = ['#ff4057', '#4a8cff'];

function teams(ctx: PreviewCtx): TeamInfo[] {
  const half = Math.ceil(ctx.players.length / 2);
  return [ctx.players.slice(0, half), ctx.players.slice(half)].map((list, id) => ({
    id,
    name: id ? 'Team Blau' : 'Team Rot',
    color: COLORS[id],
    members: list.map((p) => p.id),
  }));
}

const KINDS = ['archer', 'mage', 'cannon', 'barracks'] as const;
const towers = (ctx: PreviewCtx, sites: number[]): TowerInfo[] =>
  sites.map((site, i) => ({
    site,
    tower: KINDS[i % 4],
    level: 1 + (i % 3),
    by: ctx.players.at(-1)!.id,
  }));

function field(ctx: PreviewCtx, map: MapId, v: Partial<FieldInfo> = {}): FieldInfo {
  return {
    map,
    half: 0,
    teams: teams(ctx),
    defend: 1,
    hearts: 14,
    wave: 7,
    startAt: ctx.now - 131_000,
    nextAt: ctx.now + 9000,
    towers: towers(ctx, [1, 4, 5, 8]),
    open: 2,
    levels: { slime: 1, wolf: 0, knight: 2, ghost: 0, bat: 3, golem: 0, dragon: 0 },
    target: null,
    held: null,
    ...v,
  };
}

/** monsters all along the open paths, soldiers in between, every tower shooting */
function tick(f: FieldInfo, n: number): { e: 'tick' } & SiegeTick {
  const u: Row[] = [];
  const ways = MAPS[f.map].routes.slice(0, f.open).map(wayOf);
  for (let i = 0; i < n; i++) {
    const way = ways[i % ways.length];
    const [x, y] = along(way, ((i + 0.5) / n) * way.length * 0.96, ((i * 7) % 13) - 6);
    const kind = i % 11 === 10 ? 6 : i % 7 === 6 ? 5 : i % 5;
    u.push([i + 1, kind % UNITS.length, Math.round(x), Math.round(y), 100 - ((i * 17) % 80), 0]);
  }
  const [x, y] = along(ways[0], ways[0].length * 0.55);
  for (let i = 0; i < 3; i++)
    u.push([
      900 + i,
      SOLDIER,
      Math.round(x + i * 9 - 9),
      Math.round(y + (i % 2) * 8),
      90 - i * 25,
      1,
    ]);
  return { e: 'tick', u, s: f.towers.map((t, i) => [t.site, u[i][2], u[i][3]]) };
}

const result = (ctx: PreviewCtx, team: number, held: number, wave: number): HalfResult => {
  const list = teams(ctx);
  return {
    team,
    held,
    wave,
    builder: { pid: list[team].members[0], n: 4210 },
    raider: { pid: list[1 - team].members[0], n: 11 },
  };
};

const all = { players: 4, min: 2, max: 10 };
const play = (map: MapId, title: string, n: number, v: Partial<FieldInfo> = {}) => ({
  title,
  ...all,
  view: (ctx: PreviewCtx) => ({
    screen: 'play' as const,
    key: 'play0',
    field: field(ctx, map, v),
  }),
  events: (ctx: PreviewCtx) => [tick(field(ctx, map, v), n)],
});

export const fixtures: Fixtures<SiegeTypes> = {
  intro: {
    title: 'Intro: the rules, who starts on which side',
    ...all,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 20_000,
      map: 'meadow',
      teams: teams(ctx),
      defend: 1,
    }),
  },
  prep: {
    title: 'Before the first wave',
    ...all,
    view: (ctx) => ({
      screen: 'play',
      key: 'play0',
      field: field(ctx, 'meadow', {
        wave: 0,
        hearts: 20,
        open: 1,
        towers: [],
        startAt: ctx.now + 14_000,
        nextAt: ctx.now + 14_000,
      }),
    }),
  },
  meadow: play('meadow', 'The valley, two paths', 22),
  canyon: play('canyon', 'The canyon in the second half: a time to beat', 26, {
    target: 254_000,
    half: 1,
  }),
  crowd: play('pass', 'The pass with every path open (the heaviest picture)', 105, {
    open: 3,
    wave: 14,
    hearts: 4,
    towers: Array.from({ length: 13 }, (_, site) => ({
      site,
      tower: KINDS[site % 4],
      level: 1 + (site % 3),
      by: 'x',
    })),
  }),
  fallen: play('meadow', 'The castle has fallen', 12, { hearts: 0, held: 254_000 }),
  half: {
    title: 'Half-time',
    ...all,
    view: (ctx) => ({
      screen: 'half',
      key: 'half0',
      endsAt: ctx.now + 9000,
      teams: teams(ctx),
      results: [result(ctx, 1, 254_000, 13)],
      winner: null,
    }),
  },
  won: {
    title: 'The end',
    ...all,
    view: (ctx) => ({
      screen: 'half',
      key: 'half1',
      endsAt: ctx.now + 9000,
      teams: teams(ctx),
      results: [result(ctx, 1, 254_000, 13), result(ctx, 0, 254_050, 13)],
      winner: 0,
    }),
  },
};

const me = (ctx: PreviewCtx, side: Me['side'], v: Partial<Me> = {}): Me => ({
  id: ctx.players[0].id,
  side,
  gold: 92,
  teamGold: 210,
  mates: 2,
  ask: null,
  askAt: 0,
  ...v,
});
const pad = (
  title: string,
  side: Me['side'],
  f: Partial<FieldInfo> = {},
  m: (ctx: PreviewCtx) => Partial<Me> = () => ({}),
  taps: string[] = [],
) => {
  const own = { defend: side === 'defend' ? 0 : 1, ...f };
  return {
    title,
    taps,
    view: (ctx: PreviewCtx) => ({
      screen: 'play' as const,
      key: 'play0',
      field: field(ctx, 'meadow', own),
      me: me(ctx, side, m(ctx)),
    }),
    events: (ctx: PreviewCtx) => [tick(field(ctx, 'meadow', own), 20)],
  };
};

export const phone: PhoneFixtures<SiegeTypes> = {
  intro: {
    title: 'The rules',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 20_000,
      map: 'meadow',
      teams: teams(ctx),
      defend: 1,
      team: 0,
    }),
  },
  attack: pad('Attack: paths, monsters, training', 'attack'),
  early: pad('Attack before the first wave', 'attack', { wave: 0, open: 1, hearts: 20 }, () => ({
    gold: 0,
    teamGold: 0,
  })),
  defend: pad('Defend: no site chosen', 'defend'),
  build: pad('Defend: a free site', 'defend', {}, undefined, ['.siege-site.free']),
  tower: pad('Defend: a tower', 'defend', {}, undefined, ['.siege-site:not(.free)']),
  ask: pad('A teammate asks for gold', 'defend', {}, (ctx) => ({
    ask: {
      by: ctx.players[1].id,
      act: { k: 'build', site: 2, tower: 'cannon' },
      price: 100,
      endsAt: ctx.now + 7000,
      votes: { [ctx.players[1].id]: true },
    },
  })),
  half: {
    title: 'Half-time',
    view: (ctx) => ({
      screen: 'half',
      key: 'half0',
      endsAt: ctx.now + 9000,
      teams: teams(ctx),
      results: [result(ctx, 1, 254_000, 13)],
      winner: null,
      team: 0,
    }),
  },
};
