import { useMemo, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Bust, Emoji, Face, HostIntro, TimerBar, useMoment } from '/js/ui/components.js';
import { bustScale, type Mood } from '/js/common/bust.js';
import { LANG_FLAG, setSize } from '/shared/games/schrabbelen.js';
import { flagEmoji } from '/shared/ui-icons.js';
import { Board, ReviewWords, clock, langLabel, reviewGhosts, type Ghost } from './board.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type {
  LogEntry,
  Review,
  SchrabbelenHostView,
  SchrabbelenTypes,
} from '/shared/games/schrabbelen.js';

type Api = HostApi<SchrabbelenTypes>;
type Ev = GamePart<SchrabbelenTypes, 'hostEvent'>;
type View = SchrabbelenHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/schrabbelen/schrabbelen.css');

/** TV of Schrabbelen: the board, the players, the review of a play, the log. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'schrabbelen', keepOut: '.sb-board, .sb-side' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`schrabbelen.intro.rule${n}`));
  if (d.ai.check)
    rules.push(t(d.ai.overrule ? 'schrabbelen.intro.aiOverrule' : 'schrabbelen.intro.ai'));
  return (
    <HostIntro
      game="schrabbelen"
      endsAt={d.endsAt}
      rules={rules}
      afterRules={
        <div class="sb-intro-info">
          <span class="chip">
            <Emoji e={flagEmoji(LANG_FLAG[d.letters])} size={24} />{' '}
            {t('schrabbelen.intro.letters', {
              lang: langLabel(api, d.letters),
              n: setSize(d.letters),
            })}
          </span>
          <span class="chip">
            {d.rounds
              ? t('schrabbelen.intro.rounds', { n: d.rounds })
              : t('schrabbelen.intro.roundsAll')}
          </span>
          <div class="sb-order">
            {d.order.map((pid, i) => (
              <span class="sb-order-p" key={pid}>
                <b>{i + 1}.</b>
                <Face p={api.player(pid)} size={28} />
                {api.player(pid).name}
              </span>
            ))}
          </div>
        </div>
      }
    />
  );
}

function Players({ x, api }: { x: V<'play'>; api: Api }) {
  const { t } = api;
  const best = Math.max(...x.order.map((p) => x.scores[p] ?? 0));
  return (
    <div class="sb-players">
      {x.order.map((pid) => {
        const p = api.player(pid);
        const on = !x.final && x.turn === pid;
        return (
          <div key={pid} class={`sb-pl${on ? ' turn' : ''}`}>
            <Face p={p} size={36} />
            <div class="sb-pl-mid">
              <div class="sb-pl-name">{p.name}</div>
              <div class="sb-rackdots">
                {Array.from({ length: x.racks[pid] ?? 0 }, () => (
                  <i />
                ))}
              </div>
            </div>
            <div class={`sb-pl-score${x.final && (x.scores[pid] ?? 0) === best ? ' best' : ''}`}>
              {x.scores[pid] ?? 0}
            </div>
            {on &&
              (x.turnEndsAt ? (
                <div class="sb-pl-clock">
                  <TimerBar endsAt={x.turnEndsAt} />
                </div>
              ) : (
                <div class="sb-pl-clock frozen">⏸ {clock(x.turnLeft)}</div>
              ))}
          </div>
        );
      })}
      <div class="sb-meta muted">
        <span>{t('schrabbelen.bag', { n: x.bag })}</span>
        <span>
          {x.rounds
            ? t('schrabbelen.round', { n: x.round, total: x.rounds })
            : t('schrabbelen.roundOnly', { n: x.round })}
        </span>
      </div>
    </div>
  );
}

function ReviewPanel({ r, api }: { r: Review; api: Api }) {
  const { t, audio } = api;
  const p = api.player(r.pid);
  const title =
    r.stage === 'result'
      ? t(r.accepted ? 'schrabbelen.stage.accepted' : 'schrabbelen.stage.rejected')
      : t(`schrabbelen.stage.${r.stage}`);
  return (
    <div class={`panel sb-review ${r.stage}${r.accepted === false ? ' bad' : ''}`}>
      <div class="sb-review-head">
        <Face p={p} size={28} />
        <span class={r.stage === 'ai' ? 'blink' : ''}>{title}</span>
        <span class="sb-review-score">+{r.score}</span>
      </div>
      <ReviewWords r={r} api={api} />
      {(r.stage === 'doubt' || r.stage === 'vote') && (
        <>
          <TimerBar endsAt={r.endsAt} onSecond={(s) => s <= 3 && s > 0 && audio.tick(false)} />
          <div class="muted">
            {t('schrabbelen.review.done', { n: r.done.length, total: r.voters.length })}
          </div>
        </>
      )}
      {r.stage === 'result' && r.accepted === false && (
        <div class="muted">{t('schrabbelen.review.again', { name: p.name })}</div>
      )}
    </div>
  );
}

function LogRow({ e, api }: { e: LogEntry; api: Api }) {
  const { t } = api;
  const p = api.player(e.pid);
  const what =
    e.kind === 'play'
      ? `${e.words.join(', ')}${e.bingo ? ` · ${t('schrabbelen.log.bingo')}` : ''}`
      : e.kind === 'swap'
        ? t('schrabbelen.log.swap', { n: e.swapped ?? 0 })
        : t(`schrabbelen.log.${e.kind}`);
  return (
    <div class={`sb-log-row ${e.kind}`}>
      <Face p={p} size={20} />
      <span class="sb-log-what">
        {what}
        {e.rejected?.length ? <s class="sb-log-rej">{e.rejected.join(', ')}</s> : null}
      </span>
      {e.kind === 'play' && <b>+{e.score}</b>}
    </div>
  );
}

function Final({ x, api }: { x: V<'play'>; api: Api }) {
  const { t } = api;
  const rows = [...(x.final ?? [])].sort((a, b) => b.score - a.score);
  return (
    <div class="panel sb-final pop-in">
      <div class="sb-review-head">{t('schrabbelen.final.title')}</div>
      {rows.map((r) => (
        <div class="sb-final-row" key={r.pid}>
          <Face p={api.player(r.pid)} size={28} />
          <span class="sb-final-name">{api.player(r.pid).name}</span>
          <span class="muted">
            {r.bonus ? t('schrabbelen.final.bonus', { n: r.bonus }) : ''}
            {r.left ? t('schrabbelen.final.left', { n: r.left }) : ''}
          </span>
          <b>{r.score}</b>
        </div>
      ))}
    </div>
  );
}

type Spot = { pid: string; mood: Mood };

/**
 * Whose bust stands above the players, and how they feel: something that just happened to a player
 * (a word that scored or fell, a turn that ran out) for a moment, then the word under review, then
 * whoever's turn it is – thinking. At the end, the winner.
 */
