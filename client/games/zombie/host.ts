import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, hostIntro, timerBar } from '/js/common/ui.js';
import { emoteImg } from '/js/common/pixel.js';
import { ZombieScene, layoutOf, CW, CH, type Look } from './scene.js';
import { itemCanvas } from './sprites.js';
import { darkness, itemAt, MAX_STAT, P_DEAD, P_DOWN, P_HURT, P_REVIVING, DOWN_MS, type ZombieHostEvent, type ZombieHostView, type ZombieTypes } from '/shared/games/zombie.js';
import type { HostApi } from '/js/common/api.js';
import type { Emote } from '/shared/protocol.js';

type Api = HostApi<ZombieTypes>;
type View = ZombieHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/zombie/zombie.css');

const EMOTE_MS = 2600;

/**
 * TV of Zombie Überleben: the split screen – one view per survivor with their bars, their weapon
 * and what happens to them – plus the clock of day and night in the middle; at the end who did what.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, ZombieHostEvent>(root, api, { intro, play, over }, { cls: 'zombie', reactions: false });
}

export function itemIcon(kind: Parameters<typeof itemCanvas>[0], k = 2): HTMLCanvasElement {
  const c = itemCanvas(kind, k);
  c.className = 'zs-icon';
  return c;
}

function intro(root: HTMLElement, d: V<'intro'>, api: Api) {
  const { t } = api;
  const rules = [1, 2, 3, 4, 5].map((n) => t(`zombie.intro.rule${n}`));
  const info = [t('zombie.intro.mode', { nights: d.nights }), t(`zombie.dayLength.${d.dayLength}`), t(`zombie.difficulty.${d.difficulty}`), d.lives ? t('zombie.intro.lives', { n: d.lives }) : t('zombie.intro.noLives')];
  return hostIntro(root, api, { game: 'zombie', endsAt: d.endsAt, music: 'tiptoe', rules, info: info.join(' · ') });
}

const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ------------------------------------------------------------------ the game

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, audio, faceEl } = api;
  const stage = h('div.zs-stage');
  const huds = h('div.zs-huds');
  const labels = h('div.zs-labels');
  const banner = h('div.zs-banner.hidden');
  const count = h('div.zs-count.hidden');
  const clock = h('div.zs-clock');
  stage.append(huds, labels, clock, banner, count);
  root.append(h('div.zs-play', stage));

  let cur = d;
  let scene: ZombieScene;
  let order: string[] = [];

  interface Hud { el: HTMLElement; hp: HTMLElement; food: HTMLElement; water: HTMLElement; hand: HTMLElement; ammo: HTMLElement; state: HTMLElement; lastHand: number }
  let hudList: Hud[] = [];

  const bar = (cls: string, icon: string) => {
    const fill = h('div.zs-fill');
    return { el: h(`div.zs-bar.${cls}`, h('span.zs-bar-i', icon), h('div.zs-track', fill)), fill };
  };

  /** (Re)builds the scene and the HUDs: once, and when a survivor joins late. */
  const build = (x: V<'play'>) => {
    scene?.destroy();
    clear(huds);
    order = [...x.order];
    const looks: Look[] = order.map((pid) => {
      const p = api.player(pid);
      return { pid, color: p.color || '#ff4f9a', face: faceEl(p, 14, '', 'idle', { react: false }) };
    });
    scene = new ZombieScene(stage, { w: x.w, h: x.h, tiles: x.tiles, looks });
    scene.labels = labels;
    const lay = layoutOf(order.length);
    hudList = order.map((pid, i) => {
      const [rx, ry, rw, rh] = lay.rects[i];
      const p = api.player(pid);
      const hp = bar('hp', '❤'), food = bar('food', '🍖'), water = bar('water', '💧');
      const hand = h('div.zs-hand');
      const ammo = h('div.zs-ammo');
      const state = h('div.zs-state.hidden');
      const el = h('div.zs-hud', { style: { left: `${(rx / CW) * 100}%`, top: `${(ry / CH) * 100}%`, width: `${(rw / CW) * 100}%`, height: `${(rh / CH) * 100}%`, '--c': p.color } },
        h('div.zs-hud-top',
          h('div.zs-who', faceEl(p, 30), h('span.zs-name', p.name)),
          h('div.zs-bars', hp.el, food.el, water.el),
          h('div.zs-gear', hand, ammo)),
        state);
      huds.append(el);
      return { el, hp: hp.fill, food: food.fill, water: water.fill, hand, ammo, state, lastHand: -2 };
    });
    if (lay.map) {
      const [rx, ry, rw] = lay.map;
      huds.append(h('div.zs-maplabel', { style: { left: `${((rx + rw / 2) / CW) * 100}%`, top: `${(ry / CH) * 100 + 2}%` } }, `🗺️ ${t('zombie.board.map')}`));
    }
  };
  build(d);

  const draw = (x: V<'play'>) => {
    const was = cur;
    cur = x;
    if (x.order.join() !== order.join()) build(x);
    else scene.ready.then(() => scene.setTiles(x.tiles));
    if (x.phase !== was.phase) audio.playMusic(x.phase === 'night' ? 'tension' : 'tiptoe');
    if (x.wipedAt && x.wipedAt !== was.wipedAt) showBanner(t('zombie.board.wipeBanner', { n: x.lives }), 'bad');
  };
  audio.playMusic(d.phase === 'night' ? 'tension' : 'tiptoe');
  audio.setIntensity(0.3);
  draw(d);

  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  const showBanner = (text: string, cls = '') => {
    banner.textContent = text;
    banner.className = `zs-banner ${cls}`;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.add('hidden'), 3500);
  };

  /** a text that rises in survivor `slot`'s view at a world position */
  const label = (slot: number, x: number, y: number, text: string, cls = '') => {
    const at = scene.toScreen(slot, x, y);
    if (!at) return;
    const el = h(`div.zs-label${cls ? `.${cls}` : ''}`, { style: { left: `${at[0] * 100}%`, top: `${at[1] * 100}%` } }, text);
    labels.append(el);
    setTimeout(() => el.remove(), 1500);
  };
  /** the same label in every view that shows the spot */
  const labelAll = (x: number, y: number, text: string, cls = '') => order.forEach((_, i) => label(i, x, y, text, cls));

  let lastSec = -1;
  const loop = setInterval(() => {
    const now = api.serverNow();
    // countdown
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
        count.textContent = t('zombie.board.go');
        count.classList.remove('hidden');
        count.classList.add('go');
        audio.ding();
      }
    } else count.classList.add('hidden');
    // the clock of day and night
    const night = cur.phase === 'night';
    const left = cur.phaseEndsAt - now;
    clear(clock).append(
      h('span.zs-clock-day', `${night ? '🌙' : '☀️'} ${t(night ? 'zombie.board.night' : 'zombie.board.day', { n: cur.day })} ${t('zombie.board.of', { n: cur.nights })}`),
      h('span.zs-clock-t', t(night ? 'zombie.board.dawnIn' : 'zombie.board.duskIn', { t: fmtClock(left) })),
      h('span.zs-clock-lives', '❤️'.repeat(Math.max(0, Math.min(5, cur.lives))) || '–'));
    clock.classList.toggle('night', night);
    const s = Math.ceil(left / 1000);
    if (s !== lastSec && s <= 5 && s > 0 && toGo <= 0) audio.tick(s <= 3);
    lastSec = s;
    scene.night = toGo > 0 ? 0 : darkness(cur.phase, cur.phaseEndsAt, now);
    audio.setIntensity(night ? 0.8 : 0.3);
    // the HUDs from the last tick
    scene.survivors.forEach((sv, i) => {
      const u = hudList[i];
      if (!u) return;
      const row = sv.row;
      if (!row) return;
      u.hp.style.width = `${(row[4] / MAX_STAT) * 100}%`;
      u.food.style.width = `${(row[5] / MAX_STAT) * 100}%`;
      u.water.style.width = `${(row[6] / MAX_STAT) * 100}%`;
      u.hp.parentElement!.parentElement!.classList.toggle('low', row[4] < 25);
      u.food.parentElement!.parentElement!.classList.toggle('low', row[5] < 20);
      u.water.parentElement!.parentElement!.classList.toggle('low', row[6] < 20);
      if (row[7] !== u.lastHand) {
        u.lastHand = row[7];
        clear(u.hand).append(itemIcon(itemAt(row[7]) ?? 'fists', 2));
      }
      const gun = itemAt(row[7]) === 'pistol' || itemAt(row[7]) === 'shotgun';
      u.ammo.textContent = gun ? (row[8] ? `×${row[8]}` : t('zombie.board.noAmmo')) : '';
      u.ammo.classList.toggle('empty', gun && !row[8]);
      u.el.classList.toggle('hurt', !!(row[3] & P_HURT));
      const down = !!(row[3] & P_DOWN), dead = !!(row[3] & P_DEAD);
      u.el.classList.toggle('down', down);
      u.el.classList.toggle('dead', dead);
      if (down) {
        const until = sv.downAt ? sv.downAt + DOWN_MS : 0;
        u.state.textContent = `${t('zombie.board.down')} · ${row[3] & P_REVIVING ? t('zombie.board.reviving') : t('zombie.board.help')}${until ? ` ${fmtClock(until - performance.now())}` : ''}`;
      } else if (dead) u.state.textContent = `${t('zombie.board.dead')} · ${t('zombie.board.respawn')}`;
      u.state.classList.toggle('hidden', !down && !dead);
    });
  }, 100);

  const slotOf = (pid: string) => order.indexOf(pid);
  let shotAt = 0;

  return {
    onEmote(pid: string, emote: Emote) {
      const el = h('div.zs-emote', emoteImg(emote, 48));
      labels.append(el);
      if (scene.attach(pid, el, EMOTE_MS)) return true;
      el.remove();
      return false;
    },
    update: draw,
    onEvent(e: ZombieHostEvent) {
      if (e.e === 'tick') {
        scene.push(e.t);
        return;
      }
      switch (e.e) {
        case 'shot': {
          scene.shot(e.x, e.y, e.to);
          const now = performance.now();
          if (now - shotAt > 50) {
            shotAt = now;
            audio.noise({ dur: e.to.length > 1 ? 0.22 : 0.12, vol: e.to.length > 1 ? 0.3 : 0.22, hp: 300, lp: 4000 });
            audio.knock();
          }
          break;
        }
        case 'swing':
          audio.noise({ dur: 0.05, vol: 0.05, hp: 1500 });
          break;
        case 'hit':
          scene.blood(e.x, e.y);
          audio.knock();
          break;
        case 'zdie':
          scene.blood(e.x, e.y, 16);
          audio.noise({ dur: 0.2, vol: 0.12, hp: 80, lp: 700 });
          break;
        case 'hurt': {
          const sv = scene.survivors[slotOf(e.pid)];
          if (sv?.row) scene.blood(sv.cur[0], sv.cur[1], 4);
          audio.tone({ freq: 140, slide: 70, dur: 0.15, vol: 0.12, wave: 'sawtooth' });
          break;
        }
        case 'down': {
          const sv = scene.survivors[slotOf(e.pid)];
          if (sv) sv.downAt = performance.now();
          audio.sad();
          break;
        }
        case 'revived': {
          const sv = scene.survivors[slotOf(e.pid)];
          if (sv) scene.sparkle(sv.cur[0], sv.cur[1]);
          audio.coin();
          break;
        }
        case 'dead':
          audio.sad();
          break;
        case 'respawn':
          audio.ding();
          break;
        case 'pickup': {
          scene.sparkle(e.x, e.y);
          const i = slotOf(e.pid);
          if (i >= 0) label(i, e.x, e.y - 0.6, `+${e.n} ${t(`zombie.item.${e.kind}`)}`);
          audio.coin();
          break;
        }
        case 'chop':
          scene.wood(e.x, e.y, e.felled ? 14 : 5);
          audio.knock();
          break;
        case 'build':
          scene.wood(e.x, e.y, 10);
          audio.knock();
          break;
        case 'smash':
          scene.wood(e.x, e.y, e.broken ? 14 : 3);
          if (e.broken) {
            labelAll(e.x + 0.5, e.y, '💥', 'big');
            audio.noise({ dur: 0.3, vol: 0.18, hp: 100, lp: 1500 });
          } else audio.knock();
          break;
        case 'eat':
          audio.blip();
          break;
        case 'craft':
          audio.chips(1);
          break;
        case 'dusk':
          showBanner(t('zombie.board.duskBanner'), 'night');
          audio.alarm();
          break;
        case 'dawn':
          showBanner(t('zombie.board.dawnBanner', { n: e.day }), 'day');
          audio.fanfare();
          break;
        case 'wipe':
          showBanner(t('zombie.board.wipeBanner', { n: e.lives }), 'bad');
          audio.sad();
          break;
      }
    },
    destroy() {
      clearInterval(loop);
      if (bannerTimer) clearTimeout(bannerTimer);
      scene.destroy();
    },
  };
}

// ------------------------------------------------------------------ the end

function over(root: HTMLElement, d: V<'over'>, api: Api) {
  const { t, faceEl, audio } = api;
  const bar = timerBar();
  bar.set(d.endsAt);
  const rows = [...d.rows].sort((a, b) => b.score - a.score);
  const cols = ['kills', 'revives', 'downs', 'crafted', 'score'] as const;
  root.append(h(`div.zs-over${d.won ? '.won' : '.lost'}`,
    h('h1.zs-over-title', t(d.won ? 'zombie.over.won' : 'zombie.over.lost')),
    h('div.zs-over-sub', t('zombie.over.survived', { n: d.survived, total: d.nights })),
    h('div.panel.zs-results',
      h('div.zs-res.head', h('span'), h('span'), ...cols.map((c) => h('span', t(`zombie.over.${c}`)))),
      rows.map((r) => {
        const p = api.player(r.pid);
        return h('div.zs-res', { style: { '--c': p.color } }, faceEl(p, 34), h('span.zs-res-name', p.name), ...cols.map((c) => h(`span.zs-res-${c}`, String(r[c]))));
      })),
    bar.el));
  if (d.won) audio.fanfare();
  else audio.sad();
  return {
    destroy() {
      bar.stop();
    },
  };
}
