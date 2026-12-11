import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter, playerIntro, timerBar } from '/js/common/ui.js';
import {
  AIM_MAX,
  FLICK_IDEAL,
  POWER_OK,
  R_BOARD,
  R_BULL25,
  R_BULL50,
  R_DOUBLE_IN,
  R_DOUBLE_OUT,
  R_TRIPLE_IN,
  R_TRIPLE_OUT,
  SECTORS,
  TIRED_MS,
  hitAt,
  hitLabel,
  powerClass,
  swayAt,
  type DartThrow,
  type DartsPlayerView,
  type DartsTypes,
} from '/shared/games/darts.js';
import type { PlayerApi } from '/js/common/api.js';

type Api = PlayerApi<DartsTypes>;
type View = DartsPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/darts/darts.css');

/** the crosshair sits this far above the finger (CSS px), so the finger doesn't hide it */
const FINGER_OFFSET = 56;
const LOUPE = 3;

/** Phone of Darts: aim on the board, flick the dart. */
export function mount(root: HTMLElement, api: Api) {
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

// ------------------------------------------------------------------ aiming and throwing

function throwScreen(root: HTMLElement, d: V<'throw'>, api: Api) {
  const { t, vibrate } = api;
  const me = api.me();
  const color = me?.color || '#ff3fa4';
  const bar = timerBar();
  const head = h('div.dt-head');
  const route = h('div.dt-proute');
  const cv = h('canvas.dt-pboard') as HTMLCanvasElement;
  const wrap = h('div.dt-pwrap', cv);
  const tip = h('div.dt-ptip');
  const dartEl = h(
    'div.dt-dart',
    h('div.dt-dart-flight'),
    h('div.dt-dart-barrel'),
    h('div.dt-dart-tip'),
  );
  dartEl.style.setProperty('--player-color', color);
  const pad = h('div.dt-pad', h('div.dt-pad-lane'), dartEl);
  const feedback = h('div.dt-feedback');
  root.append(h('div.g-col.dt-throw', head, route, bar.el, wrap, tip, pad, feedback));

  let cur = d;
  // where the player aims (mm) – kept locally while they drag
  let aim: [number, number] = [...d.aim];
  let dragging = false;
  let fingerAt: [number, number] | null = null;
  let thrownAt = 0;
  let lastAimSent = 0;
  let lastShown = d.last?.id ?? 0;
  const ready = () => cur.ready && thrownAt === 0;

  // the board canvas, sharp on every screen
  const boardImg = document.createElement('canvas');
  let size = 0;
  let ppm = 1;
  const resize = () => {
    const css = Math.min(wrap.clientWidth || 320, window.innerHeight * 0.48, 460);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    size = Math.round(css * dpr);
    cv.width = cv.height = size;
    cv.style.width = cv.style.height = `${css}px`;
    boardImg.width = boardImg.height = size;
    ppm = size / 2 / AIM_MAX;
    paintBoard(boardImg.getContext('2d')!, size, ppm);
  };
  const toMm = (px: number, py: number): [number, number] => {
    const r = cv.getBoundingClientRect();
    const k = size / r.width;
    return [((px - r.left) * k - size / 2) / ppm, -((py - r.top) * k - size / 2) / ppm];
  };
  const toPx = (x: number, y: number): [number, number] => [size / 2 + x * ppm, size / 2 - y * ppm];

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
    tip.textContent = ready()
      ? dragging
        ? t('darts.player.aim')
        : t('darts.player.flick')
      : t('darts.player.flying');
    pad.classList.toggle('off', !ready());
    bar.set(ready() ? cur.endsAt : null);
    api.attention(
      ready()
        ? { key: `${cur.key}/${cur.startedAt}`, endsAt: cur.endsAt, turn: cur.dart === 0 }
        : null,
    );
  };

  /** Feedback on the last dart: where it went and how the flick was. */
  const drawFeedback = (dt: DartThrow | null) => {
    clear(feedback);
    if (!dt) return;
    const label = hitLabel(dt.hit) || '0';
    if (dt.auto) {
      feedback.append(h('div.muted', t('darts.player.auto')));
      return;
    }
    const pc = powerClass(dt.power);
    // the power meter: the green zone in the middle, the marker where the flick was
    const pos = Math.max(0, Math.min(1, dt.power / 2));
    feedback.append(
      h(
        'div.dt-fb-line',
        h(`span.dt-fb-hit${dt.hit.m === 3 ? '.t' : dt.hit.m === 2 ? '.d' : ''}`, label),
        h(`span.dt-fb-pow.${pc}`, t(`darts.power.${pc}`)),
      ),
      h(
        'div.dt-meter',
        h('div.dt-meter-ok', {
          style: { left: `${((1 - POWER_OK) / 2) * 100}%`, width: `${POWER_OK * 100}%` },
        }),
        h('div.dt-meter-mark', { style: { left: `${pos * 100}%` } }),
      ),
    );
    if (dt.effect) feedback.append(h(`div.dt-fb-effect.e-${dt.effect}`, effectText(api, dt)));
  };

  // ---------------------------------------------------------------- the board loop
  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const c = cv.getContext('2d')!;
    if (!size) return;
    c.clearRect(0, 0, size, size);
    c.drawImage(boardImg, 0, 0);
    const k = size / 320;
    for (const dt of cur.hits)
      if (Math.hypot(dt.at[0], dt.at[1]) <= R_BOARD)
        paintDart(c, ...toPx(dt.at[0], dt.at[1]), color, k);
    if (!ready()) return;
    const el = api.serverNow() - cur.startedAt;
    const [sx, sy] = swayAt(el, cur.seed, cur.amp);
    const [ax, ay] = toPx(aim[0], aim[1]);
    const [px, py] = toPx(aim[0] + sx, aim[1] + sy);
    // the aim (where you want it) and the swaying crosshair (where it would land now)
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillRect(ax - 2 * k, ay - 2 * k, 4 * k, 4 * k);
    c.strokeStyle = color;
    c.lineWidth = 2.5 * k;
    c.beginPath();
    c.arc(px, py, 9 * k, 0, Math.PI * 2);
    c.stroke();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      c.beginPath();
      c.moveTo(px + dx * 11 * k, py + dy * 11 * k);
      c.lineTo(px + dx * 18 * k, py + dy * 18 * k);
      c.stroke();
    }
    // the loupe while dragging: a magnified look at the aim
    if (dragging && fingerAt) {
      const r = 46 * k;
      const lx = ax < size / 2 ? size - r - 6 * k : r + 6 * k;
      const ly = r + 6 * k;
      c.save();
      c.beginPath();
      c.arc(lx, ly, r, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = '#07030f';
      c.fillRect(lx - r, ly - r, r * 2, r * 2);
      const src = r / LOUPE;
      c.imageSmoothingEnabled = false;
      c.drawImage(boardImg, ax - src, ay - src, src * 2, src * 2, lx - r, ly - r, r * 2, r * 2);
      c.strokeStyle = color;
      c.lineWidth = 2 * k;
      c.beginPath();
      c.arc(lx + (px - ax) * LOUPE, ly + (py - ay) * LOUPE, 10 * k, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#fff';
      c.fillRect(lx - 2, ly - 2, 4, 4);
      c.restore();
      c.strokeStyle = '#f4f0ff';
      c.lineWidth = 2 * k;
      c.beginPath();
      c.arc(lx, ly, r, 0, Math.PI * 2);
      c.stroke();
      const h0 = hitAt(aim[0], aim[1]);
      c.fillStyle = '#ffe14d';
      c.font = `${Math.round(11 * k)}px PressStart, monospace`;
      c.textAlign = 'center';
      c.fillText(hitLabel(h0) || '–', lx, ly + r + 14 * k);
    }
    if (el > TIRED_MS && !dragging) tip.textContent = t('darts.player.tired');
  };

  // ---------------------------------------------------------------- aiming (drag on the board)
  const aimFrom = (e: PointerEvent) => {
    const touch = e.pointerType === 'touch';
    const [x, y] = toMm(e.clientX, e.clientY - (touch ? FINGER_OFFSET : 0));
    const r = Math.hypot(x, y);
    const k = r > AIM_MAX ? AIM_MAX / r : 1;
    aim = [x * k, y * k];
    fingerAt = [e.clientX, e.clientY];
    const now = performance.now();
    if (now - lastAimSent > 60) {
      lastAimSent = now;
      api.send({ a: 'aim', x: aim[0], y: aim[1] });
    }
  };
  cv.addEventListener('pointerdown', (e) => {
    if (!ready()) return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    dragging = true;
    aimFrom(e);
    drawHead();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.preventDefault();
    aimFrom(e);
  });
  const endAim = () => {
    if (!dragging) return;
    dragging = false;
    fingerAt = null;
    api.send({ a: 'aim', x: aim[0], y: aim[1] });
    vibrate(8);
    drawHead();
  };
  cv.addEventListener('pointerup', endAim);
  cv.addEventListener('pointercancel', endAim);

  // ---------------------------------------------------------------- the flick (swipe up on the pad)
  let pts: { x: number; y: number; t: number }[] = [];
  pad.addEventListener('pointerdown', (e) => {
    if (!ready()) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    pts = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    dartEl.classList.add('held');
    vibrate(5);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!pts.length) return;
    e.preventDefault();
    pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (pts.length > 60) pts.splice(1, 1);
    const a = pts[0];
    dartEl.style.transform = `translate(${e.clientX - a.x}px, ${Math.min(0, e.clientY - a.y) * 0.6}px)`;
  });
  const endFlick = (e: PointerEvent) => {
    if (!pts.length) return;
    e.preventDefault();
    const now = performance.now();
    pts.push({ x: e.clientX, y: e.clientY, t: now });
    const a = pts[0];
    const z = pts[pts.length - 1];
    // the speed at the end of the swipe (last ~80 ms)
    const r0 = pts.find((p) => p.t >= z.t - 80) || a;
    const vy = (r0.y - z.y) / Math.max(16, z.t - r0.t);
    const dist = a.y - z.y;
    pts = [];
    dartEl.classList.remove('held');
    dartEl.style.transform = '';
    if (!ready()) return;
    if (dist < 40 || vy < 0.35) {
      tip.textContent = t('darts.player.tooSlow');
      vibrate([30, 30, 30]);
      return;
    }
    const angle = (Math.atan2(z.x - a.x, a.y - z.y) * 180) / Math.PI;
    thrownAt = now;
    dartEl.classList.add('gone');
    vibrate(35);
    api.send({
      a: 'throw',
      x: aim[0],
      y: aim[1],
      power: Math.round((vy / FLICK_IDEAL) * 100) / 100,
      angle: Math.round(angle * 10) / 10,
      at: api.serverNow(),
    });
    drawHead();
  };
  pad.addEventListener('pointerup', endFlick);
  pad.addEventListener('pointercancel', endFlick);

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  requestAnimationFrame(() => {
    resize();
    frame();
  });
  drawHead();
  drawFeedback(d.last);

  return {
    update(x: V<'throw'>) {
      const newDart = x.startedAt !== cur.startedAt;
      cur = x;
      if (newDart) {
        thrownAt = 0;
        dartEl.classList.remove('gone');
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
      drawHead();
    },
    destroy() {
      cancelAnimationFrame(raf);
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
