/**
 * The paddle on the phone: the calibration and the controls while paddling (gauge, stroke counter,
 * buttons without sensors, "Neu einstellen") – for the race and the training mode.
 */
import { h } from '/js/common/dom.js';
import { AxisOrderCheck, probeMotion, requestMotion } from '/js/common/motion.js';
import type { PlayerApi } from '/js/common/api.js';
import type { ImuSample } from '/shared/bowling-swing.js';
import { PoseCatcher, type Calibration, type KanuTypes, type Vec3 } from '/shared/games/kanu.js';
import {
  paddleSensors,
  paddleStream,
  savedCalibration,
  setCalibration,
  type CalibStep,
} from './paddle.js';

type Api = PlayerApi<KanuTypes>;

/** paddling with buttons instead of the sensors (no sensors, or the player chose it) */
let buttons = false;
export const withButtons = () => buttons;
export const setButtons = (on: boolean) => {
  buttons = on;
};

const STEPS: CalibStep[] = ['mid', 'left', 'right'];

/**
 * The calibration: hold the phone like a paddle in front of the chest, then at a stroke left, then
 * right – each pose is taken once the phone is held still. Without sensors: buttons.
 */
export function calibWidget(api: Api, done: (buttons: boolean) => void) {
  const { t } = api;
  const el = h('div.kn-calib');
  let stop: (() => void) | null = null;
  let gone = false;

  const show = (...kids: (Node | string | null)[]) => {
    el.replaceChildren(...kids.filter((k): k is Node | string => k !== null));
  };
  const buttonsBtn = () =>
    h(
      'button.btn.ghost.small.kn-tobuttons',
      {
        onclick: () => {
          stop?.();
          done(true);
        },
      },
      t('kanu.player.useButtons'),
    );

  const noSensors = (key: string) =>
    show(
      h('div.kn-calib-msg', api.emojiImg('📵', 40), h('p', t(key))),
      h(
        'button.btn.yellow.big',
        {
          onclick: () => done(true),
        },
        t('kanu.player.useButtons'),
      ),
    );

  const begin = () => {
    const cal: Partial<Calibration> = {};
    let step = 0;
    const ring = h('div.kn-ring', h('div.kn-ring-in'));
    const title = h('div.kn-calib-step');
    const text = h('p.kn-calib-text');
    const warn = h('div.kn-calib-warn');
    const pose = h('div.kn-pose');
    const dots = h(
      'div.kn-dots',
      STEPS.map(() => h('span.kn-dot')),
    );
    show(dots, pose, title, text, ring, warn, buttonsBtn());
    let catcher: PoseCatcher;
    const setStep = () => {
      const s = STEPS[step];
      title.textContent = t(`kanu.player.calib.${s}Title`);
      text.textContent = t(`kanu.player.calib.${s}`);
      pose.className = `kn-pose ${s}`;
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i <= step));
      const away = [cal.mid, cal.left].filter((v): v is Vec3 => !!v);
      catcher = new PoseCatcher(away);
    };
    setStep();
    let any = false;
    // the way from pose to pose also shows how this browser orders the gyro's axes
    const order = new AxisOrderCheck();
    let way: ImuSample[] = [];
    stop = paddleSensors((s) => {
      any = true;
      way.push(s);
      const r = catcher.push(s.t, [s.ax, s.ay, s.az]);
      ring.style.setProperty('--p', String(r.progress));
      warn.textContent = r.far ? '' : t('kanu.player.calib.further');
      if (!r.pose) return;
      api.vibrate(60);
      cal[STEPS[step]] = r.pose;
      if (step > 0) order.add(way);
      way = [];
      step++;
      if (step < STEPS.length) return setStep();
      stop?.();
      stop = null;
      setCalibration(cal as Calibration);
      done(false);
    });
    // nothing from the sensors after a while: buttons
    setTimeout(() => {
      if (!any && !gone) {
        stop?.();
        noSensors('kanu.player.noSensors');
      }
    }, 2500);
  };

  const start = async () => {
    const s = await probeMotion();
    if (gone) return;
    if (s === 'ask')
      return show(
        h('p.kn-calib-text', t('kanu.player.allowText')),
        h(
          'button.btn.yellow.big',
          {
            onclick: async () => {
              const r = await requestMotion();
              if (r === 'ok') begin();
              else noSensors('kanu.player.denied');
            },
          },
          t('kanu.player.allow'),
        ),
        buttonsBtn(),
      );
    if (s === 'insecure') return noSensors('kanu.player.insecure');
    if (s !== 'ok') return noSensors('kanu.player.noSensors');
    begin();
  };
  start();
  return {
    el,
    destroy() {
      gone = true;
      stop?.();
    },
  };
}

