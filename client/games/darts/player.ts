import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro, timerBar } from '/js/common/ui.js';
import {
  AIM_MAX,
  R_BOARD,
  R_BULL25,
  R_BULL50,
  R_DOUBLE_IN,
  R_DOUBLE_OUT,
  R_TRIPLE_IN,
  R_TRIPLE_OUT,
  SECTORS,
  feedbackOf,
  hitAt,
  hitLabel,
  targetAt,
  type DartThrow,
  type DartsPlayerView,
  type DartsTypes,
  type ThrowInput,
} from '/shared/games/darts.js';
import { DartGrip, FOLLOW_MS } from '/shared/darts-throw.js';
import {
  motionState,
  motionStream,
  onMotionChange,
  probeMotion,
  requestMotion,
} from '/js/common/motion.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<DartsTypes>;
type View = DartsPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/darts/darts.css');

/** Phone of Darts: the phone is the dart. */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  return screenRouter<View, Api>(
    root,
    api,
    { intro, wait, throw: throwScreen },
    { cls: 'darts-p' },
  );
}

function intro(root: HTMLElement, _d: V<'intro'>, api: Api) {
  const { t } = api;
  playerIntro(root, api, {
    game: 'darts',
    rules: [1, 2, 3].map((n) => t(`darts.intro.rule${n}`)),
  });
  const hint = sensorHint(api);
  if (hint) root.querySelector('.p-center')?.append(hint);
  return {};
}

function wait(root: HTMLElement, d: V<'wait'>, api: Api) {
  const { t, faceEl } = api;
  const box = h('div.p-center.dt-wait');
  root.append(box);
  const draw = (x: V<'wait'>) => {
    clear(box);
    if (x.done) box.append(api.emojiImg('🏁', 64), h('div.big', t('darts.player.done')));
    else if (x.turn) {
      const p = api.player(x.turn);
      box.append(faceEl(p, 64), h('div.big', t('darts.player.wait', { name: p.name })));
    } else box.append(api.emojiImg('🎯', 64));
    const x01 = x.mode !== 'score';
    box.append(
      h(
        'div.dt-me',
        h(
          'div.qp-big',
          x01
            ? x.row.out !== null
              ? t('darts.label.out', { n: x.row.out })
              : t('darts.player.rest', { n: x.row.score })
            : t('darts.player.points', { n: x.row.score }),
        ),
        h(
          'div.muted',
          `${t('darts.player.rank', { n: x.rank })} · ${t('darts.player.avg', { n: api.fmt(x.row.avg) })}`,
        ),
      ),
    );
  };
  draw(d);
  return { update: draw };
}

// ------------------------------------------------------------------ the board on the phone

/** Draws the board into a 2D canvas: `ppm` pixels per mm, centre in the middle. */
function paintBoard(c: CanvasRenderingContext2D, size: number, ppm: number) {
  const cx = size / 2;
  c.clearRect(0, 0, size, size);
  c.save();
  c.translate(cx, cx);
  const ring = (r0: number, r1: number, a0: number, a1: number, col: string) => {
    c.beginPath();
    c.arc(0, 0, r1 * ppm, a0, a1);
    c.arc(0, 0, r0 * ppm, a1, a0, true);
    c.closePath();
    c.fillStyle = col;
    c.fill();
  };
  c.beginPath();
  c.arc(0, 0, R_BOARD * ppm, 0, Math.PI * 2);
  c.fillStyle = '#141018';
  c.fill();
  for (let i = 0; i < 20; i++) {
    // canvas angles: 0 = right, clockwise; the 20 is at the top
    const a0 = ((i * 18 - 9 - 90) * Math.PI) / 180;
    const a1 = a0 + (18 * Math.PI) / 180;
    const dark = i % 2 === 0;
    ring(R_BULL25, R_TRIPLE_IN, a0, a1, dark ? '#1d1822' : '#eadcbc');
    ring(R_TRIPLE_IN, R_TRIPLE_OUT, a0, a1, dark ? '#d8343a' : '#1f9e4a');
    ring(R_TRIPLE_OUT, R_DOUBLE_IN, a0, a1, dark ? '#1d1822' : '#eadcbc');
    ring(R_DOUBLE_IN, R_DOUBLE_OUT, a0, a1, dark ? '#d8343a' : '#1f9e4a');
  }
  c.beginPath();
  c.arc(0, 0, R_BULL25 * ppm, 0, Math.PI * 2);
  c.fillStyle = '#1f9e4a';
  c.fill();
  c.beginPath();
  c.arc(0, 0, R_BULL50 * ppm, 0, Math.PI * 2);
  c.fillStyle = '#d8343a';
  c.fill();
  c.fillStyle = '#f4f0ff';
  c.font = `${Math.max(9, Math.round(18 * ppm))}px PressStart, monospace`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  SECTORS.forEach((n, i) => {
    const a = (i * 18 * Math.PI) / 180;
    c.fillText(String(n), Math.sin(a) * 197 * ppm, -Math.cos(a) * 197 * ppm);
  });
  c.restore();
}

