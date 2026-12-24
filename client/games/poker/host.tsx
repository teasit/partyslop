import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useComputed, useSignalEffect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { chipStack } from '/js/common/pixel.js';
import { fmtAnswer } from '/js/common/i18n.js';
import { screen, useGameEvent, type ScreenProps, useMusic } from '/js/ui/screen.js';
import { Dom, Emoji, Face, GameIcon, IconText, IntroBar } from '/js/ui/components.js';
import { barStyle, serverClock } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { PokerHostView, PokerTypes } from '/shared/games/poker.js';

type Api = HostApi<PokerTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<PokerTypes, 'hostEvent'>;
type View = PokerHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/poker/poker.css');

export function mount(root: HTMLElement, api: Api) {
  // the table is the fallback: every view but the intro is the table
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro) },
    {
      cls: 'poker',
      fallback: screen((p: ScreenProps<View, Api>) => (
        <Table data={p.data as V<'table'>} api={p.api} />
      )),
    },
  );
}

/**
 * How much is at stake right now (0..1) – drives the suspense music: the pot's share of all chips
 * at the table, the hints (and the answer) already turned up and the turn clock. Somebody all-in = near the top,
 * cards running out = the top. clock: how much of the current countdown has run (0..1).
 */
function stakes(d: V<'table'>, clock: number): number {
  if (d.phase === 'runout') return 1;
  if (d.phase === 'guess') return 0.05 + 0.15 * clock;
  if (d.phase !== 'bet' && d.phase !== 'reveal') return 0;
  const chips = d.seats.reduce((a, s) => a + s.chips, 0) + d.pot;
  const share = chips > 0 ? d.pot / chips : 0;
  let x = 0.2 + 0.6 * Math.sqrt(share) + 0.06 * (d.hints.length + (d.answer != null ? 1 : 0));
  if (d.phase === 'bet') x += 0.1 * clock;
  if (d.seats.some((s) => s.inHand && !s.folded && s.allIn)) x = Math.max(x, 0.82);
  return Math.max(0, Math.min(1, x));
}

// --------------------------------------------------------------------- intro

function Intro({ data, api }: Props<'intro'>) {
  const { t, fmt } = api;
  useMusic('casino');
  return (
    <div class="pk-intro">
      <div class="pk-logo">
        <GameIcon id="poker" size={72} />
        <h1>{t('poker.name')}</h1>
      </div>
      <div class="tagline">{t('poker.tagline')}</div>
      <div class="panel rules">
        <h2>{t('poker.intro.title')}</h2>
        <ol>
          {['rule1', 'rule2', data.s.answerRound ? 'rule3Answer' : 'rule3', 'rule4'].map((k, i) => (
            <li class="slide-up" style={{ animationDelay: `${i * 0.7}s` }}>
              {t(`poker.intro.${k}`)}
            </li>
          ))}
        </ol>
      </div>
      <div class="chip info">
        {t('poker.intro.info', {
          chips: fmt(data.s.startChips),
          sb: fmt(Math.floor(data.s.bigBlind / 2)),
          bb: fmt(data.s.bigBlind),
          hands: data.s.maxHands,
        })}
      </div>
      <IntroBar endsAt={data.endsAt} />
    </div>
  );
}

// --------------------------------------------------------------------- table

function seatPos(i: number, n: number) {
  // seats around an ellipse, starting at the bottom centre, clockwise
  const a = Math.PI / 2 + (i / n) * Math.PI * 2;
  return { x: Math.cos(a), y: Math.sin(a) };
}

/** A pile of chips (a canvas), drawn again when the amount changes. */
function Chips({ n, unit }: { n: number; unit: number }) {
  const node = useMemo(() => chipStack(n, 4, unit), [n, unit]);
  return <Dom node={node} />;
}