/**
 * The paddle while paddling: sends the strokes (while `active()`) and the lean to the server.
 * `onStroke` and `onRecal` (a new calibration) are for the recording of the training mode.
 */
export function paddleControls(
  api: Api,
  on: {
    active(): boolean;
    onStroke?(side: -1 | 1, byButton: boolean): void;
    onRecal?(): void;
  },
) {
  const { t, vibrate } = api;
  let strokes = 0;
  const count = h('span.kn-count', '0');
  const marker = h('div.kn-marker');
  const zoneL = h('div.kn-gauge-zone.l');
  const zoneR = h('div.kn-gauge-zone.r');
  const gauge = h('div.kn-gauge', zoneL, zoneR, h('div.kn-gauge-mid'), marker);
  const sideL = h(
    'button.btn.kn-side.l',
    { type: 'button' },
    h('span', '◀'),
    t('kanu.player.left'),
  );
  const sideR = h(
    'button.btn.kn-side.r',
    { type: 'button' },
    t('kanu.player.right'),
    h('span', '▶'),
  );
  const recal = h('button.btn.ghost.small.kn-recal', t('kanu.player.again'));
  const overlay = h('div.kn-overlay.hidden');
  const el = h(
    'div.kn-paddle',
    gauge,
    h('div.kn-strokes', t('kanu.player.strokes'), ' ', count),
    h('div.kn-pads', sideL, sideR),
    recal,
    overlay,
  );

  let lastLean = 0;
  let leanAt = 0;
  const setLean = (v: number) => {
    marker.style.left = `${50 + (Math.max(-1.3, Math.min(1.3, v)) / 1.3) * 50}%`;
    const now = performance.now();
    if (Math.abs(v - lastLean) < 0.08 || now - leanAt < 100) return;
    lastLean = v;
    leanAt = now;
    api.send({ a: 'lean', v });
  };
  const flash = (x: HTMLElement) => {
    x.classList.remove('hit');
    void x.offsetWidth;
    x.classList.add('hit');
  };
  const byButtons = () => el.classList.contains('buttons');
  /** A stroke began (sensors) or was made (button). */
  const showStroke = (side: -1 | 1) => {
    on.onStroke?.(side, byButtons());
    strokes++;
    count.textContent = String(strokes);
    vibrate(25);
    flash(side < 0 ? sideL : sideR);
    flash(side < 0 ? zoneL : zoneR);
  };

  const doStroke = (side: -1 | 1) => {
    if (!on.active()) return;
    api.send({ a: 'stroke', side, p: 1 });
    showStroke(side);
  };
  const doPull = (side: -1 | 1, d: number, start: boolean) => {
    if (!on.active()) return;
    api.send({ a: 'pull', side, d, start });
    if (start) showStroke(side);
  };

  // paddling: the sensors, or buttons (and the keyboard on a desktop)
  let stopSensors: (() => void) | null = null;
  const setMode = () => {
    stopSensors?.();
    stopSensors = null;
    const cal = savedCalibration();
    const useButtons = buttons || !cal;
    el.classList.toggle('buttons', useButtons);
    if (!useButtons && cal) stopSensors = paddleStream(cal, { pull: doPull, lean: setLean });
  };
  setMode();
  const press = (side: -1 | 1) => (e: Event) => {
    e.preventDefault();
    if (!byButtons()) return;
    setLean(side);
    doStroke(side);
    setTimeout(() => setLean(0), 180);
  };
  sideL.addEventListener('pointerdown', press(-1));
  sideR.addEventListener('pointerdown', press(1));
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'a' || k === 'arrowleft') press(-1)(e);
    else if (k === 'd' || k === 'arrowright') press(1)(e);
  };
  window.addEventListener('keydown', onKey);

  let widget: ReturnType<typeof calibWidget> | null = null;
  recal.onclick = () => {
    stopSensors?.();
    stopSensors = null;
    widget?.destroy();
    widget = calibWidget(api, (b) => {
      buttons = b;
      widget?.destroy();
      widget = null;
      overlay.classList.add('hidden');
      setMode();
      on.onRecal?.();
    });
    overlay.replaceChildren(widget.el);
    overlay.classList.remove('hidden');
  };
  return {
    el,
    destroy() {
      stopSensors?.();
      widget?.destroy();
      window.removeEventListener('keydown', onKey);
    },
  };
}
