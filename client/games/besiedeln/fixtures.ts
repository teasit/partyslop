/** Sample TV screens for /preview.html?game=besiedeln (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import { SEAT_COLORS, YIELD, generateIsland, isLand, neighbours, seeded, type BesiedelnTypes, type BoardState, type Weather } from '/shared/games/besiedeln.js';

/** An island where every seat has grown `grow` tiles from its start (some towns and jetties). */
function board(ctx: PreviewCtx, grow: number, { phase = 'build', weather = 'sonne', round = 4 }: { phase?: BoardState['phase']; weather?: Weather; round?: number } = {}): BoardState {
  const n = ctx.players.length;
  const rnd = seeded(7 + n);
  const { map, starts } = generateIsland(n, rnd);
  const nbr = neighbours(map);
  starts.forEach((t, s) => {
    map[t].o = s;
    map[t].l = 1;
  });
  for (let k = 0; k < grow; k++) {
    for (let s = 0; s < n; s++) {
      const free = map.flatMap((t, i) => (t.o === null && nbr[i].some((j) => map[j].o === s && isLand(map[j].t)) ? [i] : []));
      if (!free.length) continue;
      const i = free[Math.floor(rnd() * free.length)];
      map[i].o = s;
      map[i].l = 1;
    }
  }
  // a few towns
  map.forEach((t) => {
    if (t.o !== null && isLand(t.t) && rnd() < 0.3) t.l = 2;
  });
  const storm = map.findIndex((t) => t.o === null);
  return {
    round, rounds: 10, phase, endsAt: ctx.now + 25_000, weather, storm, dice: [4, 4],
    map,
    seats: ctx.players.map((p, s) => ({
      pid: p.id,
      color: SEAT_COLORS[s],
      res: { holz: (s * 3) % 5, stein: (s + 1) % 3, obst: (s * 2) % 4, fisch: s % 2 },
      points: map.reduce((a, t) => a + (t.o === s ? t.l : 0), 0),
      tiles: map.filter((t) => t.o === s).length,
      done: s === 1,
    })),
  };
}

export const fixtures: Fixtures<BesiedelnTypes> = {
  intro: {
    title: 'Intro: rules and colours',
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 14_000, board: board(ctx, 0, { phase: 'harvest', round: 0 }) }),
  },
  start: {
    title: 'Round 1: the fresh island',
    view: (ctx) => ({ screen: 'play', key: 'play', board: board(ctx, 0, { phase: 'build', round: 1, weather: 'regen' }), bonus: [] }),
  },
  midgame: {
    title: 'Mid game: huts, towns, jetties',
    view: (ctx) => ({ screen: 'play', key: 'play', board: board(ctx, 3, { weather: 'frost' }), bonus: [] }),
    events: (ctx) => [{ e: 'harvest', dice: [4, 4], gains: board(ctx, 3).map.flatMap((t, i) => (t.o !== null && t.n === 8 ? [{ tile: i, res: YIELD[t.t], n: t.l === 2 ? 3 : 2 }] : [])) }],
  },
  end: {
    title: 'End: points and bonus',
    players: 6,
    view: (ctx) => {
      const b = board(ctx, 6, { phase: 'end', weather: 'wind', round: 10 });
      const most = Math.max(...b.seats.map((s) => s.tiles));
      return { screen: 'play', key: 'play', board: b, bonus: b.seats.flatMap((s, i) => (s.tiles === most ? [i] : [])) };
    },
  },
};
