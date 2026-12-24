/**
 * The driving range on the TV, before the round: every player gets a lane – their own pixel golfer
 * face-on, swinging live with the phone, the practice balls flying off to the right over the
 * distance boards. Above the lanes the steps of the calibration, acted out by a pixel golfer, so
 * nobody has to look at the phone while swinging.
 */
import { h, clear } from '/js/common/dom.js';
import { timerBar } from './timer.js';
import { Golfer, GOLFER_H, GOLFER_W, standardTrace } from './golfer.js';
import {
  CALIB_SWINGS,
  CLUBS,
  SHOT_FPS,
  type GolfHostView,
  type GolfTypes,
  type PoseState,
  type PracticeLite,
  type PracticeShot,
  type ShotWhy,
} from '/shared/games/golf.js';
import { TRACE_MS } from '/shared/golf-swing.js';
import type { HostApi } from '/js/common/api.js';

type Api = HostApi<GolfTypes>;
type Calib = Extract<GolfHostView, { screen: 'calib' }>;

/** the lane canvas in art pixels */
const W = 300;
const H = 96;
/** the golfer in the lane: scale of the golfer canvas, where the ball sits */
const GS = 0.5;
const BALL_X = 34;
const GROUND = 86;
/** metres shown on a lane */
const RANGE_M = 290;
const K = (W - BALL_X - 6) / RANGE_M;

/** A short text for the miss: "12 m right · 20 m short". */
export function missText(api: Api, why: ShotWhy): string {
  const { t } = api;
  const parts: string[] = [];
  if (Math.abs(why.side) >= 3)
    parts.push(
      t(why.side > 0 ? 'golf.miss.right' : 'golf.miss.left', { n: Math.round(Math.abs(why.side)) }),
    );
  if (Math.abs(why.long) >= 8)
    parts.push(
      t(why.long > 0 ? 'golf.miss.long' : 'golf.miss.short', { n: Math.round(Math.abs(why.long)) }),
    );
  return parts.join(' · ');
}

/** What never moves on a lane: sky, trees, grass, the distance boards, the mat (painted once). */
let backdrop: HTMLCanvasElement | null = null;
function laneBackdrop(): HTMLCanvasElement {
  if (backdrop) return backdrop;
  backdrop = document.createElement('canvas');
  backdrop.width = W;
  backdrop.height = H;
  const c = backdrop.getContext('2d')!;
  // sky, trees, grass with mowing stripes
  const sky = c.createLinearGradient(0, 0, 0, 50);
  sky.addColorStop(0, '#7cc4f0');
  sky.addColorStop(1, '#c4e8fa');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, 50);
  c.fillStyle = '#3d8a3a';
  for (let x = 0; x < W; x += 6) {
    const th = 6 + ((x * 37) % 11);
    c.fillRect(x, 50 - th, 6, th);
  }
  c.fillStyle = '#2f7a28';
  c.fillRect(0, 48, W, 3);
  for (let y = 51; y < H; y += 5) {
    c.fillStyle = Math.floor((y - 51) / 5) % 2 ? '#5cb83a' : '#66c444';
    c.fillRect(0, y, W, 5);
  }
  // the distance boards
  c.font = '7px monospace';
  c.textAlign = 'center';
  for (let m = 50; m < RANGE_M; m += 50) {
    const x = Math.round(BALL_X + m * K);
    c.fillStyle = '#e8e8f0';
    c.fillRect(x, 40, 1, 12);
    c.fillStyle = m % 100 ? '#ffe14d' : '#ff4057';
    c.fillRect(x - 8, 33, 16, 8);
    c.fillStyle = '#140c1c';
    c.fillText(String(m), x, 40);
  }
  // the mat
  c.fillStyle = '#2a6a24';
  c.fillRect(BALL_X - 24, GROUND - 1, 40, 4);
  return backdrop;
}

/** One lane of the range. */
class Lane {
  el: HTMLElement;
  canvas = document.createElement('canvas');
  ctx: CanvasRenderingContext2D;
  golfer: Golfer;
  name: HTMLElement;
  chip: HTMLElement;
  info: HTMLElement;
  theta = 0;
  goal = 0;
  st: PoseState = 'idle';
  /** the practice shot playing */
  shot: {
    s: PracticeShot;
    trace: { th: number[]; impact: number };
    from: number;
    t: number;
  } | null = null;
  trail: [number, number][] = [];
  /** where the last ball came down (art px) and its carry */
  landed: { x: number; carry: number } | null = null;
  /** the light and the ball in the picture: a lane where nothing moves is not painted */
  private shown = '';

  constructor(api: Api, pid: string) {
    const p = api.player(pid);
    this.golfer = new Golfer(p);
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.name = h('b', p.name);
    this.chip = h('span.chip');
    this.info = h('div.gf-lane-info');
    this.el = h(
      'div.gf-lane',
      this.canvas,
      h('div.gf-lane-head', api.faceEl(p, 24), this.name, this.chip),
      this.info,
    );
  }

  setPose(th: number, st: PoseState) {
    this.st = st;
    this.goal = st === 'swing' ? th : 0;
  }

