import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { timerBar } from './timer.js';
import {
  axisOrder,
  motionState,
  motionStream,
  onMotionChange,
  probeMotion,
  requestMotion,
  setAxisOrder,
} from '/js/common/motion.js';
import { AXIS_ORDERS, G, type ImuSample, type RawSample } from '/shared/bowling-swing.js';
import {
  STILL_RATE,
  SwingSession,
  headingDiff,
  headingOf,
  orderErrors,
  qconj,
  qrot,
  stanceOf,
  type GolfSwing,
  type SwingEvent,
  type V3,
} from '/shared/golf-swing.js';
import {
  CALIB_SWINGS,
  CLUBS,
  FULL_RATE,
  PUTTER,
  toParText,
  type GolfCard,
  type GolfMsg,
  type GolfPlayerView,
  type GolfTypes,
  type PoseState,
  type ShotLite,
  type ShotWhy,
} from '/shared/games/golf.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<GolfTypes>;
type View = GolfPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/golf/golf.css');

// ------------------------------------------------------------------ the saved calibration

const CALIB_KEY = 'pp_golf_calib';

/** What the calibration found out about this phone and its player (kept on the phone). */
interface Calib {
  v: 1;
  /** swing axis in phone coordinates at the address (+ = backswing) */
  axis: V3;
  /** degrees of the calibration backswing */
  top: number;
  lefty: boolean;
  /** the target direction in phone coordinates at the address */
  target: V3;
  /** compass heading of the target at the calibration (null: no usable compass) */
  heading: number | null;
}

function loadCalib(): Calib | null {
  try {
    const c = JSON.parse(localStorage.getItem(CALIB_KEY) || 'null');
    if (c?.v === 1 && Array.isArray(c.axis) && Array.isArray(c.target)) return c as Calib;
  } catch {
    // no storage or broken: calibrate again
  }
  return null;
}
let calib: Calib | null = loadCalib();
function saveCalib(c: Calib) {
  calib = c;
  try {
    localStorage.setItem(CALIB_KEY, JSON.stringify(c));
  } catch {
    // only for this page
  }
}

// ------------------------------------------------------------------ the compass

interface Orient {
  alpha: number;
  beta: number;
  gamma: number;
  at: number;
}
let orient: Orient | null = null;
let compassUsers = 0;
let compassStop: (() => void) | null = null;

/** Listens to the absolute orientation (Android: deviceorientationabsolute, iOS: webkitCompassHeading). */
function useCompass(): () => void {
  if (compassUsers++ === 0) {
    const absolute = 'ondeviceorientationabsolute' in window;
    const name = absolute ? 'deviceorientationabsolute' : 'deviceorientation';
    const fn = (e: Event) => {
      const o = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let alpha = o.alpha;
      if (typeof o.webkitCompassHeading === 'number') alpha = 360 - o.webkitCompassHeading;
      else if (!absolute && !o.absolute) return;
      if (alpha == null || o.beta == null || o.gamma == null) return;
      orient = { alpha, beta: o.beta, gamma: o.gamma, at: performance.now() };
    };
    window.addEventListener(name, fn);
    compassStop = () => window.removeEventListener(name, fn);
  }
  return () => {
    if (--compassUsers === 0) {
      compassStop?.();
      compassStop = null;
      orient = null;
    }
  };
}
const freshOrient = () => (orient && performance.now() - orient.at < 600 ? orient : null);

/** Mean of headings (degrees) and how far they spread. */
function headingStats(hs: number[]): { mean: number; spread: number } | null {
  if (hs.length < 3) return null;
  const x = hs.reduce((s, a) => s + Math.cos((a * Math.PI) / 180), 0);
  const y = hs.reduce((s, a) => s + Math.sin((a * Math.PI) / 180), 0);
  const mean = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const spread = Math.max(...hs.map((a) => Math.abs(headingDiff(a, mean))));
  return { mean, spread };
}

// ------------------------------------------------------------------ helpers

const calm = (s: ImuSample) =>
  Math.hypot(s.gx, s.gy, s.gz) < STILL_RATE && Math.abs(Math.hypot(s.ax, s.ay, s.az) - G) < 1.2;

/** A hint (and the iOS "allow" button) when the sensors can't be used. */
function sensorHint(api: Api, onChange?: () => void): HTMLElement | null {
  const s = motionState();
  if (s === 'ok' || s === 'unknown') return null;
  return h(
    'div.panel.gf-sensor',
    h('div', api.t(`golf.player.sensors.${s}`)),
    s === 'ask'
      ? h(
          'button.btn.yellow',
          {
            onclick: async () => {
              api.vibrate(10);
              await requestMotion();
              onChange?.();
            },
          },
          api.t('golf.player.sensors.allow'),
        )
      : null,
  );
}

