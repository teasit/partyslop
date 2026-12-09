import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro } from '/js/common/ui.js';
import { Controller, joystick, padButton, padSession } from '/js/common/controller/index.js';
import { decodeTiles, itemOf, CRATE, F_ALIVE, F_GHOST, PILLAR, type BlastPlayerEvent, type BlastPlayerView, type BlastTypes, type Kit, type PlayerRow } from '/shared/games/blast.js';
import { itemCanvas, THEMES } from './sprites.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<BlastTypes>;
type View = BlastPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/blast/blast.css');

/**
 * Phone of Bombenstimmung: a game pad (stick, bomb, detonator) – the arena is on the TV. The phone
 * shows the own kit, buzzes on explosions nearby, and turns into the ghost pad (with a little map)
 * once its player is out.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, BlastPlayerEvent>(root, api, { intro, play, watch, break: breakScreen }, { cls: 'blast-p' });
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t } = api;
  playerIntro(root, api, { icon: '💣', rules: [2, 3, ...(d.ghosts ? [4] : [])].map((n) => t(`blast.intro.rule${n}`)) });
  return {};
}

function icon(kind: Parameters<typeof itemCanvas>[0], k = 2): HTMLCanvasElement {
  const c = itemCanvas(kind, k);
  c.className = 'bl-icon';
  return c;
}

function kitChips(kit: Kit): Node[] {
  const out: Node[] = [
    h('span.chip.bl-kit', icon('bomb'), `×${kit.bombs}`),
    h('span.chip.bl-kit', icon('range'), `×${kit.range}`),
  ];
  if (kit.speed) out.push(h('span.chip.bl-kit', icon('speed'), `×${kit.speed}`));
  for (const k of ['boots', 'fuse', 'pierce', 'bubble'] as const) if (kit[k]) out.push(h('span.chip.bl-kit', icon(k)));
  return out;
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate, faceEl } = api;
  const stick = joystick({ label: t('blast.player.stick') });
  const bombBtn = padButton({ label: t('blast.player.bomb'), class: 'bl-bomb' }, api.emojiImg('💣', 52));
  const fuseBtn = padButton({ label: t('blast.player.fuse'), class: 'bl-fuse' }, icon('fuse', 3));
  const badge = h('span.chip.bl-badge');
  const kitBox = h('div.bl-kitbox');
  const curse = h('span.chip.bl-curse.hidden');
  const clock = h('span.chip.bl-pclock');
  const status = h('div.bl-status.hidden');
  const count = h('div.bl-pcount.hidden');
  const toast = h('div.bl-toast');
  const map = h('canvas.bl-map.hidden') as HTMLCanvasElement;
  const pad = h('div.bl-pad',
    h('div.bl-hud', h('div.bl-hud-l', badge, kitBox), h('div.bl-hud-c', clock, curse), h('div.bl-hud-r', faceEl(api.player(d.me), 30))),
    map, status,
    h('div.bl-left', stick),
    h('div.bl-right', fuseBtn, bombBtn),
    h('div.bl-rotate', t('blast.player.rotate')),
    count, toast,
    matchMedia('(pointer: fine)').matches ? h('div.bl-keys', t('blast.player.keys')) : null);
  root.append(pad);
  const release = padSession(pad);

  bombBtn.addEventListener('press', () => vibrate(12));
  fuseBtn.addEventListener('press', () => vibrate(12));
  const ctl = new Controller({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: bombBtn, bit: 0, key: ' ' }, { el: fuseBtn, bit: 1, key: 'f' }],
  });
  ctl.start();

  let cur = d;
  // the ghost's map: tiles from the view, kept up to date by the ticks
  let tiles = decodeTiles(d.tiles);
  let rows: PlayerRow[] = [];

  const draw = (x: V<'play'>) => {
    if (x.key !== cur.key || x.tiles.length !== tiles.length) tiles = decodeTiles(x.tiles);
    cur = x;
    badge.textContent = x.arenas > 1 ? t('blast.player.arena', { name: x.arenaName }) : x.final ? '🏆' : `${x.round}/${x.rounds}`;
    badge.style.setProperty('--tc', x.team?.color || 'transparent');
    clear(kitBox).append(...(x.alive ? kitChips(x.kit) : []));
    // the bomb button: a gift for a ghost (once), nothing for players who are out
    const ghostPad = !x.alive && x.ghost;
    clear(bombBtn).append(ghostPad ? api.emojiImg('🎁', 48) : api.emojiImg('💣', 52));
    // nothing to press once the arena is decided
    bombBtn.classList.toggle('hidden', x.over || (!x.alive && !(ghostPad && x.gift)));
    fuseBtn.classList.toggle('hidden', x.over || !x.alive || !x.kit.fuse);
    bombBtn.setAttribute('label', ghostPad ? t('blast.player.gift') : t('blast.player.bomb'));
    pad.classList.toggle('ghost', ghostPad);
    pad.classList.toggle('out', !x.alive);
    map.classList.toggle('hidden', !ghostPad || x.over);
    let msg = '';
    if (x.over && x.place === 1) msg = t('blast.player.won');
    else if (!x.alive) {
      const why = x.by ? t('blast.player.outBy', { name: api.player(x.by).name }) : '';
      msg = [why || t('blast.player.out'), x.place ? t('blast.player.place', { n: x.place }) : '', ghostPad && !x.over ? t(x.gift ? 'blast.player.ghost' : 'blast.player.ghostUsed') : ''].filter(Boolean).join(' · ');
    } else if (x.over) msg = x.place ? t('blast.player.place', { n: x.place }) : '';
    status.textContent = msg;
    status.classList.toggle('hidden', !msg);
    status.classList.toggle('won', x.over && x.place === 1);
  };
  draw(d);

  const loop = setInterval(() => {
    const now = api.serverNow();
    const toGo = cur.goAt - now;
    count.classList.toggle('hidden', toGo <= 0);
    if (toGo > 0) count.textContent = String(Math.ceil(toGo / 1000));
    const left = Math.max(0, cur.endsAt - now);
    clock.textContent = `⏱ ${Math.floor(left / 60000)}:${String(Math.ceil(left / 1000) % 60).padStart(2, '0')}`;
    clock.classList.toggle('hot', now >= cur.suddenAt);
    const cLeft = Math.ceil((cur.curseUntil - now) / 1000);
    curse.classList.toggle('hidden', !cur.curse || cLeft <= 0 || !cur.alive);
    if (cur.curse && cLeft > 0) curse.textContent = `${t(`blast.curse.${cur.curse}`)} ${cLeft}s`;
  }, 200);

  const drawMap = () => {
    if (map.classList.contains('hidden')) return;
    const k = 6;
    const th = THEMES[cur.arenas > 1 ? cur.arena : 0];
    if (map.width !== cur.w * k) {
      map.width = cur.w * k;
      map.height = cur.h * k;
    }
    const g = map.getContext('2d')!;
    for (let i = 0; i < tiles.length; i++) {
      const x = i % cur.w, y = Math.floor(i / cur.w);
      const c = tiles[i];
      g.fillStyle = c === PILLAR ? th.pillar[0] : c === CRATE ? '#b0702e' : itemOf(c) ? '#ff4f9a' : th.floor[(x + y) % 2];
      g.fillRect(x * k, y * k, k, k);
    }
    const mi = cur.order.indexOf(cur.me);
    rows.forEach((r, j) => {
      if (!(r[3] & (F_ALIVE | F_GHOST))) return;
      const p = api.player(cur.order[j]);
      g.fillStyle = j === mi ? '#ffffff' : p.color || '#ff4f9a';
      g.globalAlpha = r[3] & F_ALIVE ? 1 : 0.5;
      g.fillRect(Math.round((r[0] / 100) * k), Math.round((r[1] / 100) * k), k, k);
      g.globalAlpha = 1;
    });
  };

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (text: string, cls = '') => {
    toast.textContent = text;
    toast.className = `bl-toast show ${cls}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  };

  return {
    update: draw,
    onEvent(e: BlastPlayerEvent) {
      if (e.e === 'tick') {
        if (e.full) tiles = decodeTiles(e.full);
        else for (const [i, c] of e.d) tiles[i] = c;
        rows = e.p;
        drawMap();
      } else if (e.e === 'near') vibrate(30);
      else if (e.e === 'out') {
        vibrate([220, 80, 220]);
        say(e.by ? t('blast.player.outBy', { name: api.player(e.by).name }) : e.how === 'wall' ? t('blast.player.outWall') : e.how === 'sleep' ? t('blast.player.outSleep') : t('blast.player.outSelf'), 'bad');
      } else if (e.e === 'kill') {
        vibrate([40, 40, 40]);
        say(t('blast.player.kill', { name: api.player(e.pid).name }), 'good');
      } else if (e.e === 'pickup') {
        vibrate(20);
        say(e.curse ? t(`blast.curse.${e.curse}`) : t(`blast.item.${e.kind}`), e.curse ? 'bad' : 'good');
      } else if (e.e === 'pop') {
        vibrate(120);
        say(t('blast.player.pop'), 'bad');
      }
    },
    destroy() {
      ctl.stop();
      release();
      clearInterval(loop);
      if (toastTimer) clearTimeout(toastTimer);
    },
  };
}

function watch(root: HTMLElement, d: V<'watch'>, api: Api) {
  const { t } = api;
  root.append(h('div.p-center.bl-pwatch', api.emojiImg('📺', 72), h('div.qp-big', t(d.reason === 'final' ? 'blast.player.watchFinal' : 'blast.player.watchLate'))));
  return {};
}

function breakScreen(root: HTMLElement, d: V<'break'>, api: Api) {
  const { t } = api;
  const lines: Node[] = [];
  if (d.place) lines.push(h('div.qp-big', d.place === 1 ? '🏆' : t('blast.player.place', { n: d.place })), h('div.big.bl-ppts', t('blast.player.pts', { n: d.pts })));
  lines.push(h('div.muted', t('blast.player.total', { n: d.total, rank: d.rank })));
  if (d.move === 'up') lines.push(h('div.bl-pmove.up', t('blast.player.up')));
  else if (d.move === 'down') lines.push(h('div.bl-pmove.down', t('blast.player.down')));
  if (d.next === 'final') lines.push(h('div.bl-pmove', t(d.finalist ? 'blast.player.finalist' : 'blast.player.notFinalist')));
  if (d.next === 'end') lines.push(h('div.muted', t('blast.player.end')));
  root.append(h('div.p-center.bl-pbreak', ...lines));
  return {};
}
