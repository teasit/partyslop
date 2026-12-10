import { h, clear, append } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar } from '/js/common/ui.js';
import { Island } from './island.js';
import { diceBox } from './dice.js';
import { BONUS_POINTS, RES, RES_EMOJI, SEAT_COLORS, TRADE_RATE, WEATHER_EMOJI } from '/shared/games/besiedeln.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi, BaseApi } from '/js/common/api.js';
import type { BesiedelnHostView, BesiedelnTypes, BoardState, Seat } from '/shared/games/besiedeln.js';

type Api = HostApi<BesiedelnTypes>;
type Ev = GamePart<BesiedelnTypes, 'hostEvent'>;
type View = BesiedelnHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/besiedeln/besiedeln.css');

/** TV of Besiedeln: the animated island, the round and everybody's stock. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(root, api, { intro, play }, { cls: 'besiedeln' });
}

export function rules(api: BaseApi): string[] {
  return [1, 2, 3, 4, 5, 6].map((n) => api.t(`besiedeln.intro.rule${n}`, { rate: TRADE_RATE, bonus: BONUS_POINTS }));
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const r = hostIntro(root, api, { game: 'besiedeln', icon: '🏝️', endsAt: d.endsAt, rules: rules(api), info: null });
  root.querySelector('.g-intro .rules')?.after(h('div.bs-seats-intro',
    d.board.seats.map((s, i) => h('div.chip.bs-seat-chip.slide-up', { style: { '--seat': s.color, animationDelay: `${i * 0.15}s` } },
      h('span.bs-swatch'), api.faceEl(api.player(s.pid), 28), h('span', api.player(s.pid).name)))));
  return r;
}

/** One line of weather: icon and what it does. */
export function weatherEl(api: BaseApi, b: BoardState) {
  if (!b.weather) return null;
  return h('div.bs-weather', api.emojiImg(WEATHER_EMOJI[b.weather], 28), h('span', api.t(`besiedeln.weather.${b.weather}`)));
}

/** The resources of a seat as small icon + number pairs. */
export function stockEl(api: BaseApi, s: Seat) {
  return h('div.bs-stock', RES.map((r) => h(`span.bs-res${s.res[r] ? '' : '.zero'}`, api.emojiImg(RES_EMOJI[r], 20), h('b', s.res[r]))));
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('thinking');
  const bar = timerBar({ onSecond: (s) => { if (s <= 5 && s > 0) audio.tick(s <= 3); } });
  const head = h('div.bs-head');
  const dice = diceBox(t('besiedeln.seven'));
  const sea = h('div.bs-sea');
  const side = h('div.panel.bs-side');
  root.append(h('div.bs-play', h('div.bs-main', head, bar.el, h('div.bs-seawrap', sea, dice.el)), side));
  const island = new Island(sea, d.board, { width: 384, height: 288, margin: 16 });
  let phase = '';

  function draw(x: V<'play'>) {
    const b = x.board;
    island.setBoard(b);
    if (b.phase !== phase) {
      if (b.phase === 'build') audio.ding();
      if (b.phase === 'end') audio.fanfare();
      phase = b.phase;
    }
    append(clear(head), [
      h('div.chip.bs-round', t('besiedeln.round', { n: b.round, total: b.rounds })),
      h(`div.bs-phase.${b.phase}`, t(`besiedeln.phase.${b.phase}`)),
      weatherEl(api, b),
    ]);
    dice.set(b.phase === 'end' ? null : b.dice);
    bar.set(b.phase === 'end' ? null : b.endsAt);
    bar.el.style.visibility = b.phase === 'end' ? 'hidden' : '';
    const order = b.phase === 'end' ? [...b.seats.keys()].sort((i, j) => b.seats[j].points - b.seats[i].points) : [...b.seats.keys()];
    clear(side).append(...order.map((i) => {
      const s = b.seats[i];
      const p = api.player(s.pid);
      return h(`div.bs-seat${s.done && b.phase === 'build' ? '.done' : ''}`, { style: { '--seat': s.color || SEAT_COLORS[i] } },
        h('span.bs-swatch'),
        faceEl(p, 40),
        h('div.bs-seat-mid',
          h('div.bs-name', p.name, s.done && b.phase === 'build' ? h('span.bs-check', ' ✔') : null),
          stockEl(api, s)),
        h('div.bs-score',
          h('div.bs-points', t('besiedeln.points', { n: s.points })),
          h('div.muted', t('besiedeln.tiles', { n: s.tiles })),
          x.bonus.includes(i) ? h('div.bs-bonus.pop-in', t('besiedeln.bonus', { n: BONUS_POINTS })) : null));
    }));
  }
  draw(d);
  return {
    update: draw,
    onEvent(e: Ev) {
      if (e.e === 'built') {
        island.built(e.tile, e.seat, e.kind === 'stadt' ? 2 : 1);
        if (e.kind === 'stadt') audio.coin();
        else audio.knock();
      } else if (e.e === 'harvest') {
        dice.roll(e.dice);
        island.harvest(e.dice, e.gains);
        if (e.gains.length) audio.pop();
      } else if (e.e === 'trade') audio.click();
    },
    destroy: () => {
      bar.stop();
      dice.stop();
      island.destroy();
    },
  };
}
