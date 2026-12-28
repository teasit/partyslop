/** Sample TV and phone screens for /preview.html?game=tanks (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  bomberRun,
  boomOf,
  buildWorld,
  carve,
  flight,
  fromView,
  settleWorld,
  shotFrom,
  thingMiddle,
  toView,
  FRAME_MS,
  PLANE_V,
  START_WEAPONS,
  VEHICLE,
  VEHICLES,
  WEAPONS,
  type Size,
  type TankInfo,
  type TanksPlayerView,
  type TanksHostView,
  type TanksTypes,
  type Theme,
  type Vehicle,
  type Volley,
  type VolleyEvent,
  type WeaponId,
} from '/shared/games/tanks.js';
import { furnish } from '/shared/games/tanks-things.js';

type Play = Extract<TanksHostView, { screen: 'play' }>;

const sizeFor = (n: number): Size => (n <= 3 ? 's' : n <= 5 ? 'm' : n <= 7 ? 'l' : 'xl');

/** A battlefield from a fixed seed with everybody on it; a few tanks hurt, one destroyed. */
function field(ctx: PreviewCtx, theme: Theme, seed: number, { hurt = true, dead = 1 } = {}) {
  const { world, spawns } = buildWorld(
    theme,
    sizeFor(ctx.players.length),
    ctx.players.length,
    seed,
  );
  furnish(world, spawns, 'normal', seed);
  const tanks: TankInfo[] = ctx.players.map((p, i) => ({
    pid: p.id,
    x: spawns[i].x,
    y: spawns[i].y,
    rot: spawns[i].rot,
    v: 'tank',
    maxHp: 100,
    hp: hurt ? [100, 72, 40, 18, 100, 55, 90, 10][i % 8] : 100,
    alive: true,
    angle: spawns[i].x < world.w / 2 ? 50 + i * 3 : 130 - i * 3,
    power: 60,
    weapon: 'shell',
    ready: i % 3 === 0,
    team: null,
  }));
  for (let i = 0; i < dead && i < tanks.length - 1; i++) {
    const t = tanks[tanks.length - 1 - i];
    t.alive = false;
    t.hp = 0;
  }
  return { world, tanks };
}

/** the same tank as another vehicle */
function driving(t: TankInfo, v: Vehicle): TankInfo {
  const k = VEHICLE[v].hp;
  return { ...t, v, hp: Math.round(t.hp * k), maxHp: Math.round(t.maxHp * k) };
}

function play(
  ctx: PreviewCtx,
  theme: Theme,
  seed: number,
  v: Partial<Play> = {},
  opts: { hurt?: boolean; dead?: number } = {},
): Play {
  const { world, tanks } = field(ctx, theme, seed, opts);
  const scores = Object.fromEntries(ctx.players.map((p, i) => [p.id, (i * 37) % 160]));
  // a crate in the middle (where there is ground)
  let cx = Math.round(world.w * 0.5) + 7;
  let cy = -1;
  for (let k = 0; k < 120 && cy < 0; k++) {
    const x = cx + (k % 2 ? k : -k);
    for (let y = 0; y < world.h; y++) {
      const c = world.cells[y * world.w + x];
      if (c === 5) break;
      if (c) {
        cx = x;
        cy = y;
        break;
      }
    }
  }
  return {
    screen: 'play',
    key: 'r2',
    round: 2,
    rounds: 3,
    turn: 4,
    maxTurns: 10,
    phase: 'aim',
    endsAt: ctx.now + 18_000,
    active: null,
    wind: -6,
    world: toView(world),
    tanks,
    crates: cy >= 0 ? [{ id: 1, x: cx, y: cy }] : [],
    volley: null,
    fireAt: 0,
    winners: [],
    scores,
    teams: [],
    ...v,
  };
}

/** The things have holes from the turns before; whatever is explosive goes off, one by one. */
function shotAt(p: Play): Pick<Play, 'world' | 'volley'> {
  const world = fromView(p.world);
  const events: VolleyEvent[] = [];
  const n = world.things.length;
  for (let i = 0; i < n; i++) {
    const at = thingMiddle(world, i);
    if (!at) continue;
    const boom = boomOf(world.things[i].k);
    const [x, y] = at;
    const pid = p.tanks[0].pid;
    if (boom)
      events.push({
        t: 800 * (events.length + 1),
        e: 'boom',
        shot: 9 + i,
        pid,
        w: 'blast',
        x,
        y,
        r: boom.r,
        thing: i,
      });
    else carve(world, x + (i % 2 ? 9 : -9), y - 6, 9);
  }
  settleWorld(world);
  return { world: toView(world), volley: { id: 1, dur: 4000, shots: [], events } };
}

