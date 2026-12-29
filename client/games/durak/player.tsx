import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useScreenRoot, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IconText, PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { Hand, PlayingCard, Suit } from '/js/ui/cards.js';
import { rankOf, cardDrag, type CardDrag, type DropVerdict } from '/js/common/cards.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { bustScale } from '/js/common/bust.js';
import { Seat } from './host.js';
import { useKeys } from '/js/ui/keys.js';
import { Deck, Discard, Table } from './table.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  beats,
  type Card,
  type DurakMsg,
  type DurakPlayerView,
  type DurakTypes,
} from '/shared/games/durak.js';

type Api = PlayerApi<DurakTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<DurakTypes, 'playerEvent'>;
type View = DurakPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/css/cards.css');
useCss('/games/durak/durak.css');

/** Phone of "Dummkopf": your hand, the table and the moves. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), table: screen(TableScreen), end: screen(End) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [2, 3, 4].map((n) => t(`durak.intro.rule${n}`));
  if (d.schieben) rules.push(t('durak.intro.schieben'));
  if (d.cheating) rules.push(t('durak.intro.cheat'));
  return (
    <PlayerIntro game="durak" rules={rules}>
      <Hand cards={d.hand} w="46px" />
    </PlayerIntro>
  );
}

const openPairs = (x: V<'table'>) => x.table.map((tp, i) => (!tp.d ? i : -1)).filter((i) => i >= 0);

function TableScreen({ data: x, api }: Props<'table'>) {
  const { t, vibrate } = api;
  const me = api.me()?.id;
  const root = useScreenRoot();
  const [picked, setPicked] = useState<Set<Card>>(() => new Set());
  // a message instead of the hint (an error, "pick a card") – until the next view or tap
  const [note, setNote] = useState<{ text: string; cls: string; on: V<'table'> } | null>(null);
  // the cards still in the hand
  const hand = new Set(x.hand);
  const selected = new Set([...picked].filter((c) => hand.has(c)));
  const isDef = me === x.defender;

  /** Whether I may play at all right now (illegal cards only when cheating is on). */
  const canPlay = (v: V<'table'>) =>
    me === v.defender ? !v.taking && openPairs(v).length > 0 : v.canAttack;
  /** Defender: may this card push the attack on ("Schieben")? */
  const canPush = (v: V<'table'>, c: Card) => me === v.defender && v.transfer.includes(c);
  const send = (msg: DurakMsg) => {
    vibrate(15);
    api.send(msg);
  };
  const clearPicks = () => {
    setPicked(new Set());
    setNote(null);
  };

  // drag & drop: hand → table (attack) or hand → an open attack card (defend); the defender pushes
  // on by dropping a card of the same rank onto the free table; tapping still works
  const latest = useRef({ x, selected });
  latest.current = { x, selected };
  const drag = useRef<CardDrag | null>(null);
  useEffect(() => {
    const verdict = (ok: boolean): DropVerdict =>
      ok ? true : latest.current.x.cheating ? 'warn' : false;
    drag.current = cardDrag(root, {
      vibrate,
      canDrag: () => canPlay(latest.current.x),
      // picking up a selected card takes all selected ones along (same rank, attacking only)
      group: (c) => {
        const { x: v, selected: sel } = latest.current;
        return me !== v.defender && sel.has(c) ? [...sel] : [c];
      },
      accepts(zone, cards) {
        const v = latest.current.x;
        if (!canPlay(v)) return false;
        if (me !== v.defender)
          return zone === 'table' && verdict(cards.every((c) => v.legal.includes(c)));
        if (cards.length !== 1) return false;
        if (zone === 'table' && canPush(v, cards[0])) return true;
        const open = openPairs(v);
        // dropped anywhere on the table: fine if only one attack is open
        const i =
          zone === 'table'
            ? open.length === 1
              ? open[0]
              : -1
            : zone.startsWith('pair:')
              ? Number(zone.slice(5))
              : -1;
        return open.includes(i) && verdict(beats(v.table[i].a, cards[0], v.trump));
      },
      onDrop({ zone, cards }) {
        const v = latest.current.x;
        if (me !== v.defender) send({ a: 'attack', cards });
        else if (zone === 'table' && canPush(v, cards[0])) send({ a: 'transfer', card: cards[0] });
        else
          send({
            a: 'defend',
            i: zone === 'table' ? openPairs(v)[0] : Number(zone.slice(5)),
            card: cards[0],
          });
        clearPicks();
      },
    });
    return () => drag.current?.destroy();
  }, []);
  // after every render: re-mark the zones and the lifted cards (a drag may be running)
  useLayoutEffect(() => {
    drag.current?.refresh();
  });

  useGameEvent<Ev>((e) => {
    if (e.e === 'error') {
      vibrate([40, 30, 40]);
      const key = `durak.player.errors.${e.error}`;
      setNote({ text: t(key) === key ? e.error : t(key), cls: 'dkp-status err', on: x });
    } else if ((e.e === 'caught' && e.pid === me) || (e.e === 'false_alarm' && e.pid === me))
      vibrate([200, 60, 200]);
    else if (e.e === 'bout' && (e.attacker === me || e.defender === me)) vibrate([40, 30, 40]);
    // only a few seconds are left to throw in
    else if (e.e === 'take' && e.pid !== me && !mineSeat?.out) vibrate([40, 30, 40]);
  });

  function tapCard(c: Card) {
    vibrate(6);
    let next: Set<Card>;
    if (selected.has(c)) next = new Set([...selected].filter((s) => s !== c));
    else if (isDef) next = new Set([c]);
    else {
      // several cards at once only with the same rank
      const r = rankOf(c);
      next = new Set([...selected].filter((s) => rankOf(s) === r));
      next.add(c);
    }
    setPicked(next);
    setNote(null);
  }

  function defendAt(i: number) {
    const [card] = selected;
    if (!card) {
      setNote({ text: t('durak.player.pickCard'), cls: 'dkp-status', on: x });
      return;
    }
    send({ a: 'defend', i, card });
    setPicked(new Set());
  }

  // no hint what to do (the buttons and the drop zones tell): only a note (an error), that the
  // defender takes (without a TV nothing else tells) – or, once out, the place (no hand, no
  // buttons: the line costs nothing)
  const mineSeat = x.seats.find((s) => s.pid === me);
  const status =
    note && note.on === x
      ? note
      : x.taking && x.table.length > 0
        ? {
            text: isDef
              ? t('durak.player.taking')
              : t('durak.taking', { name: api.player(x.defender).name }),
            cls: 'dkp-status dkp-taking',
          }
        : mineSeat?.out
          ? { text: t('durak.player.out', { n: mineSeat.out }), cls: 'dkp-status' }
          : null;

  // 📳 a move only I can make (defend, open the attack): buzz shortly before the time is up
  // (the start of a bout already buzzes via the 'bout' event)
  const mustAct =
    !mineSeat?.out &&
    !x.closing &&
    ((isDef && !x.taking && openPairs(x).length > 0) || (me === x.attacker && !x.table.length));
  const attention = mustAct ? `${x.key}:${x.endsAt}` : null;
  useEffect(() => {
    api.attention(attention ? { key: attention, endsAt: x.endsAt } : null);
  }, [attention]);

  const legal = new Set(x.legal);
  // with cheating on, everything is playable (illegal cards are marked)
  const dim = new Set(x.hand.filter((c) => !legal.has(c)));
  const playable = x.cheating ? canPlay(x) : true;
  const sel = [...selected];
  const illegal = sel.some((c) => !legal.has(c));
  const open = openPairs(x);
  const defendOk = isDef && sel.length > 0 && !x.taking && open.length === 1;
  const beatsIt = defendOk ? beats(x.table[open[0]].a, sel[0], x.trump) : false;
  const wide = useWide();
  const scale = useMemo(() => bustScale(0.15), []);
  const attack = () => {
    send({ a: 'attack', cards: sel });
    setPicked(new Set());
  };
  const canAttackNow = x.canAttack && !isDef && sel.length > 0 && (!illegal || x.cheating);
  // the PC keys: 1–9 pick a card, Enter plays (attack or defend), Esc lets go
  useKeys(
    {
      choice: (i) => playable && x.hand[i] && tapCard(x.hand[i]),
      main: () => {
        if (canAttackNow) attack();
        else if (defendOk && (beatsIt || x.cheating)) defendAt(open[0]);
      },
      back: clearPicks,
    },
    wide,
  );
  const trump = (
    <div class="dkp-trump">
      <Suit suit={x.trump} size={18} />
      <span>{String(x.deck)}</span>
    </div>
  );
  // the whole table – down to the hand – takes attacks; the open attack cards in it (pair:<i>)
  // take defenses. The note sits at its bottom: the zone stays as big, nothing jumps
  const table = (cw: string) => (
    <div class="dkp-table" data-drop="table">
      <Table d={x} onTarget={isDef && !x.taking ? defendAt : null} cw={cw} />
      {status && <div class={status.cls}>{status.text}</div>}
    </div>
  );
  const handEl = (w: string) => (
    <div class="dkp-hand">
      <Hand cards={x.hand} selected={selected} dim={dim} onTap={playable ? tapCard : null} w={w} />
    </div>
  );
  const buttons = (
    <div class="dkp-btns">
      {x.canAttack && !isDef && (
        <button
          class={illegal ? 'btn red' : 'btn yellow'}
          disabled={!sel.length || (illegal && !x.cheating)}
          onClick={attack}
        >
          <IconText
            text={illegal && x.cheating ? t('durak.player.cheatPlay') : t('durak.player.play')}
          />
        </button>
      )}
      {defendOk && (beatsIt || x.cheating) && (
        <button class={beatsIt ? 'btn yellow' : 'btn red'} onClick={() => defendAt(open[0])}>
          <Emoji e={beatsIt ? '🛡️' : '🤫'} size={16} cls="inline" />{' '}
          <PlayingCard card={sel[0]} w="22px" />
        </button>
      )}
      {isDef && sel.length > 0 && !x.taking && canPush(x, sel[0]) && (
        <button
          class="btn ghost"
          onClick={() => {
            send({ a: 'transfer', card: sel[0] });
            setPicked(new Set());
          }}
        >
          <Emoji e="➡️" size={16} cls="inline" /> {t('durak.player.transfer')}{' '}
          <PlayingCard card={sel[0]} w="22px" />
        </button>
      )}
      {x.canTake && (
        <button class="btn ghost" onClick={() => send({ a: 'take' })}>
          {t('durak.player.take')}
        </button>
      )}
      {x.canPass && (
        <button class="btn green" onClick={() => send({ a: 'pass' })}>
          {t('durak.player.pass')}
        </button>
      )}
      {x.canAccuse && (
        <button class="btn red dkp-accuse" onClick={() => send({ a: 'accuse' })}>
          <Emoji e="🚨" size={16} cls="inline" /> {t('durak.player.accuse')}
        </button>
      )}
    </div>
  );
  // a PC: the table as the TV shows it, the whole width – everybody's seat (with their hand as a
  // fan) across the top, the discard pile above the deck (with the trump) on the left, the table in
  // the middle, my hand along the bottom, my moves in a small panel in the bottom left corner
  if (wide)
    return (
      <WideFrame
        cls="dkp"
        fill
        corner
        stage={
          <div class="dkp-stage">
            <div class="dk-seats dkp-seats-wide">
              {x.seats.map((st) => (
                <Seat key={st.pid} api={api} st={st} x={x} scale={scale} />
              ))}
            </div>
            <div class="dkp-board">
              <div class="dkp-piles">
                <Discard t={t} d={x} w="3.6vw" />
                <Deck t={t} d={x} w="4.2vw" suit={28} />
              </div>
              {table('6.2vw')}
            </div>
            {handEl('5.6vw')}
          </div>
        }
        mine={
          <>
            <TimerBar endsAt={x.closing ? null : x.endsAt} />
            {buttons}
            <div class="muted dkp-keys">{t('durak.player.keys')}</div>
          </>
        }
      />
    );
  return (
    <div class="g-col dkp">
      <div class="dkp-seats">
        {x.seats
          .filter((s) => s.pid !== me)
          .map((s) => (
            <div class={`dkp-seat${s.role ? ` ${s.role}` : ''}${s.out ? ' isout' : ''}`}>
              <Face p={api.player(s.pid)} size={22} />
              <span>{String(s.n)}</span>
            </div>
          ))}
        {trump}
      </div>
      <TimerBar endsAt={x.closing ? null : x.endsAt} />
      {table('44px')}
      {handEl('50px')}
      {buttons}
    </div>
  );
}

function End({ data: d, api }: Props<'end'>) {
  const { t } = api;
  const me = api.me()?.id;
  const mine = d.ranking.find((r) => r.pid === me);
  return (
    <div class="p-center">
      {me === d.durak ? (
        <div class="qp-big">{t('durak.player.youAreDurak')}</div>
      ) : (
        mine && <div class="qp-big">{t('durak.player.out', { n: mine.rank })}</div>
      )}
      <div class="big">
        {d.durak ? t('durak.durakIs', { name: api.player(d.durak).name }) : t('durak.noDurak')}
      </div>
    </div>
  );
}
