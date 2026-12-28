import { useEffect, useMemo, useRef } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { DoneFaces, Emoji, HostIntro, TimerBar } from '/js/ui/components.js';
import type { HostApi } from '/js/common/api.js';
import type { ShipsHostView, ShipsTypes } from '/shared/games/ships.js';
import { SeaStage, calm } from './stage.js';
import type { SeaScene } from './scene.js';

type Api = HostApi<ShipsTypes>;
type V<S extends ShipsHostView['screen']> = Extract<ShipsHostView, { screen: S }>;
type Props<S extends ShipsHostView['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/ships/ships.css');

/** room for the line at the top */
const INSET = { left: 0.03, right: 0.03, top: 0.13, bottom: 0.03 };

/** TV of Schiffe versenken: all seas side by side; the camera flies to every ship that goes down. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<ShipsHostView, Api>(
    root,
    api,
    { intro: screen(Intro), place: screen(Place), battle: screen(Battle) },
    { cls: 'ships', keepOut: '.sv-top, .sv-tag, .sv-sunk, .sv-end' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [
    t('ships.intro.hide'),
    !d.salvo
      ? t('ships.intro.turns')
      : d.shots === 1
        ? t('ships.intro.salvo1')
        : t('ships.intro.salvo', { n: d.shots }),
    t('ships.intro.points'),
  ];
  if (d.ghosts) rules.push(t('ships.intro.ghosts'));
  return (
    <HostIntro
      game="ships"
      endsAt={d.endsAt}
      rules={rules}
      music="stakes"
      aside={
        <div class="panel sv-fleet">
          <h2>{t('ships.intro.fleet')}</h2>
          {d.fleet.map((len, i) => (
            <div key={i} class="sv-fleet-row">
              <span class="sv-pip big">
                {Array.from({ length: len }, (_, k) => (
                  <i key={k} />
                ))}
              </span>
              <span>{t(`ships.ship.${len}`)}</span>
            </div>
          ))}
        </div>
      }
    />
  );
}

function Place({ data: d, api }: Props<'place'>) {
  const { t } = api;
  useMusic('stakes');
  const scene = useRef<SeaScene>(null);
  const seas = useMemo(() => calm(d.order, d.fleet), []);
  return (
    <div class="sv-play">
      <SeaStage
        api={api}
        name="ships-tv"
        size={d.size}
        seas={seas}
        inset={INSET}
        scene={scene}
        sound={false}
      />
      <div class="sv-top">
        <div class="sv-status">
          <b>{t('ships.place.title')}</b>
          <span class="sv-small">
            {t('ships.place.ready', { n: d.ready.length, total: d.order.length })}
          </span>
        </div>
        <TimerBar endsAt={d.endsAt} tick />
      </div>
      <div class="sv-end sv-faces">
        <DoneFaces
          players={d.order.map((pid) => api.player(pid))}
          done={(pid) => d.ready.includes(pid)}
        />
        <div class="sv-small">{t('ships.place.sub')}</div>
      </div>
    </div>
  );
}

function Battle({ data: d, api }: Props<'battle'>) {
  const { t, audio } = api;
  useMusic('stakes', { intensity: 0.3 });
  const scene = useRef<SeaScene>(null);
  const over = d.phase === 'end';
  // the fewer fleets there are, the tenser
  const afloat = d.seas.filter((s) => s.left.length).length;
  useEffect(() => audio.setIntensity(afloat <= 2 ? 0.7 : 0.3), [afloat <= 2]);
  useEffect(() => {
    if (!over) return;
    scene.current?.setInset({ ...INSET, top: 0.08, bottom: 0.17 });
    scene.current?.reveal(d.found, d.winner);
    if (d.winner) audio.win();
    else audio.roundOver();
  }, [over]);
  const turn = d.turn ? api.player(d.turn) : null;
  return (
    <div class="sv-play">
      <SeaStage
        api={api}
        name="ships-tv"
        size={d.size}
        seas={d.seas}
        volley={d.volley}
        inset={INSET}
        scene={scene}
        sound
        active={d.phase === 'aim' ? d.turn : null}
        note={(pid) => (
          <>
            {d.phase === 'aim' && d.fired.includes(pid) && <Emoji e="✅" size={18} cls="inline" />}{' '}
            {d.points[pid] ?? 0}
          </>
        )}
      />
      {!over && (
        <div class="sv-top">
          <div class="sv-status">
            <b>
              {d.phase === 'fire'
                ? t('ships.board.fire')
                : turn
                  ? t('ships.board.turn', { name: turn.name })
                  : t('ships.board.aim')}
            </b>
            {!turn && <span class="sv-small">{t('ships.board.salvo', { n: d.round })}</span>}
          </div>
          {d.phase === 'aim' && <TimerBar endsAt={d.endsAt} tick={3} />}
        </div>
      )}
      {over && <Verdict winner={d.winner} api={api} />}
    </div>
  );
}

function Verdict({ winner, api }: { winner: string | null; api: Api }) {
  const { t } = api;
  return (
    <div class="sv-end">
      <div class="sv-sunk-big">
        {winner ? t('ships.board.wins', { name: api.player(winner).name }) : t('ships.board.draw')}
      </div>
      {winner && <div class="sv-small">{t('ships.board.found')}</div>}
    </div>
  );
}
