import { render } from 'preact';
import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro } from '/js/ui/components.js';
import {
  EmoteStrip,
  loadPadPrefs,
  padClass,
  PadGear,
  PadSettings,
  savePadPrefs,
  stickRadius,
  type PadPrefs,
} from '/js/ui/pad.js';
import { probeMotion } from '/js/common/motion.js';
import { landscapeOnly } from '/js/common/landscape.js';
import { claimLayout } from '/js/common/page-layout.js';
import { isPc } from '/js/common/device.js';
import {
  joystick,
  padButton,
  padSession,
  Wheel,
  type PpJoystick,
} from '/js/common/controller/index.js';
import { pingMeter } from '/js/common/ping.js';
import { chipSound } from '/js/common/sound-panel.js';
import { loadBrakeButton, loadSpeedo, saveBrakeButton, saveSpeedo } from './car.js';
import { Flight, flying, flyTitle } from './flight.js';
import { Garage } from './garage.js';
import { ItemLines } from './items.js';
import { Speedo } from './speedo.js';
import { driversOf, KartScene } from './scene.js';
import { KartSound } from './sound.js';
import {
  EMOTE_CD,
  finishMood,
  ITEM_ICON,
  ITEMS,
  pedals,
  type Item,
  type KartPlayerEvent,
  type KartPlayerView,
  type KartTypes,
  type Standing,
} from '/shared/games/kart.js';
import { getTrack } from '/shared/games/kart/tracks.js';
import { orbitalAt } from '/shared/games/kart/orbital.js';
import { newFrame } from '/shared/games/kart/track.js';
import { JET_S, jetAt } from '/shared/games/kart/jet.js';
import {
  Racer,
  HIT_BOX,
  HIT_BLAST,
  HIT_BLOCKED,
  HIT_HURT,
  HIT_TOW,
  HIT_USE,
} from '/shared/games/kart/racer.js';
import { Driver } from '/shared/games/kart/driver.js';
import {
  EV_BUMP,
  EV_FALL,
  EV_LAND,
  EV_LEVEL,
  EV_MT,
  EV_PAD,
  EV_TRICK,
  EV_WALL,
  speedOf,
  type Input,
  type Kart,
  NO_INPUT,
} from '/shared/games/kart/physics.js';
import type { PlayerApi } from '/js/common/api.js';
import type { Emote } from '/shared/protocol.js';

type Api = PlayerApi<KartTypes>;
type View = KartPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kart/kart.css');

/** other karts a phone hears besides its own */
const HEAR_OTHERS = 2;
/** driving the wrong way for this long (s) shows a hint */
const WRONG_WAY_S = 1.5;
/** still on the grid this long after the start (s): a hint where the gas is */
const GAS_HINT_S = 2;
/** the hint for the rocket start comes this long before it (ms) */
const REV_HINT_MS = 4500;
/** the pad settings (⚙) on this phone */
const PREFS_KEY = 'kart.pad';
/** the stick in size M (px) */
const STICK_R = 64;
const HURT_TEXT = {
  rocket: 'kart.hud.hurtRocket',
  oil: 'kart.hud.hurtOil',
  rainbow: 'kart.hud.hurtRainbow',
  shock: 'kart.hud.hurtShock',
  orbital: 'kart.hud.hurtOrbital',
} as const;

/**
 * Phone of Kart: the own kart in 3D from behind, driven right here (no waiting for the
 * server), with the HUD and the controls on top – the phone as a steering wheel, or a thumb
 * stick, as its player chose in the garage before the race (./garage.tsx).
 */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  return screenRouter<View, Api, KartPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), garage: screen(Garage), race, watch, results },
    { cls: 'kart-p', landscape: true },
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="kart"
      rules={[
        t('kart.intro.garage'),
        ...(d.kinds.length ? [<ItemLines api={api} items={d.kinds} />] : []),
        t('kart.intro.rule2'),
      ]}
      landscape
      before={
        d.team && (
          <div class="chip kt-myteam" style={{ '--c': d.team.color }}>
            {d.team.name}
          </div>
        )
      }
    />
  );
}

