import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro } from '/js/common/ui.js';
import { Controller, joystick, padButton, padSession } from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { itemCanvas } from './sprites.js';
import {
  ITEM_DEFS, MAX_STAT, RECIPE_IDS, RECIPES,
  type InvSlot, type ItemKind, type RecipeId, type ZombiePlayerEvent, type ZombiePlayerView, type ZombieTypes,
} from '/shared/games/zombie.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<ZombieTypes>;
type View = ZombiePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/zombie/zombie.css');

/** a long press on an inventory slot drops it */
const LONG_PRESS_MS = 550;
const EMOTE_CD = 5000;

/**
 * Phone of Zombie Überleben: a game pad (stick, attack, use) with the own bars, the inventory and
 * the crafting – the world is on the TV, in this player's part of the split screen.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, ZombiePlayerEvent>(root, api, { intro, play, watch, over }, { cls: 'zombie-p' });
}

function intro(root: HTMLElement, _d: V<'intro'>, api: Api) {
  const { t } = api;
  playerIntro(root, api, { game: 'zombie', rules: [1, 3, 5].map((n) => t(`zombie.intro.rule${n}`)) });
  return {};
}

function icon(kind: ItemKind | 'fists', k = 3): HTMLCanvasElement {
  const c = itemCanvas(kind, k);
  c.className = 'zs-icon';
  return c;
}

const count = (inv: InvSlot[], kind: ItemKind) => inv.reduce((a, s) => a + (s && s.kind === kind ? s.n : 0), 0);

/** The emotes of the server, small, in a strip; after one, all wait out the cooldown. */
function emoteStrip(api: Api): HTMLElement {
  const strip = h('div.zs-emotes');
  const list = api.emotes();
  if (!list.length) strip.classList.add('hidden');
  let until = 0;
  for (const e of list) {
    strip.append(h('button.zs-emote-btn', {
      onclick: () => {
        const now = Date.now();
        if (now < until) return;
        until = now + EMOTE_CD;
        api.emote(e.id);
        api.vibrate(8);
        strip.classList.add('cool');
        setTimeout(() => strip.classList.remove('cool'), EMOTE_CD);
      },
    }, api.emoteImg(e, 26)));
  }
  return strip;
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate, faceEl } = api;
  const stick = joystick({ label: t('zombie.player.stick'), radius: '64' });
  const attackBtn = padButton({ label: t('zombie.player.attack'), class: 'zs-attack' });
  const useBtn = padButton({ label: t('zombie.player.use'), class: 'zs-use' });
  const bars = (['hp', 'food', 'water'] as const).map((k) => {
    const fill = h('div.zs-fill');
    const el = h(`div.zs-pbar.${k}`, h('span.zs-bar-i', { hp: '❤', food: '🍖', water: '💧' }[k]), h('div.zs-track', fill));
    return { k, el, fill };
  });
  const clock = h('span.chip.zs-pclock');
  const ping = pingMeter(api);
  const inv = h('div.zs-inv');
  const craftBtn = h('button.zs-craft-btn', { 'aria-label': t('zombie.player.craft') }, api.emojiImg('🔨', 26));
  const craftPanel = h('div.zs-craft.hidden');
  const status = h('div.zs-status.hidden');
  const countdown = h('div.zs-pcount.hidden');
  const toast = h('div.zs-toast');
  const pad = h('div.zs-pad',
    h('div.zs-phud',
      h('div.zs-phud-l', faceEl(api.player(d.me), 30), h('div.zs-pbars', bars.map((b) => b.el))),
      h('div.zs-phud-r', clock, ping.el)),
    h('div.zs-left', stick),
    h('div.zs-right', useBtn, attackBtn),
    h('div.zs-bottom', inv, craftBtn),
    emoteStrip(api),
    h('div.zs-rotate', t('zombie.player.rotate')),
    status, countdown, toast, craftPanel,
    ...(matchMedia('(pointer: fine)').matches ? [h('div.zs-keys', t('zombie.player.keys'))] : []));
  root.append(pad);
  const release = padSession(pad);

  attackBtn.addEventListener('press', () => vibrate(10));
  useBtn.addEventListener('press', () => vibrate(10));
  const ctl = new Controller({
    send: (s) => api.send({ a: 'pad', ...s }),
    stick,
    buttons: [{ el: attackBtn, bit: 0, key: ' ' }, { el: useBtn, bit: 1, key: 'e' }],
  });
  ctl.start();

  let cur = d;

  const useSlot = (i: number) => {
    if (!cur.inv[i] || cur.state !== 'alive') return;
    api.send({ a: 'use', slot: i });
    vibrate(8);
  };
  const onKey = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 8) useSlot(n - 1);
  };
  addEventListener('keydown', onKey);

  const drawCraft = () => {
    clear(craftPanel).append(
      h('div.zs-craft-title', api.emojiImg('🔨', 20), t('zombie.player.craft')),
      ...RECIPE_IDS.map((id: RecipeId) => {
        const rc = RECIPES[id];
        const ok = (Object.entries(rc.needs) as [ItemKind, number][]).every(([k, n]) => count(cur.inv, k) >= n);
        return h(`button.zs-recipe${ok ? '' : '.off'}`, {
          onclick: (e: Event) => {
            e.stopPropagation();
            if (!ok) return;
            api.send({ a: 'craft', recipe: id });
            vibrate(15);
          },
        }, ...(Object.entries(rc.needs) as [ItemKind, number][]).map(([k, n]) => h('span.zs-need', icon(k, 2), `×${n}`)), h('span.zs-arrow', '→'), icon(rc.makes, 2), h('span.zs-recipe-name', t(`zombie.recipe.${id}`)));
      }),
      h('button.zs-craft-close', { onclick: () => craftPanel.classList.add('hidden') }, t('zombie.player.close')));
  };
  craftBtn.addEventListener('click', () => {
    drawCraft();
    craftPanel.classList.toggle('hidden');
  });

  const drawInv = () => {
    clear(inv).append(...cur.inv.map((s, i) => {
      const el = h(`button.zs-slot${i === cur.hand ? '.hand' : ''}${s ? '' : '.empty'}`, { 'aria-label': s ? t(`zombie.item.${s.kind}`) : '' },
        s ? icon(s.kind, 3) : null,
        s && ITEM_DEFS[s.kind].stack > 1 ? h('span.zs-n', String(s.n)) : null,
        h('span.zs-key', String(i + 1)));
      // tap: use; long press: drop it (for a teammate)
      let timer: ReturnType<typeof setTimeout> | null = null;
      let dropped = false;
      el.addEventListener('pointerdown', () => {
        dropped = false;
        if (!s) return;
        timer = setTimeout(() => {
          dropped = true;
          api.send({ a: 'drop', slot: i });
          vibrate([20, 30, 20]);
        }, LONG_PRESS_MS);
      });
      const cancel = () => {
        if (timer) clearTimeout(timer);
        timer = null;
      };
      el.addEventListener('pointerup', () => {
        cancel();
        if (!dropped) useSlot(i);
      });
      el.addEventListener('pointerleave', cancel);
      el.addEventListener('pointercancel', cancel);
      return el;
    }));
  };

  const draw = (x: V<'play'>) => {
    cur = x;
    const hand = x.inv[x.hand];
    clear(attackBtn).append(icon(hand && ITEM_DEFS[hand.kind].cat === 'weapon' ? hand.kind : 'fists', 5));
    clear(useBtn).append(api.emojiImg(x.use === 'revive' ? '🤝' : x.use === 'drink' ? '💧' : '✋', 34));
    useBtn.setAttribute('label', x.use === 'revive' ? t('zombie.player.revive') : x.use === 'drink' ? t('zombie.player.drink') : t('zombie.player.use'));
    useBtn.classList.toggle('active', !!x.use);
    drawInv();
    if (!craftPanel.classList.contains('hidden')) drawCraft();
    pad.classList.toggle('down', x.state === 'down');
    pad.classList.toggle('dead', x.state === 'dead');
    pad.classList.toggle('night', x.phase === 'night');
    const msg = x.state === 'down' ? t('zombie.player.down') : x.state === 'dead' ? t('zombie.player.dead') : '';
    status.textContent = msg;
    status.classList.toggle('hidden', !msg);
  };
  draw(d);

  const loop = setInterval(() => {
    const now = api.serverNow();
    const toGo = cur.goAt - now;
    countdown.classList.toggle('hidden', toGo <= 0);
    if (toGo > 0) countdown.textContent = String(Math.ceil(toGo / 1000));
    const left = Math.max(0, cur.phaseEndsAt - now);
    const sec = Math.ceil(left / 1000);
    clock.textContent = `${cur.phase === 'night' ? '🌙' : '☀️'} ${cur.day}/${cur.nights} · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (cur.state === 'down') status.textContent = `${t('zombie.player.down')} ${Math.max(0, Math.ceil((cur.downUntil - now) / 1000))}s`;
  }, 250);

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (text: string, cls = '') => {
    toast.textContent = text;
    toast.className = `zs-toast show ${cls}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  };

  return {
    update: draw,
    onEvent(e: ZombiePlayerEvent) {
      switch (e.e) {
        case 'tick': {
          const row = e.p[cur.slot];
          if (!row) return;
          bars.forEach((b, i) => {
            const v = row[4 + i];
            b.fill.style.width = `${(v / MAX_STAT) * 100}%`;
            b.el.classList.toggle('low', v < 22);
          });
          return;
        }
        case 'hurt':
          vibrate(Math.min(200, 30 + e.dmg * 5));
          pad.classList.remove('hit');
          void pad.offsetWidth;
          pad.classList.add('hit');
          break;
        case 'pickup':
          vibrate(15);
          say(t('zombie.player.pickup', { n: e.n, item: t(`zombie.item.${e.kind}`) }), 'good');
          break;
        case 'full':
          say(t('zombie.player.full'), 'bad');
          break;
        case 'noAmmo':
          say(t('zombie.player.noAmmo'), 'bad');
          break;
        case 'cant':
          say(t('zombie.player.cant'), 'bad');
          break;
        case 'kill':
          vibrate([20, 20, 20]);
          say(t('zombie.player.kill', { kind: t(`zombie.zombieKind.${e.kind}`) }), 'good');
          break;
        case 'down':
          vibrate([300, 100, 300]);
          break;
        case 'revived':
          vibrate(60);
          say(t('zombie.player.revived', { name: api.player(e.by).name }), 'good');
          break;
        case 'dead':
          vibrate([500]);
          break;
        case 'respawn':
          say(t('zombie.player.respawn'), 'good');
          break;
        case 'eat':
          say(t('zombie.player.eat', { item: t(`zombie.item.${e.kind}`) }), 'good');
          break;
        case 'craft':
          vibrate(20);
          say(t('zombie.player.craftDone', { item: t(`zombie.item.${e.kind}`) }), 'good');
          break;
        case 'low':
          vibrate([60, 60, 60]);
          say(t(e.what === 'food' ? 'zombie.player.lowFood' : e.what === 'water' ? 'zombie.player.lowWater' : 'zombie.player.lowHp'), 'bad');
          break;
      }
    },
    destroy() {
      ctl.stop();
      ping.stop();
      release();
      clearInterval(loop);
      removeEventListener('keydown', onKey);
      if (toastTimer) clearTimeout(toastTimer);
    },
  };
}

function watch(root: HTMLElement, _d: V<'watch'>, api: Api) {
  root.append(h('div.p-center', api.emojiImg('📺', 72), h('div.qp-big', api.t('zombie.player.watch'))));
  return {};
}

function over(root: HTMLElement, d: V<'over'>, api: Api) {
  const { t } = api;
  root.append(h('div.p-center.zs-pover',
    api.emojiImg(d.won ? '🏆' : '🧟', 72),
    h('div.qp-big', t(d.won ? 'zombie.player.won' : 'zombie.player.lost')),
    h('div.big', t('zombie.player.score', { n: d.score, rank: d.rank })),
    h('div.muted', t('zombie.player.kills', { n: d.kills }))));
  return {};
}
