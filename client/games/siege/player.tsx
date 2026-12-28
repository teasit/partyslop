import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useAttention, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, PlayerIntro, TimerBar } from '/js/ui/components.js';
import { PictureColumns } from '/js/ui/columns.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  BIG_UNITS,
  LEVEL_PRICES,
  MAX_LEVEL,
  OPENINGS,
  sellValue,
  TOWER,
  TOWERS,
  UNIT,
  UNITS,
  type Act,
  type FieldInfo,
  type Me,
  type SiegeMsg,
  type SiegePlayerEvent,
  type SiegePlayerView,
  type SiegeTypes,
  type TowerId,
  type UnitId,
} from '/shared/games/siege.js';
import { fmtClock } from '/shared/clock.js';
import { Field, LETTER, type FieldHandle } from './field.js';
import { HeldClock, NextWave, Results, RULES } from './parts.js';
import { towerPic, unitIcon } from './sprites.js';

type Api = PlayerApi<SiegeTypes>;
type View = SiegePlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;
type T = Api['t'];

useCss('/games/siege/siege.css');

/**
 * Phone and PC of Turmsturm. The battlefield is on every phone – no TV needed. A defender taps a
 * building site and then a tower; an attacker picks a path and taps monsters. What is too dear for
 * the own purse, but not for the team, turns into a question to the team (🤝).
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SiegePlayerEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), half: screen(Half) },
    { cls: 'siege-p' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const defends = d.team === d.defend;
  return (
    <PlayerIntro
      game="siege"
      title={t(defends ? 'siege.intro.youDefend' : 'siege.intro.youAttack')}
      rules={RULES.slice(0, 4).map((r) => t(r))}
      before={
        <div class="siege-chip" style={{ '--team': d.teams[d.team]?.color }}>
          <Emoji e={defends ? '🛡️' : '⚔️'} size={18} /> {d.teams[d.team]?.name}
        </div>
      }
    />
  );
}

function Half({ data: d, api }: Props<'half'>) {
  const { t } = api;
  const over = d.winner !== null;
  const title = !over
    ? t('siege.board.half')
    : d.winner === -1
      ? t('siege.board.draw')
      : t(d.winner === d.team ? 'siege.player.won' : 'siege.player.lost');
  // the team that has defended attacks next
  const next = d.results[0].team === d.team ? 'siege.player.youAttack' : 'siege.player.youDefend';
  return (
    <div class="siege-half phone">
      <div class="qp-big">{title}</div>
      <Results teams={d.teams} results={d.results} winner={d.winner} api={api} />
      {!over && <div class="siege-swap">{t(next)}</div>}
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

/** A baked picture (shared: every place gets a copy). */
function Pic({ of }: { of: HTMLCanvasElement }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const c = document.createElement('canvas');
    c.width = of.width;
    c.height = of.height;
    c.getContext('2d')!.drawImage(of, 0, 0);
    box.current!.replaceChildren(c);
  }, [of]);
  return <span class="siege-pic" ref={box} />;
}

/** How a price can be paid: alone, by asking the team, or not at all. */
type Pay = 'own' | 'ask' | 'no';

