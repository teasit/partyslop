import { RoundGame } from '../base.ts';
import { gameError } from '../../content.ts';
import { locale } from '../../i18n.ts';
import { tsBot } from './bot.ts';
import { dealProducts, deckOf, loadProducts, type TsProduct } from './products.ts';
import type { GameDef } from '../../types.ts';
import type { ContentReport } from '../../report.ts';
import {
  FOUNDER_CUT,
  START_CASH,
  STEP,
  maxStake,
  type TsFinalRow,
  type TsHostView,
  type TsPlayerView,
  type TsSettings,
  type TsReveal,
  type TsStake,
  type TsTypes,
} from '../../../shared/games/tretstart.ts';

const INTRO_MS = 16_000;
const RAISED_MS = 6_000;
const REVEAL_MS = 16_000;
const FINAL_MS = 12_000;

const nf = (n: number) => new Intl.NumberFormat(locale()).format(n);

/** One pitch: who, what, and the money it got. */
interface Pitch {
  presenter: string;
  product: TsProduct;
  /** investor → amount (0 = decided not to invest) */
  stakes: Map<string, number>;
  /** highest slide index shown */
  seen: number;
}

interface Player {
  cash: number;
  ready: boolean;
}

class Tretstart extends RoundGame<TsTypes, TsSettings> {
  products: TsProduct[];
  order: string[] = [];
  pitches: Pitch[] = [];
  players = new Map<string, Player>();
  /** index into pitches: the current pitch, later the current reveal */
  cur = -1;
  slide = 0;
  introEndsAt = 0;
  endsAt = 0;
  pitchMs = 0;

  constructor(ctx: Tretstart['ctx'], s: TsSettings) {
    super(ctx, s);
    this.products = loadProducts().filter((p) => !p.errors.length);
    if (this.products.length < ctx.participants().length)
      throw gameError('tretstart.errors.notEnough', 'not enough products');
  }

  override start() {
    const pids = [...this.ctx.participants()].sort(() => Math.random() - 0.5);
    const deal = dealProducts(this.products, pids.length, this.ctx.content());
    this.order = pids;
    pids.forEach((pid, i) => {
      this.players.set(pid, { cash: START_CASH, ready: false });
      this.pitches.push({ presenter: pid, product: deal[i], stakes: new Map(), seen: 0 });
    });
    this.phase = 'intro';
    this.introEndsAt = Date.now() + INTRO_MS;
    this.pushViews();
    this.after(INTRO_MS, () => this.prep());
  }

  get pitch(): Pitch {
    return this.pitches[this.cur];
  }

  prep() {
    this.phase = 'prep';
    this.endsAt = Date.now() + this.s.prepTime * 1000;
    this.pushViews();
    this.after(this.s.prepTime * 1000, () => this.nextPitch());
    this.waitFor(
      (p) => !!this.players.get(p)?.ready,
      1500,
      () => this.nextPitch(),
    );
  }

  nextPitch() {
    this.cur++;
    if (this.cur >= this.pitches.length) return this.revealNext(0);
    this.phase = 'pitch';
    this.slide = 0;
    this.pitchMs = this.s.pitchTime * 1000;
    this.endsAt = Date.now() + this.pitchMs;
    this.pushViews();
    this.after(this.pitchMs, () => this.invest());
    const pitch = this.pitch;
    this.ctx.moderate({
      kind: 'pitch',
      what: 'Gleich pitcht jemand sein Produkt. Kündige die Person kurz an, ohne etwas über das Produkt zu verraten.',
      facts: { name: this.pname(pitch.presenter), produkt: pitch.product.name },
      secrets: [pitch.product.reveal.basis],
      weight: 0.5,
      stale: () => this.phase !== 'pitch' || this.pitch !== pitch || this.slide > 0,
    });
  }

  investors(): string[] {
    return this.order.filter((pid) => pid !== this.pitch.presenter);
  }

  invest() {
    if (this.phase !== 'pitch') return;
    this.phase = 'invest';
    this.endsAt = Date.now() + this.s.investTime * 1000;
    this.pushViews();
    this.after(this.s.investTime * 1000 + this.ctx.grace(), () => this.raised());
    this.waitFor(
      (p) => this.pitch.stakes.has(p),
      800,
      () => this.raised(),
      () => this.investors(),
    );
  }

