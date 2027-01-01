/**
 * The mini games of Zivtenalarm: one small component per errand. Each calls `win()` once it is
 * done; the phone (player.tsx) then tells the server. They only live on the phone – a cop plays
 * the same ones, so nobody can tell from a glance at the screen.
 */
import type { ComponentChildren, ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Emoji } from '/js/ui/components.js';
import { ARTS, TAG_COLORS, type Art, type MiniGame } from '/shared/games/zivten.js';
import { shuffled } from '/shared/kit/loot.js';
import type { PlayerApi } from '/js/common/api.js';

export interface MiniProps {
  api: PlayerApi<any>;
  /** `art`: what was sprayed */
  win(art?: Art): void;
}

const rand = (n: number) => Math.floor(Math.random() * n);
const pick = <T,>(a: readonly T[]): T => a[rand(a.length)];
const mix = <T,>(list: readonly T[]) => shuffled(list, Math.random);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** `step(dt)` on every animation frame while the mini game is open – it moves elements by itself. */
function useFrames(step: (dt: number) => void) {
  const latest = useRef(step);
  latest.current = step;
  useLayoutEffect(() => {
    let raf = 0,
      last = performance.now();
    const f = (now: number) => {
      latest.current(Math.min(0.1, (now - last) / 1000));
      last = now;
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** A line under the task: what went wrong. */
function useOops(api: MiniProps['api']) {
  const [oops, setOops] = useState('');
  return {
    oops: <div class="zv-oops">{oops}</div>,
    say(text: string) {
      setOops(text);
      if (text) api.vibrate([60, 40, 60]);
    },
  };
}

const Do = ({ children }: { children: ComponentChildren }) => <p class="zv-do">{children}</p>;

/** Fires on touch (no click delay). */
function Tap({
  cls = '',
  on,
  off = false,
  bare = false,
  children,
}: {
  cls?: string;
  on: () => void;
  off?: boolean;
  /** only the area to tap: what is in it is the picture */
  bare?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <button
      class={`${bare ? '' : 'btn tile '}zv-tap ${cls}`}
      disabled={off}
      onPointerDown={(e) => {
        e.preventDefault();
        on();
      }}
      onClick={(e) => e.detail === 0 && on()}
    >
      {children}
    </button>
  );
}

/** Pressed and held: `held.current`. */
function HoldButton({
  children,
  onUp,
  held,
}: {
  children: ComponentChildren;
  held: { current: boolean };
  onUp?: () => void;
}) {
  const up = () => {
    if (!held.current) return;
    held.current = false;
    onUp?.();
  };
  return (
    <button
      class="btn tile yellow zv-tap zv-hold"
      onPointerDown={(e) => {
        e.preventDefault();
        held.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ the errands

function Weigh({ api, win }: MiniProps) {
  const [goal] = useState(() => 35 + rand(30));
  const g = useRef(0);
  const heap = useRef<HTMLDivElement>(null);
  const digits = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const { oops, say } = useOops(api);
  const pour = (to: number) => {
    // (a last frame may come after the window was closed)
    if (!heap.current || !digits.current) return;
    g.current = Math.min(99, to);
    heap.current.style.transform = `scale(${0.1 + g.current / 70})`;
    digits.current.textContent = `${g.current.toFixed(1)} g`;
  };
  useLayoutEffect(() => pour(0), []);
  useFrames((dt) => held.current && pour(g.current + dt * (10 + g.current * 0.35)));
  const check = () => {
    if (Math.abs(g.current - goal) <= 2) win();
    else if (g.current > goal) {
      say(api.t('zivten.game.weigh.over'));
      pour(0);
    }
  };
  return (
    <>
      <Do>{api.t('zivten.game.weigh.do', { n: goal })}</Do>
      <div class="zv-scale">
        <div class="zv-heap" ref={heap} />
        <div class="zv-digits" ref={digits} />
      </div>
      <HoldButton held={held} onUp={check}>
        {api.t('zivten.game.weigh.pour')}
      </HoldButton>
      {oops}
    </>
  );
}

function Wash({ api, win }: MiniProps) {
  const [dirt, setDirt] = useState(() => range(40).map(() => 2));
  const left = dirt.reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (!left) win();
  }, [left]);
  const last = useRef(-1);
  const rub = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const i = Number(el?.dataset.dirt ?? -1);
    if (i === last.current) return;
    last.current = i;
    if (i >= 0) setDirt((d) => d.map((v, k) => (k === i ? Math.max(0, v - 1) : v)));
  };
  return (
    <>
      <Do>{api.t('zivten.game.wash.do')}</Do>
      <div
        class="zv-notes"
        onPointerDown={(e) => {
          (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
          rub(e);
        }}
        onPointerMove={rub}
      >
        {dirt.map((v, i) => (
          <i data-dirt={i} style={{ opacity: v / 2 }} />
        ))}
      </div>
    </>
  );
}

/** Tap the parts in the order shown. */
function InOrder({
  api,
  win,
  text,
  parts,
  cls = '',
}: MiniProps & { text: string; parts: string[]; cls?: string }) {
  const [mixed] = useState(() => mix(range(parts.length)));
  const [done, setDone] = useState<number[]>([]);
  const tap = (i: number) => {
    // equal letters are interchangeable
    if (parts[i] !== parts[done.length]) {
      setDone([]);
      return api.vibrate([60, 40, 60]);
    }
    const next = [...done, i];
    setDone(next);
    api.vibrate(10);
    if (next.length === parts.length) win();
  };
  return (
    <>
      <Do>{text}</Do>
      <div class={`zv-plan ${cls}`}>
        {parts.map((p, i) => (
          <span class={i < done.length ? 'selected' : ''}>{p}</span>
        ))}
      </div>
      <div class="zv-row">
        {mixed.map((i) => (
          <Tap off={done.includes(i)} on={() => tap(i)}>
            {parts[i]}
          </Tap>
        ))}
      </div>
    </>
  );
}
const Gun = (p: MiniProps) => {
  const [parts] = useState(() => mix([1, 2, 3, 4, 5]).map((n) => p.api.t(`zivten.game.gun.p${n}`)));
  return <InOrder {...p} text={p.api.t('zivten.game.gun.do')} parts={parts} />;
};
const Plate = (p: MiniProps) => {
  const [parts] = useState(() => [...`F${pick(['KK', 'BI', 'XX'])}${100 + rand(900)}`]);
  return <InOrder {...p} text={p.api.t('zivten.game.plate.do')} parts={parts} cls="plate" />;
};

const WIRES = ['#ff4057', '#ffd23f', '#4a8cff', '#6fdc4a'];
function Neon({ api, win }: MiniProps) {
  const [right] = useState(() => mix(range(4)));
  const [from, setFrom] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const to = (i: number) => {
    if (from === null) return;
    if (i !== from) {
      setFrom(null);
      return api.vibrate([60, 40, 60]);
    }
    const next = [...done, i];
    setDone(next);
    setFrom(null);
    api.vibrate(10);
    if (next.length === 4) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.neon.do')}</Do>
      <div class="zv-wires">
        <div>
          {range(4).map((i) => (
            <Tap cls={from === i ? 'selected' : ''} off={done.includes(i)} on={() => setFrom(i)}>
              <b style={{ background: WIRES[i] }} />
            </Tap>
          ))}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {done.map((i) => (
            <line
              x1="0"
              x2="100"
              y1={12.5 + i * 25}
              y2={12.5 + right.indexOf(i) * 25}
              stroke={WIRES[i]}
              stroke-width="7"
            />
          ))}
        </svg>
        <div>
          {right.map((i) => (
            <Tap off={done.includes(i)} on={() => to(i)}>
              <b style={{ background: WIRES[i] }} />
            </Tap>
          ))}
        </div>
      </div>
    </>
  );
}

function Keys({ api, win }: MiniProps) {
  const [rooms, setRooms] = useState(() => mix(range(9)).slice(0, 3));
  const [show, setShow] = useState(true);
  const [n, setN] = useState(0);
  const { oops, say } = useOops(api);
  useEffect(() => {
    if (!show) return;
    const h = setTimeout(() => setShow(false), 3200);
    return () => clearTimeout(h);
  }, [show]);
  const tap = (r: number) => {
    if (r !== rooms[n]) {
      say(api.t('zivten.game.keys.wrong'));
      setRooms(mix(range(9)).slice(0, 3));
      setN(0);
      setShow(true);
    } else if (n === 2) win();
    else setN(n + 1);
  };
  return (
    <>
      <Do>{api.t(show ? 'zivten.game.keys.do' : 'zivten.game.keys.tap')}</Do>
      {show ? (
        <div class="zv-row">
          {rooms.map((r) => (
            <div class="zv-couple">
              <Emoji e="💋" size={30} />
              {api.t('zivten.game.keys.couple')}
              <b>{61 + r}</b>
            </div>
          ))}
        </div>
      ) : (
        <div class="zv-row">
          {range(9).map((r) => (
            <Tap
              cls={rooms.indexOf(r) >= 0 && rooms.indexOf(r) < n ? 'selected' : ''}
              on={() => tap(r)}
            >
              {61 + r}
            </Tap>
          ))}
        </div>
      )}
      {oops}
    </>
  );
}

function Cash({ api, win }: MiniProps) {
  const [goal] = useState(() => 65 + rand(24) * 5);
  const [sum, setSum] = useState(0);
  const { oops, say } = useOops(api);
  const add = (n: number) => {
    const s = sum + n;
    if (s > goal) {
      say(api.t('zivten.game.cash.over'));
      return setSum(0);
    }
    setSum(s);
    if (s === goal) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.cash.do', { n: goal })}</Do>
      <div class="zv-digits">{sum} €</div>
      <div class="zv-row">
        {[5, 10, 20, 50].map((n) => (
          <Tap cls={`note n${n}`} on={() => add(n)}>
            {n} €
          </Tap>
        ))}
        <Tap on={() => setSum(0)}>{api.t('zivten.game.cash.reset')}</Tap>
      </div>
      {oops}
    </>
  );
}

function Cups({ api, win }: MiniProps) {
  /** where each cup stands; the banana is under cup 0 */
  const [at, setAt] = useState(() => mix([0, 1, 2]));
  const [phase, setPhase] = useState<'show' | 'mix' | 'pick'>('show');
  const { oops, say } = useOops(api);
  useEffect(() => {
    if (phase === 'pick') return;
    if (phase === 'show') {
      const h = setTimeout(() => setPhase('mix'), 1300);
      return () => clearTimeout(h);
    }
    let n = 0;
    const h = setInterval(() => {
      if (n++ >= 6) return setPhase('pick');
      const [a, b] = mix([0, 1, 2]);
      setAt((x) => x.map((p) => (p === a ? b : p === b ? a : p)));
    }, 430);
    return () => clearInterval(h);
  }, [phase]);
  const tap = (cup: number) => {
    if (cup === 0) return win();
    say(api.t('zivten.game.cups.wrong'));
    setPhase('show');
  };
  return (
    <>
      <Do>{api.t(phase === 'pick' ? 'zivten.game.cups.do' : 'zivten.game.cups.watch')}</Do>
      <div class="zv-cups">
        {at.map((p, cup) => (
          <Tap
            bare
            cls={phase === 'show' && cup === 0 ? 'up' : ''}
            off={phase !== 'pick'}
            on={() => tap(cup)}
          >
            <span class="zv-cup" style={{ '--p': p }}>
              {phase === 'show' && cup === 0 ? '🍌' : ''}
            </span>
          </Tap>
        ))}
      </div>
      {oops}
    </>
  );
}

const SAUCE = ['🌶️', '🧅', '🌿', '❄️', '🍌', '💶'];
function Sauce({ api, win }: MiniProps) {
  const [want] = useState(() => mix(range(6)).slice(0, 3));
  const [on, setOn] = useState<number[]>([]);
  const { oops, say } = useOops(api);
  const name = (i: number) => api.t(`zivten.game.sauce.i${i + 1}`);
  const submit = () => {
    if (on.length === 3 && want.every((i) => on.includes(i))) return win();
    say(api.t('zivten.game.sauce.wrong'));
    setOn([]);
  };
  return (
    <>
      <Do>
        {api.t('zivten.game.sauce.do', { a: name(want[0]), b: name(want[1]), c: name(want[2]) })}
      </Do>
      <div class="zv-row">
        {SAUCE.map((e, i) => (
          <Tap
            cls={on.includes(i) ? 'selected' : ''}
            on={() => setOn(on.includes(i) ? on.filter((x) => x !== i) : [...on, i])}
          >
            <Emoji e={e} size={30} raw />
            {name(i)}
          </Tap>
        ))}
      </div>
      <Tap cls="green" on={submit}>
        {api.t('zivten.game.sauce.submit')}
      </Tap>
      {oops}
    </>
  );
}

function Lookout({ api, win }: MiniProps) {
  const [n, setN] = useState(0);
  const [cars, setCars] = useState<Record<number, string>>({});
  useEffect(() => {
    const h = setInterval(
      () =>
        setCars(
          Object.fromEntries(
            mix(range(8))
              .slice(0, 3)
              .map((c, i) => [c, i === 0 && Math.random() < 0.8 ? '🚓' : pick(['🚕', '🛵', '🛴'])]),
          ),
        ),
      950,
    );
    return () => clearInterval(h);
  }, []);
  const tap = (i: number) => {
    if (!cars[i]) return;
    const good = cars[i] === '🚓';
    api.vibrate(good ? 15 : [60, 40, 60]);
    setCars({ ...cars, [i]: '' });
    const next = Math.max(0, n + (good ? 1 : -1));
    setN(next);
    if (next >= 4) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.lookout.do', { n })}</Do>
      <div class="zv-street">
        {range(8).map((i) => (
          <Tap on={() => tap(i)}>{cars[i] ? <Emoji e={cars[i]} size={40} raw /> : ''}</Tap>
        ))}
      </div>
    </>
  );
}

const BRANDS: [string, string][] = [
  ['PROTZEX', 'PROTZECKS'],
  ['BLINGO', 'BLIMGO'],
  ['ANGEBER 24K', 'ANGEBER 24G'],
  ['PRÄSIDENTI', 'PRÄSIDNETI'],
];
function Watch({ api, win }: MiniProps) {
  const [n, setN] = useState(0);
  const { real, fake, at } = useMemo(() => {
    const b = pick(BRANDS);
    return { real: b[0], fake: b[1], at: rand(8) };
  }, [n]);
  const tap = (i: number) => {
    if (i !== at) return api.vibrate([60, 40, 60]);
    if (n >= 1) return win();
    setN(n + 1);
  };
  return (
    <>
      <Do>{api.t('zivten.game.watch.do', { n })}</Do>
      <div class="zv-street watches">
        {range(8).map((i) => (
          <Tap on={() => tap(i)}>
            <Emoji e="⌚" size={26} raw />
            {i === at ? fake : real}
          </Tap>
        ))}
      </div>
    </>
  );
}

const REEL = ['🍒', '🍌', '💋', '💊', '🔔'];
function Slots({ api, win }: MiniProps) {
  const [pos, setPos] = useState([0, 2, 4]);
  const [stop, setStop] = useState([false, false, false]);
  useEffect(() => {
    const h = setInterval(() => setPos((p) => p.map((v, i) => (stop[i] ? v : (v + 1) % 5))), 330);
    return () => clearInterval(h);
  }, [stop]);
  const tap = (i: number) => {
    if (REEL[pos[i]] !== '🍌') return api.vibrate([60, 40, 60]);
    api.vibrate(15);
    const next = stop.map((s, k) => s || k === i);
    setStop(next);
    if (next.every(Boolean)) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.slots.do')}</Do>
      <div class="zv-reels">
        {pos.map((p, i) => (
          <Tap cls={stop[i] ? 'selected' : ''} off={stop[i]} on={() => tap(i)}>
            <Emoji e={REEL[p]} size={64} raw />
          </Tap>
        ))}
      </div>
    </>
  );
}

const LOOKS = ['⚽', '🧦', '🤡', '🛁', '👔'];
function Bouncer({ api, win }: MiniProps) {
  const [rule] = useState(() => rand(5));
  const guests = () => mix([rule, rule, ...mix(range(5).filter((i) => i !== rule))]);
  const [line, setLine] = useState(guests);
  const [n, setN] = useState(0);
  const { oops, say } = useOops(api);
  const name = (i: number) => api.t(`zivten.game.bouncer.n${i + 1}`);
  const tap = (letIn: boolean) => {
    if (letIn === (line[n] === rule)) {
      say(api.t('zivten.game.bouncer.wrong'));
      setLine(guests());
      return setN(0);
    }
    say('');
    if (n >= 4) return win();
    setN(n + 1);
  };
  return (
    <>
      <Do>{api.t('zivten.game.bouncer.do', { rule: name(rule) })}</Do>
      <div class="zv-guest" key={n}>
        <Emoji e={LOOKS[line[n]]} size={56} raw />
        <b>{name(line[n])}</b>
        <i>{api.t('zivten.game.bouncer.g')}</i>
      </div>
      <div class="zv-row">
        <Tap cls="green" on={() => tap(true)}>
          {api.t('zivten.game.bouncer.in')}
        </Tap>
        <Tap cls="red" on={() => tap(false)}>
          {api.t('zivten.game.bouncer.out')}
        </Tap>
      </div>
      {oops}
    </>
  );
}

function Pump({ api, win }: MiniProps) {
  const [n, setN] = useState(0);
  const tap = (side: number) => {
    if (n % 2 !== side) return;
    api.vibrate(8);
    setN(n + 1);
    if (n + 1 >= 24) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.pump.do')}</Do>
      <div
        class="zv-arm"
        style={{ transform: `scale(${0.6 + n / 24}) rotate(${n % 2 ? -14 : 8}deg)` }}
      >
        <Emoji e="💪" size={64} raw />
      </div>
      <div class="zv-row">
        <Tap cls={n % 2 ? '' : 'selected'} on={() => tap(0)}>
          {api.t('zivten.game.pump.l')}
        </Tap>
        <Tap cls={n % 2 ? 'selected' : ''} on={() => tap(1)}>
          {api.t('zivten.game.pump.r')}
        </Tap>
      </div>
    </>
  );
}

function Ink({ api, win }: MiniProps) {
  const [text] = useState(() => api.t(`zivten.game.ink.t${1 + rand(4)}`));
  const [dots] = useState(() =>
    mix(range(10))
      .slice(0, 8)
      .map((c) => ({ x: 10 + (c % 5) * 20 + rand(8) - 4, y: c < 5 ? 26 + rand(8) : 68 + rand(8) })),
  );
  const [n, setN] = useState(0);
  const tap = (i: number) => {
    if (i !== n) return api.vibrate([60, 40, 60]);
    api.vibrate(20);
    setN(n + 1);
    if (n + 1 === dots.length) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.ink.do')}</Do>
      <div class="zv-skin">
        <div class="zv-inked">{text.slice(0, Math.ceil((text.length * n) / dots.length))}</div>
        {dots.map((d, i) => (
          <div class="zv-dot" style={{ left: `${d.x}%`, top: `${d.y}%` }}>
            <Tap cls="icon" off={i < n} on={() => tap(i)}>
              {i + 1}
            </Tap>
          </div>
        ))}
      </div>
    </>
  );
}

function Deal({ api, win }: MiniProps) {
  const [n, setN] = useState(0);
  const [zone, setZone] = useState(() => 15 + rand(50));
  const needle = useRef<HTMLDivElement>(null);
  const t = useRef(0);
  const { oops, say } = useOops(api);
  const pos = () => 50 - 50 * Math.cos(t.current * (2 + n * 0.5));
  useFrames((dt) => {
    t.current += dt;
    if (needle.current) needle.current.style.transform = `translateX(${pos()}%)`;
  });
  const hit = () => {
    const p = pos();
    if (p < zone - 1 || p > zone + 21) return say(api.t('zivten.game.deal.miss'));
    say('');
    api.vibrate(20);
    if (n >= 2) return win();
    setN(n + 1);
    setZone(5 + rand(70));
  };
  return (
    <>
      <Do>{api.t('zivten.game.deal.do', { n })}</Do>
      <div class="zv-bar">
        <div class="zv-zone" style={{ left: `${zone}%` }} />
        <div class="zv-way" ref={needle}>
          <div class="zv-needle" />
        </div>
      </div>
      <Tap cls="green" on={hit}>
        {api.t('zivten.game.deal.hit')}
      </Tap>
      {oops}
    </>
  );
}

function Hold({ api, win }: MiniProps) {
  const held = useRef(false);
  const fill = useRef<HTMLDivElement>(null);
  const v = useRef(0);
  useFrames((dt) => {
    if (v.current >= 1) return;
    v.current = Math.max(0, v.current + (held.current ? dt / 2.5 : -dt));
    if (fill.current) fill.current.style.transform = `scaleX(${Math.min(1, v.current)})`;
    if (v.current >= 1) win();
  });
  return (
    <>
      <Do>{api.t('zivten.game.hold.do')}</Do>
      <div class="zv-bar">
        <div class="zv-fill" ref={fill} />
      </div>
      <HoldButton held={held}>{api.t('zivten.game.hold.btn')}</HoldButton>
    </>
  );
}

/** Graffiti: rub the can over the outlined motif until it is covered. */
function Spray({ api, win }: MiniProps) {
  const [art, setArt] = useState(() => rand(ARTS.length));
  const [color, setColor] = useState(() => rand(TAG_COLORS.length));
  const [wet, setWet] = useState<ReadonlySet<number>>(new Set());
  const mask = ARTS[art].join('');
  const need = [...mask].flatMap((c, i) => (c === '#' ? [i] : []));
  const done = need.filter((i) => wet.has(i)).length / need.length;
  useEffect(() => {
    if (done >= 0.95) win([art, color]);
  }, [done]);
  const spray = (e: PointerEvent) => {
    if (!e.buttons) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const i = Number(el?.dataset.cell ?? -1);
    if (i < 0) return;
    setWet((old) => {
      const next = new Set(old);
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = (i % 14) + dx,
          y = Math.floor(i / 14) + dy;
        if (x >= 0 && x < 14 && y >= 0 && y < 8) next.add(y * 14 + x);
      }
      return next.size === old.size ? old : next;
    });
  };
  return (
    <>
      <Do>{api.t('zivten.game.spray.do', { n: Math.round(done * 100) })}</Do>
      <div
        class="zv-wall"
        style={{ '--c': TAG_COLORS[color] }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
          api.vibrate(20);
          spray(e);
        }}
        onPointerMove={spray}
      >
        {[...mask].map((c, i) => (
          <i data-cell={i} class={`${c === '#' ? 'in' : ''} ${wet.has(i) ? 'wet' : ''}`} />
        ))}
      </div>
      <div class="zv-row">
        {TAG_COLORS.map((c, i) => (
          <button
            class={i === color ? 'zv-can on' : 'zv-can'}
            style={{ '--c': c }}
            aria-label={api.t('zivten.game.spray.color')}
            onClick={() => setColor(i)}
          />
        ))}
        <Tap
          on={() => {
            setArt((art + 1) % ARTS.length);
            setWet(new Set());
          }}
        >
          {api.t('zivten.game.spray.other')}
        </Tap>
      </div>
    </>
  );
}

/** Make the files about the banana disappear. */
function Files({ api, win }: MiniProps) {
  const [files, setFiles] = useState(() => mix([0, 0, 0, 0, ...range(4).map(() => 1 + rand(5))]));
  const { oops, say } = useOops(api);
  const tap = (i: number) => {
    if (files[i] > 0) return say(api.t('zivten.game.files.wrong'));
    const next = files.map((f, k) => (k === i ? -1 : f));
    setFiles(next);
    say('');
    api.vibrate(20);
    if (!next.includes(0)) win();
  };
  return (
    <>
      <Do>{api.t('zivten.game.files.do')}</Do>
      <div class="zv-street">
        {files.map((f, i) => (
          <Tap off={f < 0} on={() => tap(i)}>
            <Emoji e={f < 0 ? '🔥' : '📁'} size={26} raw />
            {f < 0 ? '' : api.t(`zivten.game.files.f${f}`)}
          </Tap>
        ))}
      </div>
      {oops}
    </>
  );
}

const GAMES: Record<MiniGame, ComponentType<MiniProps>> = {
  weigh: Weigh,
  wash: Wash,
  gun: Gun,
  neon: Neon,
  keys: Keys,
  cash: Cash,
  cups: Cups,
  sauce: Sauce,
  lookout: Lookout,
  watch: Watch,
  slots: Slots,
  bouncer: Bouncer,
  pump: Pump,
  ink: Ink,
  plate: Plate,
  deal: Deal,
  hold: Hold,
  files: Files,
  spray: Spray,
};

/** A mini game in its window; `onWin` after a short "done!", `onClose` when given up. */
export function MiniGameBox({
  api,
  game,
  title,
  onWin,
  onClose,
}: {
  api: MiniProps['api'];
  game: MiniGame;
  title: string;
  onWin: (art?: Art) => void;
  onClose: () => void;
}) {
  const [won, setWon] = useState<{ art?: Art } | null>(null);
  const latest = useRef(onWin);
  latest.current = onWin;
  useLayoutEffect(() => {
    if (!won) return;
    api.vibrate([30, 30, 60]);
    const h = setTimeout(() => latest.current(won.art), 650);
    return () => clearTimeout(h);
  }, [won]);
  const Game = GAMES[game];
  return (
    <div class="zv-mini">
      <div class="zv-mini-box">
        <div class="zv-mini-head">
          <b>{title}</b>
          <button class="btn ghost small" onClick={onClose}>
            {api.t('zivten.game.close')}
          </button>
        </div>
        <div class={won ? 'zv-mini-body won' : 'zv-mini-body'}>
          <Game api={api} win={(art) => setWon((w) => w ?? { art })} />
        </div>
        {won && <div class="zv-won">{api.t('zivten.game.done')}</div>}
      </div>
    </div>
  );
}