/** Every living tank shoots at its neighbour; the volley started 0.9 s ago (shells in the air). */
function volley(p: Play): Volley {
  const world = fromView(p.world);
  const radial = world.planets.length > 0;
  const shots: Volley['shots'] = [];
  const events: VolleyEvent[] = [];
  const alive = p.tanks.filter((t) => t.alive);
  alive.forEach((t, i) => {
    const target = alive[(i + 1) % alive.length];
    if (!target || target === t) return;
    const right = target.x > t.x;
    const angle = right ? 55 : 125;
    const w: WeaponId = (['shell', 'triple', 'shell', 'bouncer', 'shell', 'roller'] as const)[
      i % 6
    ];
    const s = shotFrom(t, angle, 45 + ((i * 13) % 40), radial);
    const tr = flight(world, world.w, world.h, s.x, s.y, s.vx, s.vy, p.wind);
    const pts = tr.pts.flatMap(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
    shots.push({ id: i + 1, pid: t.pid, w, t0: 0, pts });
    if (tr.hit)
      events.push({
        t: Math.round((pts.length / 2 - 1) * FRAME_MS),
        e: 'boom',
        shot: i + 1,
        pid: t.pid,
        w,
        x: tr.end[0],
        y: tr.end[1],
        r: 20,
      });
  });
  events.sort((a, b) => a.t - b.t);
  return { id: 1, dur: Math.max(0, ...events.map((e) => e.t)) + 200, shots, events };
}

/** The strikes from above: a bomber over the field, the laser closing in. */
function strikes(p: Play): Volley {
  const world = fromView(p.world);
  const [a, b, c] = p.tanks;
  const run = bomberRun(b.x, b.y, 1, world.w);
  const events: VolleyEvent[] = [
    {
      t: 0,
      e: 'plane',
      pid: a.pid,
      kind: 'fatman',
      x0: Math.round(run.x0),
      x1: Math.round(run.x1),
      drop: Math.round(run.drop),
      dur: Math.round(run.dur),
    },
    {
      t: 0,
      e: 'plane',
      pid: c.pid,
      kind: 'airstrike',
      x0: world.w + 200,
      x1: -40,
      drop: 99_000,
      dur: Math.round(((world.w + 240) / PLANE_V) * 1000),
    },
    { t: 1200, e: 'beam', pid: b.pid, x: Math.round(c.x), y: Math.round(c.y - 10) },
  ];
  return { id: 2, dur: 6000, shots: [], events };
}

export const fixtures: Fixtures<TanksTypes> = {
  intro: {
    title: 'Intro (all weapons, crates)',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      rounds: 3,
      weapons: [...START_WEAPONS],
      crates: true,
      cover: true,
      vehicles: true,
      aids: true,
      teams: false,
      wind: 'normal',
      mode: 'together',
      map: 'random',
    }),
  },
  introTurns: {
    title: 'Intro (one after another, no specials)',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      rounds: 2,
      weapons: [],
      crates: false,
      cover: false,
      vehicles: false,
      aids: false,
      teams: false,
      wind: 'storm',
      mode: 'turns',
      map: 'space',
    }),
  },
  aim: {
    title: 'Aiming (4 tanks, meadow, a crate)',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'meadow', 4, {}, { dead: 0 }),
    events: (ctx) => {
      const p = play(ctx, 'meadow', 4, {}, { dead: 0 });
      return [
        {
          e: 'aim',
          t: p.tanks.map((t, i) => [
            Math.round(t.x * 10),
            Math.round(t.y * 10),
            t.rot,
            t.angle,
            i % 2 ? 1 : 2,
          ]),
        },
      ];
    },
    emotes: (ctx) => [
      {
        pid: ctx.players[1].id,
        emote: { id: 'e1', type: 'emoji', value: '😂', emotion: 'laughing' },
      },
    ],
  },
  turns: {
    title: 'One after another: player 2 aims (snow)',
    players: 5,
    min: 2,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'snow', 9, { active: ctx.players[1].id }, { dead: 1 });
      return { ...p, tanks: p.tanks.map((t) => ({ ...t, ready: false })) };
    },
  },
  full: {
    title: 'Aiming, 8 tanks, night, last turn, storm',
    players: 8,
    min: 5,
    max: 8,
    view: (ctx) => play(ctx, 'night', 8, { turn: 10, wind: 10 }),
  },
  fire: {
    title: 'The volley in the air (desert)',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'desert', 6, { phase: 'fire' });
      return { ...p, volley: volley(p), fireAt: ctx.now - 900 };
    },
  },
  cover: {
    title: 'Cover shot to pieces, a fuel tank goes off (meadow)',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'meadow', 15, { phase: 'fire' }, { dead: 0 });
      return { ...p, ...shotAt(p), fireAt: ctx.now };
    },
  },
  vehicles: {
    title: 'Everybody drives something else (desert)',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'desert', 6, {}, { dead: 0 });
      return { ...p, tanks: p.tanks.map((t, i) => driving(t, VEHICLES[i % VEHICLES.length])) };
    },
  },
  lava: {
    title: 'Lava (6 tanks)',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'lava', 21),
  },
  island: {
    title: 'Island in the sea (4 tanks)',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'island', 7, {}, { dead: 0 }),
  },
  warzone: {
    title: 'Warzone: towers, hangars, bunkers, wrecks',
    players: 5,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'warzone', 33),
  },
  space: {
    title: 'Space: everybody on a planet',
    players: 5,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'space', 12, { wind: 0 }, { dead: 0 }),
  },
  city: {
    title: 'City: on the roofs',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => play(ctx, 'city', 5, {}, { dead: 0 }),
  },
  strikes: {
    title: 'Strikes from above: bomber, Sonnenauge',
    players: 4,
    min: 3,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'meadow', 4, { phase: 'fire', wind: 2 }, { dead: 0 });
      return { ...p, volley: strikes(p), fireAt: ctx.now - 1100 };
    },
  },
  snow: {
    title: 'Snow, two teams',
    players: 6,
    min: 4,
    max: 8,
    view: (ctx) => {
      const p = play(ctx, 'snow', 12);
      const ids = ctx.players.map((x) => x.id);
      const teams = [
        {
          id: 0,
          name: 'Rot',
          color: '#ff4057',
          members: ids.filter((_, i) => i % 2 === 0),
          score: 120,
        },
        {
          id: 1,
          name: 'Blau',
          color: '#4a8cff',
          members: ids.filter((_, i) => i % 2 === 1),
          score: 95,
        },
      ];
      return { ...p, teams, tanks: p.tanks.map((t, i) => ({ ...t, team: i % 2 })) };
    },
  },
  over: {
    title: 'Round decided: the winner banner',
    players: 4,
    min: 2,
    max: 8,
    view: (ctx) => {
      const p = play(
        ctx,
        'meadow',
        3,
        { phase: 'over', winners: [ctx.players[0].id] },
        { dead: ctx.players.length - 1 },
      );
      return p;
    },
  },
  break: {
    title: 'Between the rounds: results and totals',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => {
      const results = ctx.players.map((p, i) => ({
        pid: p.id,
        place: i + 1,
        dmg: Math.max(0, 140 - i * 22),
        kills: Math.max(0, 2 - i),
        pts: Math.max(0, 140 - i * 22) + Math.max(0, 2 - i) * 50 + (i ? 0 : 100),
        alive: i === 0,
      }));
      const totals = Object.fromEntries(ctx.players.map((p, i) => [p.id, 420 - i * 55]));
      return {
        screen: 'break',
        key: 'b2',
        round: 2,
        rounds: 3,
        endsAt: ctx.now + 10_000,
        results,
        totals,
        next: 'round',
        teams: [],
      };
    },
  },
};

