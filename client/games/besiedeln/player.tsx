import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, PlayerMessage, TimerBar } from '/js/ui/components.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { PictureColumns } from '/js/ui/columns.js';
import {
  Bank,
  Cost,
  Dice,
  IslandView,
  Log,
  OfferBox,
  PieceImg,
  ResIcon,
  ResRow,
  SeatRow,
  Swatch,
  phaseText,
  rulesOf,
  inWorld,
  seatName,
} from './board.js';
import {
  COST,
  RES,
  affords,
  bagTotal,
  emptyBag,
  type Bag,
  type BesiedelnMsg,
  type DevKind,
  type Piece,
  type Res,
  type World,
} from '/shared/games/besiedeln.js';
import type { Ghost, Island, PieceIcon, Target, Targets } from './island.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { BesiedelnPlayerView, BesiedelnTypes } from '/shared/games/besiedeln.js';

type Api = PlayerApi<BesiedelnTypes>;
type Ev = GamePart<BesiedelnTypes, 'playerEvent'>;
type View = BesiedelnPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;
type Play = V<'play'>;

useCss('/games/besiedeln/besiedeln.css');

/** Phone of Besiedeln: the island to tap on, your cards, and what you can do right now. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(PlayScreen) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api: base }: Props<'intro'>) {
  const api = inWorld(base, d.table);
  const s = d.table.seats[d.seat];
  return (
    <PlayerIntro
      game="besiedeln"
      rules={rulesOf(api, d.table)}
      title={api.t('besiedeln.player.you')}
      before={<Swatch color={s?.color ?? '#fff'} big />}
    />
  );
}

/** what the player is placing on the island (main phase) */
type Mode = Piece | null;

/** A build button: the piece as on the island, how many are left; on a big screen its cost too. */
function PieceBtn({
  kind,
  color,
  left,
  label,
  on = false,
  disabled,
  wide,
  onClick,
}: {
  kind: PieceIcon;
  color: string;
  left: number;
  label: string;
  on?: boolean;
  disabled: boolean;
  wide: boolean;
  onClick: () => void;
}) {
  const cost = COST[kind];
  return (
    <button
      class={on ? 'btn tile bsp-piece selected' : 'btn tile bsp-piece'}
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <span class="bsp-piece-img">
        <PieceImg kind={kind} color={color} px={wide ? 2.5 : 2} />
      </span>
      <span class="bsp-left">{left}</span>
      {wide && <Cost cost={cost} size={20} />}
    </button>
  );
}

