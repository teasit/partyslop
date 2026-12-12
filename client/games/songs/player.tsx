import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, GameIcon, NumberPad } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { SongCard, SongPlayerView, SongResult, SongTypes } from '/shared/games/songs.js';

type Api = PlayerApi<SongTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<SongTypes, 'playerEvent'>;
type View = SongPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/songs/songs.css');

export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      place: screen(Place),
      year: screen(Year),
      reveal: screen(Reveal),
      wait: screen(Wait),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return (
    <div class="p-center">
      <div class="muted blink">{api.t('songs.player.wait')}</div>
    </div>
  );
}

function Timer({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  return (
    <div class="sqp-timer">
      <div style={left.bar} />
    </div>
  );
}

function Card({ c, cls = '' }: { c: SongCard; cls?: string }) {
  return (
    <div class={`sqp-card${cls}`}>
      <div class="y">{String(c.year)}</div>
      <div class="s">{`${c.artist} – ${c.title}`}</div>
    </div>
  );
}

/** "Song erkannt?" form – the inputs keep what was typed while the view changes. */
function NameForm({ api, onSent }: { api: Api; onSent(): void }) {
  const { t } = api;
  const title = useRef<HTMLInputElement>(null);
  const artist = useRef<HTMLInputElement>(null);
  return (
    <details class="sqp-name">
      <summary>
        <Emoji e="🎤" size={16} />
        {` ${t('songs.player.nameIt')}`}
      </summary>
      <input
        ref={title}
        class="input"
        placeholder={t('songs.player.title')}
        autocomplete="off"
        maxLength={60}
      />
      <input
        ref={artist}
        class="input"
        placeholder={t('songs.player.artist')}
        autocomplete="off"
        maxLength={60}
      />
      <button
        class="btn small cyan"
        onClick={() => {
          const a = title.current!.value;
          const b = artist.current!.value;
          if (!a.trim() && !b.trim()) return;
          api.vibrate(20);
          api.send({ a: 'name', title: a, artist: b });
          onSent();
        }}
      >
        {t('songs.player.sendName')}
      </button>
    </details>
  );
}

function TopBar({ d, api }: { d: V<'place'> | V<'year'> | V<'reveal'>; api: Api }) {
  const { t } = api;
  return (
    <div class="sqp-top">
      <span>{t('songs.round', { n: d.round, total: d.rounds })}</span>
      <span class="sqp-tokens">
        <Emoji e="🪙" size={16} />
        {` ${d.tokens}`}
        {d.mode === 'year' ? ` · ${api.points(d.points)}` : ''}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ screens

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules =
    d.mode === 'timeline'
      ? [1, 2, 3, 4].map((n) => t(`songs.intro.timeline${n}`, { target: d.target }))
      : [1, 2, 3].map((n) => t(`songs.intro.year${n}`));
  return (
    <div class="p-center sqp">
      <GameIcon id="songs" size={80} />
      <div class="qp-big">{t('songs.name')}</div>
      <div class="panel">
        <ol class="qp-rules">
          {rules.map((r) => (
            <li>{r}</li>
          ))}
        </ol>
      </div>
      {d.timeline?.length ? (
        <div>
          <div class="sqp-head">{t('songs.player.start')}</div>
          {d.timeline.map((c) => (
            <Card c={c} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Whether I named the song (sent now, or the server says so). */
function useNamed(d: { named: boolean }) {
  const [sent, setSent] = useState(false);
  return [sent || d.named, () => setSent(true)] as const;
}

function Place({ data: d, api }: Props<'place'>) {
  const { t, vibrate } = api;
  const [named, setNamed] = useNamed(d);
  const [selected, setSelected] = useState<number | null>(null);
  const done = d.placed != null;
  useEffect(() => {
    api.attention(done ? null : { key: d.key, endsAt: d.endsAt });
  }, [done, d.key, d.endsAt]);
  const tl = [];
  for (let i = 0; i <= d.timeline.length; i++) {
    if (done) {
      if (d.placed === i)
        tl.push(
          <div class="sqp-card ghost">
            <div class="y">?</div>
            <div class="s">♪ ♪ ♪</div>
          </div>,
        );
    } else {
      const label =
        d.timeline.length === 0
          ? t('songs.player.placeHere')
          : i === 0
            ? `▲ ${t('songs.player.before')}`
            : i === d.timeline.length
              ? `▼ ${t('songs.player.later')}`
              : `◆ ${t('songs.player.placeHere')}`;
      tl.push(
        <button
          class={selected === i ? 'sqp-slot sel' : 'sqp-slot'}
          onClick={() => {
            setSelected(i);
            vibrate(10);
          }}
        >
          {label}
        </button>,
      );
    }
    if (i < d.timeline.length) tl.push(<Card c={d.timeline[i]} />);
  }
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      {!done && (
        <div class="sqp-joker">
          <button
            class="btn yellow"
            disabled={d.tokens < d.costs.buy}
            onClick={() => {
              vibrate(30);
              api.send({ a: 'buy' });
            }}
          >
            {t('songs.player.buy', { n: d.costs.buy })}
          </button>
          <button
            class="btn ghost"
            disabled={d.tokens < d.costs.decade || d.decade != null}
            onClick={() => api.send({ a: 'decade' })}
          >
            {t('songs.player.decade', { n: d.costs.decade })}
          </button>
        </div>
      )}
      {d.decade != null && (
        <div class="sqp-decade">{t('songs.player.decadeHint', { d: d.decade })}</div>
      )}
      <div class="sqp-head">
        {`${t('songs.player.yourTimeline')} · ${t('songs.player.target', { n: d.target })}`}
      </div>
      <div class="sqp-tl">{tl}</div>
      {done ? (
        <div class="sqp-msg blink">{t('songs.player.placed')}</div>
      ) : (
        selected !== null && (
          <button
            class="btn block green sqp-confirm"
            onClick={() => {
              vibrate([30, 30, 60]);
              api.send({ a: 'place', slot: selected });
            }}
          >
            {t('songs.player.confirm')}
          </button>
        )
      )}
      {/* below the timeline so the timeline stays the focus */}
      {named ? (
        <div class="sqp-msg">{t('songs.player.nameSent')}</div>
      ) : (
        <NameForm api={api} onSent={setNamed} />
      )}
    </div>
  );
}

function Year({ data: d, api }: Props<'year'>) {
  const { t, vibrate } = api;
  const [named, setNamed] = useNamed(d);
  const owes = d.guess == null;
  useEffect(() => {
    api.attention(owes ? { key: d.key, endsAt: d.endsAt } : null);
  }, [owes, d.key, d.endsAt]);
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      {d.decade != null ? (
        <div class="sqp-decade">{t('songs.player.decadeHint', { d: d.decade })}</div>
      ) : (
        d.guess == null && (
          <div class="sqp-joker">
            <div />
            <button
              class="btn ghost"
              disabled={d.tokens < d.costs.decade}
              onClick={() => api.send({ a: 'decade' })}
            >
              {t('songs.player.decade', { n: d.costs.decade })}
            </button>
          </div>
        )
      )}
      {named ? (
        <div class="sqp-msg">{t('songs.player.nameSent')}</div>
      ) : (
        <NameForm api={api} onSent={setNamed} />
      )}
      {d.guess != null ? (
        <div class="p-center">
          <div class="qp-big pop-in">{t('songs.player.guessSent')}</div>
          <div class="qp-points">{String(d.guess)}</div>
        </div>
      ) : (
        <>
          <div class="sqp-head">{t('songs.player.yourYear')}</div>
          <NumberPad
            sendLabel={t('songs.player.send')}
            allowNeg={false}
            allowDec={false}
            grouping={false}
            maxLen={4}
            vibrate={vibrate}
            onSubmit={(v) => {
              vibrate([30, 30, 60]);
              api.send({ a: 'year', value: v });
            }}
          />
        </>
      )}
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, vibrate } = api;
  const r: Partial<SongResult> = d.result || {};
  useOnce(() => {
    if (r.correct) vibrate([60, 40, 120]);
  });
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <div class="p-center">
        <div class="qp-big pop-in">
          {d.mode === 'timeline'
            ? r.correct
              ? t('songs.player.correct')
              : t('songs.player.wrong')
            : t('songs.player.points', { n: r.points || 0 })}
        </div>
        <Card c={d.song} cls=" new" />
        {d.mode === 'year' && r.guess != null && (
          <div class="muted">{t('songs.player.yourGuess', { y: r.guess })}</div>
        )}
        {r.token && <div class="chip">{t('songs.player.token')}</div>}
      </div>
      {d.mode === 'timeline' && (
        <>
          <div class="sqp-head">
            {`${t('songs.player.yourTimeline')} (${d.timeline.length}/${d.target})`}
          </div>
          <div class="sqp-tl">
            {d.timeline.map((c) => (
              <Card c={c} cls={c.key === d.song.key ? ' new' : ''} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
