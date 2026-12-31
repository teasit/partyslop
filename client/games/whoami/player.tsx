import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Avatar, PlayerIntro } from '/js/ui/components.js';
import { TeamNote } from '/js/ui/teams.js';
import { useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { WhoAmIPlayerView, WhoAmITypes } from '/shared/games/whoami.js';
import { figureLook } from './figure.js';

type Api = PlayerApi<WhoAmITypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<WhoAmITypes, 'playerEvent'>;
type View = WhoAmIPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/whoami/whoami.css');

/** Phone controller for "Wer bin ich?". */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), reveal: screen(Reveal) },
    { fallback: screen(Wait) },
  );
}

// the rules, one panel: a PC shows only the TV picture (PlayerIntro asks for 'watch')
function Intro({ api }: Props<'intro'>) {
  const { t } = api;
  return (
    <PlayerIntro
      game="whoami"
      title={t('whoami.player.getReady')}
      before={<TeamNote api={api} />}
      rules={[1, 2, 3, 4].map((n) => t(`whoami.intro.rule${n}`))}
    />
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return (
    <div class="p-center">
      <div class="big">{api.t('whoami.player.wait')}</div>
    </div>
  );
}

function MiniBoard({ mask }: { mask: (string | null)[] }) {
  const words: (string | null)[][] = [[]];
  for (const ch of mask) {
    if (ch === ' ') words.push([]);
    else words[words.length - 1].push(ch);
  }
  return (
    <div class="wap-board">
      {words.map((w) => (
        <div class="wap-word">
          {w.map((ch) =>
            ch === null || /[\p{L}\p{N}]/u.test(ch) ? (
              <div class={ch === null ? 'wap-tile covered' : 'wap-tile'}>{ch ?? ''}</div>
            ) : (
              <div class="wap-punct">{ch}</div>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, vibrate } = api;
  const letters = x.phase === 'letters';
  const left = useTimeLeft(x.endsAt);
  const input = useRef<HTMLInputElement>(null);
  // sent: locked until the server's view says so (or the next view doesn't)
  const [sentOn, setSentOn] = useState<V<'play'> | null>(null);
  const locked = x.tried || sentOn === x;
  // a new hint: a fresh try (the old text goes)
  const lastStep = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (x.step === lastStep.current) return;
    if (lastStep.current !== null && !x.tried) {
      input.current!.value = '';
      vibrate(15);
    }
    lastStep.current = x.step;
  }, [x.step]);
  // solved: no more guessing, just watch the others suffer
  const solvedOnce = useRef(false);
  useEffect(() => {
    if (x.solved && !solvedOnce.current) {
      solvedOnce.current = true;
      vibrate([60, 30, 60]);
    }
  }, [!!x.solved]);
  const send = (ev: Event) => {
    ev.preventDefault();
    const text = input.current!.value.trim();
    if (!text || x.tried) return;
    vibrate(20);
    api.send({ a: 'guess', text });
    setSentOn(x);
  };
  const last = x.mine[x.mine.length - 1];
  const status = x.solved
    ? { cls: 'wap-status', text: '' }
    : x.tried && last && last.step === x.step && !last.ok
      ? {
          cls: 'wap-status no shake-once',
          text: `${t('whoami.player.wrong')} ${letters ? t('whoami.player.waitNextLetter') : t('whoami.player.waitNext')}`,
        }
      : { cls: 'wap-status', text: t('whoami.player.oneTry') };
  return (
    <div class="wap">
      <div class="wap-top">
        <span>{t('whoami.figure', { n: x.figure, total: x.figures })}</span>
        <span>
          {letters ? t('whoami.lastRound') : t('whoami.hintOf', { n: x.step, total: x.hintCount })}
        </span>
        <span class="wap-worth">
          {x.points === 1 ? t('whoami.worth1') : t('whoami.worth', { n: x.points })}
        </span>
      </div>
      <div class="wap-timer">
        <div style={left.width} />
      </div>
      <div>{letters && x.mask && <MiniBoard mask={x.mask} />}</div>
      <form class="wap-form" style={{ display: x.solved ? 'none' : '' }} onSubmit={send}>
        <input
          ref={input}
          class="input wap-input"
          placeholder={t('whoami.player.placeholder')}
          autocomplete="off"
          autocapitalize="words"
          spellcheck={false}
          maxLength={60}
          enterKeyHint="send"
          disabled={locked}
        />
        <button class="btn yellow wap-send" disabled={locked}>
          {t('whoami.player.send')}
        </button>
      </form>
      <div class="wap-solved" style={{ display: x.solved ? '' : 'none' }}>
        {x.solved && (
          <>
            <b>{x.solved.order === 0 ? t('whoami.player.firstOf') : t('whoami.player.solved')}</b>
            {t('whoami.player.solvedWait', { n: x.solved.points })}
          </>
        )}
      </div>
      <div class={status.cls}>{status.text}</div>
      <div class="wap-hints">
        {/* newest hint first and highlighted */}
        {[...x.hints].reverse().map((hint, i) => (
          <div class={i === 0 && !letters ? 'wap-hint latest' : 'wap-hint'}>
            <b>{`${x.hints.length - i}. `}</b>
            {hint}
          </div>
        ))}
      </div>
      <div class="wap-mine">
        {x.mine.length > 0 && (
          <>
            <div class="wap-mine-title">{t('whoami.player.yourGuesses')}</div>
            {x.mine.map((g) => (
              <div class={g.ok ? 'wap-mine-item ok' : 'wap-mine-item'}>
                {`${g.ok ? '✔' : '✘'} ${g.text}`}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function Reveal({ data: d, api }: Props<'reveal'>) {
  const { t, vibrate } = api;
  useOnce(() => {
    if (d.won) vibrate([80, 40, 80, 40, 200]);
  });
  const winner = d.winner ? api.player(d.winner) : null;
  const figure = useMemo(() => figureLook(d.look, d.color, d.face), [d.key]);
  return (
    <div class="p-center wap-reveal">
      {d.won && (
        <div class="result-title pop-in">
          {d.first ? t('whoami.player.firstOf') : t('whoami.player.correct')}
        </div>
      )}
      <Avatar p={figure} pose={d.won ? 'happy' : 'idle'} scale={5} hd={4} />
      <div class="wap-name">{d.name}</div>
      {d.won ? (
        <div class="big">{t('whoami.player.youWon', { n: d.points })}</div>
      ) : (
        <div class="muted">
          {winner ? t('whoami.player.othersToo', { n: d.solvers }) : t('whoami.player.nobody')}
        </div>
      )}
      {d.figures > 1 && <div class="muted">{t('whoami.player.score', { n: d.score })}</div>}
    </div>
  );
}