function Price({ n, pay }: { n: number; pay: Pay }) {
  return (
    <span class={`siege-price ${pay}`}>
      {pay === 'ask' ? '🤝' : '🪙'} {n}
    </span>
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, vibrate, audio } = api;
  const { field: f, me } = d;
  const wide = useWide();
  const handle = useRef<FieldHandle | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (text: string) => {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2000);
  };
  const [site, setSite] = useState<number | null>(null);
  const [plan, setPlan] = useState<TowerId>('archer');
  const [route, setRoute] = useState(0);
  const attack = me.side === 'attack';
  const over = f.held !== null;

  useGameEvent<SiegePlayerEvent>((e, now) => {
    if (e.e === 'denied') {
      say(t(`siege.player.denied.${e.why}`));
      vibrate?.(80);
    } else if (e.e === 'paid') say(t('siege.player.paid', { n: e.share }));
    else {
      handle.current?.event(e, now);
      if (e.e === 'open') {
        say(t(e.by ? 'siege.board.openBy' : 'siege.board.open'));
        vibrate?.([60, 40, 60]);
      } else if (e.e === 'hit' && !attack) vibrate?.(40);
    }
  });

  const pay = (price: number, team = true): Pay => {
    if (me.gold >= price) return 'own';
    return team && me.mates > 1 && !me.ask && me.teamGold >= price ? 'ask' : 'no';
  };
  const send = (m: SiegeMsg) => {
    api.send(m);
    audio.blip();
    vibrate?.(15);
  };
  const buy = (act: Act, how: Pay) => {
    if (how === 'no') return say(t('siege.player.denied.gold'));
    send(how === 'ask' ? { a: 'buy', act, pool: true } : { a: 'buy', act });
  };

  const voting = !!me.ask && !(me.id in me.ask.votes) && !over;
  useAttention(api, voting ? { key: `ask${me.ask!.endsAt}`, endsAt: me.ask!.endsAt } : null);

  const tower = site === null ? undefined : f.towers.find((x) => x.site === site);
  const picked =
    attack || site === null
      ? null
      : { site, tower: tower?.tower ?? plan, level: tower?.level ?? 1 };

  const sendUnit = (u: UnitId) => {
    if (f.wave < UNIT[u].from) return;
    buy({ k: 'send', unit: u, route }, pay(UNIT[u].price, BIG_UNITS.includes(u)));
  };
  const build = (x: TowerId) => {
    setPlan(x);
    if (site !== null) buy({ k: 'build', site, tower: x }, pay(TOWER[x].prices[0]));
  };
  useKeys(
    {
      choice: (i) => {
        if (attack) {
          if (UNITS[i]) sendUnit(UNITS[i]);
        } else if (site !== null && !tower && TOWERS[i]) build(TOWERS[i]);
      },
      back: () => setSite(null),
    },
    !over,
  );

  const color = f.teams[attack ? 1 - f.defend : f.defend].color;
  const head = (
    <div class="siege-head" style={{ '--team': color }}>
      <span class={f.hearts <= 5 ? 'siege-hearts low' : 'siege-hearts'}>
        <Emoji e="❤️" size={16} /> {f.hearts}
      </span>
      <span class="siege-wave">
        {f.wave ? t('siege.board.wave', { n: f.wave }) : <Emoji e="🔨" size={16} />}
        <NextWave field={f} t={t} />
      </span>
      <span class="siege-clock">
        <HeldClock field={f} />
        {f.target !== null && <small>/ {fmtClock(f.target)}</small>}
      </span>
      <span class="siege-gold">
        🪙 {me.gold}
        {me.mates > 1 && <small>{t('siege.player.team', { n: me.teamGold })}</small>}
      </span>
    </div>
  );
  const battle = (
    <Field
      api={api}
      field={f}
      handle={handle}
      picked={picked}
      onSite={attack ? undefined : (i) => setSite((s) => (s === i ? null : i))}
      route={attack ? route : undefined}
      onRoute={attack ? setRoute : undefined}
    >
      {toast && <div class="siege-toast">{toast}</div>}
      {over && (
        <div class="siege-banner">
          {t(f.hearts > 0 ? 'siege.board.beaten' : 'siege.board.fell')}
        </div>
      )}
    </Field>
  );
  const controls = (
    <div class={over ? 'siege-controls over' : 'siege-controls'}>
      {me.ask && !over && <AskPanel me={me} f={f} api={api} send={send} />}
      {attack ? (
        <Attack
          f={f}
          t={t}
          color={color}
          route={route}
          setRoute={setRoute}
          pay={pay}
          buy={buy}
          sendUnit={sendUnit}
        />
      ) : (
        <Defend
          f={f}
          t={t}
          color={color}
          site={site}
          plan={plan}
          api={api}
          pay={pay}
          buy={buy}
          build={build}
          close={() => setSite(null)}
          sell={(i) => send({ a: 'sell', site: i })}
        />
      )}
    </div>
  );
  if (wide)
    return (
      <WideFrame
        cls="siege-wide"
        fill
        stage={<div class="siege-widestage">{battle}</div>}
        mine={
          <>
            {head}
            {controls}
          </>
        }
      />
    );
  return <PictureColumns cls="g-col siege-cols" head={head} picture={battle} controls={controls} />;
}

