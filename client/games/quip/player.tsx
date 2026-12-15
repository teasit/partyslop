import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import { LETTERS, Prompt } from './prompt.js';
import { RevealList } from '/js/ui/reveal.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { QuipAudienceView, QuipPlayerView, QuipTypes } from '/shared/games/quip.js';

type Api = PlayerApi<QuipTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<QuipTypes, 'playerEvent'>;
type View = QuipPlayerView | QuipAudienceView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/quip/quip.css');

/** Phone of "Pointen Duell" (also used by the audience). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      write: screen(Write),
      vote: screen(Vote),
      result: screen(Result),
      scores: screen(Scores),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t(api.audience ? 'quip.player.audienceWait' : 'common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  return <PlayerIntro game="quip" rules={[1, 2, 3].map((n) => api.t(`quip.intro.rule${n}`))} />;
}

function Write({ data: x, api }: Props<'write'>) {
  const { t, vibrate } = api;
  const owes = !!x.current;
  useEffect(() => {
    api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
  return (
    <div class="g-col qpp">
      <div class="g-top">
        <span>
          {x.final ? t('quip.final') : t('common.round', { n: x.round, total: x.rounds })}
        </span>
        {x.current ? (
          <span>{t('quip.player.promptOf', { n: x.answered + 1, total: x.count })}</span>
        ) : (
          <span />
        )}
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col">
        {x.current ? (
          <>
            <Prompt text={x.current.prompt} cls="qpp-prompt" />
            <TextEntry
              key={x.current.i}
              placeholder={t('quip.player.placeholder')}
              max={x.max}
              multiline
              sendLabel={t('quip.player.send')}
              vibrate={vibrate}
              deadline={x.endsAt}
              focus
              onSubmit={(text) => api.send({ a: 'answer', i: x.current!.i, text })}
            />
          </>
        ) : (
          <div class="p-center">
            <div class="qp-big">✔</div>
            <div class="muted blink">{t('quip.player.allDone')}</div>
          </div>
        )}
      </div>
    </div>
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
  const owes = x.canVote && mine == null;
  useEffect(() => {
    api.attention(owes ? { key: x.key, endsAt: x.endsAt } : null);
  }, [owes, x.key, x.endsAt]);
  return (
    <div class="g-col qpp">
      <TimerBar endsAt={x.endsAt} />
      <Prompt text={x.prompt} cls="qpp-prompt" />
      <div class="choices">
        {!x.canVote && !api.audience ? (
          <div class="p-center">
            <div class="big">{t('quip.player.yourDuel')}</div>
          </div>
        ) : (
          <>
            <div class="lbl">{t(x.final ? 'quip.player.pickFinal' : 'quip.player.pick')}</div>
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
                  <span class="grow">{o.censored ? t('quip.censored') : o.text}</span>
                  {x.mine === i && <span class="chip">{t('quip.player.mine')}</span>}
                </button>
              ),
            )}
          </>
        )}
      </div>
      <div class="muted center">{mine != null ? t('quip.player.voted') : ''}</div>
    </div>
  );
}

function Result({ data: d, api }: Props<'result'>) {
  const { t, vibrate } = api;
  // players get their points, the audience only sees the result
  const mine = 'mine' in d ? d.mine : null;
  useOnce(() => {
    if (mine) vibrate([50, 30, 50]);
  });
  const best = d.options[0];
  return (
    <div class="p-center qpp">
      {mine != null && !api.audience && (
        <div class={mine ? 'qp-points pop-in' : 'qp-points pop-in zero'}>{`+${mine}`}</div>
      )}
      <Prompt text={d.prompt} fill={best?.text || null} cls="qpp-prompt" />
      {d.sweep && <div class="qp-big">{t('quip.pointe')}</div>}
      {/* both answers of the duel, like on the TV: who wrote it, who voted for it */}
      <RevealList
        player={api.player}
        entries={d.options.map((o) => ({
          key: o.pid,
          text: o.censored ? t('quip.censored') : o.text,
          authors: [o.pid],
          voters: o.voters,
          audience: o.audience,
          mine: o.pid === api.me()?.id,
          stamp:
            d.sweep === o.pid
              ? { text: t('quip.pointe'), good: true }
              : o.points
                ? { text: `+${o.points}`, good: true }
                : null,
        }))}
      />
      {d.jinx && <div class="muted">{t('quip.jinx')}</div>}
      {d.forfeit && <div class="muted">{t('quip.forfeit')}</div>}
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
