/**
 * The bot of Besiedeln (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts). It sees what
 * a phone sees and does one thing per view (the next view brings the next options):
 *
 * - setup: the corner with the best chances and the most new resources, a road towards the next
 * - before rolling: a knight when the robber stands on one of its tiles, then roll
 * - a 7: gives back what it has most of, robs the leader's best tile, steals from the richest
 * - its turn: city > settlement > development card > road (towards a good free corner), else a
 *   bank trade towards what it builds next, a development card, a 1 : 1 offer to the others,
 *   then end the turn
 * - offers of others: accepts when it gets something it needs for something it has spare
 */
import type { BotKit, GameBot } from '../../types.ts';
import { bestRoad, bestSpot, discardPick, robberTarget, type BoardView } from './engine.ts';
import {
  COST,
  RES,
  affords,
  bagTotal,
  emptyBag,
  graphOf,
  harborsAt,
  type Bag,
  type BesiedelnMsg,
  type BesiedelnPlayerView,
  type Piece,
  type Res,
} from '../../../shared/games/besiedeln.ts';

type Play = Extract<BesiedelnPlayerView, { screen: 'play' }>;

/** What is missing of `cost` (per resource). */
const missing = (hand: Bag, cost: Partial<Bag>): Bag => {
  const out = emptyBag();
  for (const r of RES) out[r] = Math.max(0, (cost[r] || 0) - hand[r]);
  return out;
};

/**
 * The next thing worth building: of what is possible the one the fewest cards away – on a tie a
 * settlement before a city before a road before a card. A road only leads somewhere when there is
 * no free corner yet.
 */
function goal(d: Play): { kind: Piece | 'dev'; cost: Partial<Bag> } {
  const c = d.can;
  const left = d.table.seats[d.seat].left;
  const options: { kind: Piece | 'dev'; ok: boolean }[] = [
    { kind: 'settlement', ok: c.settlement.length > 0 && left.settlement > 0 },
    { kind: 'city', ok: c.city.length > 0 && left.city > 0 },
    { kind: 'road', ok: c.settlement.length === 0 && c.road.length > 0 && left.road > 0 },
    { kind: 'dev', ok: d.table.deck > 0 },
  ];
  let best: { kind: Piece | 'dev'; cost: Partial<Bag> } = { kind: 'dev', cost: COST.dev };
  let need = Infinity;
  for (const o of options) {
    if (!o.ok) continue;
    const n = bagTotal(missing(d.hand, COST[o.kind]));
    if (n < need) {
      need = n;
      best = { kind: o.kind, cost: COST[o.kind] };
    }
  }
  return best;
}

