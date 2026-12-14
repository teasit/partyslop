import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Bust, Dom, HostIntro, IconText, TimerBar } from '/js/ui/components.js';
import { bustScale } from '/js/common/bust.js';
import { Pile, PlayingCard, Suit } from '/js/ui/cards.js';
import { SUIT_NAME } from '/js/common/cards.js';
import { reactAvatars, wearClownHat, type Pose } from '/js/common/pixel.js';
import { eventText, Table } from './table.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { DurakHostView, DurakSeat, DurakTypes } from '/shared/games/durak.js';

type Api = HostApi<DurakTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<DurakTypes, 'hostEvent'>;
type View = DurakHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/css/cards.css');
useCss('/games/durak/durak.css');

/** TV of "Dummkopf". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), table: screen(TableScreen), end: screen(End) },
    { cls: 'durak', onDestroy: () => api.audio.setIntensity(0), keepOut: '.dk-center' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`durak.intro.rule${n}`));
  if (d.schieben) rules.push(t('durak.intro.schieben'));
  if (d.cheating) rules.push(t('durak.intro.cheat'));
  const suit = d.trumpCard.slice(-1);
  return (
    <HostIntro game="durak" endsAt={d.endsAt} rules={rules} music="casino">
      <div class="chip info dk-trump-info">
        {t('durak.intro.info', { n: d.players })}
        <PlayingCard card={d.trumpCard} w="3.2vw" />
        <Suit suit={suit} size={28} />
        {SUIT_NAME[suit]}
      </div>
    </HostIntro>
  );
}

/**
 * How much is at stake (0..1) – drives the suspense music: low while the deck is full, rising as
 * it runs out, the top once only two players are left with an empty deck.
 */
function stakes(x: V<'table'>, deckStart: number): number {
  const left = x.seats.filter((s) => !s.out).length;
  if (!x.deck) return left <= 2 ? 1 : 0.8;
  const used = deckStart > 0 ? 1 - x.deck / deckStart : 1;
  return 0.15 + 0.55 * used;
}

/** The resting face of a seat: relieved when out, pondering while defending, sad while taking. */
function basePose(pid: string, x: V<'table'>): Pose {
  if (x.seats.find((q) => q.pid === pid)?.out) return 'proud';
  if (pid !== x.defender) return 'idle';
  if (x.taking) return 'sad';
  return x.table.some((tp) => !tp.d) ? 'thinking' : 'idle';
}

/** The emotions players act out on game events (for a moment, then back to their resting face). */
function reactions(e: Ev): [string, Pose][] {
  switch (e.e) {
    case 'beaten':
      return [[e.pid, 'happy']];
    case 'took':
      return [[e.pid, 'disappointed']];
    case 'transfer':
      return [
        [e.pid, 'laughing'],
        [e.to, 'surprised'],
      ];
    case 'caught':
      return [
        [e.pid, 'surprised'],
        [e.by, 'proud'],
      ];
    case 'false_alarm':
      return [[e.pid, 'angry']];
    case 'got_away':
      return e.cheats.map((c): [string, Pose] => [c.pid, 'laughing']);
    case 'out':
      return e.pids.map((p): [string, Pose] => [p, 'happy']);
    case 'over':
      return e.durak ? [[e.durak, 'sad']] : [];
    default:
      return [];
  }
}

/** A player's bust in a frame (frame = role), the hand as a fan of card backs above it. */
function Seat({ api, st, x, scale }: { api: Api; st: DurakSeat; x: V<'table'>; scale: number }) {
  const { t } = api;
  const p = api.player(st.pid);
  const badge = st.out
    ? ['out', t('durak.out', { n: st.out })]
    : st.role
      ? [st.role, t(`durak.role.${st.role}`)]
      : st.passed
        ? ['passed', t('durak.passed')]
        : null;
  const shown = Math.min(st.n, 12);
  const spread = Math.min(9, 60 / Math.max(shown, 1));
  return (
    <div
      class={`dk-seat${st.role ? ` ${st.role}` : ''}${st.out ? ' isout' : ''}${st.online ? '' : ' offline'}`}
    >
      <div class="dk-fan">
        {Array.from({ length: shown }, (_, i) => (
          <div class="dk-back" style={{ '--r': `${(i - (shown - 1) / 2) * spread}deg` }} />
        ))}
      </div>
      <div class="dk-head">
        <Bust p={p} mood={basePose(st.pid, x)} scale={scale} cls="dk-bust" />
        <span class="dk-n">{String(st.n)}</span>
        <div class="dk-seat-name">{p.name}</div>
      </div>
      <span class={badge ? `dk-badge ${badge[0]}` : 'dk-badge hidden'}>
        {badge ? badge[1] : ''}
      </span>
    </div>
  );
}