function spotlight(x: V<'play'>, moment: Spot | null): Spot {
  if (x.final) {
    const best = [...x.final].sort((a, b) => b.score - a.score)[0];
    if (best) return { pid: best.pid, mood: 'proud' };
  }
  if (moment) return moment;
  const r = x.review;
  if (r) {
    if (r.stage === 'result') return { pid: r.pid, mood: r.accepted ? 'scored' : 'lost' };
    // a word was doubted: the table (or the AI) decides
    return { pid: r.pid, mood: r.stage === 'doubt' ? 'waiting' : 'surprised' };
  }
  return { pid: x.turn, mood: 'turn' };
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  const [draft, setDraft] = useState<{
    pid: string;
    tiles: { x: number; y: number; l: string }[];
  } | null>(null);
  const [moment, showMoment] = useMoment<Spot>();
  const scale = useMemo(() => bustScale(0.17), []);
  useOnce(() => {
    audio.playMusic('thinking');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'played') showMoment({ pid: e.pid, mood: 'scored' });
    else if (e.e === 'rejected') showMoment({ pid: e.pid, mood: 'lost' });
    else if (e.e === 'pass')
      showMoment({ pid: e.pid, mood: e.timeout ? 'timeout' : 'disappointed' });

    if (e.e === 'draft') {
      if (e.tiles.length > (draft?.tiles.length ?? 0)) audio.click();
      setDraft({ pid: e.pid, tiles: e.tiles });
    } else if (e.e === 'turn') {
      setDraft(null);
      audio.blip();
    } else if (e.e === 'review') {
      setDraft(null);
      audio.submit();
    } else if (e.e === 'doubt') audio.knock();
    else if (e.e === 'played') {
      if (e.bingo) audio.fanfare();
      else audio.coin();
    } else if (e.e === 'rejected') audio.buzzer();
    else if (e.e === 'swap') audio.whoosh();
    else if (e.e === 'pass') audio.flip();
    else if (e.e === 'over') audio.fanfare();
  });
  let ghosts: Map<number, Ghost> = reviewGhosts(x.review);
  if (!x.review && draft && draft.pid === x.turn) {
    ghosts = new Map(draft.tiles.map((d) => [d.y * 15 + d.x, { l: d.l, cls: 'draft' }]));
  }
  const spot = spotlight(x, moment);
  return (
    <div class="sb-tv">
      <div class="sb-boardbox">
        <Board api={api} board={x.board} last={x.review ? [] : x.last} ghosts={ghosts} />
      </div>
      <div class="sb-side">
        <div class="sb-bust">
          <Bust key={spot.pid} p={api.player(spot.pid)} mood={spot.mood} scale={scale} />
        </div>
        <Players x={x} api={api} />
        {x.final ? (
          <Final x={x} api={api} />
        ) : x.review ? (
          <ReviewPanel r={x.review} api={api} />
        ) : (
          <div class="sb-turnline">{t('schrabbelen.turn', { name: api.player(x.turn).name })}</div>
        )}
        <div class="sb-log">
          {x.log.map((e) => (
            <LogRow key={e.n} e={e} api={api} />
          ))}
        </div>
      </div>
    </div>
  );
}