/** Pointer down/up on an element (touch and mouse), with a cleanup. */
function press(el: HTMLElement, down: () => void, up: () => void): () => void {
  const d = (e: Event) => {
    e.preventDefault();
    down();
  };
  const u = (e: Event) => {
    e.preventDefault();
    up();
  };
  el.addEventListener('pointerdown', d);
  el.addEventListener('pointerup', u);
  el.addEventListener('pointercancel', u);
  el.addEventListener('pointerleave', u);
  return () => {
    el.removeEventListener('pointerdown', d);
    el.removeEventListener('pointerup', u);
    el.removeEventListener('pointercancel', u);
    el.removeEventListener('pointerleave', u);
  };
}

/** The big round grip the thumb rests on. */
function gripEl(): HTMLElement {
  return h('div.gf-grip', h('div.gf-grip-ring'), h('div.gf-grip-dot'));
}

function setGrip(el: HTMLElement, state: 'idle' | 'settle' | 'ready' | 'swing' | 'done') {
  el.className = `gf-grip ${state}`;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Face and path in words. */
function faceText(api: Api, s: GolfSwing): string {
  const f = Math.round(s.face);
  if (Math.abs(f) <= 1) return api.t('golf.shot.faceSquare');
  return api.t(f > 0 ? 'golf.shot.faceOpen' : 'golf.shot.faceClosed', { n: Math.abs(f) });
}
function pathText(api: Api, s: GolfSwing): string {
  const p = Math.round(s.path);
  if (Math.abs(p) <= 1) return api.t('golf.shot.pathSquare');
  // for a left-hander "from the inside" points to the left
  const inside = s.lefty ? p < 0 : p > 0;
  return api.t(inside ? 'golf.shot.pathIn' : 'golf.shot.pathOut', { n: Math.abs(p) });
}

// ------------------------------------------------------------------ mount

/** Phone of Golf: the phone is the club. */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  return screenRouter<View, Api>(
    root,
    api,
    { calib: calibScreen, wait, turn, shot },
    { cls: 'gf-p' },
  );
}

// ------------------------------------------------------------------ the range (calibration + warm-up)

/** What went wrong, in words: how far off, the main reasons and what to do about them. */
function whyEl(api: Api, why: ShotWhy | null, putt: boolean): HTMLElement | null {
  if (!why) return null;
  const { t } = api;
  const parts: string[] = [];
  const unit = (m: number) => (putt ? Math.round(m * 100) : Math.round(m));
  const sideTol = putt ? 0.3 : 3;
  const longTol = putt ? 0.3 : 8;
  if (Math.abs(why.side) >= sideTol)
    parts.push(
      t(
        `golf.miss.${putt ? 'put' : ''}${why.side > 0 ? (putt ? 'Right' : 'right') : putt ? 'Left' : 'left'}`,
        { n: unit(Math.abs(why.side)) },
      ),
    );
  if (Math.abs(why.long) >= longTol)
    parts.push(
      t(
        `golf.miss.${putt ? 'put' : ''}${why.long > 0 ? (putt ? 'Long' : 'long') : putt ? 'Short' : 'short'}`,
        { n: unit(Math.abs(why.long)) },
      ),
    );
  return h(
    'div.gf-why',
    parts.length ? h('div.gf-why-miss', parts.join(' · ')) : null,
    why.reasons.map((r) => {
      const tip = t(`golf.tip.${r.k}`);
      return h(
        `div.gf-why-r${r.k === 'good' ? '.good' : ''}`,
        h('div.gf-why-k', t(`golf.why.${r.k}`, { n: r.n ?? 0 })),
        tip ? h('div.gf-why-tip', `→ ${tip}`) : null,
      );
    }),
  );
}

function calibScreen(root: HTMLElement, d: V<'calib'>, api: Api) {
  const { t } = api;
  const box = h('div.gf-range');
  root.append(box);
  let cur = d;
  let cleanup: () => void = () => {};
  let redo = false;
  let pad: SwingPad | null = null;

  const show = () => {
    cleanup();
    cleanup = () => {};
    pad = null;
    clear(box);
    const s = motionState();
    if (s === 'unknown') {
      box.append(h('div.big.blink', '…'));
      return;
    }
    if (s !== 'ok') {
      // no sensors: the swing meter
      box.append(
        api.emojiImg('⛳', 64),
        ...[sensorHint(api, show)].filter((x): x is HTMLElement => !!x),
        h('div.panel.gf-text', t('golf.calib.meter')),
        cur.done
          ? h('div.gf-text', t('golf.range.readyWait'))
          : h(
              'button.btn.yellow',
              {
                onclick: () => {
                  api.send({ a: 'progress', n: 0, cal: true, meter: true });
                  api.send({ a: 'calib', lefty: false, sensors: false });
                },
              },
              t('golf.calib.meterGo'),
            ),
      );
      return;
    }
    const mode = !calib || redo ? 'calib' : 'practice';
    pad = swingPad(box, api, mode, cur, {
      calibrated(c) {
        saveCalib(c);
        redo = false;
        show();
      },
      redo() {
        redo = true;
        show();
      },
    });
    cleanup = pad.destroy;
  };
  const off = onMotionChange(show);
  show();
  // a phone that is calibrated already tells the TV so
  if (calib) api.send({ a: 'progress', n: CALIB_SWINGS, cal: true });
  return {
    update(x: V<'calib'>) {
      cur = x;
      pad?.update(x);
      if (motionState() !== 'ok' && x.done) show();
    },
    destroy() {
      off();
      cleanup();
    },
  };
}

