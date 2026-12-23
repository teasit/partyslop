/** Sample TV and phone screens for /preview.html?game=poker (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { PokerHostView, PokerTypes, SeatView } from '/shared/games/poker.js';

type Table = Extract<PokerHostView, { screen: 'table' }>;

const QUESTION: Table['question'] = {
  text: 'Wie viele Kilogramm Äpfel isst ein Mensch in Deutschland ungefähr pro Jahr?',
  unit: 'kg',
  set: { title: 'Küchengeflüster', icon: '🍳' },
};
const HINTS = ['Mehr als bei Bananen (12 kg).', 'Weniger als 30 kg.'];
const LONG_HINTS = [
  'Ein sehr langer handgeschriebener Tipp, der über mehrere Zeilen geht und zeigt, wie hoch die Karte werden kann.',
  'Auch der zweite Tipp ist lang: mit Komma, Klammer (so wie hier) und einem Wort wie Donaudampfschifffahrt.',
];

/** Seats for every player: 1000 chips, dealer/blinds on the first three; `f` changes single seats. */
function seats(
  ctx: PreviewCtx,
  f: (s: SeatView, i: number) => Partial<SeatView> = () => ({}),
): SeatView[] {
  const n = ctx.players.length;
  return ctx.players.map((p, i) => {
    const s: SeatView = {
      pid: p.id,
      chips: 1000,
      bet: 0,
      total: 0,
      folded: false,
      allIn: false,
      out: false,
      inHand: true,
      guessed: false,
      guess: null,
      dealer: i === 0,
      sb: i === 1 % n,
      bb: i === 2 % n,
      turn: false,
    };
    return { ...s, ...f(s, i) };
  });
}

/** A table view with sensible defaults. */
function table(ctx: PreviewCtx, v: Partial<Table>): Table {
  return {
    screen: 'table',
    key: 'preview',
    hand: 3,
    maxHands: 15,
    sb: 50,
    bb: 100,
    nextBlindsIn: 2,
    phase: 'bet',
    question: QUESTION,
    hints: [],
    answer: null,
    info: null,
    seats: seats(ctx),
    pot: 0,
    guessEndsAt: null,
    turn: null,
    log: null,
    result: null,
    ...v,
  };
}

/** Blinds posted, a few calls and raises: bets in front of the seats. */
function betting(ctx: PreviewCtx, hints: string[]) {
  const n = ctx.players.length;
  const turn = 3 % n;
  const s = seats(ctx, (_, i) => {
    const turnFlag = { turn: i === turn };
    if (i === 1 % n) return { chips: 950, bet: 50, ...turnFlag };
    if (i === 2 % n) return { chips: 900, bet: 100, ...turnFlag };
    if (i === 4) return { chips: 700, bet: 300 };
    if (i === 5) return { folded: true, inHand: false };
    if (i === 6) return { chips: 0, bet: 1000, allIn: true };
    return turnFlag;
  });
  return table(ctx, {
    hints,
    seats: s,
    pot: 450,
    turn: { pid: ctx.players[turn].id, endsAt: ctx.now + 12000 },
    log: { pid: ctx.players[2 % n].id, action: 'raise', amount: 100, auto: false },
  });
}