interface SideProps {
  f: FieldInfo;
  t: T;
  color: string;
  pay: (price: number, team?: boolean) => Pay;
  buy: (act: Act, how: Pay) => void;
}

function Attack({
  f,
  t,
  color,
  route,
  setRoute,
  pay,
  buy,
  sendUnit,
}: SideProps & { route: number; setRoute: (r: number) => void; sendUnit: (u: UnitId) => void }) {
  const next = OPENINGS[f.open - 1];
  const locked = next && f.wave < next.from;
  return (
    <>
      <div class="siege-routes">
        {LETTER.map((l, i) =>
          i < f.open ? (
            <button
              key={i}
              class={route === i ? `siege-route r${i} on` : `siege-route r${i}`}
              aria-pressed={route === i}
              onClick={() => setRoute(i)}
            >
              {t('siege.player.path', { l })}
            </button>
          ) : i === f.open && next ? (
            <button
              key={i}
              class={`siege-route new ${locked ? 'no' : pay(next.price)}`}
              disabled={locked}
              onClick={() => buy({ k: 'route' }, pay(next.price))}
            >
              {t('siege.player.newPath')}
              {locked ? (
                <small>{t('siege.player.from', { n: next.from })}</small>
              ) : (
                <Price n={next.price} pay={pay(next.price)} />
              )}
            </button>
          ) : (
            <span key={i} class="siege-route shut">
              🔒 {l}
            </span>
          ),
        )}
      </div>
      {!f.wave && <div class="siege-hint">{t('siege.player.attackPrep')}</div>}
      <div class="siege-units">
        {UNITS.map((u) => (
          <UnitCard
            key={u}
            u={u}
            f={f}
            t={t}
            color={color}
            pay={pay}
            buy={buy}
            sendUnit={sendUnit}
          />
        ))}
      </div>
    </>
  );
}

function UnitCard({
  u,
  f,
  t,
  color,
  pay,
  buy,
  sendUnit,
}: SideProps & { u: UnitId; sendUnit: (u: UnitId) => void }) {
  const d = UNIT[u];
  const pic = useMemo(() => unitIcon(u, color), [u, color]);
  const locked = f.wave < d.from;
  const how = pay(d.price, BIG_UNITS.includes(u));
  const level = f.levels[u];
  const price = LEVEL_PRICES[u][level];
  const train = level < MAX_LEVEL ? pay(price) : 'no';
  return (
    <div class={locked ? 'siege-unit locked' : 'siege-unit'}>
      <button
        class={`siege-send ${how}`}
        disabled={locked}
        title={t(`siege.hint.${u}`)}
        onClick={() => sendUnit(u)}
      >
        <Pic of={pic} />
        <span class="siege-name">
          {d.n > 1 && <b>{d.n}× </b>}
          {t(`siege.unit.${u}`)}
        </span>
        {locked ? (
          <small>{t('siege.player.from', { n: d.from })}</small>
        ) : (
          <Price n={d.price} pay={how} />
        )}
      </button>
      <button
        class={`siege-train ${train}`}
        disabled={locked || level >= MAX_LEVEL}
        aria-label={t('siege.player.whatLevel', { x: t(`siege.unit.${u}`) })}
        onClick={() => buy({ k: 'level', unit: u }, train)}
      >
        <span class="siege-stars">{'★'.repeat(level) + '☆'.repeat(MAX_LEVEL - level)}</span>
        {level < MAX_LEVEL ? <Price n={price} pay={train} /> : <small>max</small>}
      </button>
    </div>
  );
}