interface SwingPad {
  update(x: V<'calib'>): void;
  destroy(): void;
}

/**
 * The phone on the range. It is built to be read at a glance – while swinging nobody looks at
 * the screen; the TV shows the steps. The grip turns green and the phone buzzes when the address
 * is taken, buzzes twice after the swing.
 *
 * 'calib': three swings, from which the phone learns the swing axis, the handedness, the browser's
 * gyro axis order and the target's compass heading. 'practice': warm-up shots with any club, the
 * result (and why) on the screen, the ready button.
 */
function swingPad(
  box: HTMLElement,
  api: Api,
  mode: 'calib' | 'practice',
  first: V<'calib'>,
  on: { calibrated(c: Calib): void; redo(): void },
): SwingPad {
  const { t, vibrate } = api;
  const send = (m: GolfMsg) => api.send(m);
  let cur = first;
  let club = 0;
  const big = h('div.gf-bigstate');
  const grip = gripEl();
  const dots = h(
    'div.gf-steps',
    Array.from({ length: CALIB_SWINGS }, () => h('span.gf-step')),
  );
  const result = h('div.gf-result');
  const clubName = h('div.gf-clubname');
  const clubShort = h('div.gf-clubshort');
  const drawClub = () => {
    clubShort.textContent = CLUBS[club].short;
    clubName.textContent = t(`golf.club.${CLUBS[club].id}`);
  };
  const stepClub = (dir: number) => {
    if (ses) return;
    const next = Math.max(0, Math.min(PUTTER - 1, club + dir));
    if (next === club) return vibrate(30);
    club = next;
    vibrate(8);
    drawClub();
  };
  const readyBtn = h('button.btn.yellow.gf-ready', t('golf.range.readyBtn'));
  const redoBtn = h('button.btn.ghost.small', t('golf.calib.redo'));
  readyBtn.onclick = () => {
    if (!calib || cur.done) return;
    vibrate(20);
    send({ a: 'calib', lefty: calib.lefty, sensors: true });
  };
  redoBtn.onclick = () => on.redo();

  if (mode === 'calib') {
    box.append(h('div.gf-range-title', t('golf.calib.title')), big, grip, dots, result);
  } else {
    box.append(
      h('div.gf-range-title', t('golf.range.title')),
      big,
      grip,
      result,
      h(
        'div.gf-row',
        h('button.btn.gf-arrow', { onclick: () => stepClub(-1), 'aria-label': '◀' }, '◀'),
        h('div.gf-club', clubShort, clubName),
        h('button.btn.gf-arrow', { onclick: () => stepClub(1), 'aria-label': '▶' }, '▶'),
      ),
      readyBtn,
      redoBtn,
    );
    drawClub();
  }

  const setBig = (text: string, cls = '') => {
    big.className = `gf-bigstate ${cls}`;
    big.textContent = text;
  };
  const drawReady = () => {
    readyBtn.disabled = cur.done;
    readyBtn.textContent = t(cur.done ? 'golf.range.readyWait' : 'golf.range.readyBtn');
    readyBtn.classList.toggle('done', cur.done);
  };
  let lastShown = 0;
  const drawResult = () => {
    if (mode !== 'practice') return;
    const p = cur.last;
    if (!p || p.id === lastShown) return;
    lastShown = p.id;
    clear(result).append(
      h(
        'div.gf-result-big',
        `${p.carry} m`,
        h('span.muted', ` · ${t('golf.range.goal', { n: CLUBS[p.club].carry })}`),
      ),
      ...[whyEl(api, p.why, false)].filter((x): x is HTMLElement => !!x),
    );
  };

  // ---- the calibration's learning
  interface Learnt {
    axis: V3;
    up: V3;
    top: number;
    lefty: boolean;
  }
  const swings: Learnt[] = [];
  const orients: Orient[] = [];
  const orderErr = new Map<string, number>();
  const buf: ImuSample[] = [];
  let ses: SwingSession | null = null;
  let startedAt = 0;
  let lastPose = 0;
  const offCompass = useCompass();
  const pose = (th: number, st: PoseState) => send({ a: 'pose', th, st });

  const drawDots = () =>
    dots.querySelectorAll('.gf-step').forEach((el, i) => {
      el.classList.toggle('ok', i < swings.length);
      el.classList.toggle('on', i === swings.length);
    });
  const idle = () => {
    setGrip(grip, 'idle');
    setBig(t('golf.calib.start'));
  };

  /** The browser's gyro axis order: only the right one turns gravity as the accelerometer saw it. */
  const checkOrder = (from: number): boolean => {
    const raw: RawSample[] = buf
      .filter((s) => s.t >= from && s.raw)
      .map((s) => ({
        t: s.t,
        alpha: s.raw![0],
        beta: s.raw![1],
        gamma: s.raw![2],
        ax: s.ax,
        ay: s.ay,
        az: s.az,
      }));
    if (raw.length < 10) return false;
    const err = orderErrors(raw, AXIS_ORDERS);
    for (const o of AXIS_ORDERS) orderErr.set(o, (orderErr.get(o) ?? 0) + (err[o] ?? 999));
    const ranked = AXIS_ORDERS.map((o) => [o, orderErr.get(o)!] as const).sort(
      (a, b) => a[1] - b[1],
    );
    const [best, second] = ranked;
    if (best[0] !== axisOrder() && second[1] > best[1] * 1.8 + 5) {
      setAxisOrder(best[0]);
      return true;
    }
    return false;
  };

  const learnt = (): Calib => {
    let axis: V3 = [0, 0, 0];
    let up: V3 = [0, 0, 0];
    const a0 = swings[0].axis;
    for (const s of swings) {
      const sign = Math.sign(s.axis[0] * a0[0] + s.axis[1] * a0[1] + s.axis[2] * a0[2]) || 1;
      axis = [axis[0] + s.axis[0] * sign, axis[1] + s.axis[1] * sign, axis[2] + s.axis[2] * sign];
      up = [up[0] + s.up[0], up[1] + s.up[1], up[2] + s.up[2]];
    }
    const la = Math.hypot(...axis) || 1;
    axis = [axis[0] / la, axis[1] / la, axis[2] / la];
    const st = stanceOf(up, axis);
    const lefty = swings.filter((s) => s.lefty).length * 2 > swings.length;
    const top = Math.round(swings.reduce((a, s) => a + s.top, 0) / swings.length);
    const target = st?.target ?? [0, 1, 0];
    const hs = orients
      .map((o) => headingOf(target, o.alpha, o.beta, o.gamma))
      .filter((x): x is number => x !== null);
    const stats = headingStats(hs);
    return {
      v: 1,
      axis,
      top,
      lefty,
      target,
      heading: stats && stats.spread < 10 ? stats.mean : null,
    };
  };

  const onDone = () => {
    const s = ses!;
    ses = null;
    pose(0, 'idle');
    const r = s.result();
    const topDeg = (s.thetaMax * 180) / Math.PI;
    if (!r) {
      setGrip(grip, 'idle');
      setBig(t('golf.calib.noShot'), 'err');
      vibrate([40, 30, 40]);
      return;
    }
    if (mode === 'practice') {
      setGrip(grip, 'idle');
      setBig(t('golf.turn.measuring'), 'go');
      vibrate([30, 40, 80]);
      send({ a: 'practice', club, swing: r.swing, trace: r.trace });
      return;
    }
    // the calibration: every good swing is also a ball on the range
    if (!s.axis || topDeg < 60) {
      setGrip(grip, 'idle');
      setBig(t('golf.calib.small'), 'err');
      vibrate([40, 30, 40]);
      return;
    }
    if (checkOrder(startedAt)) {
      setGrip(grip, 'idle');
      setBig(t('golf.calib.axes'), 'err');
      return;
    }
    send({ a: 'practice', club: 0, swing: r.swing, trace: r.trace });
    const inv = qconj(s.q0);
    swings.push({
      axis: qrot(inv, s.axis),
      up: qrot(inv, [0, 0, 1]),
      top: topDeg,
      lefty: r.swing.lefty,
    });
    drawDots();
    const done = swings.length >= CALIB_SWINGS;
    send({ a: 'progress', n: swings.length, cal: done });
    if (done) {
      vibrate([40, 40, 40, 40, 160]);
      on.calibrated(learnt());
      return;
    }
    vibrate([30, 40, 80]);
    idle();
  };

  const stop = motionStream((s) => {
    buf.push(s);
    if (buf.length > 3000) buf.splice(0, 1000);
    if (!ses) return;
    if (ses.state === 'address' && calm(s)) {
      const o = freshOrient();
      if (o && orients.length < 400) orients.push(o);
    }
    for (const e of ses.push(s)) {
      if (e === 'address') {
        setGrip(grip, 'ready');
        setBig(t('golf.turn.address'), 'go');
        vibrate(60);
      } else if (e === 'back') {
        setGrip(grip, 'swing');
        setBig(t('golf.turn.back'), 'live');
      } else if (e === 'top') setBig(t('golf.turn.down'), 'live');
      else if (e === 'waggle') {
        setGrip(grip, 'ready');
        setBig(t('golf.turn.waggle'), 'err');
      } else if (e === 'done') {
        onDone();
        return;
      }
    }
    // the club on the TV, live
    if (ses && s.t - lastPose > 60) {
      lastPose = s.t;
      pose(
        ses.deg,
        ses.state === 'settling' ? 'settle' : ses.state === 'address' ? 'address' : 'swing',
      );
    }
  });

  const offPress = press(
    grip,
    () => {
      if (ses) return;
      startedAt = buf[buf.length - 1]?.t ?? 0;
      ses = new SwingSession(
        buf.slice(-12),
        mode === 'practice' && calib
          ? { axis: calib.axis, top: calib.top }
          : { axis: null, top: 200 },
      );
      setGrip(grip, 'settle');
      setBig(t('golf.turn.settle'), 'live');
      pose(0, 'settle');
      vibrate(10);
    },
    () => {
      if (ses?.lift()) {
        ses = null;
        pose(0, 'idle');
        idle();
      }
    },
  );

  drawDots();
  idle();
  drawReady();
  drawResult();
  return {
    update(x) {
      cur = x;
      drawReady();
      drawResult();
    },
    destroy() {
      stop();
      offPress();
      offCompass();
    },
  };
}