/**
 * The TV: the players' heads across the top, the deck on the left, the table in the middle, the
 * discard pile on the right. The heads stay (keyed), so they act out game events and emotes
 * without being repainted away.
 */
function TableScreen({ data: x, api }: Props<'table'>) {
  const { t, audio } = api;
  const seats = useRef<HTMLDivElement>(null);
  const scale = useMemo(() => bustScale(0.15), []);
  const [flash, setFlash] = useState<{ text: string; cls: string; n: number } | null>(null);
  const flashTimer = useRef(0);
  useOnce(() => {
    // the music of Quiz Poker: suspense that builds up as the deck runs out
    audio.playMusic('stakes');
    return () => clearTimeout(flashTimer.current);
  });
  const deckStart = useRef(x.deck);
  const lastBout = useRef(x.bout);
  useEffect(() => {
    audio.setIntensity(stakes(x, deckStart.current));
    // every bout the next track, like every hand in Quiz Poker
    if (x.bout !== lastBout.current) audio.nextRound();
    lastBout.current = x.bout;
  }, [x.deck, x.bout, x.seats]);
  const showFlash = (text: string | null, cls: string, ms: number) => {
    if (!text) return;
    clearTimeout(flashTimer.current);
    setFlash((f) => ({ text, cls, n: (f?.n ?? 0) + 1 }));
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  };
  useGameEvent<Ev>((e) => {
    for (const [pid, pose] of reactions(e)) reactAvatars(pid, pose, seats.current!);
    // picking up cards makes no sound – the faces say enough
    if (e.e === 'attack' || e.e === 'defend') audio.flip();
    else if (e.e === 'transfer') {
      audio.flip();
      showFlash(eventText(api, e), 'transfer', 1600);
    } else if (e.e === 'beaten') audio.coin();
    else if (e.e === 'out') audio.fanfare();
    else if (e.e === 'caught' || e.e === 'false_alarm') {
      audio[e.e === 'caught' ? 'alarm' : 'buzzer']();
      showFlash(eventText(api, e), e.e, 2500);
    }
  });
  const ticker = x.log
    .map((ev) => ({ ev, s: eventText(api, ev) }))
    .filter((l) => l.s)
    .slice(-3);
  return (
    <>
      <div class="dk-seats" ref={seats}>
        {x.seats.map((st) => (
          <Seat key={st.pid} api={api} st={st} x={x} scale={scale} />
        ))}
      </div>
      <div class="dk-main">
        <div class="dk-side">
          <div class="dk-deck">
            {x.deck > 0 && <PlayingCard card={x.trumpCard} cls="dk-trumpcard" w="5vw" />}
            <Pile count={x.deck} w="5vw" />
            <div class="muted">{t('durak.deck')}</div>
          </div>
          <div class="dk-trump">
            <Suit suit={x.trump} size={36} />
            {t('durak.trump')}
          </div>
        </div>
        <div class="dk-center">
          <Table d={x} cw="6.8vw" />
          {x.taking && (
            <div class="dk-taking blink">
              {t('durak.taking', { name: api.player(x.defender).name })}
            </div>
          )}
        </div>
        <div class="dk-side">
          <div class="dk-discard">
            <Pile count={x.discard} w="4vw" />
            <div class="muted">{t('durak.discard')}</div>
          </div>
        </div>
      </div>
      <div class="dk-ticker">
        {ticker.map(({ ev, s }) => (
          <div class={`dk-ev ${ev.e}`}>{s}</div>
        ))}
      </div>
      <TimerBar
        endsAt={x.closing ? null : x.endsAt}
        onSecond={(s) => {
          if (s <= 5 && s > 0) audio.tick(s <= 3);
        }}
      />
      <div class="dk-flash">
        {flash && (
          <div key={flash.n} class={`dk-flash-box pop-in ${flash.cls}`}>
            <IconText text={flash.text} />
          </div>
        )}
      </div>
    </>
  );
}

function End({ data: d, api }: Props<'end'>) {
  const { t, avatarEl, audio } = api;
  useOnce(() => {
    audio.fadeOutMusic(0.8);
    audio.sad();
  });
  const p = d.durak ? api.player(d.durak) : null;
  // the Dummkopf gets the clown hat
  const av = useMemo(() => {
    if (!p) return null;
    const el = avatarEl(p, { pose: 'angry', scale: 8 });
    wearClownHat(el, 8);
    return el;
  }, [p]);
  return (
    <div class="g-center">
      <Dom node={av} />
      <h1 class="dk-durak">{p ? t('durak.durakIs', { name: p.name }) : t('durak.noDurak')}</h1>
      {d.hand.length > 0 && (
        <div class="phand" style={{ '--cw': '5vw', '--n': String(d.hand.length) }}>
          {d.hand.map((c) => (
            <PlayingCard card={c} />
          ))}
        </div>
      )}
    </div>
  );
}
