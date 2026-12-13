/** Sample TV and phone screens for /preview.html?game=tanks (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  buildTerrain,
  decodeSurf,
  encodeSurf,
  placeTanks,
  tankY,
  trajectory,
  FRAME_MS,
  SPECIALS,
  W,
  WEAPONS,
  type TankInfo,
  type TanksPlayerView,
  type TanksHostView,
  type TanksTypes,
  type Theme,
  type Volley,
  type VolleyEvent,
  type WeaponId,
} from '/shared/games/tanks.js';

type Play = Extract<TanksHostView, { screen: 'play' }>;

/** A battlefield from a fixed seed with everybody on it; a few tanks hurt, one destroyed. */
function field(ctx: PreviewCtx, seed: number, { hurt = true, dead = 1 } = {}) {
  const surf = buildTerrain(seed);
  const xs = placeTanks(surf, ctx.players.length, seed);
  const tanks: TankInfo[] = ctx.players.map((p, i) => ({
    pid: p.id,
    x: xs[i],
    y: tankY(surf, xs[i]),
    hp: hurt ? [100, 72, 40, 18, 100, 55, 90, 10][i % 8] : 100,
    alive: true,
    angle: xs[i] < W / 2 ? 50 + i * 3 : 130 - i * 3,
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
  return { surf, tanks };
}

function play(
  ctx: PreviewCtx,
  theme: Theme,
  seed: number,
  v: Partial<Play> = {},
  opts: { hurt?: boolean; dead?: number } = {},
): Play {
  const { surf, tanks } = field(ctx, seed, opts);
  const scores = Object.fromEntries(ctx.players.map((p, i) => [p.id, (i * 37) % 160]));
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
    theme,
    surf: encodeSurf(surf),
    tanks,
    crates: [{ id: 1, x: Math.round(W * 0.5) + 7, y: surf[Math.round(W * 0.5) + 7] }],
    volley: null,
    fireAt: 0,
    winners: [],
    scores,
    teams: [],
    ...v,
  };
}

/** Every living tank shoots at its neighbour; the volley started 0.9 s ago (shells in the air). */
function volley(p: Play): Volley {
  const surf = decodeSurf(p.surf);
  const shots: Volley['shots'] = [];
  const events: VolleyEvent[] = [];
  const alive = p.tanks.filter((t) => t.alive);
  alive.forEach((t, i) => {
    const target = alive[(i + 1) % alive.length];
    if (!target || target === t) return;
    const right = target.x > t.x;
    const angle = right ? 55 : 125;
    const w: WeaponId = (['shell', 'triple', 'shell', 'bouncer', 'shell', 'nuke'] as const)[i % 6];
    const tr = trajectory(t.x, t.y, angle, 45 + ((i * 13) % 40), p.wind, surf);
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
      weapons: [...SPECIALS],
      crates: true,
      teams: false,
      wind: 'normal',
      mode: 'together',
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
      teams: false,
      wind: 'storm',
      mode: 'turns',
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
        { e: 'aim', t: p.tanks.map((t, i) => [Math.round(t.x * 10), t.angle, i % 2 ? 1 : 2]) },
      ];
    },
    emotes: (ctx) => [
      { pid: ctx.players[1].id, emote: { id: 'e1', type: 'emoji', value: '😂', emotion: null } },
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
function pad(ctx: PreviewCtx, v: Partial<Play> = {}, me: Partial<TankInfo> = {}): Pad {
  const p = play(ctx, 'meadow', 4, v, { dead: 0 });
  p.tanks[0] = { ...p.tanks[0], ready: false, weapon: 'triple', angle: 55, power: 72, ...me };
  const ammo = Object.fromEntries(WEAPONS.map((w) => [w, 0])) as Pad['ammo'];
  Object.assign(ammo, { shell: -1, triple: 2, bouncer: 1, nuke: 1 });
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
    theme: p.theme,
    surf: p.surf,
    tanks: p.tanks,
    crates: p.crates,
    ammo,
    fuel: 35,
    team: null,
    winners: p.winners,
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
  intro: { title: 'Intro', view: () => ({ screen: 'intro', key: 'intro', mode: 'together' }) },
  introTurns: {
    title: 'Intro (one after another)',
    view: () => ({ screen: 'intro', key: 'intro', mode: 'turns' }),
  },
  aim: { title: 'Aiming (triple shot)', view: (ctx) => pad(ctx) },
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
    events: (ctx) => [result({ dealt: 38, kills: [ctx.players[2].id], gifts: ['nuke'] })],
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
    }),
  },
};
