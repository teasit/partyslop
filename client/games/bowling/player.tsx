import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import {
  axisOrder,
  motionState,
  motionStream,
  onMotionChange,
  probeMotion,
  requestMotion,
  setAxisOrder,
} from '/js/common/motion.js';
import {
  ThrowSession,
  detectAxisOrder,
  replayThrow,
  timingClass,
  FOLLOW_MS,
  type AxisOrder,
  type ImuSample,
  type RawSample,
  type SwingThrow,
} from '/shared/bowling-swing.js';
import {
  POS_MAX,
  POS_STEP,
  RECORDING_MAX_SAMPLES,
  clampPos,
  type TrainingLabel,
  type TrainingRecording,
} from '/shared/games/bowling.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { Pins } from './pins.js';
import { portraitOnly } from '/js/common/landscape.js';
import type { PlayerApi } from '/js/common/api.js';
import type {
  BowlingCard,
  BowlingMsg,
  BowlingPlayerView,
  BowlingTypes,
} from '/shared/games/bowling.js';

type Api = PlayerApi<BowlingTypes>;
type View = BowlingPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/bowling/bowling.css');

/**
 * From pressing the ball until the throw is sent (or called off): the phone is swung and the page
 * may turn – portraitOnly's gate waits till it's over.
 */
let throwing = false;

/** Phone of Bowling: the phone is the ball – played upright only (portraitOnly). */
export function mount(root: HTMLElement, api: Api) {
  probeMotion();
  const gateOff = portraitOnly(root, { busy: () => throwing });
  return screenRouter<View, Api>(
    root,
    api,
    { intro: screen(Intro), wait: screen(Wait), aim: screen(Aim), rolled: screen(Rolled) },
    {
      cls: 'bowl-p',
      onDestroy: () => {
        throwing = false;
        gateOff();
      },
    },
  );
}

/** The motion sensors' state, re-rendering when it changes (probe, permission). */
function useMotionState() {
  const [s, set] = useState(motionState);
  useEffect(() => {
    const off = onMotionChange(() => set(motionState()));
    // the probe may have settled between the render and this effect
    set(motionState());
    return off;
  }, []);
  return [s, () => set(motionState())] as const;
}

/** A hint (and the iOS "allow" button) when the sensors can't be used. */
function SensorHint({ api, onChange }: { api: Api; onChange: () => void }) {
  const s = motionState();
  if (s === 'ok' || s === 'unknown') return null;
  return (
    <div class="panel bw-sensor">
      <div>{api.t(`bowling.player.sensors.${s}`)}</div>
      {s === 'ask' && (
        <button
          class="btn yellow"
          onClick={async () => {
            api.vibrate(10);
            await requestMotion();
            onChange();
          }}
        >
          {api.t('bowling.player.sensors.allow')}
        </button>
      )}
    </div>
  );
}

function Intro({ api }: Props<'intro'>) {
  const { t } = api;
  const [, recheck] = useMotionState();
  return (
    <PlayerIntro game="bowling" rules={[1, 2, 3, 4, 5, 6].map((n) => t(`bowling.intro.rule${n}`))}>
      <SensorHint api={api} onChange={recheck} />
    </PlayerIntro>
  );
}

/** One line of the score card. */
function Card({
  card,
  frames,
  current = -1,
}: {
  card: BowlingCard;
  frames: number;
  current?: number;
}) {
  return (
    <div class="bw-card">
      {card.frames.map((f, i) => (
        <div class={i === current ? 'bw-f cur' : 'bw-f'}>
          <div class="bw-marks">
            {f.marks.map((m) => (
              <span>{m}</span>
            ))}
          </div>
          <div class="bw-tot">{f.total === null ? '' : String(f.total)}</div>
        </div>
      ))}
      {Array.from({ length: Math.max(0, frames - card.frames.length) }, () => (
        <div class="bw-f">
          <div class="bw-marks" />
          <div class="bw-tot" />
        </div>
      ))}
      <div class="bw-sum">{String(card.total)}</div>
    </div>
  );
}

function Wait({ data: x, api }: Props<'wait'>) {
  const { t } = api;
  const [, recheck] = useMotionState();
  const p = x.turn ? api.player(x.turn) : null;
  return (
    <div class="p-center bw-wait">
      {x.done ? (
        <>
          <Emoji e="🏁" size={64} />
          <div class="big">{t('bowling.player.done')}</div>
        </>
      ) : p ? (
        <>
          <Face p={p} size={64} />
          <div class="big">{t('bowling.player.wait', { name: p.name })}</div>
        </>
      ) : (
        <Emoji e="🎳" size={64} />
      )}
      <Card card={x.card} frames={x.frames} />
      <div class="muted">{t('bowling.player.score', { n: x.card.total })}</div>
      <SensorHint api={api} onChange={recheck} />
    </div>
  );
}

