import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { useKeyboardFit } from '/js/ui/layout.js';
import { TurnTable } from './host.js';
import { screen, type ScreenProps, useAttention, useGameEvent, useOnce } from '/js/ui/screen.js';
import {
  Dom,
  Emoji,
  Face,
  PlayerIntro,
  PlayerMessage,
  TextEntry,
  TimerBar,
  useWidget,
} from '/js/ui/components.js';
import { DrawBoard, drawPad } from '/js/common/draw.js';
import type { DrawOp } from '/shared/draw-core.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { DrawAudienceView, DrawPlayerView, DrawTypes } from '/shared/games/draw.js';
import { Points } from '/js/ui/scores.js';

type Api = PlayerApi<DrawTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<DrawTypes, 'playerEvent'>;
type View = DrawPlayerView | DrawAudienceView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;
type Turn = V<'turn'>;
type DrawerTurn = Extract<Turn, { role: 'drawer' }>;
/** guessers and the audience watch the same screen */
type WatcherTurn = Exclude<Turn, { role: 'drawer' }>;

useCss('/games/draw/draw.css');

/** Phone of "Kritzeln": drawing pad for the drawer, live view + guessing for everybody else. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), turn: screen(TurnScreen), end: screen(End) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ api }: Props<'intro'>) {
  return <PlayerIntro game="draw" rules={[1, 2, 3].map((n) => api.t(`draw.intro.rule${n}`))} />;
}

function MiniMask({ mask }: { mask: (string | null)[] }) {
  return (
    <div class="drp-mask">
      {mask.map((ch) => (
        <span class={ch === ' ' ? 'sp' : ch === null ? 'hid' : undefined}>
          {ch === null ? '_' : ch}
        </span>
      ))}
    </div>
  );
}

function TurnScreen({ data, api }: Props<'turn'>) {
  // the drawer and the others get different screens; a new turn is a new screen (view key)
  return data.role === 'drawer' ? (
    <DrawerTurn x={data} api={api} />
  ) : (
    <GuesserTurn x={data} api={api} />
  );
}

// ------------------------------------------------------------------ drawer

/** The drawing pad – made when the drawing starts, strokes go out in chunks every 50 ms. */
function Pad({ api }: { api: Api }) {
  const { t, emojiImg, vibrate } = api;
  const queue = useWidget(() => [] as DrawOp[]);
  const pad = useWidget(
    () => drawPad({ onOp: (op) => queue.push(op), t, emojiImg, vibrate }),
    (p) => p.destroy(),
  );
  useEffect(() => {
    const flush = setInterval(() => {
      if (queue.length) api.send({ a: 'draw', ops: queue.splice(0, 40) });
    }, 50);
    return () => clearInterval(flush);
  }, []);
  return <Dom node={pad.el} />;
}

