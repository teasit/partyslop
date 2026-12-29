import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps, useAttention, useOnce } from '/js/ui/screen.js';
import { CoinButton, Emoji, NumberPad, PlayerIntro } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import { introRules } from './rules.js';
import type { GamePart, TeamRef } from '/shared/protocol.js';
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
      rival: screen(Rival),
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

function TeamChip({ tm, text = tm.name }: { tm: TeamRef; text?: string }) {
  return (
    <span class="team-chip" style={{ '--team': tm.color }}>
      {text}
    </span>
  );
}

/** A timeline with the placed song (`ghost`) and, with `onSelect`, a button in every gap. */
function Timeline({
  api,
  cards,
  ghost = null,
  selected = null,
  taken = [],
  onSelect,
}: {
  api: Api;
  cards: SongCard[];
  ghost?: number | null;
  selected?: number | null;
  /** gaps that can't be picked (any more) */
  taken?: number[];
  onSelect?: (slot: number) => void;
}) {
  const { t } = api;
  const label = (i: number) => {
    if (taken.includes(i)) return t('songs.player.taken');
    if (cards.length === 0) return t('songs.player.placeHere');
    if (i === 0) return `▲ ${t('songs.player.before')}`;
    if (i === cards.length) return `▼ ${t('songs.player.later')}`;
    return `◆ ${t('songs.player.placeHere')}`;
  };
  const tl = [];
  for (let i = 0; i <= cards.length; i++) {
    if (ghost === i)
      tl.push(
        <div class="sqp-card ghost">
          <div class="y">?</div>
          <div class="s">♪ ♪ ♪</div>
        </div>,
      );
    else if (onSelect)
      tl.push(
        <button
          class={selected === i ? 'sqp-slot sel' : 'sqp-slot'}
          disabled={taken.includes(i)}
          onClick={() => {
            onSelect(i);
            api.vibrate(10);
          }}
        >
          {label(i)}
        </button>,
      );
    if (i < cards.length) tl.push(<Card c={cards[i]} />);
  }
  return <div class="sqp-tl">{tl}</div>;
}

/** Team mode, the last seconds before the reveal: my team needs no more time. */
function PassButton({ d, api }: { d: { closing: boolean; passed: boolean }; api: Api }) {
  if (!d.closing) return null;
  if (d.passed) return <div class="sqp-msg blink">{api.t('songs.player.passed')}</div>;
  return (
    <button class="btn block ghost sqp-pass" onClick={() => api.send({ a: 'pass' })}>
      {api.t('songs.player.pass')}
    </button>
  );
}

