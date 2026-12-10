/** Sample TV screens for /preview.html?game=zombie (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  buildWorld, encodeTiles, itemIndex, packAngle, ZOMBIES, BARRICADE, P_ALIVE, P_DEAD, P_DOWN, P_MOVING, P_REVIVING, P_SWING, Z_ATTACK, Z_CHASE, Z_MOVING,
  type LootRow, type PlayerRow, type WorldTick, type ZombieHostEvent, type ZombieHostView, type ZombieRow, type ZombieTypes,
} from '/shared/games/zombie.js';

type Play = Extract<ZombieHostView, { screen: 'play' }>;

const SEED = 42;

function play(ctx: PreviewCtx, v: Partial<Play> = {}): Play {
  const m = buildWorld(SEED);
  // a barricade at the camp
  const [cx, cy] = m.spawns[0];
  m.tiles[(cy - 3) * m.w + cx] = BARRICADE;
  m.tiles[(cy - 3) * m.w + cx + 1] = BARRICADE;
  const order = ctx.players.slice(0, 4).map((p) => p.id);
  return {
    screen: 'play', key: 'play', w: m.w, h: m.h, tiles: encodeTiles(m.tiles), order, day: 2, nights: 3, phase: 'day',
    phaseEndsAt: ctx.now + 83_000, goAt: ctx.now - 60_000, lives: 2, scores: Object.fromEntries(order.map((pid, i) => [pid, 12 + i * 7])), wipedAt: 0, ...v,
  };
}

/**
 * The survivors spread around the crossroads, each with something else in hand, zombies near
 * every one of them, loot lying around.
 */
function tick(v: Play, states: number[] = []): ZombieHostEvent[] {
  const m = buildWorld(SEED);
  const [cx, cy] = m.spawns[0];
  const spots: [number, number][] = [[cx + 0.5, cy + 0.5], [cx + 9.5, cy + 1.5], [cx - 6.5, cy - 4.5], [cx + 2.5, cy + 8.5]];
  const hands = [itemIndex('pistol'), itemIndex('axe'), itemIndex('bat'), itemIndex('shotgun')];
  const p: PlayerRow[] = v.order.map((_, i) => {
    const [x, y] = spots[i];
    const flags = states[i] ?? (P_ALIVE | (i % 2 ? P_MOVING : P_SWING));
    return [Math.round(x * 100), Math.round(y * 100), packAngle(i * 1.7), flags, 90 - i * 25, 70 - i * 15, 55 + i * 10, hands[i], i === 0 ? 14 : 0];
  });
  const z: ZombieRow[] = [];
  let id = 1;
  spots.slice(0, v.order.length).forEach(([x, y], i) => {
    for (let k = 0; k < 3 + i; k++) {
      const a = k * 2.1 + i;
      const d = 2 + k * 1.3;
      z.push([id++, Math.round((x + Math.cos(a) * d) * 100), Math.round((y + Math.sin(a) * d) * 100), k % ZOMBIES.length, (k % 2 ? Z_ATTACK : Z_MOVING) | Z_CHASE, packAngle(a + Math.PI)]);
    }
  });
  const l: LootRow[] = m.lootSpots.map((s, i) => [1000 + i, s.x * 100 + 50, s.y * 100 + 50, i % 15]);
  const t: WorldTick = { p, z, d: [], l };
  return [
    { e: 'tick', t },
    { e: 'tick', t: { ...t, l: undefined } },
    { e: 'shot', pid: v.order[0], x: spots[0][0], y: spots[0][1], to: [[spots[0][0] + 4, spots[0][1] - 1]] },
  ];
}

export const fixtures: Fixtures<ZombieTypes> = {
  intro: {
    title: 'Intro',
    players: 4, min: 1, max: 4,
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 15_000, nights: 3, dayLength: 'normal', difficulty: 'normal', lives: 2 }),
  },
  solo: {
    title: 'One survivor: the whole screen',
    players: 1, min: 1, max: 1,
    view: (ctx) => play(ctx),
    events: (ctx) => tick(play(ctx)),
  },
  two: {
    title: 'Two survivors: side by side',
    players: 2, min: 2, max: 2,
    view: (ctx) => play(ctx),
    events: (ctx) => tick(play(ctx)),
  },
  three: {
    title: 'Three survivors: 2 × 2 with the map',
    players: 3, min: 3, max: 3,
    view: (ctx) => play(ctx),
    events: (ctx) => tick(play(ctx)),
  },
  four: {
    title: 'Four survivors: 2 × 2, emotes',
    players: 4, min: 4, max: 4,
    view: (ctx) => play(ctx),
    events: (ctx) => tick(play(ctx)),
    emotes: (ctx) => [{ pid: ctx.players[1].id, emote: { id: 'e1', type: 'emoji', value: '😱', emotion: null } }],
  },
  night: {
    title: 'Night: one down (being revived), one fallen',
    players: 4, min: 3, max: 4,
    view: (ctx) => play(ctx, { phase: 'night', day: 3, phaseEndsAt: ctx.now + 40_000, lives: 1 }),
    events: (ctx) => tick(play(ctx), [P_ALIVE | P_MOVING, P_DOWN | P_REVIVING, P_DEAD, P_ALIVE | P_SWING]),
  },
  won: {
    title: 'The end: survived',
    players: 4, min: 1, max: 4,
    view: (ctx) => ({
      screen: 'over', key: 'over', won: true, nights: 3, survived: 3, endsAt: ctx.now + 9000,
      rows: ctx.players.slice(0, 4).map((p, i) => ({ pid: p.id, score: 80 - i * 13, kills: 30 - i * 6, revives: i % 2, downs: i, crafted: 3 - i, chopped: i * 2, nights: 3 })),
    }),
  },
  lost: {
    title: 'The end: the zombies won',
    players: 3, min: 1, max: 4,
    view: (ctx) => ({
      screen: 'over', key: 'over', won: false, nights: 5, survived: 2, endsAt: ctx.now + 9000,
      rows: ctx.players.slice(0, 4).map((p, i) => ({ pid: p.id, score: 40 - i * 9, kills: 14 - i * 3, revives: 1, downs: 2 + i, crafted: 1, chopped: 0, nights: 2 })),
    }),
  },
};
