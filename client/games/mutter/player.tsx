import { useEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { TextEntry as TextEntryWidget } from '/js/common/textinput.js';
import { startMicStream } from '/js/common/micstream.js';
import { JokeWords } from './joke.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  MAX_BOO,
  MAX_FIRE,
  MIC_RATE,
  type FighterPhone,
  type MutterAudienceView,
  type MutterPlayerView,
  type MutterTypes,
  type Roast,
  type Turn,
  type VoterPhone,
} from '/shared/games/mutter.js';

type Api = PlayerApi<MutterTypes>;
type Ev = GamePart<MutterTypes, 'playerEvent'>;
type View = MutterPlayerView | MutterAudienceView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;
type Fight = V<'battle'> & FighterPhone;
type Vote = V<'battle'> & VoterPhone;

useCss('/games/mutter/mutter.css');

/** Phone of "Deine Mutter Battle" (also the audience's). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      battle: screen(Battle),
      wait: screen(Wait),
      standings: screen(StandingsScreen),
    },
    { fallback: screen(Waiting) },
  );
}

function Waiting({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('mutter.player.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="mutter"
      rules={[1, 2, 3, 4].map((n) =>
        t(`mutter.intro.rule${n}`, { bestOf: d.bestOf, wins: Math.floor(d.bestOf / 2) + 1 }),
      )}
    />
  );
}

function Write({ data: x, api }: Props<'write'>) {
  const { t, vibrate } = api;
  const entry = useRef<TextEntryWidget | null>(null);
  const owes = x.jokes.length < x.target;
  useEffect(() => {
    api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
  return (
    <div class="g-col mup">
      <TimerBar endsAt={x.endsAt} />
      <div class={owes ? 'mu-count' : 'mu-count ok'}>
        {t('mutter.player.count', { n: x.jokes.length, target: x.target })}
      </div>
      <TextEntry
        placeholder={t('mutter.player.placeholder')}
        max={x.max}
        multiline
        sendLabel={t('mutter.player.add')}
        vibrate={vibrate}
        deadline={x.endsAt}
        focus
        onReady={(e) => (entry.current = e)}
        onSubmit={(text) => api.send({ a: 'write', text })}
      />
      <div class="mu-starters-head">
        <div class="lbl">{t('mutter.player.starters')}</div>
        <button
          class="btn ghost small mu-shuffle"
          onClick={() => {
            vibrate(8);
            api.send({ a: 'shuffle' });
          }}
        >
          <Emoji e="🔀" size={16} cls="inline" /> {t('mutter.player.shuffle')}
        </button>
      </div>
      <div class="mu-starters">
        {x.starters.map((s) => (
          <button
            class="chip mu-starter"
            onClick={() => {
              entry.current?.set(`${s} `);
              entry.current?.focus();
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <div class="mu-mine">
        {[...x.jokes].reverse().map((j) => (
          <div key={j.id} class="card mu-joke-item">
            <span>{j.text}</span>
            <button class="btn ghost small" onClick={() => api.send({ a: 'remove', id: j.id })}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 🔥 up to three times, 🍅 once – per joke (`given`: what the server counted so far). */
function ReactPad({
  api,
  endsAt,
  given,
  onReact,
}: {
  api: Api;
  endsAt: number;
  given: { fire: number; boo: number } | null;
  onReact(): void;
}) {
  const [mine, setMine] = useState({ fire: 0, boo: 0 });
  const fire = Math.max(mine.fire, given?.fire ?? 0);
  const boo = Math.max(mine.boo, given?.boo ?? 0);
  const btn = (kind: 'fire' | 'boo', n: number, max: number) => (
    <button
      class={`btn mu-react ${kind}`}
      disabled={n >= max}
      onClick={(e) => {
        if (n >= max) return;
        setMine({ fire, boo, [kind]: n + 1 });
        api.vibrate(10);
        api.send({ a: 'react', kind });
        onReact();
        const b = e.currentTarget;
        b.classList.remove('hit');
        void b.offsetWidth;
        b.classList.add('hit');
      }}
    >
      <Emoji e={kind === 'fire' ? '🔥' : '🍅'} size={72} />
      <span class="mu-left">{`${n}/${max}`}</span>
    </button>
  );
  return (
    <>
      <TimerBar endsAt={endsAt} />
      <div class="mu-reacts">
        {btn('fire', fire, MAX_FIRE)}
        {btn('boo', boo, MAX_BOO)}
      </div>
    </>
  );
}