// ------------------------------------------------------------------ aiming and throwing

/** The raw data of a throw for the training mode (times relative to the touch, rounded). */
function recording(
  ses: ThrowSession,
  order: AxisOrder,
  check: ReturnType<typeof detectAxisOrder>,
): TrainingRecording {
  const t0 = ses.pressAt;
  const r = (v: number, k = 1e4) => Math.round(v * k) / k;
  const gaps = ses.samples
    .slice(1)
    .map((x, i) => x.t - ses.samples[i].t)
    .sort((a, b) => a - b);
  const tr = ses.tracker;
  const rel = tr?.releasedAt ?? null;
  return {
    // v2: the rotation as the browser reported it (alpha, beta, gamma) – reprocessable with any axis order
    v: 2,
    order,
    tilt: check.tilt,
    interval: gaps.length ? r(gaps[Math.floor(gaps.length / 2)], 100) : 0,
    samples: ses.samples.slice(-RECORDING_MAX_SAMPLES).map((x) => {
      const [a, b, g] = x.raw ?? [x.gz, x.gx, x.gy];
      return [r(x.t - t0, 10), r(a), r(b), r(g), r(x.ax), r(x.ay), r(x.az)];
    }),
    events: ses.events.map((e) => ({ t: r(e.t - t0, 10), e: e.e })),
    x1s: (tr?.x1s || []).map((x) => ({ t: r(x.t - t0, 10), p: x.p.map((v) => r(v, 1000)) })),
    x2: tr && rel !== null ? tr.posAtTime(rel).map((v) => r(v, 1000)) : null,
    ua: navigator.userAgent,
  };
}

/**
 * My turn: the ball (the circle) and the start position. With motion sensors: press the circle
 * and hold the phone still until it turns green (X0), swing back and forward, let go at the
 * bottom. Without: swipe the ball up the screen. The gestures work on the circle directly (its
 * classes and position change with every move – outside of rendering).
 */