/** A dart in the board (seen from the front): tip, barrel, flights. */
function paintDart(c: CanvasRenderingContext2D, x: number, y: number, col: string, k = 1) {
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  c.strokeStyle = '#c8c8d8';
  c.lineWidth = 3 * k;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(-6 * k, 9 * k);
  c.stroke();
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(-6 * k, 9 * k);
  c.lineTo(-17 * k, 6 * k);
  c.lineTo(-12 * k, 14 * k);
  c.lineTo(-9 * k, 20 * k);
  c.closePath();
  c.fill();
  c.strokeStyle = '#120726';
  c.lineWidth = 1;
  c.stroke();
  c.restore();
}

/** Outlines one field (n = 1…20 or 25, m = multiplier) – the target. */
function paintField(c: CanvasRenderingContext2D, size: number, ppm: number, n: number, m: number) {
  c.save();
  c.translate(size / 2, size / 2);
  c.beginPath();
  if (n === 25) {
    c.arc(0, 0, (m === 2 ? R_BULL50 : R_BULL25) * ppm, 0, Math.PI * 2);
  } else {
    const i = SECTORS.indexOf(n);
    const a0 = ((i * 18 - 9 - 90) * Math.PI) / 180;
    const a1 = a0 + (18 * Math.PI) / 180;
    const [r0, r1] =
      m === 3
        ? [R_TRIPLE_IN, R_TRIPLE_OUT]
        : m === 2
          ? [R_DOUBLE_IN, R_DOUBLE_OUT]
          : [R_BULL25, R_DOUBLE_IN];
    c.arc(0, 0, r1 * ppm, a0, a1);
    c.arc(0, 0, r0 * ppm, a1, a0, true);
    c.closePath();
  }
  c.fillStyle = 'rgba(255, 225, 77, 0.55)';
  c.fill();
  c.lineWidth = Math.max(2, size / 140);
  c.strokeStyle = '#ffe14d';
  c.stroke();
  c.restore();
}

/** A hint (and the iOS "allow" button) when the sensors can't be used. */
function sensorHint(api: Api, onChange?: () => void): HTMLElement | null {
  const s = motionState();
  if (s === 'ok' || s === 'unknown') return null;
  return h(
    'div.panel.dt-sensor',
    h('div', api.t(`darts.player.sensors.${s}`)),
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
          api.t('darts.player.sensors.allow'),
        )
      : null,
  );
}

// ------------------------------------------------------------------ picking the field and throwing

