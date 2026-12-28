import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, HostIntro, TimerBar } from '/js/ui/components.js';
import {
  HEARTS,
  type SiegeEvent,
  type SiegeHostView,
  type SiegeTypes,
} from '/shared/games/siege.js';
import { fmtClock } from '/shared/clock.js';
import type { HostApi } from '/js/common/api.js';
import { Field, type FieldHandle } from './field.js';
import { HeldClock, MUSIC, NextWave, Results, RULES, TeamCard } from './parts.js';

type Api = HostApi<SiegeTypes>;
type View = SiegeHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/siege/siege.css');

/** TV of Turmsturm: the battlefield as big as the screen, hearts, wave and clock along its top. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, SiegeEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), half: screen(Half) },
    { cls: 'siege-tv', keepOut: '.siege-field, .siege-hud' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="siege"
      endsAt={d.endsAt}
      music={MUSIC}
      rules={RULES.map((r) => t(r))}
      info={t(`siege.map.${d.map}`)}
      aside={
        <div class="siege-teams">
          {d.teams.map((team, i) => (
            <TeamCard
              key={i}
              team={team}
              note={t(i === d.defend ? 'siege.intro.defend' : 'siege.intro.attack')}
              api={api}
            />
          ))}
        </div>
      }
    />
  );
}

function Play({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  const f = d.field;
  const handle = useRef<FieldHandle | null>(null);
  useMusic(MUSIC, { intensity: 0.3 });
  useEffect(() => audio.setIntensity(Math.min(1, 0.3 + f.wave * 0.05)), [f.wave]);
  useEffect(() => audio.loadFx('bow', 'cannon', 'explosion', 'debris', 'gong'), []);
  const [banner, setBanner] = useState<{ text: string; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (text: string) => {
    setBanner((b) => ({ text, n: (b?.n ?? 0) + 1 }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setBanner(null), 2600);
  };
  useEffect(() => {
    if (!f.wave) say(t('siege.board.prep'));
  }, []);
  useEffect(() => {
    if (f.held === null) return;
    clearTimeout(timer.current);
    setBanner({ text: t(f.hearts > 0 ? 'siege.board.beaten' : 'siege.board.fell'), n: -1 });
    if (f.hearts > 0) audio.win();
    else audio.fx('explosion');
  }, [f.held !== null]);
  const last = useRef(0);
  useGameEvent<SiegeEvent>((e, now) => {
    handle.current?.event(e, now);
    if (e.e === 'tick') {
      const at = performance.now();
      if (!e.s.length || at - last.current < 140) return;
      last.current = at;
      const cannon = e.s.some(
        ([site]) => f.towers.find((x) => x.site === site)?.tower === 'cannon',
      );
      audio.fx(cannon ? 'cannon' : 'bow', { vol: cannon ? 0.35 : 0.2 });
    } else if (e.e === 'wave') audio.fx('gong', { vol: 0.5 });
    else if (e.e === 'open') {
      say(t(e.by ? 'siege.board.openBy' : 'siege.board.open'));
      audio.fx('debris');
      audio.alarm();
    } else if (e.e === 'hit') audio.thud();
    else if (e.e === 'built') audio.knock();
    else if (e.e === 'level') audio.whoosh();
  });
  const [def, att] = [f.teams[f.defend], f.teams[1 - f.defend]];
  return (
    <div class="siege-play">
      <Field api={api} field={f} handle={handle}>
        <div class="siege-hud">
          <span class="siege-tag" style={{ '--team': def.color }}>
            <Emoji e="🛡️" size={22} /> {def.name}
          </span>
          <span class={f.hearts <= 5 ? 'siege-hearts low' : 'siege-hearts'}>
            <Emoji e="❤️" size={22} /> {f.hearts}
            <small>/{HEARTS}</small>
          </span>
          <span class="siege-wave">
            {f.wave ? t('siege.board.wave', { n: f.wave }) : t('siege.board.prep')}
            <NextWave field={f} t={t} />
          </span>
          <span class="siege-clock">
            <HeldClock field={f} />
            {f.target !== null && (
              <small>{t('siege.board.target', { t: fmtClock(f.target) })}</small>
            )}
          </span>
          <span class="siege-tag" style={{ '--team': att.color }}>
            <Emoji e="⚔️" size={22} /> {att.name}
          </span>
        </div>
        {banner && (
          <div class="siege-banner" key={banner.n}>
            {banner.text}
          </div>
        )}
      </Field>
    </div>
  );
}

function Half({ data: d, api }: Props<'half'>) {
  const { t, audio } = api;
  const over = d.winner !== null;
  useMusic(MUSIC, { intensity: 0.3 });
  useOnce(() => (over ? audio.win() : audio.roundOver()));
  return (
    <div class="siege-half">
      <h1>
        {!over
          ? t('siege.board.half')
          : d.winner === -1
            ? t('siege.board.draw')
            : t('siege.board.won', { team: d.teams[d.winner!].name })}
      </h1>
      <Results teams={d.teams} results={d.results} winner={d.winner} api={api} />
      {!over && <div class="siege-swap">{t('siege.board.swap')}</div>}
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}
