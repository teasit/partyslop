import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, useMusic, type ScreenProps } from '/js/ui/screen.js';
import {
  Avatar,
  Dom,
  Emoji,
  Face,
  HostIntro,
  Standings,
  TimerBar,
  useWidget,
} from '/js/ui/components.js';
import { DrawBoard } from '/js/common/draw.js';
import { AVATAR_H } from '/js/common/pixel.js';
import type { GamePart } from '/shared/protocol.js';
import type { BaseApi, HostApi } from '/js/common/api.js';
import type { ComponentChildren } from 'preact';
import type { DrawHostView, DrawTypes, FeedEntry, TurnBase } from '/shared/games/draw.js';
import type { PaintOp } from '/shared/draw-core.js';

type Api = HostApi<DrawTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<DrawTypes, 'hostEvent'>;
type View = DrawHostView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
/** The screens share the drawing (it stays visible on the turn-end screen). */
type DrawApi = Api & { shared: { ops: PaintOp[] } };
type Props<S extends View['screen']> = ScreenProps<V<S>, DrawApi>;

useCss('/games/draw/draw.css');

// The figures grow with the screen (a 4K TV has twice the pixels of a Full HD one, not twice the
// room): faces in vh, and vw where a column is narrow.
const FACE = {
  head: '9vh',
  /** 16 players fit into the column */
  score: 'min(4vh, 2.6vw)',
  feed: 'min(4vh, 2.6vw)',
  end: '6vh',
};
/** The drawer who chooses a word: a good third of the screen's height, in whole pixels. */
const chooserScale = () => Math.max(3, Math.floor((window.innerHeight * 0.4) / AVATAR_H));

/** TV of "Kritzeln". */
export function mount(root: HTMLElement, api: Api) {
  // the drawing survives the switch from the turn to the turn-end screen
  const shared = { ops: [] as PaintOp[] };
  return screenRouter<View, DrawApi, Ev>(
    root,
    { ...api, shared },
    { intro: screen(Intro), turn: screen(Turn), end: screen(End) },
    { cls: 'draw' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="draw"
      music="puzzle"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4].map((n) => t(`draw.intro.rule${n}`))}
      info={t('draw.intro.info', { rounds: d.rounds, time: d.drawTime })}
    />
  );
}

/** Word as tiles: letters, hidden letters (_) and spaces. */
function Mask({ mask }: { mask: (string | null)[] }) {
  const words: (string | null)[][] = [[]];
  for (const ch of mask) {
    if (ch === ' ') words.push([]);
    else words[words.length - 1].push(ch);
  }
  return (
    <div class="dr-mask">
      {words.map((w) => (
        <div class="dr-word">
          {w.map((ch) =>
            ch === null ? (
              <div class="dr-tile" />
            ) : /[\p{L}\p{N}]/u.test(ch) ? (
              <div class="dr-tile shown">{ch}</div>
            ) : (
              <div class="dr-punct">{ch}</div>
            ),
          )}
        </div>
      ))}
      <div class="dr-len">{String(mask.filter((c) => c !== ' ').length)}</div>
    </div>
  );
}

