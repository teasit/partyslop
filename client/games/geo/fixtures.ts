/** Sample TV and phone screens for /preview.html?game=geo (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { GeoMode, GeoResult, GeoTypes, MapDetail, MapInfo, XY } from '/shared/games/geo.js';

/** a stand-in map (the real ones are made by the server): sea and three pixel islands */
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" shape-rendering="crispEdges">
<rect width="100" height="80" fill="#1d3b6e"/>
<path d="M10 10h30v8h8v14h-12v10h-20v-12h-6z" fill="#3c8d4f"/>
<path d="M52 20h28v10h8v20h-16v14h-14v-18h-6z" fill="#4a9a58"/>
<path d="M20 52h16v14h-16z" fill="#3c8d4f"/>
</svg>`;
/** … and its shapes, for zooming in: the same islands, a river and a lake */
const DETAIL: MapDetail = {
  width: 100,
  height: 80,
  sea: '#1d3b6e',
  grid: '#2c4a80',
  graticule: 'M50 0v80M0 40h100',
  border: '#25602a',
  water: '#4f8fe0',
  land: [
    { fill: '#3c8d4f', box: [8, 10, 48, 42], d: 'M10 10h30v8h8v14h-12v10h-20v-12h-6z' },
    { fill: '#4a9a58', box: [44, 20, 88, 64], d: 'M52 20h28v10h8v20h-16v14h-14v-18h-6z' },
    { fill: '#3c8d4f', box: [20, 52, 36, 66], d: 'M20 52h16v14h-16z' },
  ],
  lakes: [{ zoom: 1, box: [60, 26, 66, 30], d: 'M60 26h6v4h-6z' }],
  rivers: [{ zoom: 2, box: [63, 30, 70, 64], d: 'M63 30l4 12l-2 10l5 12' }],
};
const map: MapInfo = {
  region: 'europe',
  url: `data:image/svg+xml,${encodeURIComponent(SVG)}`,
  detail: `data:application/json,${encodeURIComponent(JSON.stringify(DETAIL))}`,
  aspect: 1.25,
  width: 1000,
  height: 800,
};

const target: XY = [0.62, 0.41];

const results = (ctx: PreviewCtx): GeoResult[] =>
  ctx.players.slice(0, 4).map((p, i) => ({
    pid: p.id,
    xy: [0.62 + [0.02, -0.1, 0.18, -0.3][i], 0.41 + [0.03, 0.12, -0.2, 0.25][i]] as XY,
    km: [38, 412, 980, 1720][i],
    points: [962, 655, 210, 0][i],
  }));

const intro = (mode: GeoMode) => ({
  screen: 'intro' as const,
  key: 'intro',
  rounds: 8,
  time: 25,
  mode,
});

const guessBase = (ctx: PreviewCtx) => ({
  key: 'r3',
  round: 3,
  rounds: 8,
  map,
  name: 'Wien',
  street: null,
  endsAt: ctx.now + 20_000,
});

/** Street View mode; nobody answers with a key here, so nothing is loaded from Google */
const hidden = { name: null, street: { lat: 48.208, lon: 16.373 } };

const reveal = (ctx: PreviewCtx) => ({
  screen: 'reveal' as const,
  key: 'r3reveal',
  round: 3,
  rounds: 8,
  map,
  name: 'Wien',
  info: 'Die Hauptstadt Österreichs liegt an der Donau.',
  target,
  results: results(ctx),
  missing: [],
});

export const fixtures: Fixtures<GeoTypes> = {
  intro: { title: 'Intro', view: (ctx) => ({ ...intro('name'), endsAt: ctx.now + 12_000 }) },
  introStreet: {
    title: 'Intro (Street View)',
    view: (ctx) => ({ ...intro('street'), endsAt: ctx.now + 12_000 }),
  },
  introMixed: {
    title: 'Intro (mixed)',
    view: (ctx) => ({ ...intro('mixed'), endsAt: ctx.now + 12_000 }),
  },
  guess: {
    title: 'Guessing (some done)',
    view: (ctx) => ({
      ...guessBase(ctx),
      screen: 'guess',
      players: ctx.players.map((p) => p.id),
      done: ctx.players.filter((_, i) => i % 2 === 0).map((p) => p.id),
    }),
  },
  guessStreet: {
    title: 'Guessing in Street View (not loaded here)',
    view: (ctx) => ({
      ...guessBase(ctx),
      ...hidden,
      screen: 'guess',
      players: ctx.players.map((p) => p.id),
      done: [],
    }),
  },
  reveal: {
    title: 'Reveal: pins, flag, distances',
    view: reveal,
  },
  scores: {
    title: 'Standings',
    view: (ctx) => ({
      screen: 'scores',
      key: 'scores3',
      last: false,
      standings: ctx.players.map((p, i) => ({
        pid: p.id,
        score: 2400 - i * 450,
        rank: i + 1,
        delta: [962, 655, 210, 0][i] ?? 0,
      })),
    }),
  },
};

export const phone: PhoneFixtures<GeoTypes> = {
  intro: { title: 'Intro', view: () => intro('name') },
  guess: {
    title: 'Placing the pin',
    view: (ctx) => ({ ...guessBase(ctx), screen: 'guess', pin: null }),
  },
  street: {
    title: 'Street View or map',
    view: (ctx) => ({ ...guessBase(ctx), ...hidden, screen: 'guess', pin: null }),
  },
  sent: {
    title: 'Pin sent',
    view: (ctx) => ({ ...guessBase(ctx), screen: 'guess', pin: [0.6, 0.44] }),
  },
  reveal: {
    title: 'Reveal: my pin',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'r3reveal',
      name: 'Wien',
      info: 'Die Hauptstadt Österreichs liegt an der Donau.',
      map,
      target,
      mine: results(ctx)[0],
      results: results(ctx),
    }),
  },
  noPin: {
    title: 'Reveal: no pin',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'r3reveal',
      name: 'Wien',
      info: '',
      map,
      target,
      mine: null,
      results: results(ctx).slice(1),
    }),
  },
  scores: {
    title: 'Standings',
    view: () => ({
      screen: 'scores',
      key: 'scores3',
      rank: 2,
      players: 4,
      score: 1950,
      delta: 655,
    }),
  },
};