function DrawerTurn({ x, api }: { x: DrawerTurn; api: Api }) {
  const { t, vibrate } = api;
  const choose = x.phase === 'choose';
  // 📳 buzz when it's your turn to draw (choosing the word), when "Let me Paint!" shows up and
  // shortly before the time is up
  useEffect(() => {
    api.attention(
      choose
        ? { key: `${x.key}:choose`, endsAt: x.endsAt, turn: true }
        : x.extra === 'offer'
          ? { key: `${x.key}:offer`, endsAt: x.endsAt, turn: true }
          : { key: `${x.key}:${x.extra || 'draw'}`, endsAt: x.endsAt },
    );
  }, [choose, x.extra, x.key, x.endsAt]);
  return (
    <div class="g-col drp">
      <div class="g-top">
        <span>{t('common.round', { n: x.round, total: x.rounds })}</span>
        {x.extra === 'paint' && <span class="drp-extra">{t('draw.player.extra')}</span>}
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div class="g-col">
        {choose ? (
          <>
            <div class="qp-big">{t('draw.player.chooseWord')}</div>
            <div class="choices">
              {(x.choices || []).map((c) => (
                <button
                  class="card choice drp-choice"
                  onClick={() => {
                    vibrate(20);
                    api.send({ a: 'choose', key: c.key });
                  }}
                >
                  <Emoji e="🖍️" size={20} />
                  <span class="grow">{c.word}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div class="drp-head">
              <span class="muted">{t('draw.player.yourWord')}</span>
              <div class="drp-word">{x.word || ''}</div>
            </div>
            <div class="drp-pad">
              <Pad api={api} />
              {/* everybody guessed: a few seconds to ask for the extra time (over the picture,
                  so it is in view on small phones and nothing moves under the finger) */}
              {x.extra === 'offer' && (
                <button
                  class="btn yellow drp-paint pop-in"
                  onClick={() => {
                    vibrate(20);
                    api.send({ a: 'paintOn' });
                  }}
                >
                  <Emoji e="🎨" size={18} />
                  {t('draw.player.letMePaint')}
                </button>
              )}
            </div>
            <div class="muted">
              {x.guessedCount ? t('draw.player.guessedBy', { n: x.guessedCount }) : ''}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- guesser

function GuesserTurn({ x, api }: { x: WatcherTurn; api: Api }) {
  const { t, vibrate } = api;
  const board = useWidget(() => new DrawBoard({ cls: 'draw-canvas.drp-view' }));
  const [close, setClose] = useState<string | null>(null);
  useOnce(() => {
    api.send({ a: 'sync' });
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'ops') for (const op of e.ops) board.apply(op);
    else if (e.e === 'sync') board.replay(e.ops);
    else if (e.e === 'close') {
      vibrate([30, 30, 30]);
      setClose(e.text);
    }
  });
  const drawer = api.player(x.drawer);
  // the audience view has no own result
  const solved = 'solved' in x ? x.solved : null;
  const word = 'word' in x ? x.word : null;
  const choosing = x.phase === 'choose';
  // 📳 not guessed yet: buzz shortly before the time is up
  useAttention(api, !choosing && !solved ? { key: `${x.key}:guess`, endsAt: x.endsAt } : null);
  useLayoutEffect(() => {
    board.canvas.classList.toggle('hidden', choosing);
  }, [choosing]);
  // the status line: solved, else "close!" (until the next one), else the audience hint
  const status = solved
    ? { cls: 'drp-status ok', text: t('draw.player.solved', { n: solved.points }) }
    : close != null
      ? { cls: 'drp-status close', text: t('draw.player.close', { text: close }) }
      : api.audience && !choosing
        ? { cls: 'drp-status', text: t('draw.player.audience') }
        : { cls: 'drp-status', text: '' };
  const entry = (
    <TextEntry
      hidden={choosing || !!solved}
      placeholder={t('draw.player.placeholder')}
      max={40}
      sendLabel={t('draw.player.send')}
      vibrate={vibrate}
      autocapitalize="words"
      onSubmit={(text) => api.send({ a: 'guess', text })}
    />
  );
  // a PC: the turn as the TV shows it, the whole width – my guess field under the guesses, no
  // panel beside it
  const wide = useWide();
  useLayoutEffect(() => {
    board.canvas.classList.toggle('dr-board', wide);
    board.canvas.classList.toggle('drp-view', !wide);
  }, [wide]);
  // a phone: the picture stays in view while the keyboard is up
  const box = useRef<HTMLDivElement>(null);
  useKeyboardFit(box, wide);
  if (wide)
    return (
      <WideFrame
        cls="draw drp-wide"
        fill
        corner
        stage={
          <TurnTable
            api={api}
            x={x}
            canvas={board.canvas}
            foot={
              <div class="drp-guess">
                <div class={status.cls}>{status.text}</div>
                {entry}
              </div>
            }
          />
        }
      />
    );
  return (
    <div class="g-col drp drp-watch" ref={box}>
      <div class="g-top">
        <span>{t('common.round', { n: x.round, total: x.rounds })}</span>
        <span>
          {api.audience
            ? t('common.audience')
            : t(x.extra === 'paint' ? 'draw.paintsOn' : 'draw.drawing', { name: drawer.name })}
        </span>
      </div>
      <TimerBar endsAt={x.endsAt} />
      <div class="drp-hint">
        {x.mask && <MiniMask mask={solved && word ? [...word] : x.mask} />}
      </div>
      <div class="drp-pic">
        <Dom node={board.canvas} />
      </div>
      <div class="p-center drp-wait">
        {choosing && (
          <>
            <Face p={drawer} size={64} />
            <div class="blink">{t('draw.player.isChoosing', { name: drawer.name })}</div>
          </>
        )}
      </div>
      <div class={status.cls}>{status.text}</div>
      {entry}
      <div class="drp-feed">
        {x.feed.slice(-5).map((f) => {
          const p = api.player(f.pid);
          return (
            <div class={f.ok ? 'ok' : undefined}>
              {f.audience ? <Emoji e="👀" size={16} /> : <Face p={p} size={16} />}
              <b>{` ${p.name}: `}</b>
              {f.ok ? t('draw.guessedIt') : f.text}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function End({ data: d, api }: Props<'end'>) {
  const { t, vibrate } = api;
  const [save, setSave] = useState<{ busy: boolean; text: string }>({ busy: false, text: '' });
  useGameEvent<Ev>((e) => {
    if (e.e === 'saved') setSave({ busy: true, text: t('draw.player.saved', { file: e.file }) });
    else if (e.e === 'saveFailed') setSave({ busy: false, text: t('draw.player.saveFailed') });
  });
  // VIPs can keep the picture (saved as PNG on the server, e.g. on the NAS)
  const canSave = !!(api.me()?.vip && d.word);
  return (
    <div class="p-center">
      <div class="muted">{t('draw.wordWas')}</div>
      <div class="qp-big">{d.word || '–'}</div>
      {'mine' in d && <Points n={d.mine || 0} />}
      {canSave && (
        <>
          <button
            class="btn ghost drp-save"
            disabled={save.busy}
            onClick={() => {
              vibrate(15);
              setSave({ busy: true, text: t('common.loading') });
              api.send({ a: 'save' });
            }}
          >
            <Emoji e="🖼️" size={18} />
            {t('draw.player.save')}
          </button>
          <div class="muted drp-saved">{save.text}</div>
        </>
      )}
    </div>
  );
}
