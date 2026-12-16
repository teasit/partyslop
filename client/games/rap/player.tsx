import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { Lyrics } from './lines.js';
import { screen, type ScreenProps, useAttention, useOnce } from '/js/ui/screen.js';
import {
  Emoji,
  Face,
  IconText,
  PlayerIntro,
  PlayerMessage,
  TextEntry,
  TimerBar,
} from '/js/ui/components.js';
import type { TextEntry as TextEntryWidget } from '/js/common/textinput.js';
import { rhymes } from '/shared/rhyme.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  GENDERS,
  inflect,
  splitArticle,
  guessGender,
  type Gender,
  type RapAudienceView,
  type RapPlayerView,
  type RapTypes,
  type VoteOption,
} from '/shared/games/rap.js';
import { AllDone, PhoneVote } from '/js/ui/vote.js';
import { PlayerScores, Points } from '/js/ui/scores.js';

type Api = PlayerApi<RapTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<RapTypes, 'playerEvent'>;
type View = RapPlayerView | RapAudienceView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/rap/rap.css');

/** Phone of "Reimschlacht" (also used by the audience). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      words: screen(Words),
      write: screen(Write),
      prep: screen(Prep),
      battle: screen(Battle),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(PlayerScores),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t(api.audience ? 'rap.player.audienceWait' : 'common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="rap"
      rules={[1, 2, 3, 4].map((n) =>
        t(`rap.intro.rule${n}${n === 2 && d.words !== 'opponent' ? 'Self' : ''}`),
      )}
    />
  );
}

/** Header row, timer and a body that starts over when the task changes. */
function TaskScreen({
  api,
  x,
  label,
  children,
}: {
  api: Api;
  x: V<'words'> | V<'write'>;
  label: string;
  children: ComponentChildren;
}) {
  const { t } = api;
  useAttention(api, x.current ? x : null);
  return (
    <div class="g-col rpp">
      <div class="g-top">
        <span>{t('common.round', { n: x.round, total: x.rounds })}</span>
        <span>{x.current ? label : ''}</span>
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col">{x.current ? children : <AllDone />}</div>
    </div>
  );
}

function Words({ data: x, api }: Props<'words'>) {
  return (
    <TaskScreen
      api={api}
      x={x}
      label={api.t('rap.player.wordOf', { n: x.answered + 1, total: x.count })}
    >
      {x.current && <WordTask key={x.current.i} api={api} x={x} />}
    </TaskScreen>
  );
}

