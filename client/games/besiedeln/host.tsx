import { useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import {
  Dice,
  IslandView,
  ResRow,
  Swatch,
  logText,
  phaseText,
  rulesOf,
  seatName,
  tradeOf,
} from './board.js';
import { AWARD_VP, type SeatInfo, type Table } from '/shared/games/besiedeln.js';
import type { Island } from './island.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { BesiedelnHostView, BesiedelnTypes } from '/shared/games/besiedeln.js';

type Api = HostApi<BesiedelnTypes>;
type Ev = GamePart<BesiedelnTypes, 'hostEvent'>;
type View = BesiedelnHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/besiedeln/besiedeln.css');

/** TV of Besiedeln: the island, the dice, everybody's seat, the open offer and the log. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'besiedeln', keepOut: '.bs-seabox' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const t = d.table;
  return (
    <HostIntro
      game="besiedeln"
      endsAt={d.endsAt}
      rules={rulesOf(api, t)}
      afterRules={
        <div class="bs-seats-intro">
          {t.seats.map((s, i) => (
            <div class="chip bs-seat-chip slide-up" style={{ '--seat': s.color }}>
              <span class="bs-order">{i + 1}</span>
              <Swatch color={s.color} />
              <Face p={api.player(s.pid)} size={28} />
              <span>{api.player(s.pid).name}</span>
            </div>
          ))}
        </div>
      }
      info={api.t('besiedeln.goal', { n: t.goal })}
    />
  );
}

function SeatRow({ api, t, i, s }: { api: Api; t: Table; i: number; s: SeatInfo }) {
  const tr = t.turn;
  const over = t.winner !== null;
  const on = !over && (tr.stone1 === i || tr.stone2 === i);
  const actor = !over && tr.actor === i && tr.phase !== 'discard';
  const owes = !over && !!tr.discard?.seats.includes(i);
  const cls = ['bs-seat', actor && 'actor', on && 'on', t.winner === i && 'won']
    .filter(Boolean)
    .join(' ');
  return (
    <div class={cls} style={{ '--seat': s.color }}>
      <div class="bs-seat-face">
        <Face p={api.player(s.pid)} size={40} />
        {t.winner === i && (
          <div class="bs-crown">
            <Emoji e="👑" size={24} />
          </div>
        )}
      </div>
      <div class="bs-seat-mid">
        <div class="bs-name">
          {api.player(s.pid).name}
          {tr.stone2 === i && !over && <span class="bs-tag">{api.t('besiedeln.plays')}</span>}
          {owes && <span class="bs-tag warn">−{Math.floor(s.cards / 2)}</span>}
        </div>
        <div class="bs-stats">
          <span title="cards">
            <Emoji e="🃏" size={16} />
            {s.cards}
          </span>
          <span title="development">
            <Emoji e="📜" size={16} />
            {s.devs}
          </span>
          <span class={t.army === i ? 'award' : ''} title="knights">
            <Emoji e="⚔️" size={16} />
            {s.knights}
          </span>
          <span class={t.longest === i ? 'award' : ''} title="road">
            <Emoji e="🛣️" size={16} />
            {s.road}
          </span>
        </div>
      </div>
      <div class="bs-score">
        <div class="bs-points">{over && s.final !== undefined ? s.final : s.vp}</div>
        {over && s.points ? (
          <div class="bs-bonus">+{s.points} 📜</div>
        ) : (
          <div class="bs-awards">
            {t.longest === i && <span title={api.t('besiedeln.award.longest')}>🛣️+{AWARD_VP}</span>}
            {t.army === i && <span title={api.t('besiedeln.award.army')}>⚔️+{AWARD_VP}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

function OfferBox({ api, t }: { api: Api; t: Table }) {
  const o = t.offer;
  if (!o) return null;
  return (
    <div class="bs-offer pop-in">
      <div class="bs-offer-head">
        <Swatch color={t.seats[o.from].color} />
        {seatName(api, t, o.from)}
      </div>
      <div class="bs-offer-row">
        <ResRow bag={o.give} zeros={false} size={20} />
        <span class="bs-arrow">⇄</span>
        <ResRow bag={o.get} zeros={false} size={20} />
      </div>
      <div class="bs-answers">
        {o.answers.map((a, i) =>
          i === o.from ? null : (
            <span
              class={a === true ? 'yes' : a === false ? 'no' : 'open'}
              style={{ '--seat': t.seats[i].color }}
            >
              <Face p={api.player(t.seats[i].pid)} size={22} />
              {a === true ? '✔' : a === false ? '✖' : '…'}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t: tr, audio } = api;
  const t = x.table;
  const island = useRef<Island | null>(null);
  const [roll, setRoll] = useState(0);
  useOnce(() => {
    audio.playMusic('thinking');
  });
  useGameEvent<Ev>((e) => {
    const i = island.current;
    if (e.e === 'roll') {
      audio.chips(4);
      setRoll((r) => r + 1);
      i?.harvest(e.dice, e.gains);
      if (e.dice[0] + e.dice[1] === 7) setTimeout(() => audio.buzzer(), 1200);
      else if (e.gains.length) setTimeout(() => audio.coin(), 1300);
    } else if (e.e === 'build') {
      i?.built(e.kind, e.at, e.seat);
      if (e.kind === 'city') audio.ding();
      else audio.knock();
    } else if (e.e === 'robber') {
      i?.robberMoved(e.hex);
      audio.whoosh();
    } else if (e.e === 'steal') audio.pop();
    else if (e.e === 'buy') audio.flip();
    else if (e.e === 'dev') audio.whoosh();
    else if (e.e === 'trade') audio.coin();
    else if (e.e === 'offer') audio.blip();
    else if (e.e === 'award') audio.achievement();
    else if (e.e === 'turn') audio.click();
    else if (e.e === 'win') audio.fanfare();
  });
  const turn = t.turn;
  const over = t.winner !== null;
  const endsAt = over ? null : (turn.discard?.endsAt ?? turn.endsAt);
  const round =
    turn.setup !== null
      ? tr('besiedeln.setupRound', { n: turn.setup.round })
      : tr('besiedeln.turnNo', { n: turn.no });
  const actor = t.seats[turn.actor];
  return (
    <div class="bs-play">
      <div class="bs-main">
        <div class="bs-head">
          {!over && turn.phase !== 'discard' && actor && <Swatch color={actor.color} />}
          <span class={`bs-phase ${turn.phase}`}>{phaseText(api, t)}</span>
          <span class="muted">{round}</span>
          <span class="bs-goal">{tr('besiedeln.goal', { n: t.goal })}</span>
        </div>
        <TimerBar
          endsAt={endsAt}
          onSecond={(s) => {
            if (s <= 5 && s > 0) audio.tick(s <= 3);
          }}
        />
        <div class="bs-seawrap">
          <div class="bs-seabox">
            <IslandView
              table={t}
              opts={{ width: 448, height: 336 }}
              onIsland={(i) => (island.current = i)}
            />
            <div class="bs-dicebox">
              <Dice dice={t.dice} rollKey={roll || null} seven={tr('besiedeln.robberSeven')} />
            </div>
            {over && (
              <div class="bs-winner pop-in">
                <Face p={api.player(t.seats[t.winner!].pid)} size={72} pose="happy" />
                <div>{tr('besiedeln.phase.over', { name: seatName(api, t, t.winner) })}</div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div class="bs-side panel">
        {t.seats.map((s, i) => (
          <SeatRow key={s.pid} api={api} t={t} i={i} s={s} />
        ))}
        <div class="bs-bank">
          <span class="muted">{tr('besiedeln.bank')}</span>
          <ResRow bag={t.bank} size={16} />
          <span class="bs-deck">
            <Emoji e="📜" size={16} />
            {t.deck}
          </span>
        </div>
        <OfferBox api={api} t={t} />
        <div class="bs-log">
          {x.log
            .slice()
            .reverse()
            .map((e) => {
              const seat = 'seat' in e && typeof e.seat === 'number' ? e.seat : null;
              const trade = tradeOf(e);
              return (
                <div
                  class="bs-logline"
                  key={e.id}
                  style={{ '--seat': seat !== null ? t.seats[seat]?.color : '#888' }}
                >
                  <span>{logText(api, t, e)}</span>
                  {trade && (
                    <span class="bs-logtrade">
                      <ResRow bag={trade.give} zeros={false} size={14} />
                      {'⇄'}
                      <ResRow bag={trade.get} zeros={false} size={14} />
                    </span>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
