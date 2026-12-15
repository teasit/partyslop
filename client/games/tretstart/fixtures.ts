/** Sample TV and phone screens for /preview.html?game=tretstart (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { TsDeck, TsSlide, TsTypes } from '/shared/games/tretstart.js';

/** A few slides of the built-in product "Saftwerk" (content/de/tretstart/saftwerk.json). */
const slides: TsSlide[] = [
  {
    layout: 'title',
    title: 'Saftwerk',
    text: 'Frischer Saft auf Knopfdruck. Per WLAN.',
    kicker: 'Wir suchen Investoren für den Marktstart.',
    art: ['press'],
    notes: ['Begrüßen, Namen sagen', 'Ein Satz: Was ist Saftwerk?'],
  },
  {
    layout: 'steps',
    title: "So funktioniert's",
    steps: [
      { art: 'pack', text: 'Pack einlegen' },
      { art: 'phone', text: 'Presse prüft den Pack per WLAN' },
      { art: 'glass', text: 'Glas voll – in Sekunden' },
    ],
    notes: ['Drei Schritte, langsam erklären'],
  },
  {
    layout: 'model',
    title: 'Geschäftsmodell',
    cards: [
      { value: '$699', label: 'Presse, einmalig' },
      { value: '$5–7', label: 'pro Pack, im Abo' },
    ],
    text: 'Ein Pack am Tag: $1.825–2.555 Umsatz pro Haushalt und Jahr – nur mit den Packs.',
    notes: ['Wie bei Kapselmaschinen: das Gerät einmal, die Packs jeden Tag'],
  },
  {
    layout: 'chart',
    title: 'Rechenbeispiel: Pack-Umsatz pro Jahr',
    bars: [
      { label: '1.000 Haushalte', value: 1825000, text: '$1,8 Mio.' },
      { label: '10.000 Haushalte', value: 18250000, text: '$18 Mio.' },
      { label: '100.000 Haushalte', value: 182500000, text: '$183 Mio.' },
    ],
    footnote: 'Ein Pack ($5) pro Tag und Haushalt. Rechenbeispiel, keine Prognose.',
    notes: ['Groß denken!'],
  },
];
const deck: TsDeck = {
  id: 'saftwerk',
  name: 'Saftwerk',
  tagline: 'Frischer Saft auf Knopfdruck. Per WLAN.',
  slides,
};
const ref = { id: deck.id, name: deck.name };
const base = { round: 2, rounds: 4 };
const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const reveal = {
  headline: 'Die Packs ließen sich auch mit der Hand auspressen.',
  timeline: [
    { date: 'März 2016', text: 'Marktstart der Presse für $699.' },
    { date: 'Jan 2017', text: 'Wegen schwacher Verkäufe sinkt der Preis auf $399.' },
    {
      date: '19. Apr 2017',
      text: 'Reporter zeigen: Von Hand gepresst kommt fast gleich viel Saft heraus.',
    },
    { date: '1. Sep 2017', text: 'Verkaufsstopp. Die Firma kauft die Pressen zurück.' },
  ],
  summary:
    'Insgesamt rund $120 Mio. Risikokapital (2014–2017) – Ende 2017 wurde die Firma aufgelöst.',
  art: 'hands',
  basis: 'Juicero (USA)',
  sources: ['Wikipedia: „Juicero“ (Version vom 9. Dezember 2026)'],
};