let oneChip: HTMLCanvasElement | null = null;
/** A chip that flies: a copy of the one painted first (painting one reads its pixels back). */
function flyingChip(): HTMLCanvasElement {
  oneChip ??= chipStack(1, 4, 1);
  const c = oneChip.cloneNode() as HTMLCanvasElement;
  c.getContext('2d')!.drawImage(oneChip, 0, 0);
  c.classList.add('pk-fly');
  return c;
}

/** A hint "card" (left of the table): face down until it is turned up. */
function Card({ text, label }: { text: string | null; label: string }) {
  const body = useRef<HTMLDivElement>(null);
  // hand-written hints can be a full sentence – shrink the text until it fits the card
  useLayoutEffect(() => {
    const b = body.current!;
    b.style.fontSize = '';
    if (text == null) return;
    for (let k = 0; k < 8 && b.scrollHeight > b.clientHeight + 1; k++)
      b.style.fontSize = `${parseFloat(getComputedStyle(b).fontSize) * 0.88}px`;
  }, [text]);
  return (
    <div class={text != null ? 'pk-card up flip' : 'pk-card down'}>
      {/* the backs say what is coming: "Tipp 1", "Tipp 2" */}
      <div class="pk-card-back">
        <span>{label}</span>
      </div>
      <div class="pk-card-front">
        <div class="pk-card-title">{label}</div>
        <div class="pk-card-body" ref={body}>
          {text ?? ''}
        </div>
      </div>
    </div>
  );
}

interface Bubble {
  text: string;
  cls: string;
  hidden: boolean;
}