function Defend({
  f,
  t,
  color,
  site,
  plan,
  api,
  pay,
  buy,
  build,
  close,
  sell,
}: SideProps & {
  site: number | null;
  plan: TowerId;
  api: Api;
  build: (x: TowerId) => void;
  close: () => void;
  sell: (site: number) => void;
}) {
  const tower = f.towers.find((x) => x.site === site);
  if (site !== null && tower) {
    const { tower: id, level, by } = tower;
    const price = TOWER[id].prices[level];
    const how = level < 3 ? pay(price) : 'no';
    return (
      <div class="siege-tower">
        <div class="siege-tower-head">
          <Pic of={towerPic(id, level, color).canvas} />
          <div>
            <b>{t(`siege.tower.${id}`)}</b>
            <div>{t('siege.player.level', { n: level })}</div>
            <small>{t('siege.player.by', { name: api.player(by).name })}</small>
          </div>
          <button class="siege-close" aria-label={t('siege.player.close')} onClick={close}>
            ✕
          </button>
        </div>
        {level < 3 ? (
          <button class={`siege-btn up ${how}`} onClick={() => buy({ k: 'up', site }, how)}>
            {t('siege.player.up')}
            <Price n={price} pay={how} />
          </button>
        ) : (
          <div class="siege-hint">{t('siege.player.max')}</div>
        )}
        <button class="siege-btn sell" onClick={() => sell(site)}>
          {t('siege.player.sell')}
          <small>{t('siege.player.sellTeam', { n: sellValue(id, level) })}</small>
        </button>
      </div>
    );
  }
  return (
    <>
      <div class={site === null ? 'siege-hint call' : 'siege-hint'}>
        {site === null ? t('siege.player.defendHint') : t('siege.player.site', { n: site + 1 })}
      </div>
      <div class="siege-towers">
        {TOWERS.map((x) => {
          const price = TOWER[x].prices[0];
          const how = pay(price);
          return (
            <button
              key={x}
              class={`siege-build ${how}${plan === x && site !== null ? ' on' : ''}`}
              disabled={site === null}
              onClick={() => build(x)}
            >
              <Pic of={towerPic(x, 1, color).canvas} />
              <span class="siege-name">{t(`siege.tower.${x}`)}</span>
              <small>{t(`siege.about.${x}`)}</small>
              <Price n={price} pay={how} />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** What a request is about, in words. */
function whatOf(act: Act, f: FieldInfo, t: T): string {
  switch (act.k) {
    case 'build':
      return t('siege.player.whatBuild', { x: t(`siege.tower.${act.tower}`) });
    case 'up': {
      const id = f.towers.find((x) => x.site === act.site)?.tower ?? 'archer';
      return t('siege.player.whatUp', { x: t(`siege.tower.${id}`) });
    }
    case 'send':
      return t('siege.player.whatSend', { x: t(`siege.unit.${act.unit}`) });
    case 'level':
      return t('siege.player.whatLevel', { x: t(`siege.unit.${act.unit}`) });
    case 'route':
      return t('siege.player.whatRoute');
  }
}

/** A teammate asks the team to pay together: yes or no. */
function AskPanel({
  me,
  f,
  api,
  send,
}: {
  me: Me;
  f: FieldInfo;
  api: Api;
  send: (m: SiegeMsg) => void;
}) {
  const { t } = api;
  const ask = me.ask!;
  const left = useTimeLeft(ask.endsAt).seconds.value;
  const voted = me.id in ask.votes;
  const body: ComponentChildren = voted ? (
    <div class="siege-asking">
      {t('siege.player.asking')} {left}
    </div>
  ) : (
    <>
      <div>
        {t('siege.player.askTitle', {
          name: api.player(ask.by).name,
          what: whatOf(ask.act, f, t),
          p: ask.price,
        })}
      </div>
      <small>{t('siege.player.share', { n: Math.ceil(ask.price / me.mates) })}</small>
      <div class="siege-yesno">
        <button class="siege-btn yes" onClick={() => send({ a: 'vote', yes: true })}>
          👍 {t('siege.player.yes')}
        </button>
        <button class="siege-btn sell" onClick={() => send({ a: 'vote', yes: false })}>
          👎 {t('siege.player.no')} ({left})
        </button>
      </div>
    </>
  );
  return <div class={voted ? 'siege-ask small' : 'siege-ask'}>{body}</div>;
}