/** The guesses, scrolled to the newest. */
function Feed({ api, feed }: { api: BaseApi; feed: FeedEntry[] }) {
  const { t } = api;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
  }, [feed]);
  return (
    <div class="dr-feed" ref={ref}>
      {feed.map((f) => {
        const p = api.player(f.pid);
        return (
          <div class={`dr-msg${f.ok ? ' ok' : ''}${f.audience ? ' aud' : ''}`}>
            {f.audience ? <Emoji e="👀" cls="inline" /> : <Face p={p} size={FACE.feed} />}
            <b>{p.name}</b>
            <span>
              {f.ok
                ? `${t(f.audience ? 'draw.audienceGuessed' : 'draw.guessedIt')}${f.points ? ` +${f.points}` : ''}`
                : f.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Turn({ data: x, api }: Props<'turn'>) {
  const { audio } = api;
  // a new, empty drawing (made at once: the 'sync' reply may come before the effects run)
  const board = useWidget(() => {
    api.shared.ops = [];
    return new DrawBoard({ cls: 'draw-canvas.dr-board' });
  });
  useMusic('puzzle');
  useOnce(() => {
    api.game({ a: 'sync' });
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'ops') {
      for (const op of e.ops) board.apply(op);
      api.shared.ops = board.ops;
    } else if (e.e === 'sync') {
      board.replay(e.ops);
      api.shared.ops = board.ops;
    } else if (e.e === 'solved') audio.coin();
    else if (e.e === 'hint') audio.blip();
  });
  return <TurnTable api={api} x={x} canvas={board.canvas} />;
}

/**
 * A turn as the TV shows it: the head (round, who draws), the scores left, the word and the
 * drawing in the middle, the guesses right – with `foot` under the guesses (a PC guesser's own
 * guess field, client/games/draw/player.tsx).
 */
export function TurnTable({
  api,
  x,
  canvas,
  foot,
}: {
  api: BaseApi;
  x: TurnBase;
  canvas: HTMLCanvasElement;
  foot?: ComponentChildren;
}) {
  const { t } = api;
  const drawer = api.player(x.drawer);
  const guessed = new Set(x.guessed);
  const choosing = x.phase === 'choose';
  const scale = useMemo(chooserScale, [choosing]);
  return (
    <>
      {/* the head is a full-width row: the TV's sound / exit buttons (fixed, top right) sit in it
          and don't cover the guesses in the right column */}
      <div class="dr-head">
        <div class="chip round">{t('common.round', { n: x.round, total: x.rounds })}</div>
        <Face p={drawer} size={FACE.head} />
        <div class="dr-who">
          {choosing
            ? t('draw.choosing', { name: drawer.name })
            : x.extra === 'offer'
              ? t('draw.allGuessed')
              : t(x.extra === 'paint' ? 'draw.paintsOn' : 'draw.drawing', { name: drawer.name })}
        </div>
      </div>
      <div class="dr-layout">
        <div class="panel dr-side">
          <div class="dr-scores">
            {x.scores.map((s) => {
              const p = api.player(s.pid);
              const ok = guessed.has(s.pid);
              const isDrawer = s.pid === x.drawer;
              return (
                <div class={`dr-score${ok ? ' ok' : ''}${isDrawer ? ' drawer' : ''}`}>
                  <span class="dr-rank">{`${s.rank}.`}</span>
                  <Face p={p} size={FACE.score} />
                  <span class="dr-name">{p.name}</span>
                  {isDrawer ? (
                    <Emoji e="🖍️" size={16} cls="inline" />
                  ) : (
                    ok && <span class="dr-tick">✔</span>
                  )}
                  <span class="dr-pts">{String(s.score)}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div class="dr-center">
          <div class="dr-mask-box">{x.mask && <Mask mask={x.mask} />}</div>
          <div class="dr-stage-wrap">
            <div class="dr-stage">
              <Dom node={canvas} />
            </div>
            <div class={choosing ? 'dr-choosing' : 'dr-choosing hidden'}>
              {choosing && (
                <>
                  <Avatar p={drawer} pose="proud" scale={scale} />
                  <div class="blink">{t('draw.choosing', { name: drawer.name })}</div>
                </>
              )}
            </div>
          </div>
          <TimerBar endsAt={x.endsAt} label tick={10} />
        </div>
        <div class="panel dr-side right">
          <div class="dr-feed-box">
            <Feed api={api} feed={x.feed} />
          </div>
          {foot}
        </div>
      </div>
    </>
  );
}

function End({ data: d, api }: Props<'end'>) {
  const { t, audio } = api;
  const board = useWidget(() => {
    const b = new DrawBoard({ cls: 'draw-canvas.dr-board.small' });
    b.replay(api.shared.ops || []);
    return b;
  });
  useOnce(() => {
    audio.ding();
  });
  const drawer = api.player(d.drawer);
  const entries = Object.entries(d.deltas).sort((a, b) => b[1] - a[1]);
  return (
    <div class="dr-end">
      <div class="dr-end-left">
        <Dom node={board.canvas} />
        <div class="dr-end-by">
          <Face p={drawer} size={FACE.end} />
          <span class="muted">{t('draw.drawing', { name: drawer.name })}</span>
        </div>
      </div>
      <div class="dr-end-right">
        <div class="muted">{t('draw.wordWas')}</div>
        <div class="dr-end-word pop-in">{d.word || '–'}</div>
        {entries.length ? (
          <div class="dr-deltas">
            {entries.map(([pid, n]) => {
              const p = api.player(pid);
              return (
                <div class="dr-delta slide-up">
                  <Face p={p} size={FACE.end} />
                  <span>{p.name}</span>
                  <b>{`+${n}`}</b>
                </div>
              );
            })}
          </div>
        ) : (
          <div class="big muted">{t('draw.nobody')}</div>
        )}
        {!d.last && (
          <Standings api={api} standings={d.scores.slice(0, 6)} title={t('common.standings')} />
        )}
      </div>
    </div>
  );
}
