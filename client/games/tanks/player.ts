import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro } from '/js/common/ui.js';
import { padSession } from '/js/common/controller/index.js';
import {
  clampAngle,
  clampPower,
  decodeSurf,
  trajectory,
  tankY,
  FUEL,
  H,
  MAX_HP,
  PIVOT_Y,
  W,
  WEAPONS,
  type TanksPlayerEvent,
  type TanksPlayerView,
  type TanksTypes,
  type WeaponId,
} from '/shared/games/tanks.js';
import { PALETTES } from './scene.js';
import { WEAPON_ICON, windEl } from './host.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<TanksTypes>;
type View = TanksPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/tanks/tanks.css');

/** the aiming guide shows this part of the flight (gravity only – the wind is up to you) */
const GUIDE = 0.4;
/** drag this far from the tank (fraction of the field width) for full power */
const DRAG_FULL = 0.42;

/**
 * Phone of Panzerschlacht: the battlefield as a small map (drag on it to aim: direction = angle,
 * distance = power), − / + for the fine tuning, the weapons, two buttons to drive and FIRE.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, TanksPlayerEvent>(
    root,
    api,
    { intro, play, watch, break: breakScreen },
    { cls: 'tanks-p' },
  );
}

function intro(root: HTMLElement, _d: V<'intro'>, api: Api) {
  const { t } = api;
  playerIntro(root, api, { game: 'tanks', rules: [1, 2, 3].map((n) => t(`tanks.intro.rule${n}`)) });
  return {};
}

/** A button that repeats while it is held (first after 350 ms, then every 60 ms). */
function holdBtn(label: string | Node, cls: string, fn: () => void): HTMLButtonElement {
  let delay: ReturnType<typeof setTimeout> | null = null;
  let rep: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (delay) clearTimeout(delay);
    if (rep) clearInterval(rep);
    delay = rep = null;
  };
  const b = h(
    `button.tk-hold${cls ? `.${cls}` : ''}`,
    {
      onpointerdown: (e: PointerEvent) => {
        e.preventDefault();
        if (b.disabled) return;
        fn();
        stop();
        delay = setTimeout(() => (rep = setInterval(fn, 60)), 350);
      },
      onpointerup: stop,
      onpointercancel: stop,
      onpointerleave: stop,
      oncontextmenu: (e: Event) => e.preventDefault(),
    },
    label,
  );
  return b;
}

