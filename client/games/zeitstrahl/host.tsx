import { useRef } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useCountdown, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, IntroBar, Rules, timeColor } from '/js/ui/components.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type {
  ZeitHostView,
  ZeitPlayerInfo,
  ZeitResult,
  ZeitTypes,
} from '/shared/games/zeitstrahl.js';

type Api = HostApi<ZeitTypes>;
type Ev = GamePart<ZeitTypes, 'hostEvent'>;
type View = ZeitHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

// the Song Quiz layout (sq-*), plus what differs
useCss('/games/songs/songs.css');
useCss('/games/zeitstrahl/zeitstrahl.css');

/** 1939 → "1939", −44 → "44 v. Chr." */
const yearText = (api: Pick<Api, 't'>, y: number) =>
  y < 0 ? api.t('zeitstrahl.bc', { y: -y }) : String(y);

/** TV of "Zeitstrahl" – Preact screens (see client/js/ui/). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), place: screen(Place), reveal: screen(Reveal) },
    { cls: 'songs zeitstrahl' },
  );
}

function Header({ api, d }: { api: Api; d: View }) {
  const { t } = api;
  return (
    <div class="sq-header">
      <div class="chip round">{t('zeitstrahl.round', { n: d.round, total: d.rounds })}</div>
      {'set' in d && (
        <div class="chip">
          <Emoji e={d.set.icon} size={24} />
          {d.set.title}
        </div>
      )}
      <div class="chip">{t('zeitstrahl.player.target', { n: d.target })}</div>
    </div>
  );
}

/** A little pixel timeline: a line with ticks, used as the logo. */
function Logo({ api }: { api: Api }) {
  return (
    <div class="zs-logo">
      <div class="zs-axis">
        {[0, 1, 2, 3, 4].map((i) => (
          <div class={i === 2 ? 'zs-tick hot' : 'zs-tick'} />
        ))}
      </div>
      <h1>{api.t('zeitstrahl.name')}</h1>
    </div>
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('lobby');
    return () => audio.fadeOutMusic(0.6);
  });
  const rules = [1, 2, 3, 4].map((n) => t(`zeitstrahl.intro.rule${n}`, { target: d.target }));
  return (
    <div class="sq-intro">
      <Logo api={api} />
      <div class="tagline">{t('zeitstrahl.tagline')}</div>
      <Rules title={t('zeitstrahl.intro.title')} rules={rules} />
      <IntroBar endsAt={d.endsAt} />
    </div>
  );
}

function PlayerStrip({ players, api }: { players: ZeitPlayerInfo[]; api: Api }) {
  const { t } = api;
  return (
    <div class="sq-players">
      {players.map((p) => {
        const prof = api.player(p.pid);
        return (
          <div class={p.answered ? 'sq-pl done' : 'sq-pl'} key={p.pid}>
            <Face p={prof} size={52} />
            <div class="n">{prof.name}</div>
            <div class="c">{t('zeitstrahl.cards', { n: p.cards })}</div>
            {p.answered && <div class="tick">✔</div>}
            {p.guessed && (
              <div class="mic">
                <Emoji e="🎯" size={20} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Place({ data: d, api }: Props<'place'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
    return () => audio.fadeOutMusic(0.4);
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'place') audio.submit();
    if (e.e === 'buy') audio.coin();
  });
  // the seconds and the bar count down every frame, without re-rendering
  const num = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const lastSec = useRef<number | null>(null);
  useCountdown(d.endsAt, api.serverNow, (left, f) => {
    const sec = Math.ceil(left / 1000);
    num.current!.textContent = String(sec);
    fill.current!.style.width = `${f * 100}%`;
    fill.current!.style.background = timeColor(f);
    if (sec !== lastSec.current && sec <= 5 && sec > 0 && lastSec.current !== null)
      audio.tick(true);
    audio.setIntensity(1 - f);
    lastSec.current = sec;
  });
  return (
    <>
      <Header api={api} d={d} />
      <div class="sq-stage zs-stage">
        <div class="sq-card zs-card">
          <div class="sq-card-year zs-unknown">????</div>
          <div class="sq-card-title zs-event">{d.event}</div>
        </div>
        <div class="sq-side">
          <div class="sq-listen blink">{t('zeitstrahl.when')}</div>
          <div class="sq-num" ref={num} />
          <div class="sq-bar">
            <div class="sq-bar-fill" ref={fill} />
          </div>
        </div>
      </div>
      <div>
        <PlayerStrip players={d.players} api={api} />
        <div class="sq-answered">
          {t('zeitstrahl.answered', {
            n: d.players.filter((p) => p.answered).length,
            total: d.players.length,
          })}
        </div>
      </div>
    </>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio } = api;
  const c = d.card;
  useOnce(() => {
    audio.ding();
    if (!d.winners.length) return;
    const h = setTimeout(() => audio.fanfare(), 900);
    return () => clearTimeout(h);
  });
  const span = (r: Partial<ZeitResult>) => {
    if (r.slot == null) return t('zeitstrahl.noAnswer');
    const [a, b] = r.between || [];
    return `${a != null ? yearText(api, a) : '…'} – ${b != null ? yearText(api, b) : '…'}`;
  };
  return (
    <>
      <Header api={api} d={d} />
      <div class="sq-reveal">
        <div class="sq-card flip zs-card">
          <div class={c.year < 0 ? 'sq-card-year bc' : 'sq-card-year'}>{yearText(api, c.year)}</div>
          <div class="sq-card-title zs-event">{c.text}</div>
          {c.info && <div class="zs-info">{c.info}</div>}
        </div>
      </div>
      <div class={d.players.length > 6 ? 'sq-results many' : 'sq-results'}>
        {d.players.map((p, i) => {
          const prof = api.player(p.pid);
          const r: Partial<ZeitResult> = p.result || {};
          const detail = span(r);
          return (
            <div
              key={p.pid}
              class={r.correct ? 'sq-res slide-up ok' : 'sq-res slide-up'}
              style={{ animationDelay: `${0.8 + i * 0.12}s` }}
            >
              <Face p={prof} size={44} />
              <div class="sq-res-name">{prof.name}</div>
              <div class="sq-res-mark">{r.correct ? '✔' : '✘'}</div>
              <div class="sq-res-detail">
                {r.bought ? `${detail} (${t('zeitstrahl.bought')})` : detail}
              </div>
              <div class="sq-res-named">
                {r.guess != null && (
                  <>
                    <Emoji e="🎯" size={18} />
                    {yearText(api, r.guess)}
                  </>
                )}
              </div>
              <div class="sq-res-tok">
                <Emoji e="🪙" size={18} />
                {` ${p.tokens}${r.token ? ' (+1)' : ''}`}
              </div>
              <div class="sq-res-cards">
                <div class="sq-prog">
                  <div
                    style={{
                      width: `${Math.min(100, (p.cards / d.target) * 100)}%`,
                      background: prof.color,
                    }}
                  />
                </div>
                <span>{t('zeitstrahl.cards', { n: p.cards })}</span>
              </div>
            </div>
          );
        })}
      </div>
      {d.winners.length > 0 && (
        <div class="sq-win pop-in">
          {t('zeitstrahl.winner', {
            name: d.winners.map((pid) => api.player(pid).name).join(' & '),
            n: d.target,
          })}
        </div>
      )}
    </>
  );
}