function WordTask({ api, x }: { api: Api; x: V<'words'> }) {
  const { t, vibrate } = api;
  const w = x.current!;
  const target = api.player(w.target);
  const self = w.target === api.me()?.id;
  const [typed, setTyped] = useState('');
  // the gender of the word picks the forms of the line ("den größten Hammer" / "die größte Zange"):
  // guessed from the word (or an article typed in front) until the player picks one
  const [picked, setPicked] = useState<Gender | null>(null);
  const { word, g: art } = w.gendered
    ? splitArticle(typed.trim())
    : { word: typed.trim(), g: null };
  const guessed = useRef<Gender>('m');
  if (w.gendered && !picked && word) guessed.current = art ?? guessGender(word);
  const g = picked ?? guessed.current;
  const gRef = useRef(g);
  gRef.current = g;
  return (
    <>
      <div class="rpp-for">
        {!self && <Face p={target} size={28} />}
        <span>{self ? t('rap.player.forMe') : t('rap.player.against', { name: target.name })}</span>
        <span class="chip">{x.topic}</span>
      </div>
      <div class="rpp-question">{w.question}</div>
      <div class="muted center">{t('rap.player.examples', { list: w.examples.join(', ') })}</div>
      <TextEntry
        placeholder={t('rap.player.wordPlaceholder')}
        max={x.max}
        sendLabel={t('rap.player.send')}
        vibrate={vibrate}
        deadline={x.endsAt}
        focus
        onReady={(e) => e.input.addEventListener('input', () => setTyped(e.value()))}
        onSubmit={(text) =>
          api.send({ a: 'word', i: w.i, text, ...(w.gendered ? { g: gRef.current } : {}) })
        }
      />
      <div class="rpp-hint">
        {self ? t('rap.player.wordHintSelf') : t('rap.player.wordHint', { name: target.name })}
      </div>
      <div class="rpp-setup">
        {w.gendered ? inflect(w.pre, g) : w.pre}
        {word ? <span class="rp-word">{word}</span> : <span class="rp-gap">???</span>}
        {w.post}
      </div>
      {w.gendered && (
        <div class="rpp-gender">
          <span class="muted">{t('rap.player.gender')}</span>
          <div class="rpp-genders">
            {GENDERS.map((k) => (
              <button
                type="button"
                class={k === g ? 'btn small on' : 'btn small'}
                onClick={() => {
                  setPicked(k);
                  vibrate(8);
                }}
              >
                {t(`rap.player.genders.${k}`)}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function Write({ data: x, api }: Props<'write'>) {
  return (
    <TaskScreen
      api={api}
      x={x}
      label={api.t('rap.player.barOf', { n: x.answered + 1, total: x.count })}
    >
      {x.current && <BarTask key={x.current.i} api={api} x={x} />}
    </TaskScreen>
  );
}

function BarTask({ api, x }: { api: Api; x: V<'write'> }) {
  const { t, vibrate } = api;
  const b = x.current!;
  // with own words there is nobody to name
  const by = b.wordBy && b.wordBy !== api.me()?.id ? api.player(b.wordBy) : null;
  const [typed, setTyped] = useState('');
  const v = typed.trim();
  const ok = !!v && rhymes(`${b.pre}${b.word}`, v);
  return (
    <>
      <div class="rpp-hint">{t('rap.player.barHint', { word: b.word })}</div>
      <div class="rpp-setup">
        {b.pre}
        <span class="rp-word" style={by ? { '--by': by.color } : {}}>
          {b.word}
        </span>
        {b.post}
      </div>
      <div class="muted center rpp-by">{by ? t('rap.wordBy', { name: by.name }) : ''}</div>
      <TextEntry
        placeholder={t('rap.player.barPlaceholder')}
        max={x.max}
        multiline
        sendLabel={t('rap.player.send')}
        vibrate={vibrate}
        deadline={x.endsAt}
        focus
        onReady={(e: TextEntryWidget) =>
          e.input.addEventListener('input', () => setTyped(e.value()))
        }
        onSubmit={(text) => api.send({ a: 'bar', i: b.i, text })}
      />
      <div class={ok ? 'rpp-rhyme ok' : 'rpp-rhyme'}>
        {v ? t(ok ? 'rap.player.rhymesYes' : 'rap.player.rhymesNo') : ''}
      </div>
    </>
  );
}

function Prep({ api }: Props<'prep'>) {
  return <PlayerMessage text={api.t('rap.player.prep')} icon="🎙️" />;
}

/** Fire / tomato: a button that shakes on every hit (at most ~6 per second). */
function ReactButton({ api, kind }: { api: Api; kind: 'fire' | 'boo' }) {
  const ref = useRef<HTMLButtonElement>(null);
  const last = useRef(0);
  return (
    <button
      ref={ref}
      class={`btn rpp-react ${kind}`}
      onClick={() => {
        const now = Date.now();
        if (now - last.current < 160) return;
        last.current = now;
        api.vibrate(8);
        api.send({ a: 'react', kind });
        const btn = ref.current!;
        btn.classList.remove('hit');
        void btn.offsetWidth;
        btn.classList.add('hit');
      }}
    >
      <Emoji e={kind === 'fire' ? '🔥' : '🍅'} size={72} />
    </button>
  );
}

function Battle({ data: x, api }: Props<'battle'>) {
  const { t, vibrate } = api;
  const me = api.me()?.id;
  const myTurn = !api.audience && !!me && x.active === me;
  useEffect(() => {
    if (myTurn) vibrate([40, 30, 40]);
  }, [myTurn]);
  if (myTurn)
    return (
      <div class="p-center rpp">
        <div class="qp-big blink">
          <IconText text={t('rap.player.yourTurn')} />
        </div>
      </div>
    );
  if (!x.active)
    return (
      <div class="p-center rpp">
        <Emoji e="📻" size={64} />
        <div class="big">{t('rap.player.upNext', { topic: x.topic })}</div>
      </div>
    );
  const p = api.player(x.active);
  return (
    <div class="p-center rpp">
      <div class="rpp-onstage">
        <Face p={p} size={40} />
        <span>{t('rap.player.onStage', { name: p.name })}</span>
      </div>
      {/* the verse line by line, as on the TV */}
      <div class="rp-lyrics rpp-lyrics">
        <Lyrics
          key={x.stage}
          api={api}
          rappers={x.rappers}
          verses={x.verses}
          timing={x.timing}
          active={x.stage}
        />
      </div>
      {x.canReact && (
        <div class="rpp-reacts">
          <ReactButton api={api} kind="fire" />
          <ReactButton api={api} kind="boo" />
        </div>
      )}
    </div>
  );
}

const punches = (o: VoteOption) => o.bars.map((b) => b.punch).filter(Boolean);

function Vote({ data: x, api }: Props<'vote'>) {
  const { t } = api;
  return (
    <PhoneVote
      api={api}
      x={x}
      cls="rpp"
      head={<div class="chip center">{x.topic}</div>}
      label={t('rap.player.pick')}
      own={t('rap.player.yourBattle')}
      choiceCls="rpp-choice"
      off={(o) => !punches(o).length}
      choice={(o, mine) => (
        <>
          <span class="rpp-choice-who">
            <Face p={api.player(o.pid)} size={30} />
            <b>{api.player(o.pid).name}</b>
            {mine && <span class="chip">{t('rap.player.mine')}</span>}
          </span>
          <span class="rpp-choice-lines">
            {o.censored
              ? t('common.vote.censored')
              : punches(o).length
                ? punches(o).map((s) => <span>{`„${s}“`}</span>)
                : t('rap.stutter')}
          </span>
        </>
      )}
    />
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, vibrate } = api;
  const mine = 'mine' in d ? d.mine : null;
  useOnce(() => {
    if (mine) vibrate([50, 30, 50]);
  });
  const w = d.winner ? api.player(d.winner) : null;
  return (
    <div class="p-center rpp">
      {mine != null && !api.audience && <Points n={mine} />}
      {w ? (
        <div class="rpp-onstage">
          <Face p={w} size={48} />
          <b>{w.name}</b>
        </div>
      ) : (
        <div class="big">{t('rap.draw')}</div>
      )}
      {d.sweep && <div class="qp-big">{t('rap.micdrop')}</div>}
    </div>
  );
}
