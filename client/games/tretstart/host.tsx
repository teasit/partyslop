import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { DoneFaces, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import { useEverySecond, useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import {
  DEAL_CAP,
  FOUNDER_CUT,
  START_CASH,
  artUrl,
  type TsHostView,
  type TsTier,
  type TsTypes,
} from '/shared/games/tretstart.js';
import { Slide } from './slide.js';

type Api = HostApi<TsTypes>;
type Ev = GamePart<TsTypes, 'hostEvent'>;
type View = TsHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/tretstart/tretstart.css');

export const mount = (root: HTMLElement, api: Api) =>
  screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      prep: screen(Prep),
      pitch: screen(Pitch),
      invest: screen(Invest),
      raised: screen(Raised),
      reveal: screen(Reveal),
      final: screen(Final),
    },
    { keepOut: '.ts-frame, .ts-reveal, .ts-final' },
  );

export const taler = (api: Pick<Api, 't' | 'fmt'>, n: number) =>
  api.t('tretstart.taler', { n: api.fmt(n) });

/** Stamp colour of a result. */
export const tierClass = (t: TsTier) =>
  t.multiplier < 1 ? 'bad' : t.multiplier < 3 ? 'meh' : 'good';

function Order({ api, order }: { api: Api; order: string[] }) {
  return (
    <div class="ts-order">
      {order.map((pid, i) => {
        const p = api.player(pid);
        return (
          <div key={pid}>
            <Face p={p} size={40} />
            <b>{i + 1}.</b>
            {p.name}
          </div>
        );
      })}
    </div>
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) =>
    t(`tretstart.intro.rule${n}`, {
      cap: taler(api, START_CASH * DEAL_CAP),
      cut: FOUNDER_CUT * 100,
    }),
  );
  return (
    <HostIntro
      game="tretstart"
      endsAt={d.endsAt}
      rules={rules}
      music="sunny"
      afterRules={<Order api={api} order={d.order} />}
    />
  );
}

function Prep({ data: d, api }: Props<'prep'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('puzzle');
    return () => audio.fadeOutMusic(0.6);
  });
  useGameEvent<Ev>((e) => e.e === 'ready' && audio.submit());
  const players = d.order.map((pid) => api.player(pid));
  return (
    <div class="ts-tv">
      <div class="ts-scene">
        <h2>{t('tretstart.prep.title')}</h2>
        <div class="muted">{t('tretstart.prep.hint')}</div>
        <DoneFaces players={players} done={(pid) => d.ready.includes(pid)} />
        <div>{t('tretstart.prep.ready', { n: d.ready.length, total: d.order.length })}</div>
        <div class="muted">{t('tretstart.order')}</div>
        <Order api={api} order={d.order} />
      </div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

function Pitch({ data: d, api }: Props<'pitch'>) {
  const { t, audio } = api;
  const p = api.player(d.presenter);
  useOnce(() => audio.ding());
  useGameEvent<Ev>((e) => e.e === 'slide' && audio.tick(false));
  const left = useTimeLeft(d.endsAt);
  useEverySecond(left, (sec) => sec <= 10 && sec > 0 && audio.tick(true));
  return (
    <div class="ts-tv">
      <div class="ts-head">
        <Face p={p} size={52} />
        <span class="ts-who">{t('tretstart.pitching', { name: p.name })}</span>
        <span class="muted">{t('tretstart.pitch', { n: d.round, total: d.rounds })}</span>
        <span style={{ marginLeft: 'auto' }} class="muted">
          {t('tretstart.slideOf', { n: d.index + 1, total: d.count })}
        </span>
      </div>
      <div class="ts-stage">
        <Slide s={d.slide} deck={d.deck.id} name={d.deck.name} index={d.index} count={d.count} />
      </div>
      <div class="ts-timebar">
        <div style={left.bar} />
      </div>
    </div>
  );
}

function Invest({ data: d, api }: Props<'invest'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('tension');
    return () => audio.fadeOutMusic(0.4);
  });
  useGameEvent<Ev>((e) => e.e === 'invest' && audio.coin());
  const players = d.investors.map((pid) => api.player(pid));
  return (
    <div class="ts-tv">
      <div class="ts-scene">
        <h2>{t('tretstart.invest.title', { name: d.deck.name })}</h2>
        <div>{t('tretstart.invest.secret')}</div>
        <div class="muted">
          {t('tretstart.invest.shown', { n: d.shown, total: d.count })}
          {d.missed.length > 0 && (
            <div class="ts-missed">
              {t('tretstart.invest.missed', { titles: d.missed.join(', ') })}
            </div>
          )}
        </div>
        <DoneFaces players={players} done={(pid) => d.done.includes(pid)} />
        <div>{t('tretstart.invest.done', { n: d.done.length, total: d.investors.length })}</div>
      </div>
      <TimerBar endsAt={d.endsAt} onSecond={(s) => s <= 5 && s > 0 && audio.tick(true)} />
    </div>
  );
}

