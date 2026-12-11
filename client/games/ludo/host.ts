import { h, clear, append } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar, type TimerBar } from '/js/common/ui.js';
import { boardEl, dieEl, moveClock } from './board.js';
import { PIECES, inGoal } from '/shared/games/ludo.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi, BaseApi } from '/js/common/api.js';
import type { LudoBoard, LudoHostView, LudoTypes } from '/shared/games/ludo.js';

type Api = HostApi<LudoTypes>;
type Ev = GamePart<LudoTypes, 'hostEvent'>;
type View = LudoHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/ludo/ludo.css');

/** TV of Rauswurf!: one board, or two boards side by side. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(root, api, { intro, play }, { cls: 'ludo' });
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t, faceEl } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`ludo.intro.rule${n}`));
  if (d.mustCapture) rules.push(t('ludo.intro.mustCapture'));
  const r = hostIntro(root, api, { game: 'ludo', endsAt: d.endsAt, rules, info: null });
  const table = (seats: (string | null)[], i: number) => h('div.panel.ld-table.slide-up',
    d.tables.length > 1 ? h('div.ld-table-name', t('ludo.intro.table', { n: i + 1 })) : null,
    seats.map((pid, s) => pid ? h(`div.ld-seat.c${s}`, h('div.ld-dot'), faceEl(api.player(pid), 32), h('span', api.player(pid).name)) : null));
  root.querySelector('.g-intro .rules')?.after(h('div.ld-tables', d.tables.map(table)));
  return r;
}

/** "würfelt", "zieht" … for the player to move. */
export function phaseText(api: BaseApi, b: LudoBoard): string {
  if (b.phase === 'roll') return `${api.t('ludo.phase.roll')}${b.tries > 1 ? ` ${api.t('ludo.phase.tries', { n: b.tries })}` : ''}`;
  if (b.phase === 'move') return api.t('ludo.phase.move');
  return b.die !== null && !b.over ? api.t('ludo.pass') : api.t('ludo.phase.wait');
}

/** Pieces of a seat in the goal. */
export const homeCount = (b: LudoBoard, s: number) => (b.pieces[s] || []).filter(inGoal).length;

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('thinking');
  const n = d.boards.length;
  const head = h('div.ld-head');
  const grid = h(`div.ld-grid.n${n}`);
  root.append(head, grid);

  const clock = moveClock();
  const panels = d.boards.map((b) => {
    const bar = timerBar({ onSecond: (s) => { if (s <= 3 && s > 0) audio.tick(s <= 2); } });
    const die = dieEl();
    const center = h('div.ld-center');
    const status = h('div.ld-status');
    const list = h('div.ld-list');
    const el = h('div.panel.ld-panel', center, h('div.ld-info',
      n > 1 ? h('div.ld-table-name', t('ludo.intro.table', { n: b.id + 1 })) : null,
      h('div.ld-diebox', die.el), status, bar.el, list));
    grid.append(el);
    return { el, center, status, list, bar, die };
  });

  function draw(x: V<'play'>) {
    const running = x.boards.filter((b) => !b.over).length;
    clear(head).append(h('div.ld-running', x.done ? t('ludo.allDone') : n > 1 ? t('ludo.running', { n: running, total: n }) : ''));
    x.boards.forEach((b, i) => {
      const P = panels[i];
      if (!P) return;
      P.el.classList.toggle('over', b.over);
      clear(P.center).append(boardEl(b, { clock }));
      P.die.set(b.die, b.rolls, b.turn);
      P.die.el.classList.toggle('idle', b.over);
      clear(P.status);
      if (b.over) P.status.append(h('div.ld-result.pop-in', t('ludo.tableOver')));
      else P.status.append(h(`div.ld-turn.c${b.turn}`, h('div.ld-dot'), api.player(b.seats[b.turn]!).name, ' ', phaseText(api, b)));
      append(clear(P.list), b.seats.map((pid, s) => {
        if (!pid) return null;
        const place = b.places.indexOf(pid);
        const turn = !b.over && b.turn === s;
        return h(`div.ld-row.c${s}${turn ? '.turn' : ''}${place >= 0 ? '.done' : ''}`,
          h('div.ld-dot'), faceEl(api.player(pid), n > 1 ? 28 : 36), h('span.ld-name', api.player(pid).name),
          place === 0 ? api.emojiImg('👑', 22) : null,
          h('span.ld-home', place >= 0 ? t('ludo.place', { n: place + 1 }) : t('ludo.home', { n: homeCount(b, s), max: PIECES })));
      }));
      P.bar.set(b.over || !b.endsAt ? null : b.endsAt);
    });
  }
  draw(d);
  return {
    update: draw,
    onEvent(e: Ev) {
      if (e.e === 'roll') audio.chips(2);
      else if (e.e === 'move') e.goal ? audio.coin() : e.out ? audio.join() : audio.knock();
      else if (e.e === 'capture') { audio.whoosh(); audio.pop(); }
      else if (e.e === 'pass') audio.blip();
      else if (e.e === 'home') audio.ding();
      else if (e.e === 'over') audio.fanfare();
    },
    destroy: () => panels.forEach((P: { bar: TimerBar; die: { stop(): void } }) => { P.bar.stop(); P.die.stop(); }),
  };
}