function Aim({ data: x, api }: Props<'aim'>) {
  const { t, vibrate } = api;
  const send = (m: BowlingMsg) => api.send(m);
  const [motion, recheck] = useMotionState();
  const circle = useRef<HTMLDivElement>(null);
  const thrown = useRef(false);
  const cur = useRef(x);
  cur.current = x;
  const [status, setStatusState] = useState<{ text: string; cls: string }>({ text: '', cls: '' });
  const setStatus = (text: string, cls = '') => setStatusState({ text, cls });
  const training = !!x.target;

  // the start position on the approach: ◀ ▶ move the bowler on the TV; the server confirms it
  // (or keeps the old one while swinging)
  const [pos, setPos] = useState(x.pos);
  useLayoutEffect(() => setPos(x.pos), [x]);
  const step = (dir: number) => {
    if (thrown.current || circle.current!.classList.contains('held')) return;
    const next = clampPos(pos + dir * POS_STEP);
    if (next === pos) return vibrate(30);
    setPos(next);
    vibrate(8);
    send({ a: 'pos', x: next });
  };

  // 📳 your turn (first roll of a frame) and a buzz shortly before the time is up – but not
  // while the ball is held in motion mode: the buzz would shake the sensors mid-swing
  const nudge = () => {
    const c = cur.current;
    api.attention(
      thrown.current || circle.current?.classList.contains('held')
        ? null
        : { key: c.key, endsAt: c.endsAt, turn: c.roll === 0 },
    );
  };
  useLayoutEffect(nudge, [x]);

  const throwIt = (swing: SwingThrow, swipe: boolean, rec?: TrainingRecording) => {
    if (thrown.current) return;
    thrown.current = true;
    nudge();
    send({ a: 'throw', swing, swipe, rec });
    throwing = false;
    circle.current!.classList.add('gone');
    setStatus(
      swipe ? '' : t(`bowling.timing.${timingClass(swing.timing)}`),
      timingClass(swing.timing) === 'perfect' ? 'go' : 'live',
    );
  };
  const fns = useRef({ throwIt, setStatus, nudge });
  fns.current = { throwIt, setStatus, nudge };

  // the gestures of the mode the sensors allow
  useEffect(() => {
    const el = circle.current!;
    const f = () => fns.current;
    if (motion === 'ok') return motionMode(el);
    if (motion === 'unknown' || motion === 'ask') {
      // wait for the probe / the permission; the circle stays inactive
      f().setStatus('');
      return;
    }
    return swipeMode(el);

    /**
     * The real thing: press the circle and hold the phone still until it turns green (X0),
     * swing back and forward, let go at the bottom. Letting go before the swing cancels; a swing
     * without letting go is a practice swing (the next backswing counts).
     */
    function motionMode(circleEl: HTMLElement): () => void {
      f().setStatus(t('bowling.player.hold'));
      const recent: ImuSample[] = [];
      let ses: ThrowSession | null = null;
      let lastArm = 0;
      const setCircle = (state: 'idle' | 'settling' | 'steady' | 'swing') => {
        circleEl.classList.toggle('held', state !== 'idle');
        circleEl.classList.toggle('settling', state === 'settling');
        circleEl.classList.toggle('steady', state === 'steady');
        circleEl.classList.toggle('swinging', state === 'swing');
        f().nudge();
      };
      const stop = motionStream((s) => {
        recent.push(s);
        if (recent.length > 30) recent.shift();
        if (!ses) return;
        // a long hold must not fill the memory: keep the last ~25 s
        if (ses.samples.length > RECORDING_MAX_SAMPLES - 100) ses.samples.splice(0, 200);
        const events = ses.push(s);
        for (const e of events) {
          if (e === 'steady') {
            setCircle('steady');
            f().setStatus(t('bowling.player.ready'), 'go');
            vibrate(40);
            send({ a: 'steady', on: true });
          } else if (e === 'swing') {
            setCircle('swing');
            f().setStatus(t('bowling.player.back'), 'live');
            send({ a: 'steady', on: false });
          } else if (e === 'practice') {
            f().setStatus(t('bowling.player.practice'), 'live');
            vibrate([20, 40, 20]);
          } else if (e === 'x1') {
            f().setStatus(t('bowling.player.release'), 'go');
            vibrate(15);
          }
        }
        if (ses.state === 'swing' && s.t - lastArm > 70) {
          lastArm = s.t;
          // the arm and the current direction (null until the top of the backswing)
          const aimNow = ses.liveAim();
          send({
            a: 'arm',
            ang: ses.tracker!.armAngle,
            dir: aimNow ? aimNow.angle : null,
            off: aimNow ? aimNow.offset : null,
          });
        }
        if (ses.complete) finish();
      });

      const down = (e: Event) => {
        e.preventDefault();
        if (thrown.current || ses || !recent.length) return;
        ses = new ThrowSession(recent, recent[recent.length - 1].t);
        throwing = true;
        setCircle('settling');
        vibrate(20);
        send({ a: 'hold' });
        f().setStatus(t('bowling.player.settle'), 'live');
      };
      const up = (e: Event) => {
        e.preventDefault();
        if (!ses || ses.state === 'released') return;
        const state = ses.state;
        const what = ses.release(recent[recent.length - 1]?.t ?? performance.now());
        setCircle('idle');
        if (what === 'cancel') {
          // let go before the swing: nothing thrown, press again
          ses = null;
          throwing = false;
          send({ a: 'cancel' });
          f().setStatus(
            t(state === 'settling' ? 'bowling.player.notReady' : 'bowling.player.cancelled'),
            'err',
          );
          vibrate([40, 30, 40]);
          return;
        }
        send({ a: 'release' });
        vibrate(60);
        f().setStatus(t('bowling.player.measuring'), 'live');
        // the follow-through is recorded by the sensor stream; a fallback if it stops
        fallback = setTimeout(() => finish(), FOLLOW_MS + 400);
      };
      let fallback: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (!ses || thrown.current || ses.state !== 'released') return;
        let r = ses.result();
        // check the axis order with this throw: the swing axis must be level. If the other order
        // fits clearly better, this throw is computed again with it and the phone keeps it.
        let order = axisOrder();
        let used = ses;
        const raw: RawSample[] = ses.samples
          .filter((s) => s.raw)
          .map((s) => ({
            t: s.t,
            alpha: s.raw![0],
            beta: s.raw![1],
            gamma: s.raw![2],
            ax: s.ax,
            ay: s.ay,
            az: s.az,
          }));
        const check = detectAxisOrder(raw);
        if (check.order && check.order !== order && ses.tracker?.releasedAt != null) {
          const again = replayThrow(raw, check.order, ses.pressAt, ses.tracker.releasedAt);
          if (again) {
            r = again.result;
            used = again.session;
          }
          order = check.order;
          setAxisOrder(check.order);
        }
        if (!r || (r.backswing < 15 && r.speed < 1)) {
          ses = null;
          throwing = false;
          send({ a: 'cancel' });
          f().setStatus(t('bowling.player.noSwing'), 'err');
          return;
        }
        f().throwIt(r, false, training ? recording(used, order, check) : undefined);
      };
      circleEl.addEventListener('touchstart', down, { passive: false });
      circleEl.addEventListener('touchend', up, { passive: false });
      circleEl.addEventListener('touchcancel', up, { passive: false });
      circleEl.addEventListener('mousedown', down);
      window.addEventListener('mouseup', up);
      return () => {
        stop();
        clearTimeout(fallback);
        throwing = false;
        circleEl.removeEventListener('touchstart', down);
        circleEl.removeEventListener('touchend', up);
        circleEl.removeEventListener('touchcancel', up);
        circleEl.removeEventListener('mousedown', down);
        window.removeEventListener('mouseup', up);
      };
    }

    /** Without sensors: swipe the ball up the screen. */
    function swipeMode(circleEl: HTMLElement): () => void {
      f().setStatus(t('bowling.player.swipe'));
      let pts: { x: number; y: number; t: number }[] = [];
      const at = (e: TouchEvent | MouseEvent) => {
        const p = 'touches' in e ? e.touches[0] || e.changedTouches[0] : e;
        return { x: p.clientX, y: p.clientY, t: performance.now() };
      };
      const start = (e: TouchEvent | MouseEvent) => {
        e.preventDefault();
        if (thrown.current) return;
        pts = [at(e)];
        throwing = true;
        circleEl.classList.add('held');
        send({ a: 'hold' });
      };
      const move = (e: TouchEvent | MouseEvent) => {
        if (!pts.length) return;
        e.preventDefault();
        pts.push(at(e));
        circleEl.style.transform = `translate(${pts[pts.length - 1].x - pts[0].x}px, ${pts[pts.length - 1].y - pts[0].y}px)`;
      };
      const end = (e: TouchEvent | MouseEvent) => {
        if (!pts.length) return;
        e.preventDefault();
        pts.push(at(e));
        circleEl.classList.remove('held');
        circleEl.style.transform = '';
        const a = pts[0];
        const z = pts[pts.length - 1];
        const recentPts = pts.filter((p) => p.t > z.t - 120);
        const r0 = recentPts[0] || a;
        const vy = (r0.y - z.y) / Math.max(16, z.t - r0.t);
        const dist = a.y - z.y;
        pts = [];
        if (dist < 60 || vy < 0.3) {
          throwing = false;
          send({ a: 'cancel' });
          f().setStatus(t('bowling.player.swipe'), 'err');
          return;
        }
        // direction: the whole swipe; spin: the bend of the last part against the first
        const dirAll = Math.atan2(z.x - a.x, a.y - z.y) * (180 / Math.PI);
        const dirEnd = Math.atan2(z.x - r0.x, r0.y - z.y) * (180 / Math.PI);
        f().throwIt(
          {
            speed: Math.max(1.5, Math.min(8, vy * 2.6)),
            angle: Math.max(-20, Math.min(20, dirAll * 0.8)),
            offset: 0,
            spin: Math.max(-12, Math.min(12, (dirEnd - dirAll) * 0.3)),
            timing: 0,
            backswing: 80,
            loft: false,
          },
          true,
        );
      };
      circleEl.addEventListener('touchstart', start, { passive: false });
      circleEl.addEventListener('touchmove', move, { passive: false });
      circleEl.addEventListener('touchend', end, { passive: false });
      circleEl.addEventListener('mousedown', start);
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', end);
      return () => {
        circleEl.removeEventListener('touchstart', start);
        circleEl.removeEventListener('touchmove', move);
        circleEl.removeEventListener('touchend', end);
        circleEl.removeEventListener('mousedown', start);
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', end);

        throwing = false;
      };
    }
  }, [motion]);

  return (
    <div class="g-col bw-aim">
      <div class="bw-top">
        <div class="qp-big">{t('bowling.player.yourTurn')}</div>
        <div class="muted">
          {t('bowling.player.frameRoll', {
            frame: x.frame + 1,
            frames: x.frames,
            roll: x.roll + 1,
          })}
        </div>
        <Pins standing={x.standing} />
        {x.target && (
          <div class="bw-target">
            <IconText
              text={t('bowling.training.goal', {
                target: t(`bowling.training.target.${x.target}`),
              })}
            />
          </div>
        )}
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div
        class={
          motion === 'ok' || motion === 'unknown' || motion === 'ask' ? 'bw-pad' : 'bw-pad swipe'
        }
      >
        <div class="bw-circle" ref={circle}>
          <Emoji e="🎳" size={16} cls="inline" />
        </div>
      </div>
      <SensorHint api={api} onChange={recheck} />
      <div class={status.cls ? `bw-status ${status.cls}` : 'bw-status'}>{status.text}</div>
      <div class="bw-posbar">
        <button
          class="btn ghost bw-arrow"
          onClick={() => step(-1)}
          aria-label={t('bowling.player.left')}
        >
          ◀
        </button>
        <div class="bw-poslane">
          <div class="bw-posmid" />
          <div class="bw-posmark" style={{ left: `${50 + (pos / POS_MAX) * 42}%` }} />
        </div>
        <button
          class="btn ghost bw-arrow"
          onClick={() => step(1)}
          aria-label={t('bowling.player.right')}
        >
          ▶
        </button>
      </div>
    </div>
  );
}