  play(s: PracticeShot) {
    const trace = s.trace && s.trace.th.length > 2 ? s.trace : standardTrace(false);
    let from = 0;
    for (let i = 0; i <= trace.impact; i++) if (trace.th[i] > trace.th[from]) from = i;
    this.shot = { s, trace, from, t: 0 };
    this.trail = [];
    this.landed = null;
  }

  frame(dt: number, clock: number) {
    const c = this.ctx;
    // the club: a recorded swing or live from the phone
    let ballAt: [number, number] | null = null;
    const sh = this.shot;
    if (sh) {
      sh.t += dt;
      const i = sh.from + (sh.t * 1000) / TRACE_MS;
      const tr = sh.trace.th;
      const j = Math.min(tr.length - 1, Math.floor(i));
      this.theta = j >= tr.length - 1 ? tr[tr.length - 1] : tr[j] + (tr[j + 1] - tr[j]) * (i - j);
      const since = (i - sh.trace.impact) * (TRACE_MS / 1000);
      if (since >= 0) {
        const n = sh.s.frames.length / 3;
        const f = Math.min(n - 1, since * SHOT_FPS);
        const k = Math.floor(f);
        const fr = sh.s.frames;
        const along = fr[k * 3 + 1] / 100;
        const z = fr[k * 3 + 2] / 100;
        ballAt = [BALL_X + along * K, GROUND - z * K * 2.2];
        if (
          !this.trail.length ||
          Math.hypot(
            ballAt[0] - this.trail[this.trail.length - 1][0],
            ballAt[1] - this.trail[this.trail.length - 1][1],
          ) > 3
        )
          this.trail.push(ballAt);
        if (k >= sh.s.landAt && !this.landed)
          this.landed = { x: BALL_X + sh.s.carry * K, carry: sh.s.carry };
        if (f >= n - 1 && since > (n - 1) / SHOT_FPS + 1.5) this.shot = null;
      }
    } else this.theta += (this.goal - this.theta) * Math.min(1, dt * 14);

    const ball = ballAt ?? (sh ? null : [BALL_X, GROUND]);
    // waiting for the address: the grip circle blinks over the head
    const light =
      this.st === 'address'
        ? '#7dff6a'
        : this.st === 'settle' && Math.floor(clock * 4) % 2
          ? '#ffe14d'
          : '';
    const turned = this.golfer.paint(this.theta);
    const what = `${light}|${ball && `${Math.round(ball[0])},${Math.round(ball[1])}`}|${this.trail.length}|${this.landed?.carry}`;
    if (!turned && what === this.shown) return;
    this.shown = what;

    c.drawImage(laneBackdrop(), 0, 0);
    // the trail and the ball
    c.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [x, y] of this.trail) c.fillRect(Math.round(x), Math.round(y), 1, 1);
    if (this.landed) {
      const x = Math.round(Math.min(W - 10, this.landed.x));
      c.fillStyle = '#140c1c';
      c.fillRect(x - 11, GROUND - 22, 22, 9);
      c.fillStyle = '#ffe14d';
      c.font = '7px monospace';
      c.textAlign = 'center';
      c.fillText(`${this.landed.carry}m`, x, GROUND - 15);
    }
    if (ball) {
      c.fillStyle = '#140c1c';
      c.fillRect(Math.round(ball[0]) - 1, Math.round(ball[1]) - 2, 3, 3);
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(ball[0]), Math.round(ball[1]) - 1, 1, 1);
    }
    // the golfer, feet on the mat, the club head at the ball
    const gw = GOLFER_W * GS,
      gh = GOLFER_H * GS;
    c.drawImage(
      this.golfer.canvas,
      Math.round(BALL_X - gw / 2),
      Math.round(GROUND + 2 - gh),
      gw,
      gh,
    );
    if (light) {
      c.fillStyle = light;
      c.fillRect(BALL_X - 2, 2, 5, 5);
    }
  }
}

/** The pictogram of the steps: a pixel golfer acting out address → backswing → follow-through. */
class StepsDemo {
  el: HTMLElement;
  canvas = document.createElement('canvas');
  golfer: Golfer;
  steps: HTMLElement[];
  t = 0;
  /** the step lit, and whether the ball lies there */
  private step = -1;
  private ball: boolean | null = null;

  constructor(api: Api) {
    const { t } = api;
    this.golfer = new Golfer(null, { color: '#4a8cff' });
    this.canvas.width = GOLFER_W;
    this.canvas.height = GOLFER_H;
    this.steps = [1, 2, 3].map((n) =>
      h(
        'div.gf-demo-step',
        h('b', String(n)),
        h(
          'div',
          h('div.gf-demo-k', t(`golf.range.s${n}`)),
          h('div.gf-demo-sub', t(`golf.range.s${n}sub`)),
        ),
      ),
    );
    this.el = h(
      'div.gf-demo',
      this.canvas,
      h(
        'div.gf-demo-steps',
        this.steps,
        h('div.gf-demo-more', t('golf.range.more', { n: CALIB_SWINGS })),
      ),
    );
  }