// ------------------------------------------------------------------ waiting

function cardEl(api: Api, card: GolfCard, par: number[] | null = null): HTMLElement {
  return h(
    'div.gf-card',
    card.holes.map((s, i) =>
      h(
        `span.gf-cell${s === null ? '' : par && s < par[i] ? '.under' : par && s > par[i] ? '.over' : ''}`,
        s === null ? '·' : String(s),
      ),
    ),
    h('span.gf-cell.tot', `${card.total} (${toParText(card.toPar)})`),
  );
}

function wait(root: HTMLElement, d: V<'wait'>, api: Api) {
  const { t, faceEl } = api;
  const box = h('div.p-center.gf-wait');
  root.append(box);
  const draw = (x: V<'wait'>) => {
    clear(box);
    if (x.done) box.append(api.emojiImg('🏁', 64), h('div.big', t('golf.player.done')));
    else if (x.turn) {
      const p = api.player(x.turn);
      // with a shot to read, who is up is only a line
      if (x.last)
        box.append(h('div.gf-waitline', faceEl(p, 28), t('golf.player.wait', { name: p.name })));
      else box.append(faceEl(p, 64), h('div.big', t('golf.player.wait', { name: p.name })));
    } else box.append(api.emojiImg('⛳', 64));
    box.append(h('div.muted', t('golf.turn.hole', { n: x.hole + 1, par: x.par })));
    // the own last shot stays readable until the next turn: what went wrong is the point
    if (x.last)
      box.append(
        h(
          'div.gf-lastshot',
          h('div.gf-lastshot-k', t('golf.player.lastShot')),
          shotEl(api, x.last),
        ),
      );
    if (x.ball && !x.done && !x.last)
      box.append(
        h(
          'div.gf-facts',
          h('span.chip', t(`golf.lie.${x.ball.lie}`)),
          h('span.chip', t('golf.shot.strokes', { n: x.ball.strokes })),
        ),
      );
    box.append(cardEl(api, x.card));
    const hint = sensorHint(api, () => draw(x));
    if (hint) box.append(hint);
  };
  draw(d);
  return { update: draw };
}

