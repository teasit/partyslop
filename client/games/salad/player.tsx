import { useEffect, useRef, useState } from 'preact/hooks';
import { RevealList } from '/js/ui/reveal.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import type { TextEntry as TextEntryWidget } from '/js/common/textinput.js';
import { LETTERS, Words } from './words.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { SaladAudienceView, SaladPlayerView, SaladTypes, Tile } from '/shared/games/salad.js';

type Api = PlayerApi<SaladTypes>;
type Ev = GamePart<SaladTypes, 'playerEvent'>;
type View = SaladPlayerView | SaladAudienceView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/salad/salad.css');

const WORD_RE = /[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu;
const countWords = (s: string) => (s.match(WORD_RE) || []).length;

/** Phone of "Wortsalat" (also used by the audience). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      build: screen(Build),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(Scores),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t(api.audience ? 'salad.player.audienceWait' : 'common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="salad"
      rules={[
        t('salad.intro.rule1', { n: d.minWords }),
        t('salad.intro.rule3'),
        t('salad.intro.rule5', { n: d.mixAuthors }),
      ]}
    />
  );
}

function TopRow({
  api,
  x,
  right,
}: {
  api: Api;
  x: { final: boolean; round: number; rounds: number };
  right: string;
}) {
  return (
    <div class="g-top">
      <span>
        {x.final ? api.t('salad.final') : api.t('common.round', { n: x.round, total: x.rounds })}
      </span>
      <span>{right}</span>
    </div>
  );
}

function AllDone({ api }: { api: Api }) {
  return (
    <div class="p-center">
      <div class="qp-big">✔</div>
      <div class="muted blink">{api.t('salad.player.allDone')}</div>
    </div>
  );
}

/** 📳 buzz shortly before the end while there is something to do. */
function useOwes(api: Api, owes: boolean, x: { key: string; endsAt: number }) {
  useEffect(() => {
    api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
}

function Write({ data: x, api }: Props<'write'>) {
  const { t, vibrate } = api;
  const entry = useRef<TextEntryWidget | null>(null);
  const min = useRef(x.minWords);
  min.current = x.minWords;
  useGameEvent<Ev>((e) => {
    if (e.e === 'short') entry.current?.setError(t('salad.player.short', { n: e.minWords }));
  });
  useOwes(api, !!x.current, x);
  return (
    <div class="g-col slp">
      <TopRow
        api={api}
        x={x}
        right={x.current ? t('salad.player.iceOf', { n: x.answered + 1, total: x.count }) : ''}
      />
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col">
        {x.current ? (
          <>
            <div class="slp-prompt">{x.current.prompt}</div>
            <TextEntry
              key={x.current.i}
              placeholder={t('salad.player.placeholder', { n: x.minWords })}
              max={x.max}
              multiline
              sendLabel={t('salad.player.send')}
              vibrate={vibrate}
              deadline={x.endsAt}
              focus
              onReady={(w) => (entry.current = w)}
              onSubmit={(text) => {
                if (countWords(text) < min.current) {
                  entry.current?.setError(t('salad.player.short', { n: min.current }));
                  vibrate([30, 40, 30]);
                  return false;
                }
                api.send({ a: 'write', i: x.current!.i, text });
                return undefined;
              }}
            />
          </>
        ) : (
          <AllDone api={api} />
        )}
      </div>
    </div>
  );
}

function Build({ data: x, api }: Props<'build'>) {
  const { t } = api;
  useOwes(api, !!x.current, x);
  return (
    <div class="g-col slp">
      <TopRow
        api={api}
        x={x}
        right={x.current ? t('salad.player.questionOf', { n: x.answered + 1, total: x.count }) : ''}
      />
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col slp-build">
        {x.current ? <Builder key={x.current.i} api={api} x={x} /> : <AllDone api={api} />}
      </div>
    </div>
  );
}

/** One answer, tile by tile – from the hand and the question's words. */
function Builder({ api, x }: { api: Api; x: V<'build'> }) {
  const { t, vibrate } = api;
  const { i, question, qTiles } = x.current!;
  const byId = new Map([...x.hand, ...qTiles].map((tl) => [tl.id, tl]));
  const [chosen, setChosen] = useState<string[]>([]);
  const color = (tl: Tile) => (tl.by ? { '--wc': api.player(tl.by).color } : {});
  const tileBtn = (tl: Tile) => (
    <button
      class={tl.by ? 'sl-tile' : 'sl-tile q'}
      style={color(tl)}
      data-id={tl.id}
      disabled={chosen.includes(tl.id)}
      onClick={() => {
        if (chosen.includes(tl.id) || chosen.length >= x.maxTiles) return;
        vibrate(8);
        setChosen([...chosen, tl.id]);
      }}
    >
      {tl.text}
    </button>
  );
  const authors = new Set(chosen.map((id) => byId.get(id)!.by).filter(Boolean)).size;
  const mixOk = authors >= x.mixAuthors;
  return (
    <>
      <div class="slp-prompt">{question}</div>
      <div class="slp-answer">
        {!chosen.length && <span class="muted">{t('salad.player.empty')}</span>}
        {chosen.map((id, k) => {
          const tl = byId.get(id)!;
          return (
            <button
              class={tl.by ? 'sl-tile on' : 'sl-tile on q'}
              style={color(tl)}
              onClick={() => setChosen(chosen.filter((_, j) => j !== k))}
            >
              {k === 0 ? tl.text.charAt(0).toLocaleUpperCase('de') + tl.text.slice(1) : tl.text}
            </button>
          );
        })}
      </div>
      <div class="slp-row">
        <div class={mixOk ? 'slp-mix ok' : 'slp-mix'}>
          {mixOk
            ? t('salad.player.mixOk')
            : t('salad.player.mixHint', { have: authors, need: x.mixAuthors })}
        </div>
        <button
          class="btn ghost small"
          disabled={!chosen.length}
          onClick={() => setChosen(chosen.slice(0, -1))}
        >
          {t('salad.player.undo')}
        </button>
        <button class="btn ghost small" disabled={!chosen.length} onClick={() => setChosen([])}>
          {t('salad.player.clear')}
        </button>
        <button
          class="btn yellow"
          disabled={!chosen.some((id) => /[\p{L}\p{N}]/u.test(byId.get(id)!.text))}
          onClick={() => {
            if (!chosen.length) return;
            vibrate(15);
            api.send({ a: 'answer', i, tiles: [...chosen] });
          }}
        >
          {t('salad.player.send')}
        </button>
      </div>
      {/* only the tiles scroll – question and answer stay in view */}
      <div class="slp-pool">
        <div class="lbl">{t('salad.player.yourWords')}</div>
        <div class="slp-tiles">{x.hand.map(tileBtn)}</div>
        <div class="lbl">{t('salad.player.questionWords')}</div>
        <div class="slp-tiles q">{qTiles.map(tileBtn)}</div>
      </div>
    </>
  );
}

function Vote({ data: x, api }: Props<'vote'>) {
  const { t, vibrate } = api;
  const [picked, setPicked] = useState<number | null>(x.vote);
  useGameEvent<Ev>((e) => {
    if (e.e === 'voted') setPicked(e.id);
  });
  let mine = x.vote ?? picked;
  if (mine != null && x.options[mine]?.censored) mine = null;
  useOwes(api, x.canVote && mine == null, x);
  return (
    <div class="g-col slp">
      <TimerBar endsAt={x.endsAt} />
      <div class="slp-prompt">{x.question}</div>
      <div class="choices">
        {!x.canVote && !api.audience ? (
          <div class="p-center">
            <div class="big">{t('salad.player.yourDuel')}</div>
          </div>
        ) : (
          <>
            <div class="lbl">{t(x.final ? 'salad.player.pickFinal' : 'salad.player.pick')}</div>
            {x.options.map((o, i) =>
              o.text == null && !o.censored ? null : (
                <button
                  key={o.id}
                  class={mine === o.id ? 'card choice on' : 'card choice'}
                  disabled={o.censored || x.mine === i || mine != null}
                  onClick={() => {
                    setPicked(o.id);
                    vibrate(20);
                    api.send({ a: 'vote', id: o.id });
                  }}
                >
                  <span class="ck">{LETTERS[i]}</span>
                  <span class="grow">{o.censored ? t('salad.censored') : o.text}</span>
                  {x.mine === i && <span class="chip">{t('salad.player.mine')}</span>}
                </button>
              ),
            )}
          </>
        )}
      </div>
      <div class="muted center">{mine != null ? t('salad.player.voted') : ''}</div>
    </div>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, vibrate } = api;
  const mine = 'mine' in d ? d.mine : null;
  useOnce(() => {
    if (mine) vibrate([50, 30, 50]);
  });
  const best = d.options[0];
  return (
    <div class="p-center slp">
      {mine != null && !api.audience && (
        <div class={mine ? 'qp-points pop-in' : 'qp-points pop-in zero'}>{`+${mine}`}</div>
      )}
      <div class="slp-prompt">{d.question}</div>
      {best?.text && <Words api={api} words={best.words} cls="slp-best" />}
      {d.sweep && <div class="qp-big">{t('salad.sweep')}</div>}
      {/* both answers of the duel, like on the TV: words in their supplier's color, the votes */}
      <RevealList
        player={api.player}
        entries={d.options.map((o) => ({
          key: o.pid,
          text: o.censored ? t('salad.censored') : <Words api={api} words={o.words} />,
          authors: [o.pid],
          voters: o.voters,
          audience: o.audience,
          mine: o.pid === api.me()?.id,
          stamp:
            d.sweep === o.pid
              ? { text: t('salad.sweep'), good: true }
              : o.points
                ? { text: `${o.mix ? `${t('salad.mix')} ` : ''}+${o.points}`, good: true }
                : null,
        }))}
      />
      {d.suppliers.length > 0 && (
        <div class="rv-by">
          <span class="muted">{t('salad.suppliers')}</span>
          {d.suppliers.map((s) => (
            <span class="rv-who" key={s.pid}>
              <Face p={api.player(s.pid)} size={24} />
              {`${api.player(s.pid).name} +${s.points}`}
            </span>
          ))}
        </div>
      )}
      {d.forfeit && <div class="muted">{t('salad.forfeit')}</div>}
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
      <div class="muted blink">{t('common.wait')}</div>
    </div>
  );
}