function throwScreen(root: HTMLElement, d: V<'throw'>, api: Api) {
  const { t, vibrate } = api;
  const me = api.me();
  const color = me?.color || '#ff3fa4';
  const bar = timerBar();
  const head = h('div.dt-head');
  const route = h('div.dt-proute');
  const cv = h('canvas.dt-pboard') as HTMLCanvasElement;
  const targetLbl = h('div.dt-target');
  const wrap = h('div.dt-pwrap', cv);
  const status = h('div.dt-ptip');
  const grip = h('button.dt-grip', h('span.dt-grip-dart', '🎯'), h('span.dt-grip-txt'));
  const gripTxt = grip.querySelector('.dt-grip-txt') as HTMLElement;
  const feedback = h('div.dt-feedback');
  const hintBox = h('div');
  root.append(
    h('div.g-col.dt-throw', head, route, bar.el, wrap, targetLbl, status, grip, hintBox, feedback),
  );

  let cur = d;
  let target: [number, number] = [...d.aim];
  let thrown = false;
  let lastShown = d.last?.id ?? 0;
  const ready = () => cur.ready && !thrown;

  // ---------------------------------------------------------------- the board: tap a field
  const boardImg = document.createElement('canvas');
  let size = 0;
  let ppm = 1;
  const resize = () => {
    const css = Math.min(wrap.clientWidth || 300, window.innerHeight * 0.36, 360);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    size = Math.round(css * dpr);
    cv.width = cv.height = size;
    cv.style.width = cv.style.height = `${css}px`;
    boardImg.width = boardImg.height = size;
    ppm = size / 2 / AIM_MAX;
    paintBoard(boardImg.getContext('2d')!, size, ppm);
    paint();
  };
  const toPx = (x: number, y: number): [number, number] => [size / 2 + x * ppm, size / 2 - y * ppm];
  const paint = () => {
    if (!size) return;
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, size, size);
    c.drawImage(boardImg, 0, 0);
    const h0 = hitAt(target[0], target[1]);
    if (h0.m) paintField(c, size, ppm, h0.n, h0.m);
    const k = size / 320;
    for (const dt of cur.hits)
      if (Math.hypot(dt.at[0], dt.at[1]) <= R_BOARD)
        paintDart(c, ...toPx(dt.at[0], dt.at[1]), color, k);
    targetLbl.textContent = t('darts.player.target', { field: hitLabel(h0) || '–' });
  };
  cv.addEventListener('pointerdown', (e) => {
    if (!ready() || gripping()) return;
    const r = cv.getBoundingClientRect();
    const k = size / r.width;
    const x = ((e.clientX - r.left) * k - size / 2) / ppm;
    const y = -((e.clientY - r.top) * k - size / 2) / ppm;
    const tg = targetAt(x, y);
    if (!tg) return;
    target = tg;
    vibrate(8);
    api.send({ a: 'aim', x: tg[0], y: tg[1] });
    paint();
  });

  const drawHead = () => {
    const x01 = cur.mode !== 'score';
    clear(head).append(
      h('div.qp-big', t('darts.player.yourTurn')),
      h(
        'div.muted',
        t('darts.player.info', {
          round: cur.round + 1,
          rounds: cur.rounds,
          dart: Math.min(3, cur.dart + 1),
        }),
      ),
      h(
        'div.dt-pscore',
        h(
          'b',
          x01
            ? t('darts.player.rest', { n: cur.row.score })
            : t('darts.player.points', { n: cur.row.score }),
        ),
        h('span', t('darts.player.turn', { n: cur.turnScore })),
        h(
          'span.dt-slots',
          [0, 1, 2].map((i) => {
            const dt = cur.hits[i];
            return h(
              `span.dt-slot${dt ? (dt.hit.m === 3 ? '.t' : dt.hit.m === 2 ? '.d' : '') : ''}${i === cur.dart && cur.ready ? '.now' : ''}`,
              dt ? hitLabel(dt.hit) || '0' : '',
            );
          }),
        ),
      ),
    );
    route.textContent = cur.route ? t('darts.player.route', { route: cur.route.join(' ') }) : '';
    route.classList.toggle('hidden', !cur.route);
    grip.classList.toggle('off', !ready());
    bar.set(ready() ? cur.endsAt : null);
    api.attention(
      ready() && !gripping()
        ? { key: `${cur.key}/${cur.startedAt}`, endsAt: cur.endsAt, turn: cur.dart === 0 }
        : null,
    );
  };

  const setGrip = (state: 'idle' | 'settling' | 'steady' | 'moving' | 'gone', text: string) => {
    grip.className = `dt-grip ${state}${ready() ? '' : ' off'}`;
    gripTxt.textContent = text;
  };
  const setStatus = (text: string, cls = '') => {
    status.className = `dt-ptip ${cls}`;
    status.textContent = text;
  };

  /** Feedback on the last dart: where it went and what the throw did wrong (or right). */
  const drawFeedback = (dt: DartThrow | null) => {
    clear(feedback);
    if (!dt) return;
    const label = hitLabel(dt.hit) || '0';
    if (dt.auto) {
      feedback.append(h('div.muted', t('darts.player.auto')));
      return;
    }
    const fb = feedbackOf(dt.input);
    const chips = [
      h(
        `span.chip.dt-fb.${fb.power === 'perfect' ? 'ok' : fb.power === 'weak' || fb.power === 'strong' ? 'bad' : ''}`,
        t(`darts.power.${fb.power}`),
      ),
      fb.timing !== 'none'
        ? h(
            `span.chip.dt-fb.${fb.timing === 'good' ? 'ok' : 'bad'}`,
            t(`darts.timing.${fb.timing}`),
          )
        : null,
      fb.side !== 'straight' ? h('span.chip.dt-fb.bad', t(`darts.side.${fb.side}`)) : null,
      fb.shaky ? h('span.chip.dt-fb.bad', t('darts.player.shaky')) : null,
    ];
    feedback.append(
      h(
        'div.dt-fb-line',
        h(`span.dt-fb-hit${dt.hit.m === 3 ? '.t' : dt.hit.m === 2 ? '.d' : ''}`, label),
        dt.effect ? h(`span.dt-fb-effect.e-${dt.effect}`, effectText(api, dt)) : null,
      ),
      h('div.dt-fb-chips', chips),
    );
  };

  // ---------------------------------------------------------------- the throw
  let gripping = () => false;
  let cleanup: () => void = () => {};

  const throwIt = (input: ThrowInput) => {
    if (thrown) return;
    thrown = true;
    setGrip('gone', t('darts.player.flying'));
    setStatus('');
    api.send({ a: 'throw', x: target[0], y: target[1], ...input });
    drawHead();
  };

  /**
   * The phone is the dart: hold the button, hold still until it is green, pull back and throw –
   * and let go of the button in the throw. Letting go before the throw cancels.
   */
  function motionMode(): () => void {
    let ses: DartGrip | null = null;
    let lastT = 0;
    gripping = () => !!ses;
    const idle = () => {
      setGrip('idle', t('darts.player.grip'));
      setStatus(t('darts.player.how'));
    };
    idle();
    const stop = motionStream((x) => {
      lastT = x.t;
      if (!ses) return;
      const ev = ses.push(x);
      if (ev === 'steady') {
        setGrip('steady', t('darts.player.steady'));
        setStatus(t('darts.player.throwNow'), 'go');
        vibrate(30);
        api.send({ a: 'grip', state: 'steady' });
      } else if (ev === 'unsteady') {
        setGrip('settling', t('darts.player.settle'));
        setStatus(t('darts.player.wobble'), 'err');
        api.send({ a: 'grip', state: 'hold' });
      } else if (ev === 'moving') {
        setGrip('moving', '');
      }
      if (ses.complete) finish();
    });
    const down = (e: PointerEvent) => {
      e.preventDefault();
      if (!ready() || ses) return;
      grip.setPointerCapture(e.pointerId);
      ses = new DartGrip(lastT || e.timeStamp);
      setGrip('settling', t('darts.player.settle'));
      setStatus(t('darts.player.holdStill'), 'live');
      api.send({ a: 'grip', state: 'hold' });
      drawHead();
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      if (!ses || ses.state === 'released') return;
      // the touch and the sensors share the clock; if a browser doesn't, take the last sample
      const at = Math.abs(e.timeStamp - lastT) < 1000 ? e.timeStamp : lastT;
      const was = ses.state;
      if (ses.release(at) === 'cancel') {
        ses = null;
        api.send({ a: 'grip', state: 'cancel' });
        idle();
        setStatus(t(was === 'settling' ? 'darts.player.notSteady' : 'darts.player.noThrow'), 'err');
        vibrate([30, 30, 30]);
        drawHead();
        return;
      }
      setGrip('moving', '');
      // the follow-through comes with the sensor stream; a fallback if it stops
      setTimeout(() => finish(), FOLLOW_MS + 400);
    };
    const finish = () => {
      if (!ses || ses.state !== 'released' || thrown) return;
      const r = ses.result();
      ses = null;
      if (!r) {
        idle();
        setStatus(t('darts.player.noThrow'), 'err');
        api.send({ a: 'grip', state: 'cancel' });
        return;
      }
      vibrate(40);
      throwIt(r);
    };
    grip.addEventListener('pointerdown', down);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    return () => {
      stop();
      grip.removeEventListener('pointerdown', down);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      gripping = () => false;
    };
  }

  /** Without sensors: swipe the dart up – harder than it looks (power and direction count). */
  function swipeMode(): () => void {
    setGrip('idle', t('darts.player.swipeGrip'));
    setStatus(t('darts.player.swipe'));
    let pts: { x: number; y: number; t: number }[] = [];
    gripping = () => pts.length > 0;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      if (!ready()) return;
      grip.setPointerCapture(e.pointerId);
      pts = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    };
    const move = (e: PointerEvent) => {
      if (!pts.length) return;
      pts.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      if (pts.length > 60) pts.splice(1, 1);
    };
    const up = (e: PointerEvent) => {
      if (!pts.length) return;
      const a = pts[0];
      const z = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      const r0 = pts.find((p) => p.t >= z.t - 80) || a;
      const vy = (r0.y - z.y) / Math.max(16, z.t - r0.t);
      const dist = a.y - z.y;
      pts = [];
      if (!ready()) return;
      if (dist < 40 || vy < 0.35) {
        setStatus(t('darts.player.tooSlow'), 'err');
        return;
      }
      const angle = (Math.atan2(z.x - a.x, a.y - z.y) * 180) / Math.PI;
      throwIt({
        power: Math.round((vy / 1.8) * 100) / 100,
        timing: 0,
        side: Math.round(angle * 0.35 * 10) / 10,
        shake: 0.5,
        swipe: true,
      });
    };
    grip.addEventListener('pointerdown', down);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    return () => {
      grip.removeEventListener('pointerdown', down);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      gripping = () => false;
    };
  }

  const setup = () => {
    cleanup();
    const st = motionState();
    clear(hintBox);
    const hint = sensorHint(api, setup);
    if (hint) hintBox.append(hint);
    if (st === 'ok') cleanup = motionMode();
    else if (st === 'unknown' || st === 'ask') {
      setGrip('idle', '…');
      setStatus('');
      cleanup = () => {};
    } else cleanup = swipeMode();
  };
  const offState = onMotionChange(() => setup());

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  requestAnimationFrame(resize);
  setup();
  drawHead();
  drawFeedback(d.last);

  return {
    update(x: V<'throw'>) {
      const newDart = x.startedAt !== cur.startedAt;
      cur = x;
      if (newDart) {
        thrown = false;
        target = [...x.aim];
        setup();
      }
      if (x.last && x.last.id !== lastShown) {
        lastShown = x.last.id;
        drawFeedback(x.last);
        const e = x.last.effect;
        vibrate(
          e === 'oneEighty' || e === 'checkout' || e === 'bigFish'
            ? [80, 50, 80, 50, 250]
            : e === 'bullseye' || e === 'triple20' || e === 'ton' || e === 'bed'
              ? [60, 40, 120]
              : e === 'bust'
                ? [200]
                : 25,
        );
      }
      paint();
      drawHead();
    },
    destroy() {
      offState();
      cleanup();
      window.removeEventListener('resize', onResize);
      bar.stop();
      api.attention(null);
    },
  };
}

function effectText(api: Api, d: DartThrow): string {
  if (!d.effect) return '';
  return api.t(`darts.effect.${d.effect}`, { n: d.effect === 'ton' ? d.turnScore : d.hit.n });
}