// ------------------------------------------------------------------ the shot

function turn(root: HTMLElement, d: V<'turn'>, api: Api) {
  const { t, vibrate } = api;
  const send = (m: GolfMsg) => api.send(m);
  let cur = d;
  const bar = timerBar();
  bar.set(d.turn.endsAt);

  // club and aim
  let club = d.turn.club;
  let manual = 0;
  let stance = 0;
  const clubName = h('div.gf-clubname');
  const clubShort = h('div.gf-clubshort');
  const clubRec = h('div.gf-rec');
  const drawClub = () => {
    clubShort.textContent = CLUBS[club].short;
    clubName.textContent = t(`golf.club.${CLUBS[club].id}`);
    clubRec.textContent = club === cur.turn.recommended ? t('golf.turn.rec') : '';
  };
  const stepClub = (dir: number) => {
    if (busy()) return;
    const next = Math.max(0, Math.min(CLUBS.length - 1, club + dir));
    if (next === club) return vibrate(30);
    club = next;
    vibrate(8);
    drawClub();
    drawAim();
    send({ a: 'club', club });
  };
  const aimVal = h('div.gf-aimval');
  const aimSub = h('div.gf-aimsub');
  let lastAimSent = 0;
  const total = () => Math.max(-45, Math.min(45, manual + stance));
  const drawAim = () => {
    const a = Math.round(total());
    // the base direction is the pin when this club can reach it, else the middle of the fairway
    const c = CLUBS[club];
    const toPin = c.putter || cur.turn.dist <= c.carry * 1.08;
    const goal = t(toPin ? 'golf.turn.atPin' : 'golf.turn.atFairway');
    aimVal.textContent =
      a === 0 ? goal : t(a > 0 ? 'golf.turn.aimRight' : 'golf.turn.aimLeft', { n: Math.abs(a) });
    aimVal.classList.toggle('off', a !== 0);
    aimSub.textContent =
      cur.compass && calib?.heading != null
        ? t('golf.turn.compass', { d: signed(Math.round(stance)) })
        : '';
  };
  const pushAim = (force = false) => {
    const a = Math.round(total() * 2) / 2;
    if (!force && Math.abs(a - lastAimSent) < 0.5) return;
    lastAimSent = a;
    send({ a: 'aim', aim: a });
  };
  const stepAim = (dir: number) => {
    if (busy()) return;
    manual = Math.max(-45, Math.min(45, manual + dir));
    vibrate(5);
    drawAim();
    pushAim(true);
  };
  /** a button that repeats while held */
  const repeatBtn = (label: string, aria: string, fn: () => void) => {
    let timer = 0;
    const b = h('button.btn.gf-arrow', { 'aria-label': aria }, label);
    const stopRep = () => {
      clearTimeout(timer);
      timer = 0;
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fn();
      const loop = (ms: number) => {
        timer = window.setTimeout(() => {
          fn();
          loop(Math.max(50, ms * 0.8));
        }, ms);
      };
      loop(350);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
      b.addEventListener(ev, stopRep);
    return b;
  };

  const status = h('div.gf-status');
  const grip = gripEl();
  const pad = h('div.gf-pad', grip);
  const putt = () => club === PUTTER;
  const head = h(
    'div.gf-top',
    h(
      'div.gf-facts',
      h('span.chip', t('golf.turn.hole', { n: d.hole + 1, par: d.par })),
      h('span.chip', t('golf.turn.stroke', { n: d.turn.strokes + 1 })),
      h('span.chip', t(`golf.lie.${d.turn.lie}`)),
    ),
    h(
      'div.gf-dist',
      t('golf.turn.dist', { n: Math.round(d.turn.dist) }),
      d.wind.speed > 0.5
        ? h('span.gf-wind', { style: { '--dir': `${d.wind.dir}deg` } }, '➤', ` ${d.wind.speed} m/s`)
        : null,
    ),
  );
  root.append(
    h(
      'div.g-col.gf-turn',
      head,
      bar.el,
      h(
        'div.gf-row',
        h('button.btn.gf-arrow', { onclick: () => stepClub(-1), 'aria-label': '◀' }, '◀'),
        h('div.gf-club', clubShort, clubName, clubRec),
        h('button.btn.gf-arrow', { onclick: () => stepClub(1), 'aria-label': '▶' }, '▶'),
      ),
      h(
        'div.gf-row',
        repeatBtn('◀', t('golf.turn.left'), () => stepAim(-1)),
        h(
          'div.gf-aim',
          {
            // a tap on the direction: straight at the goal again
            onclick: () => {
              if (busy() || manual === 0) return;
              manual = 0;
              vibrate(8);
              drawAim();
              pushAim(true);
            },
          },
          h('div.lbl', t('golf.turn.aim')),
          aimVal,
          aimSub,
        ),
        repeatBtn('▶', t('golf.turn.right'), () => stepAim(1)),
      ),
      pad,
      status,
    ),
  );
  drawClub();
  drawAim();

  let shot = false;
  let swinging = false;
  const busy = () => shot || swinging;
  const nudge = () =>
    api.attention(shot || swinging ? null : { key: cur.key, endsAt: cur.turn.endsAt, turn: true });
  const setStatus = (text: string, cls = '') => {
    status.className = `gf-status ${cls}`;
    status.textContent = text;
  };
  const pose = (th: number, st: PoseState) => send({ a: 'pose', th, st });

  let cleanup: () => void = () => {};
  const setup = () => {
    cleanup();
    root.querySelector('.gf-sensor')?.remove();
    const s = motionState();
    const hint = sensorHint(api, setup);
    if (hint) pad.after(hint);
    if (s === 'ok') cleanup = motionMode();
    else if (s === 'unknown' || s === 'ask') {
      setStatus('');
      cleanup = () => {};
    } else cleanup = meterMode();
  };
  const offState = onMotionChange(() => setup());

  /** The real thing: thumb on the grip, hold still (address), swing. */
  function motionMode(): () => void {
    pad.classList.remove('meter');
    setGrip(grip, 'idle');
    setStatus(t('golf.turn.press'));
    const recent: ImuSample[] = [];
    let ses: SwingSession | null = null;
    let lastPose = 0;
    const offCompass = cur.compass && calib?.heading != null ? useCompass() : () => {};
    let lastHeadingAt = 0;
    const stop = motionStream((x) => {
      recent.push(x);
      if (recent.length > 30) recent.shift();
      // aim by the stance: while the phone is still at the address, its compass heading
      if (
        cur.compass &&
        calib?.heading != null &&
        x.t - lastHeadingAt > 150 &&
        (!ses || ses.state === 'address' || ses.state === 'settling') &&
        calm(x)
      ) {
        const o = freshOrient();
        const hd = o ? headingOf(calib.target, o.alpha, o.beta, o.gamma) : null;
        if (hd !== null) {
          lastHeadingAt = x.t;
          const want = Math.max(-30, Math.min(30, headingDiff(hd, calib.heading)));
          stance += (want - stance) * 0.35;
          drawAim();
          pushAim();
        }
      }
      if (!ses || shot) return;
      for (const e of ses.push(x)) {
        if (e === 'address') {
          setGrip(grip, 'ready');
          setStatus(t('golf.turn.address'), 'go');
          vibrate(35);
        } else if (e === 'back') {
          swinging = true;
          nudge();
          setGrip(grip, 'swing');
          setStatus(t('golf.turn.back'), 'live');
        } else if (e === 'top') setStatus(t('golf.turn.down'), 'live');
        else if (e === 'waggle') {
          swinging = false;
          setGrip(grip, 'ready');
          setStatus(t('golf.turn.waggle'), 'err');
        } else if (e === 'done' && ses) {
          const r = ses.result();
          if (!r) {
            swinging = false;
            ses = null;
            setGrip(grip, 'idle');
            setStatus(t('golf.calib.noShot'), 'err');
            pose(0, 'idle');
            continue;
          }
          shot = true;
          setGrip(grip, 'done');
          setStatus(t('golf.turn.measuring'), 'go');
          send({ a: 'swing', swing: r.swing, trace: r.trace });
          vibrate([30, 40, 80]);
          nudge();
        }
      }
      // the club for the TV, live
      if (ses && !shot && x.t - lastPose > 60) {
        lastPose = x.t;
        const st: PoseState =
          ses.state === 'settling' ? 'settle' : ses.state === 'address' ? 'address' : 'swing';
        pose(ses.deg, st);
      }
    });
    const offPress = press(
      grip,
      () => {
        if (shot || ses) return;
        ses = new SwingSession(recent, { axis: calib?.axis ?? null, top: calib?.top ?? 200 });
        setGrip(grip, 'settle');
        setStatus(t('golf.turn.settle'), 'live');
        pose(0, 'settle');
        vibrate(10);
      },
      () => {
        if (!ses || shot) return;
        if (ses.lift()) {
          ses = null;
          setGrip(grip, 'idle');
          setStatus(t('golf.turn.cancel'), 'err');
          pose(0, 'idle');
        }
      },
    );
    return () => {
      stop();
      offPress();
      offCompass();
    };
  }

  /** Without sensors: the classic three-tap swing meter. */
  function meterMode(): () => void {
    pad.classList.add('meter');
    clear(pad);
    const fill = h('div.gf-meter-fill');
    const mark = h('div.gf-meter-mark');
    const meter = h('div.gf-meter', h('div.gf-meter-zero'), fill, mark);
    const tap = h('button.btn.yellow.gf-meter-btn', t('golf.turn.meterStart'));
    pad.append(meter, tap);
    setStatus('');
    let stage: 'idle' | 'up' | 'down' | 'done' = 'idle';
    let t0 = 0;
    let power = 0;
    let raf = 0;
    const UP_MS = 1100;
    // position 0 … 1 (and a bit below 0 on the way back)
    let pos = 0;
    const loop = () => {
      const now = performance.now();
      if (stage === 'up') {
        pos = Math.min(1, (now - t0) / UP_MS);
        if (pos >= 1) {
          power = 1;
          stage = 'down';
          t0 = now;
        }
      } else if (stage === 'down') {
        pos = power - (now - t0) / (UP_MS * 0.7);
        if (pos < -0.18) return finish(0.18);
      }
      mark.style.bottom = `${Math.max(-0.2, pos) * 80 + 15}%`;
      if (stage === 'up') fill.style.height = `${pos * 80}%`;
      raf = requestAnimationFrame(loop);
    };
    const finish = (acc: number) => {
      stage = 'done';
      cancelAnimationFrame(raf);
      shot = true;
      tap.disabled = true;
      const p = putt();
      const swing: GolfSwing = {
        rate: p ? power * 5 : power * FULL_RATE,
        face: acc * 14,
        path: 0,
        contact: Math.max(0, 1 - Math.abs(acc) * 1.5),
        strike: 'pure',
        top: p ? 20 : 200 * power,
        follow: p ? 20 : 200,
        tempo: 3,
        lefty: false,
        meter: true,
      };
      send({ a: 'swing', swing, trace: null });
      vibrate([30, 40, 80]);
      setStatus(t('golf.turn.measuring'), 'go');
      nudge();
    };
    tap.onclick = () => {
      const now = performance.now();
      if (stage === 'idle') {
        stage = 'up';
        t0 = now;
        tap.textContent = t('golf.turn.meterPower');
        pose(0, 'swing');
        raf = requestAnimationFrame(loop);
      } else if (stage === 'up') {
        power = Math.max(0.05, pos);
        stage = 'down';
        t0 = now;
        tap.textContent = t('golf.turn.meterAcc');
        fill.style.height = `${power * 80}%`;
      } else if (stage === 'down') finish(pos);
      vibrate(10);
    };
    return () => cancelAnimationFrame(raf);
  }

  setup();
  nudge();
  return {
    update(x: V<'turn'>) {
      cur = x;
      bar.set(x.turn.endsAt);
      // the server confirms the club (or keeps the old one)
      if (x.turn.club !== club && !busy()) {
        club = x.turn.club;
        drawClub();
      }
      nudge();
    },
    destroy() {
      offState();
      cleanup();
      bar.stop();
    },
  };
}

/** A shot, judged: the result, what went wrong and why, the measured swing. */
function shotEl(api: Api, s: ShotLite): HTMLElement[] {
  const { t } = api;
  const big = s.outcome
    ? t(`golf.score.${s.outcome}`)
    : s.penalty
      ? t(`golf.shot.${s.penalty}`)
      : t('golf.shot.total', { n: s.total });
  const chips: (string | null)[] = [];
  if (!CLUBS[s.club].putter) chips.push(t('golf.shot.carry', { n: s.carry }));
  chips.push(t('golf.shot.ball', { n: s.ballKmh }));
  if (s.swing && !s.swing.meter) {
    chips.push(
      t('golf.shot.club', { n: s.clubKmh }),
      faceText(api, s.swing),
      pathText(api, s.swing),
    );
    chips.push(t(`golf.shot.${s.swing.strike}`), t('golf.shot.tempo', { n: s.swing.tempo }));
    if (!CLUBS[s.club].putter)
      chips.push(
        t(
          s.swing.follow >= Math.max(25, 0.25 * s.swing.top)
            ? 'golf.shot.follow'
            : 'golf.shot.stopped',
        ),
      );
  }
  return [
    h(`div.gf-big${s.outcome ? `.o-${s.outcome}` : s.penalty ? '.pen' : ''}`, big),
    s.gimme ? h('div.chip.gf-gimme', t('golf.shot.gimme')) : null,
    // why the ball went there – the most useful part
    whyEl(api, s.why, !!CLUBS[s.club].putter),
    s.auto ? h('div.muted', t('golf.shot.auto')) : null,
    h(
      'div.gf-facts',
      chips.filter((c): c is string => !!c).map((c) => h('span.chip', c)),
    ),
    !s.outcome
      ? h(
          'div.muted',
          `${t('golf.shot.lies', { lie: t(`golf.lie.${s.penalty === 'water' ? 'water' : s.lie}`) })} · ${t('golf.shot.strokes', { n: s.strokes })}`,
        )
      : null,
  ].filter((e): e is HTMLElement => !!e);
}

function shot(root: HTMLElement, d: V<'shot'>, api: Api) {
  const s: ShotLite = d.shot;
  root.append(h('div.p-center.gf-shot', shotEl(api, s), cardEl(api, d.card)));
  api.vibrate(
    s.outcome === 'holeInOne' || s.outcome === 'eagle' || s.outcome === 'birdie'
      ? [80, 50, 80, 50, 200]
      : 40,
  );
  return {};
}