  frame(dt: number) {
    // 0–1.4 s address (still), 1.4–2.4 back, 2.4–2.8 top, 2.8–3.05 down and through, 3.05–4.4 finish
    this.t = (this.t + dt) % 4.6;
    const x = this.t;
    let th = 0;
    let step = 0;
    if (x < 1.4) th = 0;
    else if (x < 2.4) {
      step = 1;
      const u = (x - 1.4) / 1;
      th = 215 * (0.5 - 0.5 * Math.cos(Math.PI * u));
    } else if (x < 2.8) {
      step = 1;
      th = 215;
    } else if (x < 3.05) {
      step = 2;
      const u = (x - 2.8) / 0.25;
      th = 215 - 425 * u * u;
    } else {
      step = 2;
      th = -210;
    }
    if (step !== this.step) {
      this.step = step;
      this.steps.forEach((el, i) => el.classList.toggle('on', i === step));
    }
    // gone after the impact
    const ball = x < 2.98;
    if (!this.golfer.paint(th) && ball === this.ball) return;
    this.ball = ball;
    const c = this.canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, GOLFER_W, GOLFER_H);
    c.drawImage(this.golfer.canvas, 0, 0);
    if (ball) {
      c.fillStyle = '#140c1c';
      c.fillRect(GOLFER_W / 2 - 2, GOLFER_H - 6, 5, 5);
      c.fillStyle = '#fff';
      c.fillRect(GOLFER_W / 2 - 1, GOLFER_H - 5, 3, 3);
    }
  }
}

/** The TV during the range phase. */
export function rangeScreen(root: HTMLElement, d: Calib, api: Api) {
  const { t } = api;
  api.audio.playMusic('thinking');
  const bar = timerBar();
  const demo = new StepsDemo(api);
  const lanesBox = h('div.gf-lanes');
  root.append(
    h(
      'div.gf-range-tv',
      h(
        'div.gf-range-head',
        h(
          'div.gf-range-titlebox',
          h('h1', t('golf.range.title')),
          h('div.gf-range-hint', t('golf.range.hint')),
          h('div.gf-range-holes', t('golf.intro.holes', { n: d.holes })),
        ),
        demo.el,
      ),
      lanesBox,
      bar.el,
    ),
  );
  const lanes = new Map<string, Lane>();
  let cur = d;
  const seen = new Set<number>();
  let readyBefore = new Set(d.done);

  const layout = () => {
    const n = cur.players.length;
    // lanes about as wide as the picture (300 × 96): one column for few players, then a grid
    lanesBox.style.setProperty('--cols', String(n <= 3 ? 1 : n === 4 ? 2 : 3));
  };
  const drawLane = (pid: string) => {
    const l = lanes.get(pid)!;
    const ready = cur.done.includes(pid);
    const pr = cur.progress.find((p) => p.pid === pid);
    const last = cur.last.find((p) => p.pid === pid);
    l.el.classList.toggle('ready', ready);
    l.chip.className = `chip ${ready ? 'gf-ok' : pr?.cal ? 'gf-warm' : 'blink'}`;
    l.chip.textContent = ready
      ? `✓ ${t('golf.range.ready')}`
      : pr?.cal
        ? t('golf.range.warm')
        : `${t('golf.range.calib')} ${pr?.n ?? 0}/${CALIB_SWINGS}`;
    clear(l.info);
    if (last) l.info.append(infoOf(last));
  };
  const infoOf = (p: PracticeLite) => {
    const miss = missText(api, p.why);
    const r = p.why.reasons[0];
    return h(
      'div.gf-lane-why',
      h('b', `${CLUBS[p.club].short} ${p.carry} m`),
      miss ? h('span', ` · ${miss}`) : null,
      r
        ? h(`div.gf-lane-r${r.k === 'good' ? '.good' : ''}`, t(`golf.why.${r.k}`, { n: r.n ?? 0 }))
        : null,
    );
  };
  const draw = (x: Calib) => {
    cur = x;
    bar.set(x.endsAt);
    for (const pid of x.players)
      if (!lanes.has(pid)) {
        const l = new Lane(api, pid);
        lanes.set(pid, l);
        lanesBox.append(l.el);
      }
    layout();
    for (const pid of x.players) drawLane(pid);
    const ready = new Set(x.done);
    for (const pid of ready) if (!readyBefore.has(pid)) api.audio.ding();
    readyBefore = ready;
  };
  draw(d);

  let raf = 0;
  let last = performance.now();
  let clock = 0;
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += dt;
    demo.frame(dt);
    for (const l of lanes.values()) l.frame(dt, clock);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    update: draw,
    onEvent(e: GolfTypes['hostEvent']) {
      if (e.e === 'pose') lanes.get(e.pid)?.setPose(e.th, e.st);
      else if (e.e === 'practice') {
        if (seen.has(e.shot.id)) return;
        seen.add(e.shot.id);
        const l = lanes.get(e.shot.pid);
        if (!l) return;
        l.play(e.shot);
        api.audio.tone({ freq: 1200, slide: 300, dur: 0.07, wave: 'square', vol: 0.1 });
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      bar.stop();
    },
  };
}