function Rolled({ data: d, api }: Props<'rolled'>) {
  const { t } = api;
  const r = d.result;
  useEffect(() => {
    api.vibrate(
      r.effect === 'strike' ||
        r.effect === 'double' ||
        r.effect === 'turkey' ||
        r.effect === 'hambone'
        ? [80, 50, 80, 50, 200]
        : 40,
    );
  }, []);
  const spin =
    Math.abs(r.info.spin) > 2.5
      ? t('bowling.player.spin', {
          dir: t(r.info.spin < 0 ? 'bowling.player.spinLeft' : 'bowling.player.spinRight'),
        })
      : null;
  return (
    <div class="p-center bw-rolled">
      {r.effect && <div class={`bw-effect e-${r.effect}`}>{t(`bowling.effect.${r.effect}`)}</div>}
      <div class="qp-big">{t('bowling.player.rolled', { n: r.knocked })}</div>
      <Pins standing={r.after} />
      {r.info.auto ? (
        <div class="muted">{t('bowling.player.auto')}</div>
      ) : (
        <div class="bw-facts">
          <span class="chip">{t('bowling.player.speed', { n: r.info.kmh })}</span>
          {!r.info.swipe && (
            <span class="chip">{t(`bowling.timing.${timingClass(r.info.timing)}`)}</span>
          )}
          {spin && <span class="chip">{spin}</span>}
        </div>
      )}
      <Card card={d.card} frames={d.frames} current={r.frame} />
      {d.training && <Labels api={api} roll={r.id} tr={d.training} />}
    </div>
  );
}

