import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro } from '/js/common/ui.js';
import { Controller, joystick, padButton, padSession } from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { landscapeOnly } from '/js/common/landscape.js';
import {
  BOOST_MIN,
  type SnakePlayerEvent,
  type SnakePlayerView,
  type SnakeTypes,
} from '/shared/games/snake.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<SnakeTypes>;
type View = SnakePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/snake/snake.css');

/**
 * Phone of Schlangengrube: a game pad held sideways – the stick steers (the snake turns towards
 * where it points), the button on the right boosts while held. Above: length, place and the clock;
 * after a crash the seconds until the snake is back. The pit itself is on the TV.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SnakePlayerEvent>(
    root,
    api,
    { intro, play, break: breakScreen },
    { cls: 'snake-p' },
  );
}

function intro(root: HTMLElement, _d: V<'intro'>, api: Api) {
  const { t } = api;
  playerIntro(root, api, {
    game: 'snake',
    rules: [1, 2, 3].map((n) => t(`snake.intro.rule${n}`)),
    landscape: true,
  });
  return {};
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate, faceEl } = api;
  const stick = joystick({ label: t('snake.player.stick') });
  stick.setAttribute('radius', '70');
  const boostBtn = padButton(
    { label: t('snake.player.boost'), class: 'sn-boost' },
    api.emojiImg('⚡', 52),
  );
  const len = h('span.chip.sn-plen');
  const rank = h('span.chip.sn-prank');
  const clockText = h('span');
  const clock = h('span.chip.sn-pclock', api.emojiImg('⏱', 14, 'inline'), ' ', clockText);
  const status = h('div.sn-status.hidden');
  const count = h('div.sn-pcount.hidden');
  const toast = h('div.sn-toast');
  const ping = pingMeter(api);
  const pad = h('div.sn-pad', { style: { '--c': d.color } });
  pad.append(
    h(
      'div.sn-hud',
      h('div.sn-hud-l', len, rank),
      h('div.sn-hud-c', clock, ping.el),
      h('div.sn-hud-r', faceEl(api.player(d.me), 30)),
    ),
    status,
    h('div.sn-left', stick),
    h('div.sn-right', boostBtn),
    count,
    toast,
    ...(matchMedia('(pointer: fine)').matches ? [h('div.sn-keys', t('snake.player.keys'))] : []),
  );
  root.append(pad);
  const release = padSession(pad);
  const gateOff = landscapeOnly(pad);

  boostBtn.addEventListener('press', () => vibrate(10));
  const ctl = new Controller({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: boostBtn, bit: 0, key: ' ' }],
  });
  ctl.start();

  let cur = d;
  let mass = 0;
  let backAt = 0;
  const draw = (x: V<'play'>) => {
    cur = x;
    pad.style.setProperty('--c', x.color);
  };
  draw(d);

  const loop = setInterval(() => {
    const now = api.serverNow();
    const toGo = cur.goAt - now;
    count.classList.toggle('hidden', toGo <= 0);
    if (toGo > 0) count.textContent = String(Math.ceil(toGo / 1000));
    const left = Math.max(0, cur.endsAt - now);
    clockText.textContent = `${Math.floor(left / 60000)}:${String(Math.ceil(left / 1000) % 60).padStart(2, '0')}`;
    clock.classList.toggle('hot', left <= 10_000);
    const back = Math.ceil((backAt - Date.now()) / 1000);
    if (backAt && back > 0) {
      status.textContent = t('snake.player.back', { n: back });
      status.classList.remove('hidden');
    } else if (backAt) {
      backAt = 0;
      status.classList.add('hidden');
    }
  }, 200);

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (text: string, cls = '') => {
    clear(toast).append(...api.iconText(text));
    toast.className = `sn-toast show ${cls}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
  };

  return {
    update: draw,
    onEvent(e: SnakePlayerEvent) {
      if (e.e === 'tick') {
        mass = e.mass;
        len.textContent = t('snake.player.length', { n: mass });
        rank.textContent = e.me ? t('snake.player.rank', { n: e.rank }) : '';
        rank.classList.toggle('hidden', !e.me);
        boostBtn.classList.toggle('low', mass < BOOST_MIN);
        pad.classList.toggle('dead', !e.me);
      } else if (e.e === 'out') {
        vibrate([200, 80, 200]);
        // the server's clock → this phone's clock
        backAt = Date.now() + Math.max(0, e.backAt - api.serverNow());
        say(
          e.by
            ? t('snake.player.outBy', { name: api.player(e.by).name })
            : t(e.how === 'wall' ? 'snake.player.outWall' : 'snake.player.out'),
          'bad',
        );
      } else if (e.e === 'kill') {
        vibrate([40, 40, 40]);
        say(t('snake.player.kill', { name: api.player(e.pid).name }), 'good');
      } else if (e.e === 'spawn') {
        backAt = 0;
        status.classList.add('hidden');
        vibrate(30);
      }
    },
    destroy() {
      ctl.stop();
      ping.stop();
      release();
      gateOff();
      clearInterval(loop);
      if (toastTimer) clearTimeout(toastTimer);
    },
  };
}

function breakScreen(root: HTMLElement, d: V<'break'>, api: Api) {
  const { t } = api;
  const lines: Node[] = [];
  if (d.place)
    lines.push(
      h(
        'div.qp-big',
        d.place === 1 ? api.emojiImg('🏆', 16, 'inline') : t('snake.player.place', { n: d.place }),
      ),
      h('div.big.sn-ppts', t('snake.player.pts', { n: d.pts })),
    );
  lines.push(h('div.muted', t('snake.player.total', { n: d.total, rank: d.rank })));
  if (d.next === 'end') lines.push(h('div.muted', t('snake.player.end')));
  root.append(h('div.p-center.sn-pbreak', ...lines));
  return {};
}