type Pad = Extract<TanksPlayerView, { screen: 'play' }>;

/** My pad (I am player 0) on the 4-tank meadow. */
function pad(
  ctx: PreviewCtx,
  v: Partial<Play> = {},
  me: Partial<TankInfo> = {},
  theme: Theme = 'meadow',
): Pad {
  const p = play(ctx, theme, theme === 'meadow' ? 4 : 12, v, { dead: 0 });
  p.tanks[0] = { ...p.tanks[0], ready: false, weapon: 'triple', angle: 55, power: 72, ...me };
  const ammo = Object.fromEntries(WEAPONS.map((w) => [w, 0])) as Pad['ammo'];
  Object.assign(ammo, { shell: -1, triple: 2, bouncer: 1, airstrike: 1, teleport: 1, fatman: 1 });
  return {
    screen: 'play',
    key: p.key,
    me: ctx.players[0].id,
    round: p.round,
    rounds: p.rounds,
    turn: p.turn,
    maxTurns: p.maxTurns,
    phase: p.phase,
    endsAt: p.endsAt,
    active: p.active,
    wind: p.wind,
    world: p.world,
    tanks: p.tanks,
    crates: p.crates,
    ammo,
    fuel: 35,
    aid: null,
    team: null,
    winners: p.winners,
    // firing: the shells in the air, as on the TV
    volley: p.phase === 'fire' ? (p.volley ?? volley(p)) : p.volley,
    fireAt: p.phase === 'fire' && !p.volley ? ctx.now - 900 : p.fireAt,
  };
}