function watch(root: HTMLElement, _d: V<'watch'>, api: Api) {
  root.append(h('div.p-center.muted', api.t('kart.hud.watch')));
  return {};
}

const fmtTime = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};

function results(root: HTMLElement, d: V<'results'>, api: Api) {
  const { t } = api;
  const lines: Node[] = [];
  if (d.place)
    lines.push(
      h(
        'div.qp-big',
        d.place === 1 ? api.emojiImg('🏆', 16, 'inline') : t('kart.player.place', { n: d.place }),
      ),
      h('div.muted', d.time != null ? fmtTime(d.time) : t('kart.player.dnf')),
      h('div.big', t(d.team ? 'kart.player.teamPts' : 'kart.player.pts', { n: d.pts })),
    );
  if (d.team)
    lines.push(
      h(
        'div.panel.kt-myteam',
        { style: { '--c': d.team.color } },
        h('b', `${d.team.name}: +${d.team.pts}`),
        d.team.bonus ? h('div', ...api.iconText(`⏱️ ${t('kart.results.fastest')}`)) : null,
      ),
    );
  lines.push(h('div.muted', t('kart.player.total', { n: d.total, rank: d.rank })));
  if (d.next === 'end') lines.push(h('div.muted', t('kart.player.end')));
  root.append(h('div.p-center.kt-pres', ...lines));
  return {};
}

