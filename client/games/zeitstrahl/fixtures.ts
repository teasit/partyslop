/** Sample TV and phone screens for /preview.html?game=zeitstrahl (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { ZeitCard, ZeitPlayerInfo, ZeitResult, ZeitTypes } from '/shared/games/zeitstrahl.js';

const base = { round: 6, rounds: 20, target: 8 };
const set = { title: 'Weltgeschichte', icon: '🌍' };

const players = (ctx: PreviewCtx, result: (i: number) => ZeitResult | null): ZeitPlayerInfo[] =>
  ctx.players.map((p, i) => ({
    pid: p.id,
    cards: 2 + ((i * 3) % 6),
    tokens: (i * 2) % 6,
    answered: i % 3 !== 2,
    guessed: i % 2 === 0,
    result: result(i),
  }));

const result = (i: number): ZeitResult => {
  const correct = i % 3 !== 1;
  return {
    correct,
    bought: i === 3,
    slot: 1,
    between: correct ? [1914, 1945] : [1945, 1989],
    guess: i % 2 === 0 ? 1937 + i : undefined,
    token: i === 0,
  };
};

export const fixtures: Fixtures<ZeitTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({ ...base, round: 0, screen: 'intro', key: 'intro', endsAt: ctx.now + 12_000 }),
  },
  place: {
    title: 'Placing (some done)',
    view: (ctx) => ({
      ...base,
      screen: 'place',
      key: 'place6',
      set,
      event: 'Beginn des Zweiten Weltkriegs',
      players: players(ctx, () => null),
      endsAt: ctx.now + 22_000,
    }),
  },
  placeLong: {
    title: 'Placing (long event text, 12 players)',
    players: 12,
    max: 16,
    view: (ctx) => ({
      ...base,
      screen: 'place',
      key: 'place6',
      set: { title: 'Antike & Mittelalter', icon: '🏛️' },
      event: 'Morgenländisches Schisma: Ost- und Westkirche trennen sich',
      players: players(ctx, () => null),
      endsAt: ctx.now + 22_000,
    }),
  },
  reveal: {
    title: 'Reveal',
    view: (ctx) => ({
      ...base,
      screen: 'reveal',
      key: 'reveal6',
      set,
      card: {
        key: 'ww2',
        text: 'Beginn des Zweiten Weltkriegs',
        year: 1939,
        info: 'Am 1. September überfällt Deutschland Polen.',
      },
      players: players(ctx, result),
      winners: [],
    }),
  },
  revealBc: {
    title: 'Reveal (BC year, many players)',
    players: 10,
    max: 16,
    view: (ctx) => ({
      ...base,
      screen: 'reveal',
      key: 'reveal6',
      set: { title: 'Antike & Mittelalter', icon: '🏛️' },
      card: {
        key: 'caesar',
        text: 'Ermordung Julius Caesars',
        year: -44,
        info: 'An den Iden des März – dem 15. März.',
      },
      players: players(ctx, (i) => ({ ...result(i), between: [-490, 9] })),
      winners: [],
    }),
  },
  winner: {
    title: 'Reveal with a winner',
    view: (ctx) => ({
      ...base,
      screen: 'reveal',
      key: 'reveal6',
      set,
      card: { key: 'mauer', text: 'Fall der Berliner Mauer', year: 1989, info: '' },
      players: players(ctx, result).map((p, i) => (i === 0 ? { ...p, cards: 8 } : p)),
      winners: [ctx.players[0].id],
    }),
  },
};

const timeline: ZeitCard[] = [
  { key: 'rom', text: 'Gründung Roms (der Sage nach)', year: -753 },
  { key: 'buchdruck', text: 'Gutenberg druckt mit beweglichen Lettern', year: 1450 },
  { key: 'mond', text: 'Erste Menschen auf dem Mond', year: 1969 },
  { key: 'euro', text: 'Der Euro wird Bargeld', year: 2002 },
];
const phoneBase = { ...base, tokens: 3, timeline };
const placing = (ctx: PreviewCtx) => ({
  ...phoneBase,
  screen: 'place' as const,
  key: 'place6',
  event: 'Beginn des Zweiten Weltkriegs',
  endsAt: ctx.now + 22_000,
  placed: null,
  guess: null,
  bought: false,
  decade: null,
  costs: { buy: 3, decade: 1 },
});
const ww2 = {
  key: 'ww2',
  text: 'Beginn des Zweiten Weltkriegs',
  year: 1939,
  info: 'Am 1. September überfällt Deutschland Polen.',
};

export const phone: PhoneFixtures<ZeitTypes> = {
  intro: {
    title: 'Intro with the start card',
    view: () => ({
      screen: 'intro',
      key: 'intro',
      target: 8,
      timeline: timeline.slice(2, 3),
      tokens: 2,
    }),
  },
  place: {
    title: 'Placing the card',
    view: placing,
  },
  placed: {
    title: 'Placed, guessed the year',
    view: (ctx) => ({ ...placing(ctx), placed: 2, guess: 1937, decade: 1930 }),
  },
  right: {
    title: 'Reveal: right',
    view: () => ({
      ...phoneBase,
      screen: 'reveal',
      key: 'reveal6',
      card: ww2,
      result: {
        correct: true,
        bought: false,
        slot: 2,
        between: [1450, 1969],
        guess: 1939,
        token: true,
      },
    }),
  },
  wrong: {
    title: 'Reveal: wrong',
    view: () => ({
      ...phoneBase,
      screen: 'reveal',
      key: 'reveal6',
      card: ww2,
      result: { correct: false, bought: false, slot: 3, between: [1969, 2002], token: false },
    }),
  },
};