function Raised({ data: d, api }: Props<'raised'>) {
  const { t, audio } = api;
  useOnce(() => (d.raised > 0 ? audio.fanfare() : audio.ding()));
  const p = api.player(d.presenter);
  return (
    <div class="ts-tv">
      <div class="ts-scene">
        <Face p={p} size={96} />
        <h2>{t('tretstart.raised.title', { name: d.deck.name })}</h2>
        <div class="ts-money pop-in">{taler(api, d.raised)}</div>
        <div>
          {d.investors
            ? t('tretstart.raised.investors', { n: d.investors })
            : t('tretstart.raised.none')}
        </div>
        <div class="muted">{t('tretstart.raised.later')}</div>
      </div>
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, audio } = api;
  const r = d.reveal;
  useOnce(() => {
    audio.ding();
    const h = setTimeout(() => (d.tier.multiplier >= 3 ? audio.fanfare() : audio.ding()), 1200);
    return () => clearTimeout(h);
  });
  return (
    <div class="ts-tv">
      <div class="ts-head">
        <span class="ts-who">
          {t('tretstart.reveal.title')}: {d.deck.name}
        </span>
        <span class="muted">{t('tretstart.reveal.of', { n: d.n, total: d.of })}</span>
      </div>
      <div class="ts-reveal">
        <div class="ts-rv-main">
          <div class="ts-hl">{r.headline}</div>
          <div class="ts-rv-tl">
            {r.timeline.map((x, i) => (
              <div class="slide-up" style={{ animationDelay: `${0.3 + i * 0.4}s` }}>
                <span class="ts-d">{x.date}</span>
                <span>{x.text}</span>
              </div>
            ))}
          </div>
          <div>{r.summary}</div>
          {r.basis && (
            <div class="ts-src">
              {t('tretstart.reveal.basis', { name: r.basis })}
              <br />
              {t('tretstart.reveal.sources', { list: r.sources.join(' · ') })}
            </div>
          )}
        </div>
        <div class="ts-rv-side">
          <div class={`ts-stamp pop-in ${tierClass(d.tier)}`}>
            {d.tier.label}
            <br />×{api.fmt(d.tier.multiplier)}
          </div>
          <img class="ts-art" src={artUrl(d.deck.id, r.art)} alt="" />
          <div class="muted">
            {t('tretstart.reveal.pitchedBy', { name: api.player(d.presenter).name })}
          </div>
          <div class="ts-stakes">
            {d.stakes.length ? (
              d.stakes.map((s) => {
                const p = api.player(s.pid);
                return (
                  <div key={s.pid}>
                    <Face p={p} size={36} />
                    <span class="ts-nm">{p.name}</span>
                    <span>
                      {api.fmt(s.amount)} → {api.fmt(s.back)}
                    </span>
                  </div>
                );
              })
            ) : (
              <div class="muted">{t('tretstart.reveal.noStakes')}</div>
            )}
          </div>
          <div>{t('tretstart.reveal.bonus', { n: taler(api, d.bonus) })}</div>
        </div>
      </div>
    </div>
  );
}

function Final({ data: d, api }: Props<'final'>) {
  const { t, audio } = api;
  useOnce(() => audio.fanfare());
  return (
    <div class="ts-tv">
      <div class="ts-scene">
        <h2>{t('tretstart.final.title')}</h2>
        <table class="ts-final">
          <thead>
            <tr>
              <th />
              <th>{t('tretstart.final.cash')}</th>
              <th>{t('tretstart.final.returns')}</th>
              <th>{t('tretstart.final.bonus')}</th>
              <th>{t('tretstart.final.total')}</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r, i) => {
              const p = api.player(r.pid);
              return (
                <tr key={r.pid} class="slide-up" style={{ animationDelay: `${i * 0.25}s` }}>
                  <td class="ts-pl">
                    <Face p={p} size={40} />
                    {p.name}
                  </td>
                  <td>{api.fmt(r.cash)}</td>
                  <td>{api.fmt(r.returns)}</td>
                  <td>{api.fmt(r.bonus)}</td>
                  <td class="ts-tot">{api.fmt(r.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