  raised() {
    if (this.phase !== 'invest') return;
    // who didn't decide in time keeps their money
    for (const pid of this.investors())
      if (!this.pitch.stakes.has(pid)) this.pitch.stakes.set(pid, 0);
    this.phase = 'raised';
    const raised = this.total(this.pitch);
    this.ctx.stat(this.pitch.presenter, 'pitched');
    this.pushViews();
    this.after(RAISED_MS, () => this.nextPitch());
    this.ctx.moderate({
      kind: 'raised',
      what: 'Die Investoren haben geheim entschieden. Kommentiere kurz, wie viel der Pitch eingesammelt hat – ob das viel oder wenig ist. Wie es ausgeht, weiß noch niemand.',
      facts: {
        name: this.pname(this.pitch.presenter),
        produkt: this.pitch.product.name,
        eingesammelt: `${nf(raised)} Taler`,
        investoren: [...this.pitch.stakes.values()].filter((a) => a > 0).length,
      },
      secrets: [this.pitch.product.reveal.basis, this.pitch.product.tier.label],
      weight: 0.6,
      stale: () => this.phase !== 'raised',
    });
  }

  total(p: Pitch) {
    let n = 0;
    for (const a of p.stakes.values()) n += a;
    return n;
  }

  bonus(p: Pitch) {
    return Math.round(this.total(p) * FOUNDER_CUT);
  }

  revealNext(i: number) {
    if (i >= this.pitches.length) return this.final();
    this.cur = i;
    this.phase = 'reveal';
    this.pushViews();
    this.after(REVEAL_MS, () => this.revealNext(i + 1));
    const p = this.pitch;
    this.ctx.moderate({
      kind: 'reveal',
      what: 'Auflösung: was aus dem Produkt in echt wurde und was die Investitionen jetzt wert sind. Ein kurzer Spruch zu Gewinnern oder Verlierern.',
      facts: {
        produkt: p.product.name,
        ergebnis: `${p.product.tier.label} (×${p.product.tier.multiplier})`,
        was: p.product.reveal.headline,
        investoren: [...p.stakes]
          .filter(([, a]) => a > 0)
          .map(([pid, a]) => ({
            name: this.pname(pid),
            betrag: a,
            zurueck: a * p.product.tier.multiplier,
          })),
      },
      weight: 0.8,
      stale: () => this.phase !== 'reveal' || this.pitch !== p,
    });
  }

  rows(): TsFinalRow[] {
    return this.order.map((pid) => {
      let returns = 0;
      let invested = 0;
      for (const p of this.pitches) {
        const a = p.stakes.get(pid) || 0;
        invested += a;
        returns += a * p.product.tier.multiplier;
      }
      const own = this.pitches.find((p) => p.presenter === pid);
      const bonus = own ? this.bonus(own) : 0;
      const cash = this.players.get(pid)!.cash;
      return {
        pid,
        cash,
        returns: Math.round(returns),
        bonus,
        invested,
        total: Math.round(cash + returns + bonus),
      };
    });
  }

  final() {
    this.phase = 'final';
    this.pushViews();
    this.after(FINAL_MS, () => this.finish());
  }

  finish() {
    const { ctx } = this;
    this.phase = 'done';
    const rows = this.rows();
    const ranking = rows
      .map((r) => ({
        id: r.pid,
        score: r.total,
        label: ctx.t('tretstart.talerLabel', { n: nf(r.total) }),
      }))
      .sort((a, b) => b.score - a.score);
    const best = ranking[0];
    const solo = best && ranking.filter((r) => r.score === best.score).length === 1;
    if (solo && rows.find((r) => r.pid === best.id)!.invested === 0 && rows.length >= 3)
      ctx.unlock(best.id, 'holdout');
    for (const p of this.pitches) {
      for (const [pid, a] of p.stakes)
        if (a > 0 && p.product.tier.multiplier >= 10) {
          ctx.unlock(pid, 'jackpot');
          ctx.stat(pid, 'jackpots');
        }
      if (p.product.tier.multiplier === 0 && this.total(p) >= 500_000)
        ctx.unlock(p.presenter, 'lemon');
    }
    const raised = this.pitches.map((p) => this.total(p)).sort((a, b) => b - a);
    const top = this.pitches.find((p) => this.total(p) === raised[0]);
    if (top && raised[0] > 0 && raised[0] !== raised[1] && rows.length >= 3)
      ctx.unlock(top.presenter, 'salesman');
    ctx.content().markUsed(this.pitches.map((p) => p.product.key));
    ctx.save();
    ctx.finish(ranking);
  }