const result = (v: Partial<Extract<TanksTypes['playerEvent'], { e: 'result' }>> = {}) => ({
  e: 'result' as const,
  dealt: 0,
  taken: 0,
  kills: [],
  died: false,
  by: null,
  gifts: [],
  ...v,
});

export const phone: PhoneFixtures<TanksTypes> = {
  intro: {
    title: 'Intro: choose a vehicle',
    view: () => ({ screen: 'intro', key: 'intro', mode: 'together', vehicle: 'jeep' }),
  },
  introTurns: {
    title: 'Intro (one after another)',
    view: () => ({ screen: 'intro', key: 'intro', mode: 'turns', vehicle: null }),
  },
  aim: { title: 'Aiming (triple shot)', view: (ctx) => pad(ctx) },
  strike: {
    title: 'Air strike: mark the spot, the bomber comes from the left',
    view: (ctx) => pad(ctx, {}, { weapon: 'airstrike' }),
  },
  aid: {
    title: 'The teleporter works at once, before the shot (setting)',
    view: (ctx) => ({ ...pad(ctx, {}, { weapon: 'teleport' }), aid: 'ready' }),
  },
  aidFlying: {
    title: 'My aid is on its way, the shot comes after it',
    view: (ctx) => ({ ...pad(ctx), aid: 'flying' }),
  },
  space: {
    title: 'Space: on a planet',
    view: (ctx) => pad(ctx, { wind: 0 }, {}, 'space'),
  },
  locked: { title: 'Fired, waiting for the others', view: (ctx) => pad(ctx, {}, { ready: true }) },
  myTurn: {
    title: 'One after another: my shot',
    view: (ctx) => pad(ctx, { active: ctx.players[0].id }),
  },
  waitTurn: {
    title: 'One after another: somebody else aims',
    view: (ctx) => pad(ctx, { active: ctx.players[1].id }),
  },
  fire: {
    title: 'The volley flies: my shot hit',
    view: (ctx) => pad(ctx, { phase: 'fire' }),
    events: (ctx) => [result({ dealt: 38, kills: [ctx.players[2].id], gifts: ['fatman'] })],
  },
  hit: {
    title: 'Hit and destroyed',
    view: (ctx) => pad(ctx, { phase: 'fire' }, { alive: false, hp: 0 }),
    events: (ctx) => [result({ taken: 60, died: true, by: ctx.players[1].id })],
  },
  dead: {
    title: 'Destroyed: watching',
    view: (ctx) => pad(ctx, {}, { alive: false, hp: 0 }),
  },
  won: {
    title: 'Round won',
    view: (ctx) => pad(ctx, { phase: 'over', winners: [ctx.players[0].id] }),
  },
  break: {
    title: 'Between the rounds',
    view: () => ({
      screen: 'break',
      key: 'b2',
      place: 2,
      pts: 45,
      dmg: 112,
      kills: 1,
      total: 160,
      rank: 3,
      next: 'round',
      vehicle: 'heavy',
    }),
  },
  winner: {
    title: 'Won the last round',
    view: () => ({
      screen: 'break',
      key: 'b3',
      place: 1,
      pts: 80,
      dmg: 210,
      kills: 3,
      total: 380,
      rank: 1,
      next: 'end',
      vehicle: null,
    }),
  },
};
