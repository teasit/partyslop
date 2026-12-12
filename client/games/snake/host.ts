import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar } from '/js/common/ui.js';
import { SnakeStage, type Look } from './scene.js';
import {
  F_ALIVE,
  type SnakeHostEvent,
  type SnakeHostView,
  type SnakeTypes,
  type SnakeRow,
  type SnakeTick,
} from '/shared/games/snake.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { TickQueue } from '/js/common/ticks.js';

type Api = HostApi<SnakeTypes>;
type View = SnakeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/snake/snake.css');

/** kill feed lines on the TV */
const FEED_MAX = 5;

/**
 * TV of Schlangengrube: the round pit on the left (as big as the screen is high), the live
 * ranking by length and the kill feed on the right; between the rounds the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnakeHostEvent>(
    root,
    api,
    { intro, play, break: breakScreen },
    { cls: 'snake', keepOut: '.sn-stage, .sn-side' },
  );
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t } = api;
  return hostIntro(root, api, {
    game: 'snake',
    endsAt: d.endsAt,
    music: 'tension',
    rules: [1, 2, 3, 4].map((n) => t(`snake.intro.rule${n}`)),
    info: t('snake.intro.mode', { rounds: d.rounds }),
  });
}

// ------------------------------------------------------------------ the round

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('tension');
  audio.setIntensity(0.35);
  const clockText = h('span');
  const clock = h('div.sn-clock', api.emojiImg('⏱', 16, 'inline'), ' ', clockText);
  const roundChip = h('div.sn-round');
  const count = h('div.sn-count.hidden');
  const board = h('div.sn-board');
  const feed = h('div.sn-feed');
  const stageBox = h('div.sn-stage');
  root.append(
    h(
      'div.sn-play',
      h('div.sn-stage-wrap', stageBox, count),
      h(
        'div.sn-side',
        h('div.sn-top', roundChip, clock),
        h('div.sn-board-title', t('snake.board.longest')),
        board,
        feed,
      ),
    ),
  );

  const lookOf = (pid: string): Look => {
    const p = api.player(pid);
    return {
      pid,
      name: p.name,
      color: p.color || '#3ee0d0',
      face: faceEl(p, 22, '', 'idle', { react: false }),
    };
  };
  const stage = new SnakeStage(stageBox, d.r, d.order.map(lookOf), d.food);
  // ticks are played at the pace the server sent them (smooth on a jittery connection)
  const ticks = new TickQueue<SnakeTick>(api.serverNow);
  stage.feed = () => ticks.due();

  let cur = d;
  let rows: SnakeRow[] = [];
  const kills: Record<string, number> = { ...d.kills };

  const draw = (x: V<'play'>) => {
    cur = x;
    for (const pid of x.order) stage.addSnake(lookOf(pid));
    for (const [pid, n] of Object.entries(x.kills)) kills[pid] = Math.max(kills[pid] || 0, n);
    clear(roundChip).append(t('snake.board.round', { n: x.round, total: x.rounds }));
  };
  draw(d);

  /** the ranking by length right now (a few times a second) */
  const drawBoard = () => {
    const list = cur.order
      .map((pid, i) => ({ pid, row: rows[i] }))
      .sort((p, q) => (q.row?.[3] ?? 0) - (p.row?.[3] ?? 0));
    clear(board).append(
      ...list.slice(0, 16).map(({ pid, row }, i) => {
        const p = api.player(pid);
        const alive = row ? (row[4] & F_ALIVE) !== 0 : true;
        return h(
          `div.sn-row${alive ? '' : '.dead'}${i === 0 && row?.[3] ? '.first' : ''}`,
          { style: { '--c': p.color } },
          h('span.sn-rank', `${i + 1}.`),
          faceEl(p, 22),
          h('span.sn-name', p.name),
          kills[pid] ? h('span.sn-kills', `${kills[pid]}✖`) : h('span'),
          h('span.sn-len', alive ? String(row?.[3] ?? 0) : '💀'),
        );
      }),
    );
  };

  let lastSec = -1;
  let boardAt = 0;
  const loop = setInterval(() => {
    const now = api.serverNow();
    const toGo = cur.goAt - now;
    if (toGo > 0) {
      count.classList.remove('hidden', 'go');
      const n = String(Math.ceil(toGo / 1000));
      if (count.textContent !== n) {
        count.textContent = n;
        audio.tick(true);
      }
    } else if (toGo > -700) {
      if (!count.classList.contains('go')) {
        count.textContent = t('snake.board.go');
        count.classList.remove('hidden');
        count.classList.add('go');
        audio.ding();
      }
    } else count.classList.add('hidden');
    const left = cur.endsAt - now;
    clockText.textContent = fmtClock(Math.min(left, cur.endsAt - cur.goAt));
    const s = Math.ceil(left / 1000);
    if (s !== lastSec && s <= 10 && s > 0 && toGo <= 0) {
      audio.tick(s <= 3);
      clock.classList.add('hot');
      audio.setIntensity(1);
    }
    lastSec = s;
    if (now - boardAt > 300) {
      boardAt = now;
      drawBoard();
    }
  }, 100);

  const say = (...parts: (string | Node)[]) => {
    feed.prepend(h('div.sn-feed-line', ...parts));
    while (feed.children.length > FEED_MAX) feed.lastElementChild?.remove();
  };

  let eatAt = 0;
  return {
    update: draw,
    onEvent(e: SnakeHostEvent, now?: number) {
      if (e.e === 'tick') {
        rows = e.p;
        ticks.push(e, now);
        // a soft blip when somebody eats a big piece (not every pellet)
        if (e.fr.length >= 3 && performance.now() - eatAt > 250) {
          eatAt = performance.now();
          audio.blip();
        }
        return;
      }
      if (e.e === 'out') {
        const p = api.player(e.pid);
        stage.burst(e.x, e.y, p.color || '#ffffff', Math.min(90, 20 + e.mass / 4));
        if (e.by) {
          kills[e.by] = (kills[e.by] || 0) + 1;
          const k = api.player(e.by);
          say(
            faceEl(k, 18),
            h('b', { style: { color: k.color } }, k.name),
            ' ✖ ',
            faceEl(p, 18),
            h('b', { style: { color: p.color } }, p.name),
            e.mass >= 50 ? h('span.sn-feed-mass', ` (${e.mass})`) : '',
          );
          audio.knock();
        } else {
          say(
            faceEl(p, 18),
            h('b', { style: { color: p.color } }, p.name),
            ` ${t(e.how === 'wall' ? 'snake.board.wall' : 'snake.board.crashed')}`,
          );
          audio.sad();
        }
        if (e.mass >= 150) audio.noise({ t: 0, dur: 0.5, vol: 0.2, hp: 80, lp: 1400 });
      } else if (e.e === 'spawn') {
        audio.pop();
      }
    },
    destroy() {
      clearInterval(loop);
      stage.destroy();
    },
  };
}

