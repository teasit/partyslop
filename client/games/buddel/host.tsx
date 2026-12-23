import { useEffect } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { HostIntro, TeamsBar, TimerBar } from '/js/ui/components.js';
import { ClueSign, Crew, Hills, RadioLog, statusText, teamOf } from './field.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { BuddelHostView, BuddelTypes } from '/shared/games/buddel.js';

type Api = HostApi<BuddelTypes>;
type Ev = GamePart<BuddelTypes, 'hostEvent'>;
type View = BuddelHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/buddel/buddel.css');

/** TV of "Buddelfunk": the field as everybody may see it – never the treasure map. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), field: screen(FieldScreen) },
    { cls: 'bd-tv', keepOut: '.bd-field, .bd-bottom' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="buddel"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4].map((n) => t(`buddel.intro.rule${n}`))}
      info={t('buddel.intro.info', { rounds: d.rounds })}
    >
      <TeamsBar api={api} teams={d.teams} />
    </HostIntro>
  );
}

function FieldScreen({ data: f, api }: Props<'field'>) {
  const { t, audio } = api;
  useMusic('thinking', { intensity: 0.1 });
  useEffect(() => {
    audio.setIntensity(f.phase === 'dig' ? 0.45 : 0.1);
  }, [f.phase]);
  useGameEvent<Ev>((e) => {
    if (e.e === 'clue') audio.pop();
    else if (e.e === 'pass') audio.whoosh?.();
    else if (e.what === 'own') audio.coin();
    else if (e.what === 'badger') audio.alarm?.();
    else if (e.what === 'stone') audio.thud?.();
    else audio.buzzer();
  });
  useEffect(() => {
    if (f.result?.reason === 'clear') audio.fanfare();
  }, [f.result?.reason]);
  return (
    <>
      <div class="bd-head">
        <Crew api={api} f={f} tm={f.teams[0]} />
        <span class="bd-round">{t('buddel.round', { n: f.round, total: f.rounds })}</span>
        <Crew api={api} f={f} tm={f.teams[1]} />
      </div>
      <Hills api={api} f={f} faces={40} />
      <div class="bd-bottom">
        <div class="bd-now">
          <div
            class={`bd-status${f.result ? ' big' : ''}`}
            style={{ '--team': teamOf(f.teams, f.result?.team ?? f.team)?.color }}
          >
            {statusText(api, f)}
          </div>
          {!f.result && <ClueSign f={f} />}
          {f.phase === 'dig' && (
            <span class="bd-digs">{t('buddel.status.digs', { n: f.digs })}</span>
          )}
        </div>
        <RadioLog api={api} f={f} max={3} />
      </div>
      <TimerBar endsAt={f.endsAt} label={!f.result} tick={f.result ? false : 10} />
    </>
  );
}