  onPlayer(pid: string, msg: TsTypes['playerMsg']) {
    const st = this.players.get(pid);
    if (!st || !msg || typeof msg !== 'object') return;
    if (msg.a === 'ready' && this.phase === 'prep' && !st.ready) {
      st.ready = true;
      this.ctx.player(pid, this.playerView(pid));
      this.ctx.host(this.hostView());
      this.ctx.hostEvent({ e: 'ready', pid });
      return;
    }
    if (this.phase === 'pitch' && pid === this.pitch.presenter) {
      if (msg.a === 'slide') {
        const i = Math.floor(Number(msg.i));
        if (!(i >= 0 && i < this.pitch.product.slides.length) || i === this.slide) return;
        this.slide = i;
        this.pitch.seen = Math.max(this.pitch.seen, i);
        this.pushViews();
        this.ctx.hostEvent({ e: 'slide', pid });
      } else if (msg.a === 'end') this.invest();
      return;
    }
    if (msg.a === 'invest' && this.phase === 'invest' && pid !== this.pitch.presenter) {
      if (this.pitch.stakes.has(pid) || this.ctx.actedAt(pid) > this.endsAt + this.ctx.grace())
        return;
      const amount = Math.floor(Number(msg.amount) / STEP) * STEP;
      if (!(amount >= 0 && amount <= maxStake(st.cash))) return;
      st.cash -= amount;
      this.pitch.stakes.set(pid, amount);
      if (amount > 0) this.ctx.stat(pid, 'invested');
      this.ctx.player(pid, this.playerView(pid));
      this.ctx.host(this.hostView());
      this.ctx.hostEvent({ e: 'invest', pid });
    }
  }

  report(): ContentReport | null {
    const p = this.pitch?.product;
    if (!p) return null;
    return {
      set: 'Tretstart',
      custom: false,
      lines: [
        ['Produkt', p.name],
        ['Vorbild', p.reveal.basis],
        ['Folie', this.slide + 1],
      ],
    };
  }

  // ------------------------------------------------------------------ views

  pushViews() {
    this.ctx.host(this.hostView());
    for (const pid of this.ctx.participants()) this.ctx.player(pid, this.playerView(pid));
  }

  base() {
    return {
      round: Math.max(1, Math.min(this.cur + 1, this.pitches.length)),
      rounds: this.pitches.length,
    };
  }

  deckRef() {
    return { id: this.pitch.product.id, name: this.pitch.product.name };
  }

  /** What became of the product (the TV's reveal, and the phones' – no TV needed). */
  revealOf(p: Pitch['product']): TsReveal {
    return {
      headline: p.reveal.headline,
      timeline: p.reveal.timeline,
      summary: p.reveal.summary,
      art: p.reveal.art,
      basis: this.s.realNames ? p.reveal.basis : null,
      sources: this.s.realNames ? Object.values(p.sources).map((s) => s.title) : [],
    };
  }

  stakes(p: Pitch): TsStake[] {
    return [...p.stakes]
      .filter(([, a]) => a > 0)
      .map(([pid, amount]) => ({
        pid,
        amount,
        back: Math.round(amount * p.product.tier.multiplier),
      }));
  }

  hostView(): TsHostView {
    const base = this.base();
    switch (this.phase) {
      case 'intro':
        return {
          ...base,
          screen: 'intro',
          key: 'intro',
          endsAt: this.introEndsAt,
          order: this.order,
        };
      case 'prep':
        return {
          ...base,
          screen: 'prep',
          key: 'prep',
          endsAt: this.endsAt,
          order: this.order,
          ready: this.order.filter((p) => this.players.get(p)!.ready),
        };
      case 'pitch':
        return {
          ...base,
          screen: 'pitch',
          key: `pitch${this.cur}`,
          presenter: this.pitch.presenter,
          deck: this.deckRef(),
          slide: this.pitch.product.slides[this.slide],
          index: this.slide,
          count: this.pitch.product.slides.length,
          endsAt: this.endsAt,
          total: this.pitchMs,
        };
      case 'invest': {
        const slides = this.pitch.product.slides;
        return {
          ...base,
          screen: 'invest',
          key: `invest${this.cur}`,
          presenter: this.pitch.presenter,
          deck: this.deckRef(),
          endsAt: this.endsAt,
          investors: this.investors(),
          done: this.investors().filter((p) => this.pitch.stakes.has(p)),
          shown: this.pitch.seen + 1,
          count: slides.length,
          missed: slides.slice(this.pitch.seen + 1).map((s) => s.title),
        };
      }
      case 'raised':
        return {
          ...base,
          screen: 'raised',
          key: `raised${this.cur}`,
          presenter: this.pitch.presenter,
          deck: this.deckRef(),
          raised: this.total(this.pitch),
          investors: [...this.pitch.stakes.values()].filter((a) => a > 0).length,
        };
      case 'reveal': {
        const p = this.pitch.product;
        return {
          ...base,
          screen: 'reveal',
          key: `reveal${this.cur}`,
          n: this.cur + 1,
          of: this.pitches.length,
          presenter: this.pitch.presenter,
          deck: { id: p.id, name: p.name, tagline: p.tagline },
          reveal: this.revealOf(p),
          tier: p.tier,
          stakes: this.stakes(this.pitch),
          raised: this.total(this.pitch),
          bonus: this.bonus(this.pitch),
        };
      }
      default:
        return {
          ...base,
          screen: 'final',
          key: 'final',
          rows: this.rows().sort((a, b) => b.total - a.total),
        };
    }
  }