function Battle({ data: x, api }: Props<'battle'>) {
  // what the server counted of my reactions (per turn)
  const [given, setGiven] = useState<{ n: number; fire: number; boo: number } | null>(null);
  useGameEvent<Ev>((e) => {
    if (e.e === 'reacted') setGiven({ n: e.n, fire: e.fire, boo: e.boo });
  });
  const mine = given && given.n === x.turnN ? given : null;
  return (
    <div class="mu-pbattle">
      {x.turn && <JokeCard api={api} tn={x.turn} />}
      {x.role === 'voter' ? (
        <VoterView api={api} x={x} given={mine} />
      ) : (
        <FighterView api={api} x={x} given={mine} />
      )}
    </div>
  );
}

/**
 * The joke now, as on the TV (without one the phones are enough): who roasts whom, the words as
 * they are read out, then the 🔥/🍅 tally and the roast.
 */
function JokeCard({ api, tn }: { api: Api; tn: Turn }) {
  const { t } = api;
  if (tn.state === 'pick' || tn.state === 'countdown') return null;
  const r = tn.roast as Roast;
  const done = tn.state === 'done';
  const label = !done ? null : r === -1 ? 'flop' : r ? `roast${r}` : null;
  return (
    <div class="panel mu-pjoke" style={{ '--c': api.player(tn.pid).color }}>
      <div class="mu-pjoke-who">
        <Face p={api.player(tn.pid)} size={24} />
        <span>{'→'}</span>
        <Face p={api.player(tn.target)} size={24} />
        {tn.freestyle && <span class="chip">{t('mutter.battle.freestyle')}</span>}
      </div>
      {tn.freestyle ? (
        <div class={tn.text ? 'mu-joke' : 'mu-joke muted'}>
          {tn.text ??
            (tn.state === 'freestyle' ? t('mutter.battle.listening') : t('mutter.battle.noText'))}
        </div>
      ) : (
        <JokeWords key={tn.n} tn={tn} />
      )}
      {(tn.state === 'vote' || done) && (
        <div class="mu-pjoke-tally">
          <Emoji e="🔥" size={20} /> {tn.fire} <Emoji e="🍅" size={20} /> {tn.boo}
          {label && <span class={`mu-stamp pop-in r${r}`}>{t(`mutter.battle.${label}`)}</span>}
        </div>
      )}
    </div>
  );
}

type Given = { fire: number; boo: number } | null;

function VoterView({ api, x, given }: { api: Api; x: Vote; given: Given }) {
  const { t } = api;
  const a = api.player(x.a);
  const b = api.player(x.b);
  const open = x.voteOpen && !!x.attacker;
  // 📳 until the first reaction to this joke
  const [rated, setRated] = useState(-1);
  const owes = open && rated !== x.turnN && !given;
  useEffect(() => {
    api.attention(owes ? { key: `${x.key}-${x.turnN}`, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.turnN]);
  return (
    <div class="p-center mup">
      <div class="mu-vsline">
        <Face p={a} size={36} />
        <span>{t('mutter.player.vs', { a: a.name, b: b.name })}</span>
        <Face p={b} size={36} />
      </div>
      {open ? (
        <>
          <div class="big">{t('mutter.player.rate', { name: api.player(x.attacker!).name })}</div>
          <ReactPad
            key={x.turnN}
            api={api}
            endsAt={x.endsAt}
            given={given}
            onReact={() => setRated(x.turnN)}
          />
        </>
      ) : (
        <div class="muted blink">{t('mutter.player.react')}</div>
      )}
    </div>
  );
}

function FreestyleButton({ api }: { api: Api }) {
  return (
    <button class="btn mu-free" onClick={() => api.send({ a: 'freestyle' })}>
      <Emoji e="🎤" size={24} /> {api.t('mutter.player.freestyle')}
    </button>
  );
}

/** No jokes left: freestyle in n seconds (or now). */
function Countdown({ api, x }: { api: Api; x: Fight }) {
  const left = useTimeLeft(x.endsAt);
  return (
    <>
      <div class="mu-countdown">{api.t('mutter.player.forced', { n: left.seconds.value })}</div>
      <FreestyleButton api={api} />
    </>
  );
}

/** Freestyling: the mic streams to the server (the tap on "Freestyle" was the user gesture). */
function Freestyle({ api, x }: { api: Api; x: Fight }) {
  const { t } = api;
  const [denied, setDenied] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!x.transcribe) return;
    let alive = true;
    startMicStream(MIC_RATE, (pcm) => api.send({ a: 'mic', pcm })).then((m) => {
      if (alive) stop.current = () => m.stop();
      else m.stop();
      if (m.status !== 'on' && alive) setDenied(true);
    });
    return () => {
      alive = false;
      stop.current?.();
      stop.current = null;
    };
  }, []);
  return (
    <>
      <div class="mu-mic pulse">
        <Emoji e="🎤" size={72} />
      </div>
      <div class="big">{t(x.transcribe ? 'mutter.player.speak' : 'mutter.player.speakNoMic')}</div>
      <div class="mu-live">{x.text || ''}</div>
      <div class="muted">{denied ? t('mutter.player.micDenied') : ''}</div>
      <button
        class="btn yellow mu-stop"
        onClick={() => {
          stop.current?.();
          stop.current = null;
          api.send({ a: 'stop' });
        }}
      >
        {t('mutter.player.stop')}
      </button>
    </>
  );
}