/** A row of resources to count up (tap) and down (−): trades, giving back. */
function Picker({
  bag,
  max,
  onChange,
  disabled,
}: {
  bag: Bag;
  max?: Partial<Bag>;
  onChange: (b: Bag) => void;
  disabled?: (r: Res) => boolean;
}) {
  return (
    <div class="bsp-picker">
      {RES.map((r) => {
        const off = disabled?.(r) || (max !== undefined && (max[r] ?? 0) <= bag[r]);
        return (
          <div class={bag[r] ? 'bsp-pick on' : 'bsp-pick'}>
            <button
              class="btn tile bsp-rbtn"
              disabled={off}
              onClick={() => onChange({ ...bag, [r]: bag[r] + 1 })}
            >
              <ResIcon res={r} size={26} />
              <b>{bag[r]}</b>
            </button>
            <button
              class="btn tile bsp-minus"
              disabled={!bag[r]}
              onClick={() => onChange({ ...bag, [r]: Math.max(0, bag[r] - 1) })}
            >
              −
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Pick one resource (bank trade, monopoly, cornucopia). */
function OneOf({
  value,
  onPick,
  disabled,
  label,
}: {
  value: Res | null;
  onPick: (r: Res) => void;
  disabled?: (r: Res) => boolean;
  label?: (r: Res) => string;
}) {
  return (
    <div class="bsp-oneof">
      {RES.map((r) => (
        <button
          class={value === r ? 'btn tile bsp-rbtn selected' : 'btn tile bsp-rbtn'}
          disabled={disabled?.(r)}
          onClick={() => onPick(r)}
        >
          <ResIcon res={r} size={26} />
          {label && <b>{label(r)}</b>}
        </button>
      ))}
    </div>
  );
}

const DEV_ICON: Record<World, Record<DevKind, string>> = {
  island: { knight: '⚔️', roads: '🛣️', plenty: '🌾', monopoly: '💰', point: '⭐' },
  mars: { knight: '🚙', roads: '🛤️', plenty: '🚀', monopoly: '📝', point: '🔭' },
};

/**
 * The development cards in hand: a grid of cards (two columns) with icon, name and count. A tap
 * selects one and opens its menu below the grid – what it does and "Ausspielen" (picking resources
 * for cornucopia / monopoly). Victory points can't be played: only their text.
 */
function DevCards({ x, api, send }: { x: Play; api: Api; send: (m: BesiedelnMsg) => void }) {
  const { t } = api;
  const [sel, setSel] = useState<DevKind | null>(null);
  const [picking, setPicking] = useState(false);
  const [pick, setPick] = useState<Res[]>([]);
  const menu = useRef<HTMLDivElement>(null);
  const kinds = [...new Set(x.devs.map((d) => d.kind))];
  const close = () => {
    setSel(null);
    setPicking(false);
    setPick([]);
  };
  // the kind left the hand (played, stolen by nobody – but monopoly'd cards are resources): close
  useEffect(() => {
    if (sel && !kinds.includes(sel)) close();
  }, [kinds.join()]);
  // the menu opens below the grid: show it
  useEffect(() => {
    if (sel) menu.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [sel]);
  if (!x.devs.length) return null;
  const icons = DEV_ICON[x.table.world ?? 'island'];
  const need = sel === 'plenty' ? 2 : sel === 'monopoly' ? 1 : 0;
  const play = (k: DevKind) => {
    if (need > 0) {
      setPicking(true);
      setPick([]);
      return;
    }
    close();
    send({ a: 'play', kind: k });
  };
  return (
    <div class="bsp-devs">
      <div class="bsp-label">{t('besiedeln.player.devs')}</div>
      <div class="bsp-dgrid">
        {kinds.map((k) => {
          const cards = x.devs.filter((d) => d.kind === k);
          const allFresh = cards.every((d) => d.fresh);
          const can = x.can.play.includes(k);
          return (
            <button
              class={['bsp-dcard', can ? 'can' : '', sel === k ? 'on' : ''].join(' ').trim()}
              aria-pressed={sel === k}
              onClick={() => {
                if (sel === k) close();
                else {
                  setSel(k);
                  setPicking(false);
                  setPick([]);
                }
              }}
            >
              {allFresh && <span class="bsp-dcard-new">{t('besiedeln.player.fresh')}</span>}
              <span class="bsp-dcard-n">×{cards.length}</span>
              <Emoji e={icons[k]} size={30} />
              <span class="bsp-dcard-name">{t(`besiedeln.dev.${k}`)}</span>
            </button>
          );
        })}
      </div>
      {sel && (
        <div class="bsp-devmenu" ref={menu}>
          <div class="bsp-devmenu-head">
            <Emoji e={icons[sel]} size={30} />
            <b>{t(`besiedeln.dev.${sel}`)}</b>
          </div>
          <div class="bsp-devmenu-desc">{t(`besiedeln.dev.desc.${sel}`)}</div>
          {sel !== 'point' && !picking && (
            <button
              class="btn yellow block bsp-devplay"
              disabled={!x.can.play.includes(sel)}
              onClick={() => play(sel)}
            >
              {t('besiedeln.player.play')}
            </button>
          )}
          {picking && need > 0 && (
            <div class="bsp-devpick">
              <div>{t('besiedeln.player.pickRes', { n: need })}</div>
              <div class="bsp-oneof">
                {RES.map((r) => (
                  <button
                    class="btn tile bsp-rbtn"
                    disabled={
                      sel === 'plenty' && x.table.bank[r] <= pick.filter((p) => p === r).length
                    }
                    onClick={() => {
                      const next = [...pick, r];
                      if (next.length < need) return setPick(next);
                      const kind = sel;
                      close();
                      send({ a: 'play', kind, res: next });
                    }}
                  >
                    <ResIcon res={r} size={26} />
                  </button>
                ))}
              </div>
              {pick.length > 0 && (
                <ResRow
                  bag={pick.reduce((b, r) => ({ ...b, [r]: (b[r] || 0) + 1 }), {} as Partial<Bag>)}
                  zeros={false}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The switch "Angebote automatisch ablehnen" – the server declines every offer of the others. */
function AutoDecline({ x, api }: { x: Play; api: Api }) {
  const on = x.autoDecline;
  return (
    <button
      class={on ? 'bsp-switch on' : 'bsp-switch'}
      role="switch"
      aria-checked={on}
      onClick={() => {
        api.vibrate(10);
        api.send({ a: 'autoDecline', on: !on });
      }}
    >
      <span class="bsp-switch-track" aria-hidden="true">
        <span class="bsp-switch-knob" />
      </span>
      <span>{api.t('besiedeln.player.autoDecline')}</span>
    </button>
  );
}

/** Trading: with the bank (and harbours), and – Stein 1 only – an offer to everybody. */
function Trade({ x, api, send }: { x: Play; api: Api; send: (m: BesiedelnMsg) => void }) {
  const { t } = api;
  const c = x.can;
  const me = x.seat;
  const [give, setGive] = useState<Res | null>(null);
  const [get, setGet] = useState<Res | null>(null);
  const [oGive, setOGive] = useState<Bag>(emptyBag());
  const [oGet, setOGet] = useState<Bag>(emptyBag());
  const o = x.table.offer;
  const mine = o && o.from === me;
  return (
    <div class="bsp-trade">
      <AutoDecline x={x} api={api} />
      {c.bank && (
        <div class="bsp-box">
          <div class="bsp-label">{t('besiedeln.player.bank')}</div>
          <div class="bsp-sub">{t('besiedeln.player.give')}</div>
          <OneOf
            value={give}
            onPick={(r) => {
              setGive(give === r ? null : r);
              if (get === r) setGet(null);
            }}
            disabled={(r) => x.hand[r] < c.rates[r]}
            label={(r) => t('besiedeln.player.rate', { n: c.rates[r] })}
          />
          <div class="bsp-sub">{t('besiedeln.player.get')}</div>
          <OneOf
            value={get}
            onPick={(r) => setGet(get === r ? null : r)}
            disabled={(r) => r === give || x.table.bank[r] <= 0}
          />
          <button
            class="btn yellow"
            disabled={!give || !get || give === get || x.hand[give] < c.rates[give]}
            onClick={() => {
              send({ a: 'bank', give: give!, get: get! });
              setGive(null);
              setGet(null);
            }}
          >
            {give && get ? (
              <span class="bsp-swap">
                <Cost cost={{ [give]: c.rates[give] }} /> → <ResIcon res={get} size={16} />
              </span>
            ) : (
              t('besiedeln.player.trade')
            )}
          </button>
        </div>
      )}
      {mine ? (
        <div class="bsp-box">
          <div class="bsp-label">{t('besiedeln.player.offer')}</div>
          <div class="bsp-offer-row">
            <ResRow bag={o.give} zeros={false} />
            <span>⇄</span>
            <ResRow bag={o.get} zeros={false} />
          </div>
          <div class="bsp-answers">
            {o.answers.map((a, i) =>
              i === me ? null : (
                <div class="bsp-answer">
                  <Face p={api.player(x.table.seats[i].pid)} size={24} />
                  <span>{seatName(api, x.table, i)}</span>
                  {a === true ? (
                    <button class="btn yellow small" onClick={() => send({ a: 'accept', seat: i })}>
                      {t('besiedeln.player.accept')}
                    </button>
                  ) : (
                    <span class="muted">{a === false ? '✖' : '…'}</span>
                  )}
                </div>
              ),
            )}
          </div>
          {o.answers.every((a, i) => i === me || a === false) && (
            <div class="muted">{t('besiedeln.player.nobody')}</div>
          )}
          <button class="btn ghost" onClick={() => send({ a: 'cancel' })}>
            {t('besiedeln.player.cancel')}
          </button>
        </div>
      ) : (
        c.offer && (
          <div class="bsp-box">
            <div class="bsp-label">{t('besiedeln.player.offer')}</div>
            <div class="bsp-sub">{t('besiedeln.player.give')}</div>
            <Picker bag={oGive} max={x.hand} onChange={setOGive} disabled={(r) => oGet[r] > 0} />
            <div class="bsp-sub">{t('besiedeln.player.get')}</div>
            <Picker bag={oGet} onChange={setOGet} disabled={(r) => oGive[r] > 0 || oGet[r] >= 9} />
            <div class="bsp-btns">
              <button
                class="btn ghost"
                disabled={!bagTotal(oGive) && !bagTotal(oGet)}
                onClick={() => {
                  setOGive(emptyBag());
                  setOGet(emptyBag());
                }}
              >
                {t('besiedeln.player.clear')}
              </button>
              <button
                class="btn yellow"
                disabled={!bagTotal(oGive) || !bagTotal(oGet)}
                onClick={() => {
                  send({ a: 'offer', give: oGive, get: oGet });
                  setOGive(emptyBag());
                  setOGet(emptyBag());
                }}
              >
                {t('besiedeln.player.send')}
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
}

function PlayScreen({ data: x, api: base }: Props<'play'>) {
  const api = inWorld(base, x.table);
  const { t, vibrate } = api;
  const tb = x.table;
  const turn = tb.turn;
  const c = x.can;
  const me = x.seat;
  const mySeat = tb.seats[me];
  const over = tb.winner !== null;
  const island = useRef<Island | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [sel, setSel] = useState<Target | null>(null);
  const [tab, setTab] = useState<'build' | 'trade'>('build');
  const [drop, setDrop] = useState<Bag>(emptyBag());
  const [note, setNote] = useState<{ text: string; err: boolean; id: number } | null>(null);
  const [roll, setRoll] = useState(0);
  /** the last roll's dice: the table only has them once the dice landed */
  const [rolled, setRolled] = useState<[number, number] | null>(null);
  useEffect(() => setRolled(null), [tb.dice?.join()]);
  const wide = useWide();
  const autoRef = useRef(x.autoDecline);
  autoRef.current = x.autoDecline;

  // the kraken: a buzz when it rises; three hits on it (counted here) slay it
  const kraken = tb.kraken;
  const hits = useRef({ id: 0, n: 0 });
  useEffect(() => {
    if (kraken && kraken.dead === null) vibrate([60, 40, 60]);
  }, [kraken?.id]);
  const onKraken = (id: number) => {
    if (hits.current.id !== id) hits.current = { id, n: 0 };
    const n = ++hits.current.n;
    vibrate(n >= 3 ? [40, 30, 120] : 25);
    if (n === 3) api.send({ a: 'kraken', id });
  };
  // the easter egg (once a game): a buzz when it sets out, one tap catches it (sent once)
  const egg = tb.egg;
  const eggSent = useRef(0);
  useEffect(() => {
    if (egg && egg.dead === null) vibrate([30, 60, 30, 60, 30]);
  }, [egg?.id]);
  const onEgg = (id: number) => {
    if (eggSent.current === id) return;
    eggSent.current = id;
    vibrate([40, 30, 120]);
    api.send({ a: 'egg', id });
  };

  // a note (an error, what was stolen, the card drawn) stays a few seconds
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), note.err ? 3500 : 5000);
    return () => clearTimeout(id);
  }, [note?.id]);
  const say = (text: string, err = false) => setNote({ text, err, id: Math.random() });

  // a new step of the game: forget what was half chosen
  const stamp = `${turn.no}.${turn.part}.${turn.phase}.${turn.actor}`;
  useEffect(() => {
    setSel(null);
    setMode(null);
    setDrop(emptyBag());
  }, [stamp]);

  useGameEvent<Ev>((e) => {
    const i = island.current;
    if (e.e === 'error') {
      vibrate([40, 30, 40]);
      const key = `besiedeln.player.errors.${e.error}`;
      say(t(key) === key ? e.error : t(key), true);
    } else if (e.e === 'roll') {
      setRolled(e.dice);
      setRoll((r) => r + 1);
      i?.harvest(e.dice, e.gains);
      if (e.gains.some((g) => g.seat === me)) setTimeout(() => vibrate(30), 1300);
    } else if (e.e === 'build') i?.built(e.kind, e.at, e.seat);
    else if (e.e === 'robber') i?.robberMoved(e.hex);
    else if (e.e === 'stolen') {
      if (e.from === me) {
        vibrate([80, 40, 80]);
        say(
          t('besiedeln.player.stolenFrom', {
            name: seatName(api, tb, e.to),
            res: t(`besiedeln.res.${e.res}`),
          }),
          true,
        );
      } else
        say(
          t('besiedeln.player.stoleFrom', {
            name: seatName(api, tb, e.from),
            res: t(`besiedeln.res.${e.res}`),
          }),
        );
    } else if (e.e === 'drew')
      say(t('besiedeln.player.drew', { kind: t(`besiedeln.dev.${e.kind}`) }));
    // declined automatically: the offer never shows, no buzz
    else if (e.e === 'offer' && e.seat !== me && !autoRef.current) vibrate(25);
    else if (e.e === 'win') vibrate(e.seat === me ? [60, 40, 60, 40, 200] : 300);
  });

  const send = (msg: BesiedelnMsg) => {
    vibrate(15);
    setSel(null);
    setMode(null);
    api.send(msg);
  };

  const myTurn = !over && turn.actor === me && turn.phase !== 'discard';
  const phase = turn.phase;
  const answering = !!tb.offer && c.answer && tb.offer.answers[me] === null;

  // 📳 a decision of mine is due
  const owes = !over && (myTurn || c.discard > 0);
  const dueAt = c.discard > 0 ? (turn.discard?.endsAt ?? turn.endsAt) : turn.endsAt;
  useEffect(() => {
    api.attention(owes ? { key: `${stamp}:${c.discard}`, endsAt: dueAt, turn: true } : null);
  }, [owes, stamp, dueAt, c.discard]);

  // what can be tapped on the island
  let targets: Targets | null = null;
  let ghost: Ghost = null;
  if (myTurn) {
    if (phase === 'setup') {
      if (turn.setup?.need === 'road') targets = { e: c.road };
      else targets = { v: c.settlement };
      ghost = { kind: turn.setup?.need === 'road' ? 'road' : 'settlement', seat: me };
    } else if (phase === 'robber') {
      targets = { h: c.robber };
      ghost = { kind: 'robber', seat: me };
    } else if (phase === 'roads') {
      targets = { e: c.road };
      ghost = { kind: 'road', seat: me };
    } else if (phase === 'main' && mode) {
      targets =
        mode === 'road'
          ? { e: c.road }
          : mode === 'settlement'
            ? { v: c.settlement }
            : { v: c.city };
      ghost = { kind: mode, seat: me };
    }
  }
  const has = (tg: Target | null) =>
    !!tg &&
    !!targets &&
    (tg.k === 'v' ? targets.v : tg.k === 'e' ? targets.e : targets.h)?.includes(tg.i) === true;
  const selected = has(sel) ? sel : null;

  /** the message for building / moving to the chosen target */
  const confirmMsg = (tg: Target): BesiedelnMsg | null => {
    if (phase === 'robber' && tg.k === 'h') return { a: 'robber', hex: tg.i };
    if (tg.k === 'e') return { a: 'build', kind: 'road', at: tg.i };
    if (tg.k === 'v')
      return {
        a: 'build',
        kind: phase === 'main' && mode === 'city' ? 'city' : 'settlement',
        at: tg.i,
      };
    return null;
  };
  const onTap = (tg: Target | null) => {
    if (!tg || !has(tg)) {
      setSel(null);
      return;
    }
    // tapping the chosen spot again builds there
    if (selected && selected.k === tg.k && selected.i === tg.i) {
      const m = confirmMsg(tg);
      if (m) send(m);
      return;
    }
    vibrate(8);
    setSel(tg);
  };

  const pieceLabel = (k: Piece | 'robber') =>
    k === 'robber' ? t('besiedeln.phase.robber', { name: '' }).trim() : t(`besiedeln.piece.${k}`);

  // --- the action area
  let action: ComponentChildren = null;
  if (over) {
    action = (
      <div class="bsp-status big">
        {tb.winner === me
          ? t('besiedeln.player.won')
          : t('besiedeln.player.lost', { name: seatName(api, tb, tb.winner) })}
      </div>
    );
  } else if (c.discard > 0) {
    const n = bagTotal(drop);
    action = (
      <div class="bsp-box">
        <div class="bsp-label">{t('besiedeln.player.discard', { n: c.discard })}</div>
        <Picker bag={drop} max={x.hand} onChange={setDrop} disabled={() => n >= c.discard} />
        <button
          class="btn yellow"
          disabled={n !== c.discard}
          onClick={() => {
            send({ a: 'discard', res: drop });
            setDrop(emptyBag());
          }}
        >
          {t('besiedeln.player.discardBtn', { k: n, n: c.discard })}
        </button>
      </div>
    );
  } else if (answering && tb.offer) {
    const o = tb.offer;
    // written from the sender's view: what they get is what I give
    action = (
      <div class="bsp-box hot bsp-offer">
        <div class="bsp-label">{t('besiedeln.player.offerTitle')}</div>
        <div class="bsp-offer-grid">
          <div class="bsp-offer-who">
            <Face p={api.player(tb.seats[o.from].pid)} size={48} />
            <span>{seatName(api, tb, o.from)}</span>
          </div>
          <div class="bsp-offer-rows">
            <div class="bsp-offer-row">
              <span class="bsp-sub">{t('besiedeln.player.youGive')}</span>
              <ResRow bag={o.get} zeros={false} size={22} />
            </div>
            <div class="bsp-offer-row">
              <span class="bsp-sub">{t('besiedeln.player.youGet')}</span>
              <ResRow bag={o.give} zeros={false} size={22} />
            </div>
          </div>
        </div>
        <div class="bsp-btns">
          <button
            class="btn yellow"
            disabled={!affords(x.hand, o.get)}
            onClick={() => send({ a: 'answer', ok: true })}
          >
            {t('besiedeln.player.accept')}
          </button>
          <button class="btn ghost" onClick={() => send({ a: 'answer', ok: false })}>
            {t('besiedeln.player.decline')}
          </button>
        </div>
        <AutoDecline x={x} api={api} />
      </div>
    );
  } else if (!myTurn) {
    action = (
      <div class="bsp-status">
        <div>
          {turn.phase === 'discard' ? t('besiedeln.player.waitDiscard') : phaseText(api, tb)}
        </div>
        {tb.offer && tb.offer.from !== me && tb.offer.answers[me] !== null && (
          <div class="muted">{t('besiedeln.player.answered')}</div>
        )}
        {/* the Handeln tab is only there on my turn: switched on, it stays reachable */}
        {x.autoDecline && <AutoDecline x={x} api={api} />}
      </div>
    );
  } else if (phase === 'setup') {
    action = (
      <div class="bsp-status mine">
        {turn.setup?.need === 'road'
          ? t('besiedeln.player.setupRoad')
          : t('besiedeln.player.setupSettlement', { n: turn.setup?.round ?? 1 })}
        {turn.setup?.round === 2 && turn.setup.need === 'settlement' && (
          <div class="muted small">{t('besiedeln.player.setupGain')}</div>
        )}
      </div>
    );
  } else if (phase === 'roll') {
    action = (
      <div class="bsp-col">
        <div class="bsp-status mine">{t('besiedeln.player.rollFirst')}</div>
        <button class="btn yellow big bsp-roll" onClick={() => send({ a: 'roll' })}>
          🎲 {t('besiedeln.player.roll')}
        </button>
      </div>
    );
  } else if (phase === 'robber') {
    action = <div class="bsp-status mine">{t('besiedeln.player.robber')}</div>;
  } else if (phase === 'steal') {
    action = (
      <div class="bsp-box">
        <div class="bsp-label">{t('besiedeln.player.steal')}</div>
        <div class="bsp-victims">
          {c.steal.map((s) => (
            <button
              class="btn ghost bsp-victim"
              style={{ '--seat': tb.seats[s].color }}
              onClick={() => send({ a: 'steal', seat: s })}
            >
              <Face p={api.player(tb.seats[s].pid)} size={28} />
              <span>{seatName(api, tb, s)}</span>
              <span class="muted">🃏 {tb.seats[s].cards}</span>
            </button>
          ))}
        </div>
      </div>
    );
  } else if (phase === 'roads') {
    action = (
      <div class="bsp-col">
        <div class="bsp-status mine">{t('besiedeln.player.roads', { n: turn.roadsLeft })}</div>
        {c.end && (
          <button class="btn ghost" onClick={() => send({ a: 'end' })}>
            {t('besiedeln.player.roadsDone')}
          </button>
        )}
      </div>
    );
  } else if (phase === 'main') {
    const pieces: Piece[] = ['road', 'settlement', 'city'];
    const spots = { road: c.road, settlement: c.settlement, city: c.city };
    action = (
      <div class="bsp-col">
        {turn.part === 2 && <div class="bsp-status mine small">{t('besiedeln.player.part2')}</div>}
        <div class="bsp-tabs">
          <button
            class={tab === 'build' ? 'btn tile selected' : 'btn tile'}
            onClick={() => setTab('build')}
          >
            🔨 {t('besiedeln.player.build')}
          </button>
          <button
            class={tab === 'trade' ? 'btn tile selected' : 'btn tile'}
            onClick={() => setTab('trade')}
          >
            ⇄ {t('besiedeln.player.trade')}
          </button>
        </div>
        {tab === 'build' ? (
          <div class="bsp-build">
            {pieces.map((k) => (
              <PieceBtn
                kind={k}
                color={mySeat.color}
                left={mySeat.left[k]}
                label={t(`besiedeln.piece.${k}`)}
                on={mode === k}
                disabled={!(affords(x.hand, COST[k]) && mySeat.left[k] > 0 && spots[k].length > 0)}
                wide={wide}
                onClick={() => {
                  setSel(null);
                  setMode(mode === k ? null : k);
                }}
              />
            ))}
            <PieceBtn
              kind="dev"
              color={mySeat.color}
              left={tb.deck}
              label={t('besiedeln.player.buyDev')}
              disabled={!c.buy || !affords(x.hand, COST.dev)}
              wide={wide}
              onClick={() => send({ a: 'buy' })}
            />
          </div>
        ) : (
          <Trade x={x} api={api} send={send} />
        )}
        {mode && !selected && <div class="muted">{t('besiedeln.player.pickSpot')}</div>}
        {c.end && (
          <button class="btn ghost bsp-end" onClick={() => send({ a: 'end' })}>
            {t('besiedeln.player.end')}
          </button>
        )}
      </div>
    );
  }

  const confirm = selected && ghost ? confirmMsg(selected) : null;
  const head = (
    <div class="bsp-head">
      <span class="bsp-me">
        <Swatch color={mySeat.color} />
        <span class="bsp-pts">{t('besiedeln.points', { n: mySeat.vp })}</span>
      </span>
      {wide ? (
        <span class="bsp-phase">{phaseText(api, tb)}</span>
      ) : (
        <div class="bsp-others">
          {tb.seats.map((s, i) =>
            i === me ? null : (
              <span
                class={turn.actor === i && !over ? 'bsp-other turn' : 'bsp-other'}
                style={{ '--seat': s.color }}
              >
                <Face p={api.player(s.pid)} size={20} />
                <b>{s.vp}</b>
              </span>
            ),
          )}
        </div>
      )}
      <Dice dice={rolled ?? tb.dice} rollKey={roll || null} seven="7!" />
    </div>
  );
  const sea = (
    <IslandView
      table={tb}
      cls="bsp-sea"
      opts={
        wide
          ? { width: 448, height: 336, margin: 8, zoom: true }
          : { width: 320, height: 300, margin: 6, zoom: true }
      }
      targets={targets}
      selected={selected}
      ghost={ghost}
      onTap={onTap}
      onKraken={onKraken}
      onEgg={onEgg}
      onIsland={(i) => (island.current = i)}
    />
  );
  const controls = (
    <>
      <div class="bsp-hand" title={t('besiedeln.player.cards')}>
        <ResRow bag={x.hand} size={wide ? 34 : 26} cls="big" />
      </div>
      {confirm && ghost && (
        <button class="btn yellow big bsp-confirm pop-in" onClick={() => send(confirm)}>
          {ghost.kind === 'robber'
            ? t('besiedeln.player.robberHere')
            : t('besiedeln.player.buildHere', { kind: pieceLabel(ghost.kind) })}
        </button>
      )}
      {note && <div class={note.err ? 'bsp-note err' : 'bsp-note'}>{note.text}</div>}
      {action}
      <DevCards x={x} api={api} send={send} />
    </>
  );
  const timer = <TimerBar endsAt={over ? null : owes ? dueAt : turn.endsAt} />;
  // a phone: one column upright; held sideways the map left, the rest right (PictureColumns)
  if (!wide)
    return (
      <PictureColumns
        cls="g-col bsp"
        head={
          <>
            {head}
            {timer}
          </>
        }
        picture={sea}
        controls={controls}
        top={selected ? `${selected.k}${selected.i}` : null}
      />
    );
  // a big screen: the island like on the TV, your cards and moves next to everybody's seat
  return (
    <WideFrame
      cls="bsp wide"
      stage={
        <>
          {head}
          {timer}
          {sea}
        </>
      }
      mine={controls}
      table={
        <>
          {tb.seats.map((s, i) => (
            <SeatRow key={s.pid} api={api} t={tb} i={i} s={s} />
          ))}
          <Bank api={api} t={tb} />
          <OfferBox api={api} t={tb} />
          <Log api={api} t={tb} log={x.log} />
        </>
      }
    />
  );
}
