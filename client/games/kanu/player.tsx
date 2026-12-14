import { h } from '/js/common/dom.js';
import { useMemo } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { Dom, PlayerIntro } from '/js/ui/components.js';
import { probeMotion, requestMotion } from '/js/common/motion.js';
import { keepScreenOn } from '/js/common/wakelock.js';
import type { PlayerApi } from '/js/common/api.js';
import type {
  BoatInfo,
  Calibration,
  KanuPlayerEvent,
  KanuPlayerView,
  KanuTypes,
  Vec3,
} from '/shared/games/kanu.js';
import { KANU_FEELS } from '/shared/games/kanu.js';
import {
  PoseCatcher,
  gravityStream,
  paddleStream,
  savedCalibration,
  setCalibration,
  MotionRecorder,
  type CalibStep,
} from './paddle.js';

type Api = PlayerApi<KanuTypes>;
type View = KanuPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kanu/kanu.css');

/** paddling with buttons instead of the sensors (no sensors, or the player chose it) */
let buttons = false;

/** Phone of Kanu-Cup: the calibration, then the phone is a paddle (or two big buttons). */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  keepScreenOn();
  return screenRouter<View, Api, KanuPlayerEvent>(
    root,
    api,
    { intro: screen(Intro), calib, race, result },
    { cls: 'kanu-p' },
  );
}

