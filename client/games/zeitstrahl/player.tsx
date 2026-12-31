import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { CoinButton, Emoji, NumberPad, PlayerIntro } from '/js/ui/components.js';
import { TeamNote } from '/js/ui/teams.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { ZeitCard, ZeitPlayerView, ZeitResult, ZeitTypes } from '/shared/games/zeitstrahl.js';

type Api = PlayerApi<ZeitTypes>;
type Ev = GamePart<ZeitTypes, 'playerEvent'>;
type View = ZeitPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

// the Song Quiz phone layout (sqp-*), plus what differs
useCss('/games/songs/songs.css');
useCss('/games/zeitstrahl/zeitstrahl.css');

export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), place: screen(Place), reveal: screen(Reveal), wait: screen(Wait) },
    { fallback: screen(Wait) },
  );
}

/** 1939 → "1939", −44 → "44 v. Chr." */
const yearText = (api: Api, y: number) => (y < 0 ? api.t('zeitstrahl.bc', { y: -y }) : String(y));

function Timer({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  return (
    <div class="sqp-timer">
      <div style={left.bar} />
    </div>
  );
}

function EventCard({ api, c, cls = '' }: { api: Api; c: ZeitCard; cls?: string }) {
  return (
    <div class={`sqp-card zsp-card${cls}`}>
      <div class="y">{yearText(api, c.year)}</div>
      <div class="s">{c.text}</div>
    </div>
  );
}

function TopBar({ d, api }: { d: V<'place'> | V<'reveal'>; api: Api }) {
  return (
    <div class="sqp-top">
      <span>{api.t('zeitstrahl.round', { n: d.round, total: d.rounds })}</span>
      <span class="sqp-tokens">
        <Emoji e="🪙" size={16} />
        {` ${d.tokens}`}
      </span>
    </div>
  );
}

/** "Jahr genau?" – stays mounted through view updates, so typing isn't interrupted. */
function GuessForm({ api }: { api: Api }) {
  const { t, vibrate } = api;
  const [bc, setBc] = useState(false);
  return (
    <details class="sqp-name zsp-guess">
      <summary>
        <Emoji e="🎯" size={16} />
        {` ${t('zeitstrahl.player.guessIt')}`}
      </summary>
      <button
        class={bc ? 'btn small ghost zsp-bc on' : 'btn small ghost zsp-bc'}
        onClick={() => setBc(!bc)}
      >
        {t('zeitstrahl.player.bc')}
      </button>
      <NumberPad
        sendLabel={t('zeitstrahl.player.send')}
        allowNeg={false}
        allowDec={false}
        grouping={false}
        maxLen={4}
        vibrate={vibrate}
        onSubmit={(v) => {
          if (!v) return;
          vibrate([20, 20, 40]);
          api.send({ a: 'guess', year: bc ? -v : v });
        }}
      />
    </details>
  );
}

// ------------------------------------------------------------------ screens

// the rules and my first card: a PC shows only the TV picture (PlayerIntro asks for 'watch')
function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="zeitstrahl"
      title={t('zeitstrahl.name')}
      before={<TeamNote api={api} />}
      rules={[1, 2, 3, 4].map((n) => t(`zeitstrahl.intro.rule${n}`, { target: d.target }))}
    >
      {d.timeline.length > 0 && (
        <div class="sqp">
          <div class="sqp-head">{t('zeitstrahl.player.start')}</div>
          {d.timeline.map((c) => (
            <EventCard api={api} c={c} />
          ))}
        </div>
      )}
    </PlayerIntro>
  );
}