function FighterView({ api, x, given }: { api: Api; x: Fight; given: Given }) {
  const { t, vibrate } = api;
  const opp = api.player(x.opponent);
  const mode = !x.myTurn
    ? x.canVote
      ? 'rate'
      : 'watch'
    : x.state === 'pick' || x.state === 'countdown' || x.state === 'freestyle'
      ? x.state
      : 'delivering';
  // 📳 my turn: pick a joke (once picked, nothing is owed)
  useEffect(() => {
    if (mode === 'pick') vibrate([40, 30, 40]);
    if (mode === 'countdown') vibrate([80, 40, 80]);
    api.attention(
      mode === 'pick' ? { key: `${x.key}-${x.turnN}`, endsAt: x.endsAt, turn: true } : null,
    );
  }, [mode, x.turnN]);
  let body;
  if (mode === 'pick')
    body = (
      <>
        <TimerBar endsAt={x.endsAt} />
        <div class="big">{t('mutter.player.yourTurn')}</div>
        <div class="mu-picks">
          {x.jokes.map((j) => (
            <button class="card choice mu-pick" onClick={() => api.send({ a: 'pick', id: j.id })}>
              {j.text}
            </button>
          ))}
        </div>
        <FreestyleButton api={api} />
      </>
    );
  else if (mode === 'countdown') body = <Countdown api={api} x={x} />;
  else if (mode === 'freestyle') body = <Freestyle key={x.turnN} api={api} x={x} />;
  else if (mode === 'delivering')
    body = (
      <>
        <div class="mu-mic">
          <Emoji e="🔥" size={72} />
        </div>
        <div class="big">{t('mutter.player.delivering')}</div>
      </>
    );
  else if (mode === 'rate')
    body = (
      <>
        <div class="big">{t('mutter.player.rate', { name: opp.name })}</div>
        <ReactPad key={x.turnN} api={api} endsAt={x.endsAt} given={given} onReact={() => {}} />
      </>
    );
  else
    body = (
      <>
        <Face p={opp} size={64} />
        <div class="big blink">{t('mutter.player.opponent', { name: opp.name })}</div>
      </>
    );
  return (
    <div key={`${x.turnN}-${mode}`} class="p-center mup">
      {body}
    </div>
  );
}

function Wait({ data: d, api }: Props<'wait'>) {
  const { t } = api;
  if ('out' in d && d.out)
    return <PlayerMessage text={t('mutter.player.out')} icon="👀" blink={false} />;
  if (!d.next) return <PlayerMessage text={t('mutter.player.wait')} />;
  const a = api.player(d.next.a);
  const b = api.player(d.next.b);
  return (
    <div class="p-center">
      <div class="mu-vsline">
        <Face p={a} size={48} />
        <span>VS</span>
        <Face p={b} size={48} />
      </div>
      <div class="big">{t('mutter.player.next', { a: a.name, b: b.name })}</div>
    </div>
  );
}

function StandingsScreen({ data: d, api }: Props<'standings'>) {
  if (d.rank == null) return <PlayerMessage text={api.t('mutter.player.wait')} />;
  return (
    <PlayerMessage
      text={api.t('mutter.player.rank', { rank: d.rank, n: d.players, score: d.score ?? 0 })}
      blink={false}
    />
  );
}