function teamChip(team: BoatInfo | null, api: Api): HTMLElement | null {
  if (!team) return null;
  return h(
    'div.kn-team',
    { style: { '--team': team.color } },
    h('span.kn-team-name', team.name),
    h(
      'span.kn-team-crew',
      team.crew.map((pid) => api.faceEl(api.player(pid), 22)),
    ),
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  const chip = useMemo(() => teamChip(d.team, api), [d.team]);
  return (
    <PlayerIntro
      game="kanu"
      rules={[1, 2, 3].map((n) => t(`kanu.player.rule${n}`))}
      before={chip && <Dom node={chip} />}
    />
  );
}

// ------------------------------------------------------------------ calibration

const STEPS: CalibStep[] = ['mid', 'left', 'right'];

/**
 * The calibration: hold the phone like a paddle in front of the chest, then at a stroke left, then
 * right – each pose is taken once the phone is held still. Without sensors: buttons.
 */
function calibWidget(api: Api, done: (buttons: boolean) => void) {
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
        'button.btn.big',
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
    stop = gravityStream((tm, g) => {
      any = true;
      const r = catcher.push(tm, g);
      ring.style.setProperty('--p', String(r.progress));
      warn.textContent = r.far ? '' : t('kanu.player.calib.further');
      if (!r.pose) return;
      api.vibrate(60);
      cal[STEPS[step]] = r.pose;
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
          'button.btn.big',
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

function calib(root: HTMLElement, d: V<'calib'>, api: Api) {
  const { t } = api;
  const body = h('div.kn-calib-wrap');
  root.append(h('div.kn-p', teamChip(d.team, api), body));
  let widget: ReturnType<typeof calibWidget> | null = null;

  const readyPanel = () => {
    widget?.destroy();
    widget = null;
    body.replaceChildren(
      h(
        'div.kn-ready',
        api.emojiImg('✅', 48),
        h('div.qp-big', t('kanu.player.ready')),
        h('p.muted', t(buttons ? 'kanu.player.readyButtons' : 'kanu.player.readyMotion')),
        h('p.muted', t('common.watchScreen')),
        h(
          'button.btn.ghost.small',
          {
            onclick: () => {
              api.send({ a: 'recal' });
              setCalibration(null);
              buttons = false;
              calibrate();
            },
          },
          t('kanu.player.again'),
        ),
      ),
    );
  };
  const calibrate = () => {
    widget?.destroy();
    widget = calibWidget(api, (b) => {
      buttons = b;
      api.send({ a: 'ready', buttons: b });
      readyPanel();
    });
    body.replaceChildren(widget.el);
  };
  // calibrated before (an earlier race or game): ready right away
  if (savedCalibration() || buttons) {
    if (!d.ready) api.send({ a: 'ready', buttons });
    readyPanel();
  } else calibrate();
  return {
    destroy: () => widget?.destroy(),
  };
}

// ------------------------------------------------------------------ the race

function fmtTime(ms: number) {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t, vibrate } = api;
  let cur = d;
  let strokes = 0;
  const count = h('span.kn-count', '0');
  const place = h('span.chip.kn-place');
  const togo = h('span.chip.kn-togo');
  const speed = h('span.chip.kn-speed');
  const hint = h('div.kn-hint');
  const big = h('div.kn-big');
  const marker = h('div.kn-marker');
  const gauge = h(
    'div.kn-gauge',
    h('div.kn-gauge-zone.l'),
    h('div.kn-gauge-zone.r'),
    h('div.kn-gauge-mid'),
    marker,
  );
  const sideL = h('button.kn-side.l', { type: 'button' }, h('span', '◀'), t('kanu.player.left'));
  const sideR = h('button.kn-side.r', { type: 'button' }, t('kanu.player.right'), h('span', '▶'));
  const pads = h('div.kn-pads', sideL, sideR);
  const recal = h('button.btn.ghost.small.kn-recal', t('kanu.player.again'));
  // training mode: the player marks the moments the paddle did something else than they did
  const glitch = d.training
    ? h('button.btn.kn-glitch', { type: 'button' }, t('kanu.player.glitch'))
    : null;
  const overlay = h('div.kn-overlay.hidden');
  const wrap = h(
    'div.kn-p.kn-race',
    { style: { '--team': d.team?.color || '#ff4057' } },
    h('div.kn-hud', teamChip(d.team, api), h('div.kn-hud-row', place, togo, speed)),
    big,
    hint,
    gauge,
    h('div.kn-strokes', t('kanu.player.strokes'), ' ', count),
    pads,
    glitch,
    recal,
    overlay,
  );
  root.append(wrap);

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
  const flash = (el: HTMLElement) => {
    el.classList.remove('hit');
    void el.offsetWidth;
    el.classList.add('hit');
  };
  // training mode: the sensors (and what became of them) of the whole race, sent in pieces
  let rec: MotionRecorder | null = null;
  const doStroke = (side: -1 | 1) => {
    if (api.serverNow() < cur.goAt || cur.finished !== null) return;
    api.send({ a: 'stroke', side, p: 1 });
    const btn = wrap.classList.contains('buttons');
    rec?.mark(btn ? (side < 0 ? 'btnL' : 'btnR') : side < 0 ? 'strokeL' : 'strokeR');
    strokes++;
    count.textContent = String(strokes);
    vibrate(25);
    flash(side < 0 ? sideL : sideR);
    flash(gauge.querySelector(side < 0 ? '.kn-gauge-zone.l' : '.kn-gauge-zone.r')!);
  };

  // paddling: the sensors, or buttons (and the keyboard on a desktop)
  let stopSensors: (() => void) | null = null;
  const setMode = () => {
    stopSensors?.();
    stopSensors = null;
    const cal = savedCalibration();
    const useButtons = buttons || !cal;
    wrap.classList.toggle('buttons', useButtons);
    if (!useButtons && cal) stopSensors = paddleStream(cal, { stroke: doStroke, lean: setLean });
  };
  setMode();
  if (d.training)
    rec = new MotionRecorder(
      { buttons: buttons || !savedCalibration(), cal: savedCalibration(), clock: api.serverNow() },
      (piece) => api.send({ a: 'rec', race: d.race, ...piece }),
    );
  if (glitch)
    glitch.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      rec?.mark('glitch');
      vibrate(15);
      flash(glitch);
    });
  const press = (side: -1 | 1) => (e: Event) => {
    e.preventDefault();
    if (!wrap.classList.contains('buttons')) return;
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
      rec?.mark('recal', savedCalibration() ?? undefined);
    });
    overlay.replaceChildren(widget.el);
    overlay.classList.remove('hidden');
  };

  // the countdown and the finish
  let raf = 0;
  let went = false;
  const loop = () => {
    const left = cur.goAt - api.serverNow();
    if (left <= 0 && !went) {
      went = true;
      rec?.mark('go');
    }
    if (cur.finished !== null) {
      big.textContent = t('kanu.player.through', { time: fmtTime(cur.finished) });
      big.className = 'kn-big done';
    } else if (left > 0) {
      big.textContent = String(Math.ceil(left / 1000));
      big.className = 'kn-big count';
    } else if (left > -1200) {
      big.textContent = t('kanu.player.go');
      big.className = 'kn-big go';
    } else big.className = 'kn-big hidden';
    raf = requestAnimationFrame(loop);
  };
  loop();
  togo.textContent = t('kanu.player.togo', { n: d.length });

  return {
    update(nd: V<'race'>) {
      if (nd.finished !== null && cur.finished === null) vibrate([60, 40, 60, 40, 200]);
      cur = nd;
    },
    onEvent(e: KanuPlayerEvent) {
      if (e.e === 'boat') {
        place.textContent = t('kanu.player.place', { n: e.place });
        togo.textContent = t('kanu.player.togo', { n: e.togo });
        speed.textContent = t('kanu.player.speed', { n: (e.v * 3.6).toFixed(0) });
        if (cur.finished !== null) {
          hint.textContent = '';
          hint.className = 'kn-hint';
          return;
        }
        const gate = e.togo < 35;
        const dir = e.aim > 0.12 ? 'r' : e.aim < -0.12 ? 'l' : '';
        hint.className = `kn-hint ${dir}${gate ? ' gate' : ''}`;
        hint.textContent = t(
          dir === 'r'
            ? 'kanu.player.steerRight'
            : dir === 'l'
              ? 'kanu.player.steerLeft'
              : gate
                ? 'kanu.player.gate'
                : 'kanu.player.straight',
        );
      } else if (e.e === 'bump') {
        vibrate(e.kind === 'boom' ? [120, 60, 120] : 70);
        if (e.kind === 'boom') {
          hint.textContent = t('kanu.player.boom');
          hint.className = 'kn-hint boom';
        }
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      rec?.end();
      stopSensors?.();
      widget?.destroy();
      window.removeEventListener('keydown', onKey);
    },
  };
}

