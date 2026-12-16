import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps, useAttention, useOnce } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import { Prompt } from './prompt.js';
import { RevealList } from '/js/ui/reveal.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { QuipAudienceView, QuipPlayerView, QuipTypes } from '/shared/games/quip.js';
import { AllDone, PhoneVote } from '/js/ui/vote.js';
import { PlayerScores, Points } from '/js/ui/scores.js';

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
      scores: screen(PlayerScores),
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
  useAttention(api, x.current ? x : null);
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
          <AllDone />
        )}
      </div>
    </div>
  );
}

function Vote({ data: x, api }: Props<'vote'>) {
  return (
    <PhoneVote
      api={api}
      x={x}
      cls="qpp"
      head={<Prompt text={x.prompt} cls="qpp-prompt" />}
      label={api.t(x.final ? 'quip.player.pickFinal' : 'quip.player.pick')}
      own={api.t('quip.player.yourDuel')}
    />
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
      {mine != null && !api.audience && <Points n={mine} />}
      <Prompt text={d.prompt} fill={best?.text || null} cls="qpp-prompt" />
      {d.sweep && <div class="qp-big">{t('quip.pointe')}</div>}
      {/* both answers of the duel, like on the TV: who wrote it, who voted for it */}
      <RevealList
        player={api.player}
        entries={d.options.map((o) => ({
          key: o.pid,
          text: o.censored ? t('common.vote.censored') : o.text,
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