export const fixtures: Fixtures<PokerTypes> = {
  intro: {
    title: 'rules before the first hand',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => ({
      screen: 'intro',
      key: 'preview',
      endsAt: ctx.now + 15000,
      players: ctx.players.length,
      s: {
        startChips: 1000,
        bigBlind: 100,
        blindEvery: 3,
        maxHands: 15,
        guessTime: 30,
        actionTime: 20,
        answerRound: true,
        sets: [],
      },
    }),
  },
  guess: {
    title: 'everybody guesses – all cards face down',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) =>
      table(ctx, {
        phase: 'guess',
        pot: 150,
        guessEndsAt: ctx.now + 20000,
        seats: seats(ctx, (s, i) => ({
          guessed: i % 2 === 0,
          bet: s.sb ? 50 : s.bb ? 100 : 0,
          chips: s.sb ? 950 : s.bb ? 900 : 1000,
        })),
      }),
  },
  bet: {
    title: 'betting after hint 1 – someone to act',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => betting(ctx, HINTS.slice(0, 1)),
  },
  'bet-hints': {
    title: 'betting with both hints open',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => betting(ctx, HINTS),
  },
  'bet-answer': {
    title: 'the last betting round: the answer is known, the guesses are not',
    players: 8,
    min: 2,
    max: 8,
    view: (ctx) => ({
      ...betting(ctx, HINTS),
      // a long answer: it must stay clear of the bets
      question: { ...QUESTION, text: 'Wie weit ist der Mond im Mittel entfernt?', unit: 'km' },
      answer: 384_400,
    }),
  },
  'long-hints': {
    title: 'two very long hand-written hints (layout stress test)',
    players: 8,
    min: 2,
    max: 8,
    view: (ctx) => betting(ctx, LONG_HINTS),
  },
  runout: {
    title: 'everybody all-in – the cards are dealt out',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) =>
      table(ctx, {
        phase: 'runout',
        hints: HINTS,
        pot: 1000 * ctx.players.length,
        seats: seats(ctx, () => ({ chips: 0, allIn: true })),
      }),
  },
  showdown: {
    title: 'answer revealed, guesses shown, the pot goes to the winner',
    players: 6,
    min: 2,
    max: 8,
    view: (ctx) => {
      const guesses = [19, 25, 14, 30, 22, 11, 40, 17];
      const winner = ctx.players[0].id;
      const pot = 400 * ctx.players.length;
      // the pot in the middle first – then the answer, and the pot flies to the winner
      return [
        table(ctx, {
          phase: 'reveal',
          hints: HINTS,
          pot,
          seats: seats(ctx, () => ({ chips: 600, guessed: true })),
        }),
        table(ctx, {
          phase: 'showdown',
          hints: HINTS,
          answer: 19,
          pot,
          seats: seats(ctx, (_, i) => ({
            chips: i === 0 ? 600 + pot : 600,
            guess: guesses[i % guesses.length],
            guessed: true,
          })),
          result: {
            showdown: true,
            pots: [{ amount: pot, eligible: ctx.players.map((p) => p.id), winners: [winner] }],
            won: { [winner]: pot },
          },
        }),
      ];
    },
  },
  busted: {
    title: 'late game: players out, blinds high',
    players: 8,
    min: 3,
    max: 8,
    view: (ctx) => {
      const v = betting(ctx, HINTS.slice(0, 1));
      return {
        ...v,
        hand: 12,
        sb: 200,
        bb: 400,
        nextBlindsIn: 1,
        seats: v.seats.map((s, i) =>
          i % 3 === 2 ? { ...s, chips: 0, bet: 0, out: true, inHand: false, turn: false } : s,
        ),
      };
    },
    events: (ctx) => [{ e: 'busted', pid: ctx.players[2].id }],
  },
};

/** What every phone of the hand shows. */
const hand = {
  hand: 3,
  chips: 900,
  bet: 100,
  pot: 450,
  question: QUESTION.text,
  unit: QUESTION.unit,
  hints: HINTS.slice(0, 1),
  guess: 15,
  folded: false,
  allIn: false,
};

const betView = (ctx: PreviewCtx, o: object = {}) => ({
  screen: 'bet' as const,
  key: 'h3',
  ...hand,
  myTurn: true,
  turnPid: ctx.players[0].id,
  endsAt: ctx.now + 12_000,
  options: {
    toCall: 200,
    canCheck: false,
    canRaise: true,
    minTarget: 500,
    maxTarget: 1000,
    highest: 300,
    bet: 100,
    chips: 900,
  },
  bb: 100,
  answer: null,
  error: null,
  seq: 's1',
  ...o,
});

export const phone: PhoneFixtures<PokerTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', startChips: 1000, answerRound: true }),
  },
  guess: {
    title: 'Secret guess',
    view: (ctx) => ({ screen: 'guess', key: 'h3', ...hand, guess: null, endsAt: ctx.now + 25_000 }),
  },
  guessSent: {
    title: 'Guess sent',
    view: (ctx) => ({ screen: 'guess', key: 'h3', ...hand, endsAt: ctx.now + 25_000 }),
  },
  bet: { title: 'My turn: call / raise', view: (ctx) => betView(ctx) },
  betAnswer: {
    title: 'My turn, the answer is known',
    view: (ctx) => betView(ctx, { hints: HINTS, answer: 19 }),
  },
  check: {
    title: 'My turn: check, an error',
    view: (ctx) =>
      betView(ctx, {
        options: {
          toCall: 0,
          canCheck: true,
          canRaise: false,
          minTarget: 0,
          maxTarget: 0,
          highest: 100,
          bet: 100,
          chips: 900,
        },
        error: 'raise_too_small',
      }),
  },
  waitFor: {
    title: 'Waiting for another player',
    view: (ctx) =>
      betView(ctx, { myTurn: false, turnPid: ctx.players[1].id, endsAt: null, options: null }),
  },
  folded: {
    title: 'Folded',
    view: (ctx) => betView(ctx, { myTurn: false, folded: true, options: null }),
  },
  allIn: {
    title: 'All-in',
    view: (ctx) => betView(ctx, { myTurn: false, allIn: true, options: null }),
  },
  won: {
    title: 'Result: won',
    view: () => ({
      screen: 'result',
      key: 'r3',
      ...hand,
      answer: 20,
      won: 450,
      showdown: true,
      chips: 1350,
    }),
  },
  lost: {
    title: 'Result: lost',
    view: () => ({
      screen: 'result',
      key: 'r3',
      ...hand,
      answer: 20,
      won: 0,
      showdown: true,
      guess: null,
    }),
  },
  out: { title: 'Out of chips', view: () => ({ screen: 'out', key: 'out', outHand: 3 }) },
};