/** "Song erkannt?" form – the inputs keep what was typed while the view changes. */
function NameForm({ api, onSent, open = false }: { api: Api; onSent(): void; open?: boolean }) {
  const { t } = api;
  const title = useRef<HTMLInputElement>(null);
  const artist = useRef<HTMLInputElement>(null);
  return (
    <details class="sqp-name" open={open}>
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
        class="btn small yellow"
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

function TopBar({ d, api }: { d: V<'place'> | V<'year'> | V<'rival'> | V<'reveal'>; api: Api }) {
  const { t } = api;
  return (
    <div class="sqp-top">
      <span>{t('songs.round', { n: d.round, total: d.rounds })}</span>
      {/* at turn the big chip (YourTurn) says it */}
      {d.teams && (d.screen === 'rival' || d.screen === 'reveal') && <TeamChip tm={d.teams.mine} />}
      <span class="sqp-tokens">
        <Emoji e="🪙" size={16} />
        {` ${d.tokens}`}
        {d.mode === 'year' ? ` · ${api.points(d.points)}` : ''}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ screens

// the rules and my first card: a PC shows only the TV picture (PlayerIntro asks for 'watch')
function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = introRules(t, d, !!d.team);
  return (
    <PlayerIntro
      game="songs"
      title={t('songs.name')}
      rules={rules}
      before={d.team && <TeamChip tm={d.team} />}
    >
      {d.timeline?.length ? (
        <div class="sqp">
          <div class="sqp-head">{t('songs.player.start')}</div>
          {d.timeline.map((c) => (
            <Card c={c} />
          ))}
        </div>
      ) : null}
    </PlayerIntro>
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
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      <YourTurn d={d} api={api} />
      {!done && (
        <div class="sqp-joker">
          <CoinButton
            cls="btn yellow"
            label={t('songs.player.buy', { n: d.costs.buy })}
            price={d.costs.buy}
            disabled={d.tokens < d.costs.buy}
            onClick={() => {
              vibrate(30);
              api.send({ a: 'buy' });
            }}
          />
          <CoinButton
            cls="btn ghost"
            label={t('songs.player.decade', { n: d.costs.decade })}
            price={d.costs.decade}
            disabled={d.tokens < d.costs.decade || d.decade != null}
            onClick={() => api.send({ a: 'decade' })}
          />
          <SkipButton d={d} api={api} />
        </div>
      )}
      {d.decade != null && (
        <div class="sqp-decade">{t('songs.player.decadeHint', { d: d.decade })}</div>
      )}
      <div class="sqp-head">
        {`${t(d.teams ? 'songs.player.teamTimeline' : 'songs.player.yourTimeline')} · ${t('songs.player.target', { n: d.target })}`}
      </div>
      <Timeline
        api={api}
        cards={d.timeline}
        ghost={d.placed}
        selected={selected}
        onSelect={done ? undefined : setSelected}
      />
      {done ? (
        <div class={d.teams ? 'sqp-msg' : 'sqp-msg blink'}>
          {t(d.teams ? 'songs.player.placedTeam' : 'songs.player.placed')}
        </div>
      ) : (
        selected !== null && (
          <button
            class="btn block yellow sqp-confirm"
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
      <PassButton d={d} api={api} />
    </div>
  );
}

/** Team mode, my team's song: everybody in the team sees that they are at turn. */
function YourTurn({ d, api }: { d: V<'place'> | V<'year'>; api: Api }) {
  if (!d.teams || d.closing) return null;
  return (
    <div class="sqp-turn">
      <TeamChip
        tm={d.teams.mine}
        text={api.t('songs.player.yourTurn', { team: d.teams.mine.name })}
      />
    </div>
  );
}

function SkipButton({ d, api }: { d: V<'place'> | V<'year'>; api: Api }) {
  if (!d.teams) return null;
  return (
    <CoinButton
      cls="btn ghost"
      label={api.t('songs.player.skip', { n: d.costs.skip })}
      price={d.costs.skip}
      disabled={!d.canSkip}
      onClick={() => {
        api.vibrate(30);
        api.send({ a: 'skip' });
      }}
    />
  );
}

/** Team mode, another team's song: name it for a coin – and steal the card if they misplaced it. */
function Rival({ data: d, api }: Props<'rival'>) {
  const { t, vibrate } = api;
  const [named, setNamed] = useNamed(d);
  const [selected, setSelected] = useState<number | null>(null);
  const { steal } = d;
  const canSteal =
    !!steal && d.closing && !d.passed && steal.mine === null && d.tokens >= steal.cost;
  useAttention(api, canSteal ? d : null);
  // somebody else may have been faster
  const pick = selected !== null && !steal?.taken.includes(selected) ? selected : null;
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      <div class="sqp-turn">
        <TeamChip
          tm={d.teams!.turn}
          text={t('songs.player.rivalTurn', { team: d.teams!.turn.name })}
        />
      </div>
      {named ? (
        <div class="sqp-msg">{t('songs.player.nameSent')}</div>
      ) : (
        !d.passed && (
          <>
            {!canSteal && <div class="sqp-msg">{t('songs.player.rivalHint')}</div>}
            <NameForm api={api} onSent={setNamed} open />
          </>
        )
      )}
      {steal?.mine != null && <div class="sqp-msg">{t('songs.player.stealSent')}</div>}
      {d.mode === 'timeline' && (
        <>
          <div class="sqp-head">
            {canSteal
              ? t('songs.player.stealHint')
              : t('songs.player.theirTimeline', { team: d.teams!.turn.name })}
          </div>
          <Timeline
            api={api}
            cards={d.theirs}
            ghost={d.placed}
            selected={pick}
            taken={steal?.taken}
            onSelect={canSteal ? setSelected : undefined}
          />
        </>
      )}
      <PassButton d={d} api={api} />
      {canSteal && pick !== null && (
        <CoinButton
          cls="btn block yellow sqp-confirm"
          label={t('songs.player.steal', { n: steal.cost })}
          price={steal.cost}
          onClick={() => {
            vibrate([30, 30, 60]);
            api.send({ a: 'steal', slot: pick });
          }}
        />
      )}
    </div>
  );
}

function Year({ data: d, api }: Props<'year'>) {
  const { t, vibrate } = api;
  const [named, setNamed] = useNamed(d);
  useAttention(api, d.guess == null ? d : null);
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <Timer endsAt={d.endsAt} />
      <YourTurn d={d} api={api} />
      {d.decade != null ? (
        <div class="sqp-decade">{t('songs.player.decadeHint', { d: d.decade })}</div>
      ) : (
        d.guess == null && (
          <div class="sqp-joker">
            {d.teams ? <SkipButton d={d} api={api} /> : <div />}
            <CoinButton
              cls="btn ghost"
              label={t('songs.player.decade', { n: d.costs.decade })}
              price={d.costs.decade}
              disabled={d.tokens < d.costs.decade}
              onClick={() => api.send({ a: 'decade' })}
            />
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
          <PassButton d={d} api={api} />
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
  let head: string;
  if (d.turnResult) {
    // another team's song
    const team = d.teams!.turn.name;
    if (r.steal !== undefined)
      head = t(r.steal ? 'songs.player.stolen' : 'songs.player.stealMissed');
    else if (d.mode === 'timeline')
      head = t(d.turnResult.correct ? 'songs.player.rivalRight' : 'songs.player.rivalWrong', {
        team,
      });
    else head = t('songs.player.rivalPoints', { team, n: d.turnResult.points });
  } else if (d.mode === 'timeline')
    head = t(r.correct ? 'songs.player.correct' : 'songs.player.wrong');
  else head = t('songs.player.points', { n: r.points || 0 });
  return (
    <div class="sqp">
      <TopBar d={d} api={api} />
      <div class="p-center">
        <div class="qp-big pop-in">{head}</div>
        <Card c={d.song} cls=" new" />
        {d.mode === 'year' && r.guess != null && (
          <div class="muted">{t('songs.player.yourGuess', { y: r.guess })}</div>
        )}
        {r.token && <div class="chip">{t('songs.player.token')}</div>}
      </div>
      {d.mode === 'timeline' && (
        <>
          <div class="sqp-head">
            {`${t(d.teams ? 'songs.player.teamTimeline' : 'songs.player.yourTimeline')} (${d.timeline.length}/${d.target})`}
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
