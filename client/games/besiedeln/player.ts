import { h, clear, append } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro, playerMessage, timerBar } from '/js/common/ui.js';
import { Island } from './island.js';
import { diceBox } from './dice.js';
import { rules, weatherEl } from './host.js';
import { COST, RES, RES_EMOJI, TRADE_RATE, type BuildKind, type Res } from '/shared/games/besiedeln.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { BesiedelnPlayerView, BesiedelnTypes } from '/shared/games/besiedeln.js';

type Api = PlayerApi<BesiedelnTypes>;
type Ev = GamePart<BesiedelnTypes, 'playerEvent'>;
type View = BesiedelnPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/besiedeln/besiedeln.css');

/** Phone of Besiedeln: your stock, the island to tap on, the merchant and "Fertig". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(root, api, { intro, play, watch }, { fallback: (r) => playerMessage(r, api.t('common.wait')) });
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  playerIntro(root, api, { game: 'besiedeln', rules: rules(api).slice(0, 5), title: api.t('besiedeln.player.you') });
  root.querySelector('.p-center')?.prepend(h('div.bs-mycolor', { style: { '--seat': d.color } }, h('span.bs-swatch.big')));
  return {};
}

function watch(root: HTMLElement, _d: V<'watch'>, api: Api) {
  return playerMessage(root, api.t('besiedeln.player.watch'), { icon: '🏝️', blink: false });
}

const costEl = (api: Api, kind: BuildKind) =>
  h('span.bs-cost', RES.filter((r) => COST[kind][r]).map((r) => h('span.bs-res', h('b', COST[kind][r]!), api.emojiImg(RES_EMOJI[r], 18))));

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate } = api;
  let cur = d;
  let selected: number | null = null;
  let give: Res | null = null;
  let get: Res | null = null;

  const bar = timerBar();
  const head = h('div.bsp-head');
  const dice = diceBox(t('besiedeln.seven'));
  const stock = h('div.bsp-stock');
  const sea = h('div.bsp-sea');
  const action = h('div.bsp-action');
  const trade = h('div.panel.bsp-trade');
  const foot = h('div.bsp-foot');
  root.append(h('div.g-col.bsp', head, bar.el, h('div.bsp-row', stock, dice.el), sea, action, foot, trade));

  const kindOf = (tile: number): BuildKind | null => {
    for (const k of ['stadt', 'huette', 'steg'] as BuildKind[]) if (cur.can[k].includes(tile)) return k;
    return null;
  };
  const build = (tile: number) => {
    vibrate(20);
    selected = null;
    api.send({ a: 'build', tile });
  };
  const island = new Island(sea, d.board, {
    width: 300, height: 300, margin: 6, zoom: true,
    onTap: (tile) => {
      if (!kindOf(tile)) {
        vibrate(6);
        selected = null;
      } else if (selected === tile) return build(tile);
      else {
        vibrate(10);
        selected = tile;
      }
      draw(cur);
    },
  });

  function draw(x: V<'play'>) {
    cur = x;
    const b = x.board;
    const me = b.seats[x.seat];
    island.setBoard(b);
    if (selected !== null && !kindOf(selected)) selected = null;
    const all = [...x.can.huette, ...x.can.steg, ...x.can.stadt];
    island.setHighlight(all, selected);

    append(clear(head), [
      h('span.bs-swatch', { style: { '--seat': me.color } }),
      h('span.bsp-round', t('besiedeln.round', { n: b.round, total: b.rounds })),
      h(`span.bs-phase.${b.phase}`, t(`besiedeln.phase.${b.phase}`)),
      h('span.bsp-pts', t('besiedeln.points', { n: me.points })),
    ]);
    bar.set(b.phase === 'end' ? null : b.endsAt);
    dice.set(b.phase === 'end' ? null : b.dice);
    append(clear(stock), [RES.map((r) => h(`div.bsp-res${me.res[r] ? '' : '.zero'}`, api.emojiImg(RES_EMOJI[r], 26), h('b', me.res[r])))]);

    // 📳 time to build
    api.attention(b.phase === 'build' && !me.done ? { key: `${x.key}:${b.round}`, endsAt: b.endsAt, turn: true } : null);

    clear(action);
    action.className = 'bsp-action';
    clear(trade);
    clear(foot);
    if (b.phase === 'end') {
      action.append(h('div.qp-big', t('besiedeln.points', { n: me.points })), h('div.muted', t('besiedeln.player.end')));
      trade.hidden = true;
      return;
    }
    if (b.phase === 'harvest') {
      action.append(weatherEl(api, b) ?? '', h('div.muted.blink', t('besiedeln.player.harvest')));
      trade.hidden = true;
      return;
    }
    if (me.done) {
      action.append(h('div.muted.blink', t('besiedeln.player.waiting')));
      trade.hidden = true;
      return;
    }
    const kind = selected !== null ? kindOf(selected) : null;
    if (selected !== null && kind) {
      const tile = selected;
      action.append(h('button.btn.bsp-build', { onclick: () => build(tile) }, t('besiedeln.player.buildBtn', { kind: t(`besiedeln.kind.${kind}`) }), ' ', costEl(api, kind)));
    } else action.append(h('div.bsp-hint', all.length ? t('besiedeln.player.build') : t('besiedeln.player.nothing')));

    // the merchant: TRADE_RATE of one kind for one of another
    trade.hidden = false;
    if (give && me.res[give] < TRADE_RATE) give = null;
    const pickRow = (sel: Res | null, ok: (r: Res) => boolean, set: (r: Res) => void) => h('div.bsp-pick', RES.map((r) =>
      h(`button.bsp-rbtn${sel === r ? '.on' : ''}`, { disabled: !ok(r), onclick: () => { vibrate(6); set(r); draw(cur); } }, api.emojiImg(RES_EMOJI[r], 22))));
    trade.append(
      h('div.bsp-trade-title', t('besiedeln.player.trade', { rate: TRADE_RATE })),
      h('div.bsp-trade-row', h('span.bsp-x', `${TRADE_RATE}×`), pickRow(give, (r) => me.res[r] >= TRADE_RATE, (r) => { give = r; if (get === r) get = null; })),
      h('div.bsp-trade-row', h('span.bsp-x', '1×'), pickRow(get, (r) => r !== give, (r) => { get = r; })),
      h('button.btn.small.bsp-dotrade', {
        disabled: !give || !get || give === get,
        onclick: () => {
          if (!give || !get) return;
          vibrate(15);
          api.send({ a: 'trade', give, get });
        },
      }, t('besiedeln.player.doTrade')));
    foot.append(h('button.btn.bsp-done', { onclick: () => { vibrate(15); api.send({ a: 'done' }); } }, t('besiedeln.player.done')));
  }
  draw(d);
  return {
    update: draw,
    onEvent(e: Ev) {
      if (e.e === 'error') {
        vibrate([40, 30, 40]);
        const key = `besiedeln.player.errors.${e.error}`;
        clear(action);
        action.className = 'bsp-action err';
        action.textContent = t(key) === key ? e.error : t(key);
      } else if (e.e === 'built') {
        island.built(e.tile, e.seat, e.kind === 'stadt' ? 2 : 1);
      } else if (e.e === 'harvest') {
        dice.roll(e.dice);
        island.harvest(e.dice, e.gains);
        if (e.gains.some((g) => cur.board.map[g.tile]?.o === cur.seat)) vibrate(25);
      }
    },
    destroy: () => {
      bar.stop();
      dice.stop();
      island.destroy();
    },
  };
}