// ------------------------------------------------------------------ result

function result(root: HTMLElement, d: V<'result'>, api: Api) {
  const { t } = api;
  const r = d.result;
  // training mode: how paddling felt
  const feelPanel = d.training ? h('div.panel.kn-feel-panel') : null;
  root.append(
    h(
      'div.kn-p.p-center',
      teamChip(d.team, api),
      r
        ? h(
            'div.kn-res',
            h('div.kn-res-place', d.boats > 1 ? `${r.place}.` : r.time !== null ? '🏁' : '⏱'),
            h(
              'div.qp-big',
              r.time !== null
                ? t('kanu.player.through', { time: fmtTime(r.time) })
                : t('kanu.player.short', { n: r.short }),
            ),
            r.pts ? h('div.chip', `+${r.pts}`) : null,
            r.boomHits ? h('p.muted', t('kanu.player.boomHits', { n: r.boomHits })) : null,
          )
        : null,
      feelPanel,
      h('p.muted', t(d.last ? 'kanu.player.lastRace' : 'kanu.player.nextRace')),
    ),
  );
  const draw = (v: V<'result'>) => {
    const tr = v.training;
    if (!tr) return;
    feelPanel!.replaceChildren(
      h('div.kn-feel-q', t('kanu.player.feel')),
      h(
        'div.kn-feel',
        KANU_FEELS.map((f) =>
          h(
            `button.btn.small${tr.feel === f ? '.yellow' : '.ghost'}`,
            { type: 'button', onclick: () => api.send({ a: 'label', race: tr.race, feel: f }) },
            t(`kanu.player.feels.${f}`),
          ),
        ),
      ),
      ...(tr.feel ? [h('div.muted', t('kanu.player.thanks'))] : []),
    );
  };
  draw(d);
  return { update: draw };
}