/** Training mode: what was measured, and how the throw felt (sent as a label to the server). */
function Labels({
  api,
  roll,
  tr,
}: {
  api: Api;
  roll: number;
  tr: NonNullable<V<'rolled'>['training']>;
}) {
  const { t } = api;
  const [label, setLabel] = useState<TrainingLabel>(() => ({ ...tr.label }));
  const set = (l: TrainingLabel) => {
    setLabel((o) => ({ ...o, ...l }));
    api.vibrate(10);
    api.send({ a: 'label', roll, label: l });
  };
  return (
    <div class="panel bw-labels">
      <div class="muted">
        {t('bowling.training.measured', {
          angle: tr.angle,
          method: t(`bowling.training.method.${tr.method}`),
        })}
        {tr.planeAngle !== null && tr.method !== 'plane'
          ? ` · ${t('bowling.training.plane', { angle: tr.planeAngle })}`
          : ''}
      </div>
      <div class="lbl">{t('bowling.training.howDir')}</div>
      <div class="bw-labelrow">
        {(['left', 'straight', 'right'] as const).map((k) => (
          <button
            class={label.dir === k ? 'btn small yellow' : 'btn small ghost'}
            onClick={() => set({ dir: k })}
          >
            {t(`bowling.training.dir.${k}`)}
          </button>
        ))}
      </div>
      <div class="lbl">{t('bowling.training.howTiming')}</div>
      <div class="bw-labelrow">
        {(['early', 'good', 'late'] as const).map((k) => (
          <button
            class={label.timing === k ? 'btn small yellow' : 'btn small ghost'}
            onClick={() => set({ timing: k })}
          >
            {t(`bowling.training.timing.${k}`)}
          </button>
        ))}
      </div>
      {label.dir && label.timing && <div class="bw-thanks">{t('bowling.training.thanks')}</div>}
    </div>
  );
}
