import { useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { Face, PlayerIntro, PlayerMessage } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import { fmtClock } from '/shared/clock.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  DEAL_CAP,
  artUrl,
  FOUNDER_CUT,
  START_CASH,
  STEP,
  type TsDeck,
  type TsPlayerView,
  type TsTypes,
} from '/shared/games/tretstart.js';
import { Slide } from './slide.js';

type Api = PlayerApi<TsTypes>;
type Ev = GamePart<TsTypes, 'playerEvent'>;
type View = TsPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/tretstart/tretstart.css');

export const mount = (root: HTMLElement, api: Api) =>
  screenRouter<View, Api, Ev>(
    root,
    api,
    {
      wait: screen(Wait),
      intro: screen(Intro),
      prep: screen(Prep),
      present: screen(Present),
      watch: screen(Watch),
      invest: screen(Invest),
      pitched: screen(Pitched),
      raised: screen(Raised),
      reveal: screen(Reveal),
      final: screen(Final),
    },
    { fallback: screen(Waiting) },
  );

const taler = (api: Api, n: number) => api.t('tretstart.taler', { n: api.fmt(n) });

function Clock({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  const text = useComputed(() => fmtClock(left.ms.value));
  const low = useComputed(() => (left.ms.value < 30_000 ? 'tsp-clock low' : 'tsp-clock'));
  return <div class={low}>{text}</div>;
}

function Bar({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  return (
    <div class="ts-timebar">
      <div style={left.bar} />
    </div>
  );
}

function Notes({ api, notes }: { api: Api; notes: string[] }) {
  return (
    <div class="panel">
      <div class="muted">{api.t('tretstart.player.notes')}</div>
      <ul class="tsp-notes">
        {notes.map((n) => (
          <li>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function Dots({ deck, index, seen }: { deck: TsDeck; index: number; seen: number }) {
  return (
    <div class="tsp-dots">
      {deck.slides.map((_, i) => (
        <i class={i === index ? 'cur' : i <= seen ? 'seen' : ''} />
      ))}
    </div>
  );
}

function Waiting({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('tretstart.player.wait')} />;
}

function Wait({ api }: Props<'wait'>) {
  return <PlayerMessage text={api.t('tretstart.player.wait')} />;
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
    <PlayerIntro
      game="tretstart"
      rules={rules}
      title={t('tretstart.player.yourTurn', { n: d.order, total: d.players })}
    />
  );
}

/** Your own deck before the game: page through it as often as you like. The arrows sit right
 * under the slide, so they stay put whatever the notes below say. */
function Prep({ data: d, api }: Props<'prep'>) {
  const { t } = api;
  const [i, setI] = useState(0);
  const s = d.deck.slides[i];
  return (
    <div class="tsp">
      <div class="tsp-top">
        <span>{t('tretstart.player.yourProduct')}</span>
        <span>{t('tretstart.slideOf', { n: i + 1, total: d.deck.slides.length })}</span>
      </div>
      <Bar endsAt={d.endsAt} />
      <Slide s={s} deck={d.deck.id} name={d.deck.name} index={i} count={d.deck.slides.length} />
      <div class="tsp-nav">
        <button class="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>
          ◀
        </button>
        <button
          class="btn ghost"
          disabled={i === d.deck.slides.length - 1}
          onClick={() => setI(i + 1)}
        >
          ▶
        </button>
      </div>
      <Notes api={api} notes={s.notes} />
      <div class="tsp-nav">
        {d.ready ? (
          <div class="wide muted" style={{ textAlign: 'center' }}>
            {t('tretstart.player.isReady')}
          </div>
        ) : (
          <button class="btn green wide" onClick={() => api.send({ a: 'ready' })}>
            {t('tretstart.player.ready')}
          </button>
        )}
      </div>
    </div>
  );
}

/** The remote control while you pitch. The arrows come before the title and notes, so they
 * stay put however long those run. */
function Present({ data: d, api }: Props<'present'>) {
  const { t, vibrate } = api;
  const s = d.deck.slides[d.index];
  const go = (i: number) => {
    vibrate(15);
    api.send({ a: 'slide', i });
  };
  return (
    <div class="tsp">
      <div class="tsp-top">
        <span>{d.deck.name}</span>
        <span>{t('tretstart.slideOf', { n: d.index + 1, total: d.deck.slides.length })}</span>
      </div>
      <Clock endsAt={d.endsAt} />
      <Dots deck={d.deck} index={d.index} seen={d.seen} />
      <div class="tsp-nav">
        <button class="btn ghost" disabled={d.index === 0} onClick={() => go(d.index - 1)}>
          ◀
        </button>
        <button
          class="btn yellow"
          disabled={d.index === d.deck.slides.length - 1}
          onClick={() => go(d.index + 1)}
        >
          ▶
        </button>
      </div>
      <div class="tsp-big">{s.title}</div>
      <Notes api={api} notes={s.notes} />
      <div class="tsp-nav">
        <button class="btn ghost wide" onClick={() => api.send({ a: 'end' })}>
          {t('tretstart.player.end')}
        </button>
      </div>
    </div>
  );
}

function Watch({ data: d, api }: Props<'watch'>) {
  const { t } = api;
  return (
    <div class="tsp">
      <div class="tsp-top">
        <span>{t('tretstart.player.watch', { name: api.player(d.presenter).name })}</span>
        <span>{t('tretstart.slideOf', { n: d.index + 1, total: d.count })}</span>
      </div>
      <Bar endsAt={d.endsAt} />
      <Slide s={d.slide} deck={d.deck} name={d.name} index={d.index} count={d.count} />
    </div>
  );
}

function Invest({ data: d, api }: Props<'invest'>) {
  const { t, vibrate } = api;
  const [amount, setAmount] = useState(0);
  if (d.amount != null)
    return (
      <div class="tsp">
        <div class="tsp-big">
          {d.amount
            ? t('tretstart.player.sent', { n: taler(api, d.amount) })
            : t('tretstart.player.sentNone')}
        </div>
        <div class="tsp-cash">
          {t('tretstart.player.cash')}
          <br />
          {taler(api, d.cash)}
        </div>
        <PlayerMessage text={t('tretstart.player.waitOthers')} />
      </div>
    );
  const quick = [0, 0.25, 0.5, 1];
  return (
    <div class="tsp">
      <Bar endsAt={d.endsAt} />
      <div class="tsp-big">{d.name}</div>
      <div class="tsp-cash">
        {t('tretstart.player.cash')}
        <br />
        {taler(api, d.cash)}
      </div>
      <div class="tsp-amt">{taler(api, amount)}</div>
      <input
        class="tsp-range"
        type="range"
        min={0}
        max={d.max}
        step={STEP}
        value={amount}
        // the filled part of the track
        style={{ '--fill': `${d.max ? (amount / d.max) * 100 : 0}%` }}
        aria-label={t('tretstart.player.investNow')}
        onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value))}
      />
      <div class="muted" style={{ textAlign: 'center' }}>
        {t('tretstart.player.max', { n: taler(api, d.max) })}
      </div>
      {/* the quick buttons only move the slider – nothing is sent until the amount is confirmed */}
      <div class="tsp-quick">
        {quick.map((f) => (
          <button
            class="btn ghost"
            onClick={() => setAmount(Math.min(d.max, Math.floor((d.max * f) / STEP) * STEP))}
          >
            {f ? `${f * 100} %` : '0'}
          </button>
        ))}
      </div>
      <div class="muted">{t('tretstart.player.noReturn')}</div>
      <button
        class="btn yellow tsp-confirm"
        disabled={!amount}
        onClick={() => {
          vibrate([20, 20, 40]);
          api.send({ a: 'invest', amount });
        }}
      >
        {t('tretstart.player.confirm')}
      </button>
      <button class="btn ghost tsp-skip" onClick={() => api.send({ a: 'invest', amount: 0 })}>
        {t('tretstart.player.skip')}
      </button>
    </div>
  );
}

function Pitched({ api }: Props<'pitched'>) {
  return <PlayerMessage text={api.t('tretstart.player.pitched')} />;
}

function Raised({ data: d, api }: Props<'raised'>) {
  const { t } = api;
  return (
    <div class="tsp">
      <div class="tsp-big">{t('tretstart.raised.title', { name: d.name })}</div>
      <div class="tsp-amt">{taler(api, d.raised)}</div>
      {d.isPresenter ? (
        <div class="panel">
          {t('tretstart.player.raisedYou', { n: taler(api, d.raised) })}
          <br />
          {t('tretstart.player.bonusLater', { pct: FOUNDER_CUT * 100 })}
        </div>
      ) : (
        <div class="panel">
          {d.mine
            ? t('tretstart.player.sent', { n: taler(api, d.mine) })
            : t('tretstart.player.sentNone')}
        </div>
      )}
      <div class="tsp-cash">
        {t('tretstart.player.cash')}
        <br />
        {taler(api, d.cash)}
      </div>
      <div class="muted">{t('tretstart.raised.later')}</div>
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t } = api;
  return (
    <div class="tsp">
      <div class="tsp-big">
        {d.name}: {d.tier.label} ×{api.fmt(d.tier.multiplier)}
      </div>
      <div class="tsp-res">
        {d.mine ? (
          <>
            <div>
              <span>{t('tretstart.player.mine')}</span>
              <span>{taler(api, d.mine.amount)}</span>
            </div>
            <div class="tsp-tot">
              <span>{t('tretstart.player.back')}</span>
              <span>{taler(api, d.mine.back)}</span>
            </div>
          </>
        ) : (
          <div class="muted">{t('tretstart.player.notInvested')}</div>
        )}
        {d.bonus != null && (
          <div class="tsp-tot">
            <span>{t('tretstart.player.yourBonus')}</span>
            <span>{taler(api, d.bonus)}</span>
          </div>
        )}
      </div>
      {/* what the TV shows: what became of it and everybody's stakes (no TV needed) */}
      <div class="tsp-story">
        <div class="tsp-hl">{d.reveal.headline}</div>
        <img class="tsp-art" src={artUrl(d.deck, d.reveal.art)} alt="" />
        {d.reveal.timeline.map((x) => (
          <div class="tsp-tl" key={x.date}>
            <b>{x.date}</b> {x.text}
          </div>
        ))}
        <div>{d.reveal.summary}</div>
        {d.reveal.basis && (
          <div class="muted tsp-src">
            {t('tretstart.reveal.basis', { name: d.reveal.basis })}
            <br />
            {t('tretstart.reveal.sources', { list: d.reveal.sources.join(' · ') })}
          </div>
        )}
        <div class="muted">
          {t('tretstart.reveal.pitchedBy', { name: api.player(d.presenter).name })}
        </div>
        {d.stakes.length ? (
          d.stakes.map((st) => (
            <div class="tsp-stake" key={st.pid}>
              <Face p={api.player(st.pid)} size={24} />
              <span class="grow">{api.player(st.pid).name}</span>
              <span>
                {api.fmt(st.amount)} → {api.fmt(st.back)}
              </span>
            </div>
          ))
        ) : (
          <div class="muted">{t('tretstart.reveal.noStakes')}</div>
        )}
      </div>
    </div>
  );
}

function Final({ data: d, api }: Props<'final'>) {
  const { t } = api;
  const r = d.row;
  return (
    <div class="tsp">
      <div class="tsp-big">{t('tretstart.player.rank', { n: d.rank })}</div>
      <div class="tsp-res">
        <div>
          <span>{t('tretstart.final.cash')}</span>
          <span>{api.fmt(r.cash)}</span>
        </div>
        <div>
          <span>{t('tretstart.final.returns')}</span>
          <span>{api.fmt(r.returns)}</span>
        </div>
        <div>
          <span>{t('tretstart.final.bonus')}</span>
          <span>{api.fmt(r.bonus)}</span>
        </div>
        <div class="tsp-tot">
          <span>{t('tretstart.final.total')}</span>
          <span>{taler(api, r.total)}</span>
        </div>
      </div>
    </div>
  );
}