function Place({ data: d, api }: Props<'place'>) {
  const { t, vibrate } = api;
  const [selected, setSelected] = useState<number | null>(null);
  const done = d.placed != null;
  useEffect(() => {
    api.attention(done ? null : { key: d.key, endsAt: d.endsAt });
  }, [done, d.key, d.endsAt]);
  const slotLabel = (i: number) =>
    d.timeline.length === 0
      ? t('zeitstrahl.player.placeHere')
      : i === 0
        ? `▲ ${t('zeitstrahl.player.before')}`
        : i === d.timeline.length
          ? `▼ ${t('zeitstrahl.player.later')}`
          : `◆ ${t('zeitstrahl.player.placeHere')}`;
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      <div class="zsp-event">{d.event}</div>
      {!done && (
        <div class="sqp-joker">
          <CoinButton
            cls="btn yellow"
            label={t('zeitstrahl.player.buy', { n: d.costs.buy })}
            price={d.costs.buy}
            disabled={d.tokens < d.costs.buy}
            onClick={() => {
              vibrate(30);
              api.send({ a: 'buy' });
            }}
          />
          <CoinButton
            cls="btn ghost"
            label={t('zeitstrahl.player.decade', { n: d.costs.decade })}
            price={d.costs.decade}
            disabled={d.tokens < d.costs.decade || d.decade != null}
            onClick={() => api.send({ a: 'decade' })}
          />
        </div>
      )}
      {d.decade != null && (
        <div class="sqp-decade">
          {t('zeitstrahl.player.decadeHint', {
            from: yearText(api, d.decade || 1),
            to: yearText(api, d.decade + 9 || -1),
          })}
        </div>
      )}
      {d.guess != null ? (
        <div class="sqp-msg">{t('zeitstrahl.player.guessSent', { y: yearText(api, d.guess) })}</div>
      ) : (
        !d.bought && <GuessForm api={api} />
      )}
      <div class="sqp-head">
        {`${t('zeitstrahl.player.yourTimeline')} · ${t('zeitstrahl.player.target', { n: d.target })}`}
      </div>
      <div class="sqp-tl">
        {Array.from({ length: d.timeline.length + 1 }, (_, i) => (
          <>
            {done ? (
              d.placed === i && (
                <div class="sqp-card ghost zsp-card">
                  <div class="y">?</div>
                  <div class="s">{d.event}</div>
                </div>
              )
            ) : (
              <button
                class={selected === i ? 'sqp-slot sel' : 'sqp-slot'}
                onClick={() => {
                  setSelected(i);
                  vibrate(10);
                }}
              >
                {slotLabel(i)}
              </button>
            )}
            {i < d.timeline.length && <EventCard api={api} c={d.timeline[i]} />}
          </>
        ))}
      </div>
      {done ? (
        <div class="sqp-msg blink">{t('zeitstrahl.player.placed')}</div>
      ) : (
        selected !== null && (
          <button
            class="btn block yellow sqp-confirm"
            onClick={() => {
              vibrate([30, 30, 60]);
              api.send({ a: 'place', slot: selected });
            }}
          >
            {t('zeitstrahl.player.confirm')}
          </button>
        )
      )}
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, vibrate } = api;
  const r: Partial<ZeitResult> = d.result || {};
  useOnce(() => {
    if (r.correct) vibrate([60, 40, 120]);
  });
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <div class="p-center">
        <div class="qp-big pop-in">
          {r.correct ? t('zeitstrahl.player.correct') : t('zeitstrahl.player.wrong')}
        </div>
        <EventCard api={api} c={d.card} cls=" new" />
        {d.card.info && <div class="muted zsp-info">{d.card.info}</div>}
        {r.guess != null && (
          <div class="muted">{t('zeitstrahl.player.guessSent', { y: yearText(api, r.guess) })}</div>
        )}
        {r.token && <div class="chip">{t('zeitstrahl.player.token')}</div>}
      </div>
      <div class="sqp-head">
        {`${t('zeitstrahl.player.yourTimeline')} (${d.timeline.length}/${d.target})`}
      </div>
      <div class="sqp-tl">
        {d.timeline.map((c) => (
          <EventCard api={api} c={c} cls={c.key === d.card.key ? ' new' : ''} />
        ))}
      </div>
    </div>
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return (
    <div class="p-center">
      <div class="muted blink">{api.t('zeitstrahl.player.wait')}</div>
    </div>
  );
}