  playerView(pid: string): TsPlayerView {
    const st = this.players.get(pid);
    if (!st) return { screen: 'wait', key: 'wait' };
    const mine = this.pitches.find((p) => p.presenter === pid)!;
    const order = this.order.indexOf(pid) + 1;
    switch (this.phase) {
      case 'intro':
        return { screen: 'intro', key: 'intro', order, players: this.order.length };
      case 'prep':
        return {
          screen: 'prep',
          key: 'prep',
          endsAt: this.endsAt,
          deck: deckOf(mine.product),
          ready: st.ready,
          order,
        };
      case 'pitch':
        if (pid === this.pitch.presenter)
          return {
            screen: 'present',
            key: `present${this.cur}`,
            deck: deckOf(mine.product),
            index: this.slide,
            seen: this.pitch.seen,
            endsAt: this.endsAt,
            total: this.pitchMs,
          };
        return {
          screen: 'watch',
          key: `watch${this.cur}`,
          presenter: this.pitch.presenter,
          deck: this.pitch.product.id,
          name: this.pitch.product.name,
          slide: this.pitch.product.slides[this.slide],
          index: this.slide,
          count: this.pitch.product.slides.length,
          endsAt: this.endsAt,
        };
      case 'invest':
        if (pid === this.pitch.presenter)
          return {
            screen: 'pitched',
            key: `pitched${this.cur}`,
            name: this.pitch.product.name,
            endsAt: this.endsAt,
          };
        return {
          screen: 'invest',
          key: `invest${this.cur}`,
          presenter: this.pitch.presenter,
          name: this.pitch.product.name,
          endsAt: this.endsAt,
          cash: st.cash,
          max: maxStake(st.cash),
          amount: this.pitch.stakes.get(pid) ?? null,
        };
      case 'raised':
        return {
          screen: 'raised',
          key: `raised${this.cur}`,
          name: this.pitch.product.name,
          raised: this.total(this.pitch),
          mine: this.pitch.stakes.get(pid) ?? null,
          isPresenter: pid === this.pitch.presenter,
          cash: st.cash,
        };
      case 'reveal': {
        const amount = this.pitch.stakes.get(pid) || 0;
        const m = this.pitch.product.tier.multiplier;
        return {
          screen: 'reveal',
          key: `reveal${this.cur}`,
          name: this.pitch.product.name,
          tier: this.pitch.product.tier,
          mine: amount > 0 ? { pid, amount, back: Math.round(amount * m) } : null,
          bonus: pid === this.pitch.presenter ? this.bonus(this.pitch) : null,
          deck: this.pitch.product.id,
          presenter: this.pitch.presenter,
          reveal: this.revealOf(this.pitch.product),
          stakes: this.stakes(this.pitch),
        };
      }
      default: {
        const rows = this.rows().sort((a, b) => b.total - a.total);
        const row = rows.find((r) => r.pid === pid)!;
        return {
          screen: 'final',
          key: 'final',
          row,
          rank: rows.filter((r) => r.total > row.total).length + 1,
        };
      }
    }
  }

  onLeave() {}
}

const tretstart: GameDef<TsSettings, TsTypes> = {
  id: 'tretstart',
  order: 37,
  demo: { pitchTime: 30, investTime: 10, prepTime: 10, realNames: true },
  moderator: {
    talk: 0.5,
    about:
      'Tretstart: Jeder pitcht reihum ein ausgedachtes Produkt mit festen Folien, die anderen investieren geheim Spielgeld. Erst am Ende kommt heraus, was aus dem echten Vorbild wurde – und wie viel die Investitionen wert sind. Während eines Pitches nicht reden.',
  },
  // no contentDirs: products are JSON (hasContent counts .txt); without products start() fails with errors.notEnough
  countContent: (lang) => loadProducts(lang).filter((p) => !p.errors.length).length,
  icon: '🚀',
  minPlayers: 2,
  maxPlayers: 10,
  minutes: 20,
  difficulty: 2,
  screen: 'own',
  achievements: [
    { id: 'jackpot', icon: '🎰' },
    { id: 'holdout', icon: '🧊' },
    { id: 'salesman', icon: '🎤' },
    { id: 'lemon', icon: '🍋' },
  ],
  stats: ['pitched', 'invested', 'jackpots'],
  bot: tsBot,

  async settingsSchema() {
    return [
      { key: 'pitchTime', type: 'number', min: 60, max: 300, step: 15, default: 120, unit: 's' },
      { key: 'investTime', type: 'number', min: 15, max: 90, step: 5, default: 30, unit: 's' },
      { key: 'prepTime', type: 'number', min: 30, max: 300, step: 15, default: 45, unit: 's' },
      { key: 'realNames', type: 'bool', default: true },
    ];
  },

  create(ctx, settings) {
    return new Tretstart(ctx, settings);
  },
};
export default tretstart;