function play(root: HTMLElement, d: V<'play'>, api: Api) {
  const { t, vibrate } = api;
  const me = () => cur.tanks.find((x) => x.pid === cur.me);
  let cur = d;
  let surf = decodeSurf(d.surf);
  let lastSurf = d.surf;
  // what I am aiming (kept on the phone while I fiddle; taken from the server at a new turn)
  let angle = me()?.angle ?? 45;
  let power = me()?.power ?? 60;
  let weapon: WeaponId = me()?.weapon ?? 'shell';
  let turn = -1;
  let fuelStart = d.fuel;
  let driven = 0;
  let driveDir = 0;

  // ---- elements
  const turnChip = h('span.chip.tk-pturn');
  const clock = h('span.chip.tk-pclock');
  const windBox = h('span.tk-pwind');
  const hpBox = h('span.chip.tk-php');
  const map = h('canvas.tk-map', { width: W / 2, height: H / 2 });
  const mc = map.getContext('2d')!;
  const hint = h('div.tk-hint', t('tanks.player.hint'));
  const angleVal = h('span.tk-val');
  const powerVal = h('span.tk-val');
  const powerFill = h('div.tk-power-fill');
  const weaponsBox = h('div.tk-weapons');
  const fuelFill = h('div.tk-fuel-fill');
  const status = h('div.tk-status.hidden');
  const toast = h('div.tk-toast');

  const changeAngle = (n: number) => setAim(angle + n, power);
  const changePower = (n: number) => setAim(angle, power + n);
  // the barrel turns left (angle up) or right (angle down)
  const aMinus = holdBtn('◀', '', () => changeAngle(1));
  const aPlus = holdBtn('▶', '', () => changeAngle(-1));
  const pMinus = holdBtn('−', '', () => changePower(-1));
  const pPlus = holdBtn('+', '', () => changePower(1));
  const driveBtn = (dir: number, label: string) => {
    const b = h(
      'button.tk-drive',
      {
        onpointerdown: (e: PointerEvent) => {
          e.preventDefault();
          if (b.disabled) return;
          drive(dir);
        },
        onpointerup: () => drive(0),
        onpointercancel: () => drive(0),
        onpointerleave: () => driveDir === dir && drive(0),
        oncontextmenu: (e: Event) => e.preventDefault(),
      },
      label,
    );
    return b;
  };
  const left = driveBtn(-1, '◀');
  const right = driveBtn(1, '▶');
  const fireBtn = h('button.btn.tk-fire', { onclick: () => fire() }, t('tanks.player.fire'));

  const pad = h(
    'div.tk-pad',
    h('div.tk-phud', turnChip, clock, windBox, hpBox),
    h(
      'div.tk-pmain',
      h('div.tk-mapbox', map, hint),
      h(
        'div.tk-controls',
        h('div.tk-row', h('span.tk-lbl', t('tanks.player.angle')), aMinus, angleVal, aPlus),
        h(
          'div.tk-row',
          h('span.tk-lbl', t('tanks.player.power')),
          pMinus,
          h('div.tk-power', powerFill, powerVal),
          pPlus,
        ),
        weaponsBox,
        h(
          'div.tk-row.tk-drive-row',
          left,
          h('div.tk-fuel', h('span.tk-fuel-lbl', `⛽ ${t('tanks.player.fuel')}`), fuelFill),
          right,
        ),
        fireBtn,
      ),
    ),
    status,
    toast,
    ...(matchMedia('(pointer: fine)').matches ? [h('div.tk-keys', t('tanks.player.keys'))] : []),
  );
  root.append(pad);
  const release = padSession(pad, { landscape: false });

  // ---- sending
  let aimTimer: ReturnType<typeof setTimeout> | null = null;
  const flushAim = () => {
    if (aimTimer) clearTimeout(aimTimer);
    aimTimer = null;
    api.send({ a: 'aim', angle, power });
  };
  const canAct = () => cur.phase === 'aim' && !!me()?.alive && !me()?.ready;
  function setAim(a: number, p: number) {
    if (!canAct()) return;
    const na = clampAngle(a),
      np = clampPower(p);
    if (na === angle && np === power) return;
    angle = na;
    power = np;
    drawAim();
    drawMap();
    if (!aimTimer) aimTimer = setTimeout(flushAim, 80);
  }
  function drive(dir: number) {
    if (dir && (!canAct() || fuelLeft() <= 0)) return;
    if (dir === driveDir) return;
    driveDir = dir;
    api.send({ a: 'drive', dir });
    left.classList.toggle('on', dir < 0);
    right.classList.toggle('on', dir > 0);
  }
  function pickWeapon(w: WeaponId) {
    if (!canAct() || cur.ammo[w] === 0) return;
    weapon = w;
    api.send({ a: 'weapon', w });
    vibrate(8);
    drawWeapons();
  }
  function fire() {
    if (!canAct()) return;
    drive(0);
    flushAim();
    api.send({ a: 'fire' });
    vibrate([30, 30, 60]);
    // until the server confirms
    fireBtn.disabled = true;
  }
  const fuelLeft = () => Math.max(0, fuelStart - driven);

  // ---- drawing
  const drawAim = () => {
    // as elevation and facing: 45° ▶ / ◀ 30°
    angleVal.textContent =
      angle === 90 ? '90°' : angle > 90 ? `◀ ${180 - angle}°` : `${angle}° ▶`;
    powerVal.textContent = String(power);
    powerFill.style.width = `${power}%`;
  };

  const drawWeapons = () => {
    clear(weaponsBox).append(
      ...WEAPONS.filter((w) => w === 'shell' || cur.ammo[w] !== 0 || weapon === w).map((w) => {
        const n = cur.ammo[w];
        return h(
          `button.tk-weapon${weapon === w ? '.on' : ''}`,
          { onclick: () => pickWeapon(w), disabled: n === 0 || !canAct() },
          api.emojiImg(WEAPON_ICON[w], 26),
          h('span.tk-wname', t(`tanks.weapon.${w}`)),
          h('span.tk-wcount', n < 0 ? '∞' : `×${n}`),
        );
      }),
    );
  };

  const drawMap = () => {
    const pal = PALETTES[cur.theme] ?? PALETTES.meadow;
    const s = 0.5;
    mc.imageSmoothingEnabled = false;
    // a dark sky on every theme, so the ground always stands out
    mc.fillStyle = '#0d0820';
    mc.fillRect(0, 0, map.width, map.height);
    mc.fillStyle = '#1a1033';
    mc.fillRect(0, map.height * 0.4, map.width, map.height * 0.6);
    for (let x = 0; x < W; x += 2) {
      const y = Math.min(surf[x], surf[x + 1] ?? surf[x]);
      mc.fillStyle = pal.top;
      mc.fillRect(x * s, Math.floor(y * s), 1, 1);
      mc.fillStyle = pal.body;
      mc.fillRect(x * s, Math.floor(y * s) + 1, 1, map.height);
    }
    for (const c of cur.crates) {
      mc.fillStyle = '#c8965a';
      mc.fillRect(c.x * s - 2, c.y * s - 4, 4, 4);
    }
    const mine = me();
    // the aiming guide (no wind, only the first part of the flight)
    if (mine?.alive && cur.phase === 'aim') {
      const { pts } = trajectory(mine.x, mine.y, angle, power, 0, null);
      const n = Math.max(4, Math.floor(pts.length * GUIDE));
      mc.fillStyle = '#ffffff';
      for (let i = 1; i < Math.min(n, pts.length); i += 2) {
        mc.globalAlpha = 1 - i / n;
        mc.fillRect(Math.round(pts[i][0] * s), Math.round(pts[i][1] * s), 2, 2);
      }
      mc.globalAlpha = 1;
    }
    for (const tk of cur.tanks) {
      const p = api.player(tk.pid);
      const x = tk.x * s,
        y = tk.y * s;
      const isMe = tk.pid === cur.me;
      if (tk.alive) {
        const a = ((isMe ? angle : tk.angle) * Math.PI) / 180;
        mc.strokeStyle = '#140c1c';
        mc.lineWidth = 2;
        mc.beginPath();
        mc.moveTo(x, y - PIVOT_Y * s);
        mc.lineTo(x + Math.cos(a) * 6, y - PIVOT_Y * s - Math.sin(a) * 6);
        mc.stroke();
      }
      mc.fillStyle = '#140c1c';
      mc.fillRect(x - 5, y - 5, 10, 6);
      mc.fillStyle = tk.alive ? p.color || '#ff4f9a' : '#4a4858';
      mc.fillRect(x - 4, y - 4, 8, 4);
      if (isMe && tk.alive) {
        mc.strokeStyle = '#ffffff';
        mc.lineWidth = 1;
        mc.strokeRect(x - 7.5, y - 7.5, 15, 10);
        // a little arrow above
        mc.fillStyle = '#ffffff';
        mc.fillRect(x - 2, y - 14, 5, 1);
        mc.fillRect(x - 1, y - 13, 3, 1);
        mc.fillRect(x, y - 12, 1, 1);
      }
    }
  };

  const drawState = () => {
    const mine = me();
    const alive = !!mine?.alive;
    const ready = !!mine?.ready;
    turnChip.textContent = t('tanks.player.turn', { n: cur.turn, total: cur.maxTurns });
    clear(windBox).append(windEl(api, cur.wind));
    const hp = mine ? Math.max(0, mine.hp) : 0;
    clear(hpBox).append(
      h('span', '❤'),
      h(
        'span.tk-php-bar',
        h(`span.tk-php-fill.${hp > 50 ? 'ok' : hp > 25 ? 'mid' : 'low'}`, {
          style: { width: `${(hp / MAX_HP) * 100}%` },
        }),
      ),
      h('b', String(hp)),
    );
    hpBox.style.setProperty('--tc', cur.team?.color || 'transparent');
    const act = canAct();
    for (const b of [aMinus, aPlus, pMinus, pPlus, left, right, fireBtn]) b.disabled = !act;
    if (fuelLeft() <= 0) left.disabled = right.disabled = true;
    pad.classList.toggle('locked', !act);
    fireBtn.textContent =
      ready && cur.phase === 'aim' ? `✔ ${t('tanks.player.locked')}` : t('tanks.player.fire');
    fireBtn.classList.toggle('done', ready && cur.phase === 'aim');
    let msg = '';
    let cls = '';
    if (cur.phase === 'over') {
      const won = cur.winners.includes(cur.me);
      msg = won ? t('tanks.player.won') : t('tanks.player.lost');
      cls = won ? 'won' : '';
    } else if (!alive) msg = t('tanks.player.destroyed');
    else if (cur.phase === 'fire') msg = t('tanks.player.watchTv');
    status.textContent = msg;
    status.className = `tk-status${msg ? '' : ' hidden'}${cls ? ` ${cls}` : ''}`;
    fuelFill.style.width = `${(fuelLeft() / FUEL) * 100}%`;
    hint.classList.toggle('hidden', !act);
    drawWeapons();
  };

  const draw = (x: V<'play'>) => {
    cur = x;
    if (x.surf !== lastSurf) {
      lastSurf = x.surf;
      surf = decodeSurf(x.surf);
    }
    if (x.turn !== turn) {
      turn = x.turn;
      const mine = me();
      if (mine) {
        angle = mine.angle;
        power = mine.power;
        weapon = mine.weapon;
      }
      fuelStart = x.fuel;
      driven = 0;
      driveDir = 0;
      left.classList.remove('on');
      right.classList.remove('on');
    }
    if (cur.ammo[weapon] === 0) weapon = 'shell';
    drawAim();
    drawState();
    drawMap();
  };
  draw(d);

  // ---- aiming on the map: direction from the tank = angle, distance = power
  const aimFrom = (e: PointerEvent) => {
    const mine = me();
    if (!mine || !canAct()) return;
    const r = map.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const fy = ((e.clientY - r.top) / r.height) * H;
    const dx = fx - mine.x,
      dy = mine.y - PIVOT_Y - fy;
    let a = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (dy < 0) a = dx >= 0 ? 0 : 180;
    const p = (Math.hypot(dx, Math.max(0, dy)) / (W * DRAG_FULL)) * 100;
    setAim(a, p);
  };
  let dragging = false;
  map.addEventListener('pointerdown', (e) => {
    if (!canAct()) return;
    dragging = true;
    map.setPointerCapture(e.pointerId);
    aimFrom(e);
    hint.classList.add('hidden');
  });
  map.addEventListener('pointermove', (e) => dragging && aimFrom(e));
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    flushAim();
  };
  map.addEventListener('pointerup', endDrag);
  map.addEventListener('pointercancel', endDrag);

  // ---- the clock
  const loop = setInterval(() => {
    const left = Math.max(0, cur.endsAt - api.serverNow());
    clock.textContent = cur.phase === 'aim' ? `⏱ ${Math.ceil(left / 1000)}` : '⏱ –';
    clock.classList.toggle('hot', cur.phase === 'aim' && left < 5000);
  }, 200);

  // ---- keyboard (computers)
  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const big = e.shiftKey ? 5 : 1;
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      if ((k === 'a' && driveDir < 0) || (k === 'd' && driveDir > 0)) drive(0);
      return;
    }
    if (k === 'arrowleft') changeAngle(big);
    else if (k === 'arrowright') changeAngle(-big);
    else if (k === 'arrowup') changePower(big);
    else if (k === 'arrowdown') changePower(-big);
    else if (k === 'a' && !e.repeat) drive(-1);
    else if (k === 'd' && !e.repeat) drive(1);
    else if (k === 'q' || k === 'e') {
      const list = WEAPONS.filter((w) => cur.ammo[w] !== 0);
      const i = list.indexOf(weapon);
      pickWeapon(list[(i + (k === 'e' ? 1 : list.length - 1)) % list.length]);
    } else if (k === ' ' || k === 'enter') fire();
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', keys);
  window.addEventListener('keyup', keys);

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (lines: string[], cls = '') => {
    clear(toast).append(...lines.map((l) => h('div', l)));
    toast.className = `tk-toast show ${cls}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  };

  return {
    update: draw,
    onEvent(e: TanksPlayerEvent) {
      if (e.e === 'aim') {
        // everybody's position and barrel (and how far I drove)
        e.t.forEach(([x10, a], i: number) => {
          const tk = cur.tanks[i];
          if (!tk || !tk.alive) return;
          const x = x10 / 10;
          if (tk.pid === cur.me) driven += Math.abs(x - tk.x);
          else tk.angle = a;
          tk.x = x;
          tk.y = tankY(surf, x);
        });
        if (fuelLeft() <= 0 && driveDir) drive(0);
        fuelFill.style.width = `${(fuelLeft() / FUEL) * 100}%`;
        drawMap();
        return;
      }
      const lines: string[] = [];
      for (const pid of e.kills) lines.push(t('tanks.player.kill', { name: api.player(pid).name }));
      if (e.dealt) lines.push(t('tanks.player.dealt', { n: e.dealt }));
      if (e.taken) lines.push(t('tanks.player.taken', { n: e.taken }));
      for (const g of e.gifts) lines.push(t('tanks.player.gift', { name: t(`tanks.weapon.${g}`) }));
      if (e.died)
        lines.push(
          e.by === cur.me
            ? t('tanks.player.destroyedSelf')
            : e.by
              ? t('tanks.player.destroyedBy', { name: api.player(e.by).name })
              : t('tanks.player.destroyed'),
        );
      if (!lines.length) lines.push(t('tanks.player.miss'));
      if (e.died) vibrate([220, 80, 220]);
      else if (e.kills.length) vibrate([40, 40, 40, 40, 120]);
      else if (e.taken) vibrate(120);
      else if (e.dealt) vibrate([30, 30, 30]);
      say(lines, e.died || (e.taken && !e.dealt) ? 'bad' : e.dealt || e.kills.length ? 'good' : '');
    },
    destroy() {
      if (driveDir) api.send({ a: 'drive', dir: 0 });
      if (aimTimer) clearTimeout(aimTimer);
      if (toastTimer) clearTimeout(toastTimer);
      clearInterval(loop);
      window.removeEventListener('keydown', keys);
      window.removeEventListener('keyup', keys);
      release();
    },
  };
}

function watch(root: HTMLElement, _d: V<'watch'>, api: Api) {
  root.append(
    h(
      'div.p-center.tk-pwatch',
      api.emojiImg('📺', 72),
      h('div.qp-big', api.t('tanks.player.watchLate')),
    ),
  );
  return {};
}

function breakScreen(root: HTMLElement, d: V<'break'>, api: Api) {
  const { t } = api;
  root.append(
    h(
      'div.p-center.tk-pbreak',
      h('div.qp-big', d.place === 1 ? '🏆' : t('tanks.player.place', { n: d.place })),
      h('div.big.tk-ppts', t('tanks.player.pts', { n: d.pts })),
      h('div', t('tanks.player.stats', { dmg: d.dmg, kills: d.kills })),
      h('div.muted', t('tanks.player.total', { n: d.total, rank: d.rank })),
      d.next === 'end' ? h('div.muted', t('tanks.player.end')) : null,
    ),
  );
  return {};
}
