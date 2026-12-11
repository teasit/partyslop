import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro, playerMessage, timerBar } from '/js/common/ui.js';
import { boardEl, dieEl, moveClock } from './board.js';
import { homeCount, phaseText } from './host.js';
import { PIECES } from '/shared/games/ludo.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { LudoMsg, LudoPlayerView, LudoTypes } from '/shared/games/ludo.js';

type Api = PlayerApi<LudoTypes>;
type Ev = GamePart<LudoTypes, 'playerEvent'>;
type View = LudoPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/ludo/ludo.css');

/** Phone of Rauswurf!: your board, a big roll button, tap a piece to move it. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(root, api, { intro, play }, { fallback: (r) => playerMessage(r, api.t('common.wait')) });
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t, faceEl } = api;
  const rules = [1, 2, 3].map((n) => t(`ludo.intro.rule${n}`));
  playerIntro(root, api, { game: 'ludo', rules, title: t('ludo.player.you', { color: t(`ludo.color.${d.seat}`) }) });
  root.querySelector('.p-center')?.prepend(h('div.ldp-intro',
    h(`div.ld-piece.big.c${d.seat}`, h('div.ld-pawn')),
    d.boards > 1 ? h('div.muted', t('ludo.player.table', { n: d.board + 1, total: d.boards })) : null,
    h('div.ldp-mates', d.mates.map((pid) => faceEl(api.player(pid), 32)))));
  return {};
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate } = api;
  const clock = moveClock();
  const bar = timerBar();
  const die = dieEl();
  const top = h('div.ldp-top');
  const boardBox = h('div.ldp-board');
  const rollBtn = h('button.btn.big.ldp-roll', { onclick: () => send({ a: 'roll' }) }, t('ludo.player.roll'));
  const status = h('div.ldp-status');
  root.append(h('div.g-col.ldp', top, bar.el, boardBox, h('div.ldp-act', die.el, rollBtn), status));

  const send = (msg: LudoMsg) => {
    vibrate(15);
    api.send(msg);
  };

  function draw(x: V<'play'>) {
    const b = x.board;
    const a = x.act;
    const me = x.me;
    const myTurn = !b.over && b.turn === me;
    clear(top).append(
      h(`div.ld-turn.c${me}`, h('div.ld-dot'), t('ludo.player.you', { color: t(`ludo.color.${me}`) })),
      h('span.ldp-home', t('ludo.home', { n: homeCount(b, me), max: PIECES })));
    const moves = a?.kind === 'move' ? a.moves : [];
    clear(boardBox).append(boardEl(b, { moves, me, clock, onTap: moves.length ? (piece) => send({ a: 'move', piece }) : null }));
    die.set(b.die, b.rolls, b.turn);
    rollBtn.hidden = a?.kind !== 'roll';
    bar.set(b.over || !b.endsAt || !myTurn ? null : b.endsAt);
    api.attention(a && !b.over ? { key: `${x.key}:${b.rolls}:${a.kind}`, endsAt: b.endsAt, turn: a.kind === 'roll' } : null);

    clear(status);
    status.className = 'ldp-status';
    const place = b.places.indexOf(b.seats[me]!);
    if (place >= 0) status.append(h('div.qp-big', t('ludo.player.done', { place: place + 1 })));
    if (b.over) {
      if (place < 0) status.append(h('div', t('ludo.player.over')));
      status.append(h('div.muted.blink', t('ludo.player.waitOthers')));
    } else if (place >= 0) {
      // already home, the others play on
    } else if (a?.kind === 'roll') {
      status.classList.add('mine');
      if (a.tries > 1) status.textContent = t('ludo.player.tries', { n: a.tries });
    } else if (a?.kind === 'move') {
      status.classList.add('mine');
      status.textContent = a.moves.length === 1 ? t('ludo.player.auto') : t('ludo.player.choose', { n: a.die });
    } else if (myTurn) {
      status.textContent = b.die !== null ? t('ludo.player.pass') : '';
    } else {
      status.textContent = `${t('ludo.player.wait', { name: api.player(b.seats[b.turn]!).name })} (${phaseText(api, b)})`;
    }
  }
  draw(d);
  return {
    update: draw,
    onEvent(e: Ev) {
      const meId = api.me()?.id;
      if (e.e === 'error') {
        vibrate([40, 30, 40]);
        const key = `ludo.player.errors.${e.error}`;
        status.className = 'ldp-status err';
        status.textContent = t(key) === key ? e.error : t(key);
      } else if (e.e === 'capture' && e.victim === meId) vibrate([200, 80, 200]);
      else if (e.e === 'capture' && e.pid === meId) vibrate([40, 30, 40, 30, 120]);
      else if (e.e === 'roll' && e.pid === meId && e.value === 6) vibrate([30, 30, 30]);
      else if (e.e === 'home' && e.pid === meId) vibrate([60, 40, 60, 40, 200]);
    },
    destroy: () => { bar.stop(); die.stop(); },
  };
}