function decide(d: Play, last: { offeredIn: string }): BesiedelnMsg | null {
  const t = d.table;
  const c = d.can;
  const me = d.seat;
  const hand = d.hand;
  const g = graphOf(t.hexes);
  const view: BoardView = {
    board: { hexes: t.hexes, harbors: t.harbors },
    g,
    vb: t.vb,
    roads: t.roads,
    robber: t.robber,
    harborAt: harborsAt(g, t.harbors),
  };
  const leader = t.seats
    .map((s, i) => ({ i, vp: s.vp + s.devs * 0.3 }))
    .filter((x) => x.i !== me)
    .sort((a, b) => b.vp - a.vp)[0]?.i;

  if (c.discard) return { a: 'discard', res: discardPick(hand, c.discard) };

  // offers of the others
  const o = t.offer;
  if (o && c.answer && o.answers[me] === null) {
    const get = { ...emptyBag(), ...o.get };
    const give = { ...emptyBag(), ...o.give };
    const need = missing(hand, goal(d).cost);
    const helps = RES.some((r) => give[r] && need[r]);
    const spare = RES.every((r) => !get[r] || hand[r] - get[r] >= (goal(d).cost[r] || 0));
    const fair = bagTotal(get) <= bagTotal(give) + 1;
    const ok = affords(hand, get) && helps && spare && fair && t.seats[o.from].vp < t.goal - 2;
    return { a: 'answer', ok };
  }

  if (t.turn.actor !== me) return null;
  const phase = t.turn.phase;
  if (phase === 'setup') {
    if (c.settlement.length)
      return { a: 'build', kind: 'settlement', at: bestSpot(view, c.settlement, me) };
    if (c.road.length) return { a: 'build', kind: 'road', at: bestRoad(view, c.road, me) };
    return null;
  }
  const onMine = g.hV[t.robber].some((v) => t.vb[v] >= 0 && t.vb[v] >> 1 === me);
  if (phase === 'roll') {
    if (c.play.includes('knight') && onMine) return { a: 'play', kind: 'knight' };
    return { a: 'roll' };
  }
  if (phase === 'robber') return { a: 'robber', hex: robberTarget(view, me, leader) };
  if (phase === 'steal') {
    const v = [...c.steal].sort((a, b) => t.seats[b].cards - t.seats[a].cards)[0];
    return { a: 'steal', seat: v };
  }
  if (phase === 'roads') {
    if (!c.road.length) return { a: 'end' };
    return { a: 'build', kind: 'road', at: bestRoad(view, c.road, me) };
  }
  if (phase !== 'main') return null;

  // my own offer: take the first yes, else withdraw once everybody said no
  if (o && o.from === me) {
    const yes = o.answers.findIndex((a) => a === true);
    if (yes >= 0) return { a: 'accept', seat: yes };
    const open = o.answers.some((a, s) => s !== me && a === null);
    return open ? null : { a: 'cancel' };
  }

  const me2 = t.seats[me];
  if (c.city.length && affords(hand, COST.city)) return { a: 'build', kind: 'city', at: c.city[0] };
  if (c.settlement.length && affords(hand, COST.settlement))
    return { a: 'build', kind: 'settlement', at: bestSpot(view, c.settlement, me) };
  if (c.play.includes('knight') && (onMine || me2.knights + 1 >= 3))
    return { a: 'play', kind: 'knight' };
  const want = goal(d);
  // roads: towards a free corner (none yet), or when the cards are spare anyway
  const roadsOk =
    me2.left.road > 0 &&
    (want.kind === 'road' ||
      (!c.settlement.length && bagTotal(hand) > 5) ||
      hand.wood + hand.brick > 4);
  if (c.road.length && roadsOk && affords(hand, COST.road))
    return { a: 'build', kind: 'road', at: bestRoad(view, c.road, me) };
  if (c.buy && affords(hand, COST.dev) && (want.kind === 'dev' || bagTotal(hand) > 7))
    return { a: 'buy' };
  if (c.play.includes('roads')) return { a: 'play', kind: 'roads' };
  const need = missing(hand, want.cost);
  const short = RES.filter((r) => need[r]).sort((a, b) => t.bank[b] - t.bank[a]);
  if (c.play.includes('plenty') && bagTotal(need) >= 2) {
    const res: Res[] = short.length >= 2 ? short.slice(0, 2) : [short[0], short[0]];
    if (res[0]) return { a: 'play', kind: 'plenty', res };
  }
  if (c.play.includes('monopoly') && short.length)
    return { a: 'play', kind: 'monopoly', res: [short[0]] };
  if (c.bank && short.length) {
    const give = RES.filter((r) => !need[r] && hand[r] - (want.cost[r] || 0) >= c.rates[r]).sort(
      (a, b) => hand[b] - hand[a],
    )[0];
    if (give && t.bank[short[0]] > 0) return { a: 'bank', give, get: short[0] };
  }
  // one offer per turn: one spare card for one missing
  const key = `${t.turn.no}.${t.turn.part}`;
  if (c.offer && short.length && last.offeredIn !== key) {
    const spare = RES.filter((r) => !need[r] && hand[r] - (want.cost[r] || 0) >= 1).sort(
      (a, b) => hand[b] - hand[a],
    )[0];
    if (spare) {
      last.offeredIn = key;
      return { a: 'offer', give: { [spare]: 1 }, get: { [short[0]]: 1 } };
    }
  }
  return c.end ? { a: 'end' } : null;
}

export function besiedelnBot(kit: BotKit): GameBot {
  const last = { offeredIn: '' };
  /** the newest view: a delayed answer or withdrawal is only sent while the offer is still open */
  let latest: Play | null = null;
  const offerOpen = (msg: BesiedelnMsg) => {
    const o = latest?.table.offer;
    if (msg.a === 'answer') return !!o && o.answers[latest!.seat] === null;
    if (msg.a === 'cancel' || msg.a === 'accept') return !!o && o.from === latest!.seat;
    return true;
  };
  return {
    view(d: BesiedelnPlayerView) {
      if (d.screen !== 'play') return;
      latest = d;
      const t = d.table;
      if (t.winner !== null) return;
      const sig = [
        t.turn.no,
        t.turn.part,
        t.turn.phase,
        t.turn.actor,
        RES.map((r) => d.hand[r]).join(','),
        d.devs.length,
        d.can.discard,
        t.offer ? `${t.offer.from}:${t.offer.answers.join(',')}` : '-',
        t.vb.filter((x) => x >= 0).length,
        t.roads.filter((x) => x >= 0).length,
        t.robber,
        t.turn.roadsLeft,
      ].join('|');
      if (!kit.fresh(sig)) return;
      const msg = decide(d, last);
      if (!msg) return;
      const send = (m: BesiedelnMsg) => {
        if (offerOpen(m)) kit.send(m as { a: string });
      };
      // others' offers and discards come quickly, own moves a little slower
      kit.later(() => send(msg), 600, msg.a === 'answer' ? 2500 : 1800);
      // nobody answers an offer: take it back
      if (msg.a === 'offer') kit.later(() => send({ a: 'cancel' }), 9000, 11000);
    },
  };
}