// ------------------------------------------------------------------ the race

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t, vibrate, audio } = api;
  const { car } = d;
  const track = getTrack(d.track);
  const fine = matchMedia('(pointer: fine)').matches;

  // ---- the layout
  const view = h('div.kt-3d');
  const placeEl = h('div.kt-place');
  const lapEl = h('div.kt-lap');
  const itemIcon = h('div.kt-item-icon');
  const itemUses = h('span.kt-uses');
  // the item after this one: the same button uses it next
  const itemNext = h('div.kt-next');
  const itemSlot = h('div.kt-item', itemIcon, itemUses, itemNext);
  const speedEl = h('div.kt-speed');
  const speedo = new Speedo(car.cls === 'fast');
  let speedoOn = loadSpeedo();
  const ping = pingMeter(api);
  const rushEl = h('div.kt-rush');
  // the kart sounds are this phone's sound effects: one tap turns them on and off
  const sfx = chipSound(audio, 'sfx');
  const soundBtn = h('button.btn.tile.pp-pad-btn.kt-sound', {
    type: 'button',
    onclick: () => {
      audio.unlock();
      sfx.toggle();
    },
  });
  const drawSound = () => {
    clear(soundBtn).append(api.emojiImg(audio.sfxMuted ? '🔇' : '🔊', 24));
    const label = t(audio.sfxMuted ? 'sound.sfxUnmute' : 'sound.sfxMute');
    soundBtn.title = label;
    soundBtn.setAttribute('aria-label', label);
  };
  drawSound();
  const soundOff = audio.onVolumeChange(drawSound);
  // the flight over the track before the countdown
  const skipText = h('span');
  const skipBtn = h(
    'button.btn.yellow.kt-skip',
    { type: 'button', onclick: () => skip() },
    skipText,
  );
  const flyEl = flyTitle(d, api, skipBtn);
  const big = h('div.kt-big');
  const toast = h('div.kt-toast');
  // a rocket is after me: how far it still is
  const warnDist = h('span');
  const warnEl = h('div.kt-warn', api.emojiImg('🚀', 32), warnDist);
  // an orbital strike comes down on me: seconds until the beam
  const doomSec = h('span');
  const doomEl = h('div.kt-warn.kt-doom', api.emojiImg('🛰️', 32), doomSec);
  const gear = h('div');
  const settings = h('div');
  const emotes = h('div');
  render(<EmoteStrip api={api} prefix="kt" size={32} cooldown={EMOTE_CD} scroll />, emotes);
  const driftBtn = padButton(
    { label: t('kart.hud.drift'), class: 'kt-drift' },
    t('kart.hud.drift'),
  );
  const itemBtn = padButton({ label: t('kart.hud.item'), class: 'kt-itembtn' }, itemSlot);
  const brakeBtn = padButton({ label: t('kart.hud.brake'), class: 'kt-brake' }, '◼');
  // touch: only if its player wants it (⚙), at the edge of DRIFT; tilt: one of the pedals
  let brakeOn = loadBrakeButton();
  const driftBox = h('div.kt-driftbox', driftBtn);
  const gasBtn = padButton({ label: t('kart.hud.gas'), class: 'kt-gas' }, '▲');
  // held: the look back – above DRIFT, for the same thumb
  const rearBtn = padButton(
    { label: t('kart.hud.rear'), class: 'kt-rearbtn' },
    api.emojiImg('👀', 32),
  );
  const left = h('div.pp-pad-left.kt-left');
  const wheelIcon = h('div.kt-wheel', h('div.kt-wheel-rim', h('div.kt-wheel-dot')));
  const calib = h('button.btn.tile.kt-calib', { type: 'button' }, t('kart.hud.calibrate'));
  const askBtn = h('button.btn.yellow.kt-ask.hidden', { type: 'button' }, t('kart.hud.allow'));
  const pad = h(
    'div.kt-pad',
    { style: { '--c': d.color } },
    view,
    rushEl,
    h(
      'div.kt-hud',
      h('div.kt-hud-l', speedo.el, placeEl, lapEl),
      h('div.kt-hud-r', h('div.kt-hud-row', speedEl, soundBtn, gear), ping.el),
    ),
    flyEl,
    big,
    toast,
    warnEl,
    doomEl,
    left,
    emotes,
    settings,
    h('div.pp-pad-right.kt-right', itemBtn, h('div.kt-thumb', rearBtn, driftBox)),
    askBtn,
    fine ? h('div.kt-keys', t(car.autoGas ? 'kart.hud.keysAuto' : 'kart.hud.keys')) : null,
  );
  root.append(pad);
  const release = padSession();
  // a touch pad fills the screen: nothing may lie over its buttons
  const releaseLayout = isPc() ? null : claimLayout('pad');
  const gateOff = landscapeOnly(pad);

  // ---- steering: wheel or stick
  let mode = car.steer;
  let stick: PpJoystick | null = null;
  let wheel: Wheel | null = null;

  // ---- ⚙: size, hand and (stick) the inverted axes and the brake button
  let prefs = loadPadPrefs(PREFS_KEY);
  let settingsOpen = false;
  const openSettings = (on: boolean) => {
    settingsOpen = on;
    drawSettings();
  };
  const setPrefs = (p: PadPrefs) => {
    savePadPrefs(PREFS_KEY, (prefs = p));
    drawSettings();
  };
  function drawSettings() {
    // (the race adds classes of its own to the pad: only those of the settings change)
    pad.classList.remove('size-s', 'size-m', 'size-l', 'lefty');
    pad.classList.add(...padClass(prefs).split(' '));
    stick?.setAttribute('radius', String(stickRadius(STICK_R, prefs.size)));
    pad.classList.toggle('speedo', speedoOn);
    if (mode === 'touch') {
      if (brakeOn) driftBox.append(brakeBtn);
      else brakeBtn.remove();
    }
    render(<PadGear api={api} onClick={() => openSettings(!settingsOpen)} />, gear);
    render(
      <PadSettings
        api={api}
        prefs={prefs}
        set={setPrefs}
        open={settingsOpen}
        close={() => openSettings(false)}
        options={{
          // (with the brake button up and down do the same)
          invert: mode === 'touch' && (brakeOn ? 'x' : true),
          labels: { invertX: t('kart.hud.axisX'), invertY: t('kart.hud.axisY') },
          more: [
            ...(mode === 'touch'
              ? [
                  {
                    label: t('kart.hud.brakeButton'),
                    on: brakeOn,
                    set: (on: boolean) => {
                      saveBrakeButton((brakeOn = on));
                      brakeHeld = false;
                      drawSettings();
                    },
                  },
                ]
              : []),
            {
              label: t('kart.hud.speedo'),
              on: speedoOn,
              set: (on) => {
                saveSpeedo((speedoOn = on));
                drawSettings();
              },
            },
          ],
        }}
      />,
      settings,
    );
  }
  const useTouch = () => {
    mode = 'touch';
    wheel?.destroy();
    wheel = null;
    stick = joystick({ label: t('kart.hud.steer') });
    clear(left).append(stick);
    drawSettings();
  };
  if (mode === 'tilt') {
    // the wheel and its "hold straight" only once the sensors answer
    const wheelBox = h('div.kt-wheel-box.hidden', wheelIcon, calib);
    wheel = new Wheel((s) => {
      // a PC is steered by its keys: a browser there that offers to ask for sensors has none
      askBtn.classList.toggle('hidden', s !== 'ask' || fine);
      wheelBox.classList.toggle('hidden', s !== 'ok');
      if (s === 'none' && !fine) {
        say(t('kart.hud.noSensor'));
        useTouch();
      }
    });
    clear(left).append(h('div.kt-pedals', brakeBtn, car.autoGas ? null : gasBtn), wheelBox);
    calib.addEventListener('click', () => wheel?.calibrate());
    askBtn.addEventListener('click', () => wheel?.ask());
    drawSettings();
  } else useTouch();

  // ---- buttons and keys
  let driftHeld = false,
    brakeHeld = false,
    gasHeld = false,
    rearHeld = false;
  driftBtn.addEventListener('hold', (e) => {
    driftHeld = (e as CustomEvent<boolean>).detail;
  });
  brakeBtn.addEventListener('hold', (e) => {
    brakeHeld = (e as CustomEvent<boolean>).detail;
  });
  gasBtn.addEventListener('hold', (e) => {
    gasHeld = (e as CustomEvent<boolean>).detail;
  });
  rearBtn.addEventListener('hold', (e) => {
    rearHeld = (e as CustomEvent<boolean>).detail;
  });
  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const watched = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowDown',
      'ArrowUp',
      'a',
      'd',
      's',
      'w',
      ' ',
      'e',
      'f',
      'r',
    ];
    if (!watched.includes(k)) return;
    // (Ctrl+R still loads the page again)
    if (k === 'r' && e.type === 'keydown' && (e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      if (!e.repeat && k === ' ') skip();
      if (!e.repeat && (k === 'e' || k === 'f')) useItem();
      keys.add(k);
    } else keys.delete(k);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  const onBlur = () => keys.clear();
  window.addEventListener('blur', onBlur);

  const input = (): Input => {
    let steer = 0;
    let pull = 0;
    if (mode === 'tilt' && wheel) steer = wheel.steer;
    else if (stick) {
      const { x, y } = stick.value;
      steer = prefs.invertX ? -x : x;
      pull = prefs.invertY ? -y : y;
    }
    const kl = keys.has('ArrowLeft') || keys.has('a'),
      kr = keys.has('ArrowRight') || keys.has('d');
    if (kl || kr) steer = (kr ? 1 : 0) - (kl ? 1 : 0);
    const pedal = {
      pull,
      stickGas: brakeOn,
      gas: gasHeld || keys.has('ArrowUp') || keys.has('w'),
      brake: brakeHeld || keys.has('ArrowDown') || keys.has('s'),
    };
    const drift = driftHeld || keys.has(' ');
    // on the grid the gas is a matter of timing: a kart that does it by itself leaves that to DRIFT
    if (now() < 0 && car.autoGas)
      return { steer, ...pedals({ ...pedal, gas: pedal.gas || drift }, false), drift };
    return { steer, ...pedals(pedal, car.autoGas), drift };
  };

  // ---- the racer and the scene
  // (after a pause the clock stands still until the countdown is over)
  let { goAt } = d;
  const now = () => Math.max(api.serverNow() - goAt, d.at);
  const flight = new Flight();
  let skipped = false;
  const drawSkip = (v: V<'race'>) => {
    skipped = v.skips.includes(d.me);
    skipBtn.classList.toggle('ghost', skipped);
    skipText.textContent = v.skips.length
      ? t('kart.fly.skipped', { n: v.skips.length, of: v.skipsNeeded })
      : t('kart.fly.skip');
  };
  drawSkip(d);
  const skip = () => {
    if (skipped || !flying(now())) return;
    skipped = true;
    audio.unlock();
    vibrate(8);
    api.send({ a: 'skip' });
  };
  const racer = new Racer({
    track,
    me: d.me,
    order: d.order,
    laps: d.laps,
    items: d.items,
    boxes: d.boxes,
    hazards: d.hazards,
    strike: d.strike,
    fast: d.fast,
    assist: car.assist,
    mates: d.teams.find((tm) => tm.members.includes(d.me))?.members,
    at: d.at,
    mine: d.mine,
    send: (msg) => api.send(msg),
  });
  const auto = new Driver({ skill: 0.8, line: 0, drifts: false });
  const drivers = driversOf(d.order, d.teams, (pid) => api.player(pid));
  const scene = new KartScene({ parent: view, track, drivers, me: d.me, items: d.items });
  const sound = new KartSound({
    audio,
    hear: (k) => scene.hear(k),
    me: d.me,
    voices: 1 + HEAR_OTHERS,
  });

  const useItem = () => {
    const it = racer.item;
    racer.useItem(now());
    drawItem();
    if (!it || !(racer.ev & HIT_USE)) return;
    vibrate(20);
    if (it === 'rocket') {
      // no waiting for the server: it fires when the bazooka is up
      scene.fire(d.me);
      sound.unfold({ dist: 0, pan: 0 });
    }
    if (it === 'jet') say(t('kart.hud.jet'), 'good');
    if (it === 'shock') wave(d.me);
  };
  itemBtn.addEventListener('press', useItem);
  const wave = (pid: string) => {
    const at = scene.wave(pid);
    if (at) sound.shock(at);
  };

  let standing: Standing | null = null;
  const myIdx = d.order.indexOf(d.me);
  let roll = 0;
  const drawItem = () => {
    // (the dice roll in the free slot)
    const dice = racer.rolling ? ITEMS[Math.floor(roll) % ITEMS.length] : null;
    const show = (box: HTMLElement, it: Item | null, size: number) => {
      const want = it ? ITEM_ICON[it] : '';
      if (box.dataset.e === want) return;
      box.dataset.e = want;
      clear(box).append(want ? api.emojiImg(want, size) : '');
    };
    show(itemIcon, racer.item ?? dice, 48);
    show(itemNext, racer.next ?? (racer.item && dice), 24);
    const uses = racer.item && racer.uses > 1 ? `×${racer.uses}` : '';
    if (itemUses.textContent !== uses) itemUses.textContent = uses;
    itemSlot.classList.toggle('rolling', racer.rolling && !racer.item);
    itemBtn.classList.toggle('empty', !racer.item);
  };
  drawItem();

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function say(text: string, cls = '') {
    clear(toast).append(...api.iconText(text));
    toast.className = `kt-toast show ${cls}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  // (what the HUD shows: the page is only touched when something is new)
  let shownPlace = 0;
  let shownSpeed = -1;
  let shownLapText = '';
  let shownSec = '';
  let shownLvl = '';
  let shownAngle = '';
  let shownLap = -2;
  // (a race that is already running: nothing of its start)
  let honour = racer.finished;
  let goShown = d.at > 0;
  let counted = 4;
  let wrongWay = 0;
  let gasHint = !car.autoGas && d.at <= 0;
  let revHint = d.at <= 0;
  let rushing = 0;
  let burning = false;
  const hud = (n: number, dt: number) => {
    // countdown
    if (n < 0) {
      const sec = Math.ceil(-n / 1000);
      if (sec < counted) sound.count((counted = sec));
      const text = n > -3000 ? String(sec) : '';
      if (text !== shownSec) {
        big.textContent = shownSec = text;
        big.className = 'kt-big count';
      }
      // the moment for the gas
      if (revHint && n > -REV_HINT_MS) {
        revHint = false;
        say(
          t(`kart.hud.revHint.${car.autoGas ? (fine ? 'space' : 'drift') : fine ? 'keys' : mode}`),
        );
      }
    } else if (!goShown) {
      goShown = true;
      big.textContent = t('kart.hud.go');
      big.className = 'kt-big go';
      setTimeout(() => (big.textContent = ''), 900);
      if (n < 500) sound.count(0);
      if (racer.startTry === 'good') say(t('kart.hud.rocketStart'), 'good');
      else if (racer.startTry === 'early') say(t('kart.hud.early'), 'bad');
    }
    if (gasHint && n > 0) {
      if (speedOf(racer.k) > 1) gasHint = false;
      else if (n > GAS_HINT_S * 1000) {
        gasHint = false;
        say(t(`kart.hud.gasHint.${fine ? 'keys' : mode}`));
      }
    }
    const lap = Math.max(0, Math.min(d.laps - 1, racer.laps.lap));
    if (lap !== shownLap) {
      if (shownLap >= 0 && lap > shownLap) {
        const last = lap === d.laps - 1;
        if (last) say(t('kart.hud.final'), 'good');
        sound.lap(last);
      }
      shownLap = lap;
    }
    const place = standing ? standing[1] : myIdx + 1;
    if (place !== shownPlace)
      placeEl.textContent = t('kart.hud.place', { n: (shownPlace = place) });
    const lapText = racer.finished ? '🏁' : t('kart.hud.lap', { n: lap + 1, total: d.laps });
    if (lapText !== shownLapText) lapEl.textContent = shownLapText = lapText;
    if (speedoOn || n < 0) speedo.set(speedOf(racer.k), racer.k.clean, n < 0 ? racer.k.rev : null);
    pad.classList.toggle('grid', n < 0);
    const speed = Math.round(speedOf(racer.k) * 3.6);
    if (speed !== shownSpeed) speedEl.textContent = `${(shownSpeed = speed)} km/h`;
    const lvl = String(racer.k.drift ? racer.k.driftLvl : -1);
    if (lvl !== shownLvl) pad.dataset.lvl = shownLvl = lvl;
    if (wheel) {
      const angle = `${Math.round(Math.max(-90, Math.min(90, wheel.angle)))}deg`;
      if (angle !== shownAngle) wheelIcon.style.setProperty('--a', (shownAngle = angle));
    }
    if (racer.rolling) {
      const face = Math.floor(roll);
      roll += 0.3;
      if (Math.floor(roll) !== face) sound.dice();
      drawItem();
    }
    const danger = n < 0 ? null : racer.threat(n);
    pad.classList.toggle('danger', danger !== null);
    if (danger !== null) {
      const m = `${Math.ceil(danger / 5) * 5} m`;
      if (warnDist.textContent !== m) warnDist.textContent = m;
    }
    sound.warn(dt, danger);
    const doom = n < 0 ? null : racer.doom(n);
    pad.classList.toggle('doom', doom !== null);
    if (doom !== null) {
      const s = `${doom.toFixed(1)} s`;
      if (doomSec.textContent !== s) doomSec.textContent = s;
    }
    const k = racer.k;
    const { burn, flash } = jetAt(k.jetT > 0 ? JET_S - k.jetT : 0);
    // the afterburner fires, then the whole picture trembles
    if (burn > 0) scene.rumble(0.34 + flash * 0.5);
    if (burn > 0 && !burning) vibrate([120, 30, 60, 30, 60]);
    burning = burn > 0;
    // speed lines: a boost, and a hint of them while the slipstream charges
    const rush = k.boostT > 0 || k.rainbowT > 0 || burn > 0 ? 1 : Math.round(k.tow * 5) / 10;
    // (no drift starts while a boost is on)
    driftBtn.classList.toggle('off', !k.drift && !k.air && (k.boostT > 0 || k.rainbowT > 0));
    if (rush !== rushing) rushEl.style.opacity = String((rushing = rush));
    wrongWay = !k.air && k.fallT <= 0 && k.vx > 3 && Math.cos(k.psi) < -0.3 ? wrongWay + dt : 0;
    if (wrongWay > WRONG_WAY_S) {
      wrongWay = 0;
      say(t('kart.hud.wrongWay'), 'bad');
    }
  };

  const events = () => {
    const ev = racer.ev;
    racer.ev = 0;
    if (!ev) return;
    if (ev & EV_MT) vibrate(40);
    if (ev & EV_LEVEL) vibrate(12);
    if (ev & EV_PAD) vibrate(25);
    if (ev & (EV_WALL | EV_BUMP)) {
      vibrate(Math.min(80, 15 + racer.k.hit * 6));
      scene.jolt(Math.min(0.5, racer.k.hit / 14));
      sound.crash(racer.k.hit);
    }
    if (ev & EV_LAND && racer.k.hit > 4) {
      vibrate(30);
      scene.jolt(0.2);
    }
    if (ev & EV_TRICK) {
      vibrate([20, 30, 40]);
      say(t('kart.hud.trick'), 'good');
    }
    if (ev & HIT_TOW) {
      vibrate(30);
      say(t('kart.hud.slipstream'), 'good');
    }
    if (ev & EV_FALL) {
      vibrate([120, 60, 120]);
      say(t('kart.hud.fell'), 'bad');
    }
    if (ev & HIT_BOX) {
      vibrate(15);
      sound.box();
    }
    if (ev & HIT_HURT && racer.lastHit) {
      vibrate([200, 60, 120]);
      scene.jolt(0.6);
      const { kind, by } = racer.lastHit;
      // (small: right in front of the camera)
      if (kind === 'rocket') sound.boom(scene.boom(racer.k, 0.4));
      say(t(HURT_TEXT[kind], { name: api.player(by).name }), 'bad');
    }
    if (ev & HIT_BLAST) say(t('kart.hud.blasted'), 'good');
    if (ev & HIT_BLOCKED) {
      sound.blocked();
      if (racer.k.rainbowT <= 0 && racer.k.jetT <= 0) say(t('kart.hud.blocked'), 'good');
    }
    drawItem();
  };

  /** the karts for the sound (null: not on the road) */
  const heard = new Map<string, Kart | null>([[d.me, racer.k]]);
  let alive = true;
  scene.ready.then(() => {
    if (!alive) return;
    scene.stage.onFrame((dt) => {
      const n = now();
      const fly = flight.at(n);
      pad.classList.toggle('fly', fly !== null);
      let inp = fly === null ? input() : NO_INPUT;
      if (racer.finished) {
        inp = auto.drive(track, racer.k, dt);
        if (!honour) {
          honour = true;
          say(t('kart.hud.honour'));
        }
      }
      racer.frame(n, dt, inp);
      scene.tick(dt);
      scene.setKart(d.me, racer.k, dt);
      heard.set(d.me, racer.k);
      for (const [pid, r] of racer.others) {
        const k = r.has ? r.shown : null;
        heard.set(pid, k);
        scene.setKart(pid, k, dt);
      }
      scene.setBoxes(racer.boxes, n, dt);
      scene.setHazards(racer.hazards.values(), n);
      const x = racer.strike;
      const age = x ? (n - x.t0) / 1000 : 0;
      const at = scene.strike((x && heard.get(x.to)) || null, age);
      if (x && at) {
        const o = orbitalAt(age)!;
        sound.orbital(x.t0, o, at, dt);
        // the ground trembles for whoever is near
        const near = Math.max(0, 1 - at.dist / 45);
        if (o.charge > 0)
          scene.rumble(near * (o.beam === null ? 0.25 * o.charge : 0.7 * (1 - o.beam)));
      }
      const v = speedOf(racer.k);
      const rear = rearHeld || keys.has('r');
      pad.classList.toggle('rear', rear);
      scene.chase(racer.k, dt, {
        rear,
        fov: 60 + Math.min(14, v * 0.3) + (racer.k.boostT > 0 || racer.k.jetT > 0 ? 6 : 0),
      });
      if (fly !== null) scene.flyover(fly);
      events();
      sound.frame(dt, heard);
      hud(n, dt);
    });
  });

  return {
    update(x: V<'race'>) {
      for (const [id, at] of Object.entries(x.boxes)) racer.boxes[Number(id)] = at;
      goAt = x.goAt;
      drawSkip(x);
    },
    onEvent(e: KartPlayerEvent) {
      const n = now();
      racer.onEvent(e, n);
      if (e.e === 'tick' && e.st) {
        standing = e.st[myIdx] ?? standing;
        // who is home shows how it went: the first cheers, the last one cries
        e.st.forEach((st, i) =>
          scene.mood(view, d.order[i], st[2] ? finishMood(st[1], d.order.length) : null),
        );
      } else if (e.e === 'item') {
        drawItem();
        if (e.got) {
          sound.item();
          say(`${ITEM_ICON[e.got]} ${t(`kart.items.${e.got}.got`)}`);
        }
      } else if (e.e === 'shot') {
        const own = e.h.owner === d.me;
        const from = () => scene.hearAt(track.toWorld(e.h.s, e.h.d, 0.5, newFrame()));
        sound.launch(e.h, n, from, own);
        if (own && e.h.kind === 'oil') say(`🛢️ ${t('kart.hud.oilOut')}`);
        else if (own)
          say(
            `🚀 ${e.h.to ? t('kart.hud.aimed', { name: api.player(e.h.to).name }) : t('kart.hud.noTarget')}`,
          );
      } else if (e.e === 'gone' && e.victim !== d.me) {
        // (the own kart has blown up already: events())
        const k = racer.others.get(e.victim)?.shown;
        if (k && e.kind === 'rocket') sound.boom(scene.boom(k));
        if (e.by !== d.me) return;
        const { name } = api.player(e.victim);
        if (!e.ok) return say(t('kart.hud.missed', { name }));
        sound.gotcha();
        vibrate([20, 40, 60]);
        say(`${ITEM_ICON[e.kind]} ${t(`kart.hud.got.${e.kind}`, { name })}`, 'good');
      } else if (e.e === 'wave') {
        // (the own one started with the button)
        if (e.pid !== d.me) wave(e.pid);
      } else if (e.e === 'shoved' && e.by === d.me) {
        const { name } = api.player(e.victim);
        if (!e.ok) return say(t('kart.hud.missed', { name }));
        sound.gotcha();
        vibrate([20, 40, 60]);
        say(`${ITEM_ICON.shock} ${t('kart.hud.got.shock', { name })}`, 'good');
      } else if (e.e === 'strike') {
        const { by, to } = e.strike;
        if (to === d.me) {
          vibrate([80, 60, 80]);
          say(`🛰️ ${t('kart.hud.strikeOnMe', { name: api.player(by).name })}`, 'bad');
        } else if (by === d.me)
          say(`🛰️ ${t('kart.hud.strikeOn', { name: api.player(to).name })}`, 'good');
      } else if (e.e === 'zapped' && e.by === d.me) {
        const { name } = api.player(e.victim);
        if (!e.ok) return say(t('kart.hud.missed', { name }));
        sound.gotcha();
        vibrate([20, 40, 60]);
        say(`💀 ${t('kart.hud.got.orbital', { name })}`, 'good');
      } else if (e.e === 'fin' && e.pid === d.me) {
        if (e.place > 1) sound.finish();
        vibrate([60, 40, 60, 40, 200]);
        big.textContent = t('kart.hud.finish', { place: e.place });
        big.className = 'kt-big fin';
      }
    },
    onEmote: (pid: string, emote: Emote) => scene.emote(view, pid, emote),
    destroy() {
      alive = false;
      for (const el of [gear, settings, emotes]) render(null, el);
      sound.destroy();
      soundOff();
      scene.destroy();
      wheel?.destroy();
      ping.stop();
      release();
      releaseLayout?.();
      gateOff();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
      if (toastTimer) clearTimeout(toastTimer);
    },
  };
}
