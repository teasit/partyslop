import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, TimerBar } from '/js/ui/components.js';
import {
  Bank,
  CostLegend,
  Dice,
  IslandView,
  Log,
  OfferBox,
  SeatRow,
  Swatch,
  inWorld,
  phaseText,
  rulesOf,
  seatName,
} from './board.js';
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

function Intro({ data: d, api: base }: Props<'intro'>) {
  const t = d.table;
  const api = inWorld(base, t);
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

function Play({ data: x, api: base }: Props<'play'>) {
  const t = x.table;
  const api = inWorld(base, t);
  const { t: tr, audio } = api;
  const island = useRef<Island | null>(null);
  const [roll, setRoll] = useState(0);
  /** the last roll's dice: the table only has them once the dice landed */
  const [rolled, setRolled] = useState<[number, number] | null>(null);
  useEffect(() => setRolled(null), [t.dice?.join()]);
  useOnce(() => {
    // the island: Nordic ambience; Mars: electric ambience
    if (t.world === 'mars') audio.playMusic('mars');
    else audio.playMusic('nordic');
  });
  useGameEvent<Ev>((e) => {
    const i = island.current;
    if (e.e === 'roll') {
      audio.chips(4);
      setRolled(e.dice);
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
  // the kraken: a rumble when it rises, a fanfare when it is slain
  const kraken = t.kraken;
  const seen = useRef({ id: 0, dead: false });
  useEffect(() => {
    if (!kraken) return;
    if (kraken.id !== seen.current.id) {
      seen.current = { id: kraken.id, dead: false };
      audio.alarm();
    }
    if (kraken.dead !== null && !seen.current.dead) {
      seen.current.dead = true;
      audio.achievement();
    }
  }, [kraken?.id, kraken?.dead]);
  // the easter egg: a whoosh when it sets out, a fanfare when somebody catches it
  const egg = t.egg;
  const eggSeen = useRef({ id: 0, dead: false });
  useEffect(() => {
    if (!egg) return;
    if (egg.id !== eggSeen.current.id) {
      eggSeen.current = { id: egg.id, dead: false };
      audio.whoosh();
    }
    if (egg.dead !== null && !eggSeen.current.dead) {
      eggSeen.current.dead = true;
      audio.achievement();
    }
  }, [egg?.id, egg?.dead]);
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
              <Dice
                dice={rolled ?? t.dice}
                rollKey={roll || null}
                seven={tr('besiedeln.robberSeven')}
              />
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
        <Bank api={api} t={t} />
        <OfferBox api={api} t={t} />
        <Log api={api} t={t} log={x.log} />
        <CostLegend api={api} />
      </div>
    </div>
  );
}