function Table({ data: d, api }: { data: V<'table'>; api: Api }) {
  const { t, fmt, audio } = api;
  const first = useRef(d).current;
  const n = first.seats.length;
  /** value of the smallest chip on the table: a tenth of the first small blind */
  const chipUnit = useMemo(() => Math.max(1, Math.round((first.sb || first.bb / 2) / 10)), []);

  const main = useRef<HTMLDivElement>(null);
  const hints = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const potEl = useRef<HTMLDivElement>(null);
  const fx = useRef<HTMLDivElement>(null);
  const seatEls = useRef<HTMLDivElement[]>([]);
  const stackEls = useRef<HTMLDivElement[]>([]);
  const betEls = useRef<HTMLDivElement[]>([]);

  const alive = useRef(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) =>
    timers.current.push(setTimeout(() => alive.current && fn(), ms));
  const bubbleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(
    () => () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
      for (const tmr of bubbleTimers.current.values()) clearTimeout(tmr);
      audio.setIntensity(0);
    },
    [],
  );

  // what the TV shows apart from the view: the pot (it empties into the winners' stacks with the
  // animation), winners' stacks until their chips arrived, speech bubbles, the busted banner
  const [pot, setPotState] = useState<number | null>(null);
  const potShown = useRef(first.pot);
  const setPot = (v: number) => {
    potShown.current = v;
    setPotState(v);
  };
  const [held, setHeld] = useState<Record<string, { chips: number; out: boolean }>>({});
  const [cashin, setCashin] = useState<Set<string>>(() => new Set());
  const [bubbles, setBubbles] = useState<Record<string, Bubble>>({});
  const [busted, setBusted] = useState<{ text: string; on: V<'table'> } | null>(null);

  function showBubble(pid: string, text: string, cls = '') {
    setBubbles((b) => ({ ...b, [pid]: { text, cls, hidden: false } }));
    clearTimeout(bubbleTimers.current.get(pid));
    bubbleTimers.current.set(
      pid,
      setTimeout(
        () => setBubbles((b) => (b[pid] ? { ...b, [pid]: { ...b[pid], hidden: true } } : b)),
        2600,
      ),
    );
  }

  /** Chips fly from one element to another; count grows with the amount. Resolves when they landed. */
  function flyChips(
    fromEl: HTMLElement,
    toEl: HTMLElement,
    amount: number,
    { delay = 0, dur = 650 } = {},
  ): Promise<unknown> {
    const box = table.current!.getBoundingClientRect();
    const a = fromEl.getBoundingClientRect();
    const b = toEl.getBoundingClientRect();
    if (!box.width) return Promise.resolve();
    const count = Math.max(
      2,
      Math.min(14, Math.round(Math.log2(amount / Math.max(1, d.bb) + 1) * 3)),
    );
    const ax = a.left + a.width / 2 - box.left;
    const ay = a.top + a.height / 2 - box.top;
    const bx = b.left + b.width / 2 - box.left;
    const by = b.top + b.height / 2 - box.top;
    const done: Promise<void>[] = [];
    for (let i = 0; i < count; i++) {
      const chip = flyingChip();
      chip.style.left = `${ax + (Math.random() - 0.5) * 24}px`;
      chip.style.top = `${ay + (Math.random() - 0.5) * 16}px`;
      fx.current!.append(chip);
      const wait = delay + i * Math.min(70, 600 / count);
      done.push(
        new Promise<void>((resolve) =>
          timers.current.push(
            setTimeout(() => {
              // a little arc: up first, then into the target
              chip
                .animate(
                  [
                    { transform: 'translate(0, 0)' },
                    {
                      transform: `translate(${(bx - ax) * 0.5}px, ${(by - ay) * 0.5 - 40}px)`,
                      offset: 0.5,
                    },
                    {
                      transform: `translate(${bx - ax + (Math.random() - 0.5) * 18}px, ${by - ay + (Math.random() - 0.5) * 10}px)`,
                    },
                  ],
                  { duration: dur, easing: 'steps(10, end)', fill: 'forwards' },
                )
                .finished.then(
                  () => {
                    chip.remove();
                    resolve();
                  },
                  () => resolve(),
                );
            }, wait),
          ),
        ),
      );
    }
    return Promise.all(done);
  }

  // ------------------------------------------------ every new view: chips, bubbles, sounds
  const st = useRef({
    lastHand: null as number | null,
    lastPhase: null as string | null,
    lastLogKey: null as string | null,
    lastBet: [] as number[],
    paidOut: false,
    wonShown: new Set<string>(),
    up: [false, false, false],
    prev: null as V<'table'> | null,
  });
  const texts = [
    d.hints[0] ?? null,
    d.hints[1] ?? null,
    d.answer != null
      ? `${fmtAnswer(d.answer, d.question.year)}${d.question.unit ? ` ${d.question.unit}` : ''}`
      : null,
  ];
  useLayoutEffect(() => {
    const s = st.current;
    const newHand = d.hand !== s.lastHand;
    // a card turned up during the hand
    texts.forEach((text, i) => {
      if (newHand) s.up[i] = false;
      if (text != null && !s.up[i] && !newHand) audio.flip();
      s.up[i] = text != null;
    });

    // chips on the move: bets go in front of the seat, collected bets fly into the pot, the pot
    // flies to the winners (after a result the server still reports the full pot – the TV
    // empties it with the animation)
    const collecting = !newHand && !d.result && d.pot > potShown.current;
    const winners0 = Object.entries(d.result?.won || {}) as [string, number][];
    const paying = winners0.length > 0 && !s.paidOut;
    if (newHand) {
      s.paidOut = false;
      s.wonShown.clear();
      setHeld({});
    }
    d.seats.forEach((seat, i) => {
      const last = newHand ? 0 : (s.lastBet[i] ?? 0);
      if (seat.bet > last) {
        flyChips(stackEls.current[i], betEls.current[i], seat.bet - last);
        audio.chips(2);
      } else if (seat.bet < last && collecting)
        flyChips(betEls.current[i], potEl.current!, last, { delay: 150 });
      s.lastBet[i] = seat.bet;
    });
    if (paying) {
      s.paidOut = true;
      const total = winners0.reduce((a, [, v]) => a + v, 0);
      // the pot empties into the winners' stacks, their counters tick up when the chips arrive
      if (!newHand) {
        const before = s.prev?.seats ?? [];
        setHeld(
          Object.fromEntries(
            winners0.map(([pid]) => {
              const b = before.find((x) => x.pid === pid);
              return [pid, { chips: b?.chips ?? 0, out: b?.out ?? false }];
            }),
          ),
        );
        later(3000, () => setHeld({}));
      }
      const flights = winners0.map(([pid, v], k) => {
        const i = d.seats.findIndex((x) => x.pid === pid);
        return i >= 0
          ? flyChips(potEl.current!, stackEls.current[i], v, {
              delay: 500 + k * 250,
              dur: 800,
            }).then(() => {
              if (!alive.current) return;
              setHeld(({ [pid]: _, ...rest }) => rest);
              setCashin((c) => new Set(c).add(pid));
              later(900, () =>
                setCashin((c) => {
                  const next = new Set(c);
                  next.delete(pid);
                  return next;
                }),
              );
            })
          : null;
      });
      later(700, () => audio.cashIn(total, d.bb));
      Promise.all(flights).then(() => alive.current && setPot(0));
    } else if (!d.result && (collecting || newHand || d.pot < potShown.current || pot === null)) {
      const v = d.pot;
      if (collecting) later(750, () => setPot(v));
      else setPot(v);
    }

    // bubbles: the winnings, the last action
    const winners = new Set(Object.keys(d.result?.won || {}));
    for (const seat of d.seats)
      if (winners.has(seat.pid) && d.result && !s.wonShown.has(seat.pid)) {
        s.wonShown.add(seat.pid);
        showBubble(seat.pid, `+${fmt(d.result.won[seat.pid])}`, 'won');
      }
    const log = d.log;
    const logKey = log ? `${d.hand}-${log.pid}-${log.action}-${log.amount}` : null;
    if (log && logKey !== s.lastLogKey) {
      const a = log.action;
      showBubble(
        log.pid,
        a === 'raise' ? t('poker.actions.raise', { n: fmt(log.amount) }) : t(`poker.actions.${a}`),
        a,
      );
    }
    s.lastLogKey = logKey;

    // music & sounds on phase changes: suspense music that builds up with the stakes (see
    // stakes()), every hand the next track; it breaks off for the resolution
    if (d.phase !== s.lastPhase || newHand) {
      const live = ['guess', 'bet', 'reveal', 'runout'].includes(d.phase);
      if (live) audio.playMusic('stakes');
      if (d.phase === 'guess') {
        if (newHand) audio.flip();
      } else if (d.phase === 'showdown') {
        audio.fadeOutMusic(1.2);
        audio.drumroll(1.2);
        later(1300, () => audio.win());
      } else if (d.phase === 'win') {
        audio.fadeOutMusic(0.8);
        audio.coin();
      } else if (d.phase === 'runout') {
        audio.alarm();
      } else if (!live) audio.fadeOutMusic();
    }
    s.lastPhase = d.phase;
    s.lastHand = d.hand;
    s.prev = d;
  }, [d]);

  useGameEvent<Ev>((e) => {
    if (e.e === 'guessed') audio.submit();
    else if (e.e === 'action') {
      if (e.action === 'fold') audio.whoosh();
      else if (e.action === 'check') audio.knock();
      else if (e.action === 'allin') {
        audio.alarm();
        audio.chips(8);
      } else audio.chips(e.action === 'raise' ? 5 : 3);
    } else if (e.e === 'busted') {
      audio.thud();
      setBusted({ text: t('poker.busted', { name: api.player(e.pid).name }), on: d });
    } else if (e.e === 'blinds') {
      audio.ding();
    }
  });

  // ------------------------------------------------ the clock: turn timers, status bar, music
  // when the current countdown started (kept while its end stays the same)
  const ends =
    d.phase === 'guess' ? d.guessEndsAt : d.phase === 'bet' && d.turn ? d.turn.endsAt : null;
  const start = useRef<{ ends: number | null; at: number }>({ ends: null, at: 0 });
  if (ends && start.current.ends !== ends) start.current = { ends, at: api.serverNow() };
  const frac = useComputed(() => {
    const now = serverClock.value;
    if (!ends) return null;
    return Math.max(0, (ends - now) / Math.max(1, ends - start.current.at));
  });
  const turnBar = useComputed(() => {
    const f = frac.value;
    if (f === null || d.phase !== 'bet') return 'width:0';
    return barStyle(f, f < 0.25 ? 'var(--red)' : f < 0.5 ? 'var(--yellow)' : 'var(--green)');
  });
  const statusBar = useComputed(() => (frac.value === null ? 'width:0' : barStyle(frac.value)));
  // the music follows the stakes, gliding (no jumps in tempo)
  const level = useRef(0);
  useSignalEffect(() => {
    const f = frac.value;
    void serverClock.value;
    level.current += (stakes(d, f === null ? 0 : 1 - f) - level.current) * 0.087;
    audio.setIntensity(level.current);
  });

  // ------------------------------------------------ the table stays centred
  // (the 16:9 layout leaves room for the hints); only if they would overlap does it move right
  useLayoutEffect(() => {
    const mainEl = main.current!;
    const hintsEl = hints.current!;
    const tableEl = table.current!;
    /** Do the hints on the left touch the table (the rail's ellipse or a seat)? */
    function hintsOverlap() {
      const gap = innerWidth * 0.008;
      const r = hintsEl.getBoundingClientRect();
      const left = r.left - gap,
        right = r.right + gap,
        top = r.top - gap,
        bottom = r.bottom + gap;
      const e = rail.current!.getBoundingClientRect();
      const rx = e.width / 2,
        ry = e.height / 2,
        cx = e.left + rx,
        cy = e.top + ry;
      // closest point of the hint box to the ellipse's centre, in coordinates where the ellipse is the unit circle
      const nx = (Math.min(Math.max(cx, left), right) - cx) / rx;
      const ny = (Math.min(Math.max(cy, top), bottom) - cy) / ry;
      if (rx && ry && nx * nx + ny * ny < 1) return true;
      return seatEls.current.some((el) => {
        const b = el.getBoundingClientRect();
        return b.left < right && b.right > left && b.top < bottom && b.bottom > top;
      });
    }
    function placeTable() {
      tableEl.style.marginLeft = tableEl.style.marginRight = '';
      const w = mainEl.clientWidth;
      if (!w || !hintsEl.offsetHeight) return;
      const m = parseFloat(getComputedStyle(tableEl).marginLeft);
      const step = Math.max(4, w * 0.005);
      for (let dx = step; dx <= w * 0.35 && hintsOverlap(); dx += step) {
        // first use up the margin on the right, then the table gets narrower
        tableEl.style.marginLeft = `${m + dx}px`;
        tableEl.style.marginRight = `${Math.max(w * 0.01, m - dx)}px`;
      }
    }
    // re-place when the screen changes size or a hint is turned up (the hint column grows)
    const ro = new ResizeObserver(() => placeTable());
    ro.observe(mainEl);
    ro.observe(hintsEl);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------ status line & banner
  let status: ComponentChildren = '';
  let banner: { text: string; cls: string } | null = null;
  if (d.phase === 'guess') {
    const guessed = d.seats.filter((s) => s.inHand && s.guessed).length;
    const total = d.seats.filter((s) => s.inHand).length;
    status = `${t('poker.guessPhase')} ${t('poker.guessed', { n: guessed, total })}`;
  } else if (d.phase === 'bet' && d.turn) {
    status = t('poker.turn', { name: api.player(d.turn.pid).name });
  } else if (d.phase === 'reveal' && d.answer != null) {
    status = t('poker.answerRound');
  } else if (d.phase === 'runout') {
    status = t('poker.runout');
    banner = { text: t('poker.runout'), cls: 'runout' };
  } else if (d.phase === 'showdown' && d.result) {
    const won = Object.keys(d.result.won);
    status =
      won.length > 1
        ? t('poker.split')
        : t('poker.wins', { name: api.player(won[0]).name, n: fmt(d.result.won[won[0]]) });
    banner = { text: t('poker.showdown'), cls: '' };
  } else if (d.phase === 'win' && d.result) {
    const pid = Object.keys(d.result.won)[0];
    status = <IconText text={t('poker.noShowdown', { name: api.player(pid).name })} />;
  }
  if (busted?.on === d) banner = { text: busted.text, cls: 'busted' };

  const winners = new Set(Object.keys(d.result?.won || {}));
  const labels = [t('poker.hint', { n: 1 }), t('poker.hint', { n: 2 }), t('poker.answer')];
  return (
    <>
      <div class="pk-header">
        <div class="chip round">{t('poker.hand', { n: d.hand, total: d.maxHands })}</div>
        <div class="chip">{t('poker.blinds', { sb: fmt(d.sb), bb: fmt(d.bb) })}</div>
        <div class="muted pk-next">
          {d.nextBlindsIn == null
            ? ''
            : d.nextBlindsIn <= 1
              ? t('poker.nextBlindsOne')
              : t('poker.nextBlinds', { n: d.nextBlindsIn })}
        </div>
      </div>
      <div class="panel pk-question">
        <div class="row">
          <div class="chip set">
            <Emoji e={d.question.set.icon} size={24} />
            {d.question.set.title}
          </div>
          <div class="pk-q-unit">
            {d.question.unit ? t('quiz.answerIn', { unit: d.question.unit }) : ''}
          </div>
        </div>
        <div class="pk-q-text">{d.question.text}</div>
      </div>
      <div class="pk-main" ref={main}>
        {/* the hints lie open on the left, below the question; the table keeps the middle for the pot */}
        <div class="pk-hints" ref={hints}>
          <Card text={texts[0]} label={labels[0]} />
          <Card text={texts[1]} label={labels[1]} />
        </div>
        <div class="pk-table" ref={table}>
          <div class="pk-rail" ref={rail} />
          <div class="pk-felt">
            <div class="pk-felt-line" />
            {/* the pot has the middle of the felt; the answer pops up above it once revealed */}
            <div class="pk-centre">
              <div
                class={
                  texts[2] == null
                    ? 'pk-answer hidden'
                    : `pk-answer pop-in${d.phase === 'bet' || d.phase === 'reveal' ? ' line' : ''}`
                }
              >
                <div class="pk-answer-label">{labels[2]}</div>
                <div class="pk-answer-num">{texts[2] ?? ''}</div>
              </div>
              {/* paid out: the plaque goes, its room stays (chips still fly from here, the answer stays put) */}
              <div class={pot ? 'pk-pot' : 'pk-pot empty'} ref={potEl}>
                <div class="pk-pot-chips">{pot ? <Chips n={pot} unit={chipUnit} /> : null}</div>
                <div>
                  <div class="pk-pot-label">{t('poker.pot')}</div>
                  <div class="pk-pot-num">{pot === null ? '' : fmt(pot)}</div>
                </div>
              </div>
            </div>
          </div>
          <div class={banner ? `pk-banner pop-in ${banner.cls}` : 'pk-banner hidden'}>
            {banner?.text ?? ''}
          </div>
          {/* flying chips (bets, pot collection, winnings) */}
          <div class="pk-fx" ref={fx} />
          {d.seats.map((s, i) => {
            const p = api.player(s.pid);
            const pos = seatPos(i, n);
            // the chips lie on the felt: the stack in front of the seat, bets further in
            // (seats at the top and bottom: the bet goes next to the stack, the cards need the room)
            const vertical = Math.abs(pos.y) > 0.6;
            const shown = held[s.pid] ?? s;
            const bubble = bubbles[s.pid];
            return (
              <>
                <div
                  class="pk-stack"
                  ref={(el) => {
                    if (el) stackEls.current[i] = el;
                  }}
                  style={{
                    left: `${50 + pos.x * 36}%`,
                    top: `${50 + pos.y * (vertical ? 27 : 33)}%`,
                  }}
                >
                  {!shown.out && <Chips n={shown.chips} unit={chipUnit} />}
                </div>
                <div
                  class="pk-bet"
                  ref={(el) => {
                    if (el) betEls.current[i] = el;
                  }}
                  style={
                    vertical
                      ? {
                          left: `${50 + pos.x * 36 + (pos.x < -0.05 ? -13 : 13)}%`,
                          top: `${50 + pos.y * 25}%`,
                        }
                      : { left: `${50 + pos.x * 24}%`, top: `${50 + pos.y * 18}%` }
                  }
                >
                  {s.bet > 0 && (
                    <>
                      <Chips n={s.bet} unit={chipUnit} />
                      <span>{fmt(s.bet)}</span>
                    </>
                  )}
                  {s.allIn && !s.folded && s.bet > 0 && (
                    <span class="pk-allin-tag">{t('poker.tags.allin')}</span>
                  )}
                </div>
                <div
                  ref={(el) => {
                    if (el) seatEls.current[i] = el;
                  }}
                  class={`pk-seat${s.folded || !s.inHand ? ' folded' : ''}${s.out ? ' out' : ''}${s.allIn && !s.folded ? ' allin' : ''}${s.turn ? ' turn' : ''}${winners.has(s.pid) ? ' winner' : ''}${cashin.has(s.pid) ? ' pk-cashin' : ''}`}
                  style={{ left: `${50 + pos.x * 47}%`, top: `${50 + pos.y * 44}%` }}
                >
                  <div class="pk-face">
                    <Face p={p} size={64} />
                    <div class="pk-tags">
                      {s.dealer && <span class="pk-tag d">{t('poker.tags.dealer')}</span>}
                      {s.sb && !s.out && <span class="pk-tag sb">{t('poker.tags.sb')}</span>}
                      {s.bb && !s.out && <span class="pk-tag bb">{t('poker.tags.bb')}</span>}
                      {s.allIn && !s.folded && !s.bet && !s.out && (
                        <span class="pk-tag allin">{t('poker.tags.allin')}</span>
                      )}
                      {d.phase === 'guess' && s.inHand && (
                        <span class={s.guessed ? 'pk-tag ok' : 'pk-tag wait'}>
                          {s.guessed ? '✔' : '…'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div class="pk-name">{p.name}</div>
                  <div class="pk-chips">{shown.out ? t('poker.tags.out') : fmt(shown.chips)}</div>
                  {/* guess card at showdown */}
                  <div
                    class={
                      s.guess != null
                        ? `pk-guess pop-in${winners.has(s.pid) ? ' best' : ''}`
                        : 'pk-guess hidden'
                    }
                  >
                    {s.guess != null ? fmtAnswer(s.guess, d.question.year) : ''}
                  </div>
                  <div class="pk-timer">
                    <div style={d.turn?.pid === s.pid ? turnBar : 'width:0'} />
                  </div>
                  <div
                    class={
                      bubble
                        ? `pk-bubble pop-in ${bubble.cls}${bubble.hidden ? ' hidden' : ''}`
                        : 'pk-bubble hidden'
                    }
                  >
                    {bubble?.text ?? ''}
                  </div>
                </div>
              </>
            );
          })}
        </div>
      </div>
      <div class="pk-status-row">
        <div class="pk-status">{status}</div>
        <div class="pk-status-bar">
          <div class="pk-status-fill" style={statusBar} />
        </div>
      </div>
    </>
  );
}