export const fixtures: Fixtures<TsTypes> = {
  intro: {
    title: 'Intro with the order',
    view: (ctx) => ({
      ...base,
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      order: pids(ctx),
    }),
  },
  prep: {
    title: 'Everybody reads their deck',
    players: 6,
    view: (ctx) => ({
      ...base,
      screen: 'prep',
      key: 'prep',
      endsAt: ctx.now + 90_000,
      order: pids(ctx),
      ready: pids(ctx).slice(0, 2),
    }),
  },
  pitch: {
    title: 'Pitch: a steps slide',
    view: (ctx) => ({
      ...base,
      screen: 'pitch',
      key: 'pitch1',
      presenter: pids(ctx)[0],
      deck: ref,
      slide: slides[1],
      index: 3,
      count: 10,
      endsAt: ctx.now + 100_000,
      total: 180_000,
    }),
  },
  pitchChart: {
    title: 'Pitch: the forecast chart',
    view: (ctx) => ({
      ...base,
      screen: 'pitch',
      key: 'pitch1',
      presenter: pids(ctx)[0],
      deck: ref,
      slide: slides[3],
      index: 9,
      count: 10,
      endsAt: ctx.now + 12_000,
      total: 180_000,
    }),
  },
  invest: {
    title: 'Investing (some slides never shown)',
    players: 6,
    view: (ctx) => ({
      ...base,
      screen: 'invest',
      key: 'invest1',
      presenter: pids(ctx)[0],
      deck: ref,
      endsAt: ctx.now + 25_000,
      investors: pids(ctx).slice(1),
      done: pids(ctx).slice(1, 3),
      shown: 7,
      count: 10,
      missed: [
        'Unser Vorsprung',
        'Team & nächste Schritte',
        'Rechenbeispiel: Pack-Umsatz pro Jahr',
      ],
    }),
  },
  raised: {
    title: 'Money raised',
    view: (ctx) => ({
      ...base,
      screen: 'raised',
      key: 'raised1',
      presenter: pids(ctx)[0],
      deck: ref,
      raised: 730_000,
      investors: 3,
    }),
  },
  reveal: {
    title: 'Reveal: bankrupt',
    players: 6,
    view: (ctx) => ({
      ...base,
      screen: 'reveal',
      key: 'reveal0',
      n: 1,
      of: 6,
      presenter: pids(ctx)[0],
      deck: { ...ref, tagline: deck.tagline },
      reveal,
      tier: { multiplier: 0, label: 'Pleite' },
      stakes: pids(ctx)
        .slice(1, 4)
        .map((pid, i) => ({ pid, amount: (i + 1) * 120_000, back: 0 })),
      raised: 720_000,
      bonus: 72_000,
    }),
  },
  final: {
    title: 'Final account',
    players: 8,
    view: (ctx) => ({
      ...base,
      screen: 'final',
      key: 'final',
      rows: pids(ctx).map((pid, i) => {
        const cash = 600_000 + i * 50_000;
        const returns = Math.max(0, 2_400_000 - i * 400_000);
        const bonus = 20_000 * i;
        return { pid, cash, returns, bonus, invested: 400_000, total: cash + returns + bonus };
      }),
    }),
  },
};

export const phone: PhoneFixtures<TsTypes> = {
  prep: {
    title: 'Reading your own deck',
    view: (ctx) => ({
      screen: 'prep',
      key: 'prep',
      endsAt: ctx.now + 80_000,
      deck,
      ready: false,
      order: 2,
    }),
  },
  present: {
    title: 'Remote control while pitching',
    view: (ctx) => ({
      screen: 'present',
      key: 'present1',
      deck,
      index: 2,
      seen: 2,
      endsAt: ctx.now + 95_000,
      total: 180_000,
    }),
  },
  watch: {
    title: 'Watching a pitch',
    view: (ctx) => ({
      screen: 'watch',
      key: 'watch1',
      presenter: ctx.players[0].id,
      deck: 'saftwerk',
      name: 'Saftwerk',
      slide: slides[2],
      index: 6,
      count: 10,
      endsAt: ctx.now + 60_000,
    }),
  },
  invest: {
    title: 'Investing',
    view: (ctx) => ({
      screen: 'invest',
      key: 'invest1',
      presenter: ctx.players[0].id,
      name: 'Saftwerk',
      endsAt: ctx.now + 25_000,
      cash: 860_000,
      max: 400_000,
      amount: null,
    }),
  },
  reveal: {
    title: 'Reveal: lost it',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'reveal0',
      name: 'Saftwerk',
      tier: { multiplier: 0, label: 'Pleite' },
      mine: { pid: 'x', amount: 250_000, back: 0 },
      bonus: null,
      deck: ref.id,
      presenter: pids(ctx)[0],
      reveal,
      stakes: pids(ctx)
        .slice(1, 3)
        .map((pid, i) => ({ pid, amount: (i + 1) * 120_000, back: 0 })),
    }),
  },
  final: {
    title: 'Final account',
    view: () => ({
      screen: 'final',
      key: 'final',
      row: {
        pid: 'x',
        cash: 650_000,
        returns: 1_900_000,
        bonus: 45_000,
        invested: 350_000,
        total: 2_595_000,
      },
      rank: 2,
    }),
  },
};