// ------------------------------------------------------------------ between the rounds

function breakScreen(root: HTMLElement, d: V<'break'>, api: Api) {
  const { t, faceEl, audio } = api;
  audio.setIntensity(0.2);
  const bar = timerBar();
  bar.set(d.endsAt);
  const results = h(
    'div.panel.sn-results',
    d.results.map((r) =>
      h(
        `div.sn-res${r.place === 1 && r.mass > 0 ? '.first' : ''}`,
        { style: { '--c': api.player(r.pid).color } },
        h('span.sn-res-place', `${r.place}.`),
        faceEl(api.player(r.pid), 28),
        h('span.sn-res-name', api.player(r.pid).name),
        h('span.sn-res-len', t('snake.break.length', { n: r.mass })),
        h('span.sn-res-kills', r.kills ? t('snake.break.kills', { n: r.kills }) : ''),
        h('span.sn-res-pts', `+${r.pts}`),
      ),
    ),
  );
  const totals = Object.entries(d.totals).sort((a, b) => b[1] - a[1]);
  const board = h(
    'div.panel.sn-totals',
    h('div.sn-results-title', t('snake.break.total')),
    totals
      .slice(0, 16)
      .map(([pid, n], i) =>
        h(
          'div.sn-tot',
          h('span.sn-tot-rank', `${i + 1}.`),
          faceEl(api.player(pid), 22),
          h('span.sn-tot-name', api.player(pid).name),
          h('span.sn-tot-pts', String(n)),
        ),
      ),
  );
  root.append(
    h(
      'div.sn-break',
      h('h2.sn-break-title', t('snake.break.title', { n: d.round })),
      h('div.sn-break-body', results, board),
      h('div.sn-next', t(d.next === 'end' ? 'snake.break.end' : 'snake.break.next')),
      bar.el,
    ),
  );
  audio.chips(3);
  return {
    destroy() {
      bar.stop();
    },
  };
}
