import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import type { TextEntry as TextEntryWidget } from '/js/common/textinput.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import {
  REVEAL_FIRST,
  REVEAL_STEP,
  type BluffAudienceView,
  type BluffPlayerView,
  type BluffTypes,
} from '/shared/games/bluff.js';
import { RevealList } from '/js/ui/reveal.js';

type Api = PlayerApi<BluffTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<BluffTypes, 'playerEvent'>;
type View = BluffPlayerView | BluffAudienceView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;
/** The write screen of a player (the audience only watches). */
type PlayerWrite = Extract<V<'write'>, { lie: unknown }>;

useCss('/games/bluff/bluff.css');

const LETTERS = 'ABCDEFGHIJKLMNOP';

/** Phone of "Lügenbaron" (also used by the audience: api.audience). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      vote: screen(Vote),
      reveal: screen(Reveal),
      scores: screen(Scores),
    },
    { fallback: screen(Wait) },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="bluff"
      rules={[
        t('bluff.intro.rule2'),
        t('bluff.intro.rule3', { truth: d.points.truth }),
        t('bluff.intro.rule4', { fooled: d.points.fooled }),
      ]}
    />
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

/** Round, timer and the question – what the phone shows above the answers. */
function Top({
  api,
  d,
  children,
}: {
  api: Api;
  d: { endsAt: number; round: number; rounds: number; mult: number; q: string };
  children?: ComponentChildren;
}) {
  return (
    <div class="g-col bf-p">
      <div class="g-top">
        <span>{api.t('common.round', { n: d.round, total: d.rounds })}</span>
        {d.mult > 1 && <span class="bf-x2">x2</span>}
      </div>
      <TimerBar endsAt={d.endsAt} />
      <div class="g-prompt">{d.q}</div>
      {children}
    </div>
  );
}

function Write({ data, api }: Props<'write'>) {
  const { t, vibrate } = api;
  const entry = useRef<TextEntryWidget | null>(null);
  const x = data as PlayerWrite;
  useGameEvent<Ev>((e) => {
    if (e.e === 'truth' && entry.current) {
      vibrate([40, 40, 40]);
      entry.current.setError(t('bluff.player.isTruth'));
    }
  });
  const owes = !api.audience && !x.lie;
  useEffect(() => {
    if (!api.audience) api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
  if (api.audience)
    return (
      <Top api={api} d={data}>
        <div class="p-center">
          <div class="muted blink">{t('bluff.player.audienceWrite')}</div>
        </div>
      </Top>
    );
  return (
    <Top api={api} d={x}>
      <div class="col">
        {x.lie ? (
          <>
            <div class="panel center">
              <div class="muted">{t('bluff.player.yourLie')}</div>
              <div class="big">{x.lie}</div>
            </div>
            <div class="muted blink center">{t('common.waitOthers')}</div>
          </>
        ) : (
          // still writing: the field (text, focus, open keyboard) stays through view updates
          <TextEntry
            placeholder={t('bluff.player.placeholder')}
            max={x.max}
            sendLabel={t('bluff.player.send')}
            vibrate={vibrate}
            deadline={x.endsAt}
            focus
            onReady={(w) => (entry.current = w)}
            onSubmit={(text) => api.send({ a: 'lie', text })}
          />
        )}
      </div>
    </Top>
  );
}

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, vibrate } = api;
  // a tap shows at once; players then follow the server's view, the audience keeps its pick
  const [picked, setPicked] = useState<{ id: number; on: V<'vote'> } | null>(null);
  useGameEvent<Ev>((e) => {
    if (e.e === 'voted') setPicked({ id: e.id, on: x });
  });
  let mine = x.vote ?? (picked && (api.audience || picked.on === x) ? picked.id : null);
  // a censored answer disappears together with its votes
  if (!x.options.some((o) => o.id === mine)) mine = null;
  const owes = mine == null;
  useEffect(() => {
    api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
  return (
    <Top api={api} d={x}>
      <div class="lbl">
        {t(api.audience ? 'bluff.player.audienceVote' : 'bluff.player.pickTruth')}
      </div>
      <div class="choices">
        {x.options.map((o, idx) => {
          const own = 'mine' in o && o.mine;
          return (
            <button
              key={o.id}
              class={mine === o.id ? 'card choice on' : 'card choice'}
              disabled={own || mine != null}
              onClick={() => {
                setPicked({ id: o.id, on: x });
                vibrate(20);
                api.send({ a: 'vote', id: o.id });
              }}
            >
              <span class="ck">{LETTERS[idx]}</span>
              <span class="grow">{o.text}</span>
              {own && <span class="chip">{t('bluff.player.mine')}</span>}
            </button>
          );
        })}
      </div>
      <div class="muted center">{mine != null ? t('bluff.player.voted') : ''}</div>
    </Top>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, vibrate, points } = api;
  const names = (pids: string[]) => pids.map((p) => api.player(p).name).join(', ');
  // players get their own result, the audience only the truth
  const mine = 'points' in d ? d : null;
  useOnce(() => {
    if (mine && mine.points > 0) vibrate([50, 30, 50]);
  });
  return (
    <div class="p-center bf-p">
      {mine && (
        <>
          <div
            class={mine.points ? 'qp-points pop-in' : 'qp-points pop-in zero'}
          >{`+${mine.points}`}</div>
          <div class="muted">{points(mine.points)}</div>
          {mine.foundTruth ? (
            <div class="qp-big">{t('bluff.player.foundTruth')}</div>
          ) : (
            mine.votedFor && (
              <div class="bf-fell-p">
                {t('bluff.player.fellFor', { names: names(mine.votedFor.authors) })}
              </div>
            )
          )}
          <div class="big">
            {mine.fooled.length === 0
              ? t('bluff.player.fooledNone')
              : mine.fooled.length === 1
                ? t('bluff.player.fooledOne')
                : t('bluff.player.fooled', { n: mine.fooled.length })}
          </div>
        </>
      )}
      <div class="panel center">
        <div class="muted">{t('bluff.player.truthWas')}</div>
        <div class="big">{d.truth}</div>
      </div>
      {d.info && <div class="muted">{d.info}</div>}
      {/* the lies one by one, like on the TV: who wrote them, who fell for them */}
      <RevealList
        player={api.player}
        first={REVEAL_FIRST}
        step={REVEAL_STEP}
        byLabel={t('bluff.lieOf')}
        votersLabel={t('bluff.fellFor')}
        entries={d.reveal.map((o) => ({
          key: o.id,
          text: o.text,
          authors: o.truth ? [] : o.authors,
          voters: o.voters,
          votersLabel: o.truth ? t('common.pickedBy') : undefined,
          audience: o.audience,
          mine: o.authors.includes(api.me()?.id ?? ''),
          stamp: o.truth
            ? { text: t('bluff.truth'), good: true }
            : o.voters.length
              ? { text: `+${o.points * o.voters.filter((v) => !o.authors.includes(v)).length}` }
              : null,
        }))}
      />
    </div>
  );
}

function Scores({ data: d, api }: Props<'scores'>) {
  const { t } = api;
  return (
    <div class="p-center">
      {d.rank ? (
        <div class="qp-big">{t('quiz.player.rank', { rank: d.rank, total: d.players })}</div>
      ) : null}
      <div class="title">{t('quiz.player.total', { n: d.score ?? 0 })}</div>
      {d.delta ? <div class="qp-points pop-in">{`+${d.delta}`}</div> : null}
      <div class="muted blink">{t('common.wait')}</div>
    </div>
  );
}
