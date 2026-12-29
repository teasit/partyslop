import { useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { fmtAnswer } from '/js/common/i18n.js';
import { screen, type ScreenProps, useAttention, useOnce } from '/js/ui/screen.js';
import { Emoji, NumberPad, PlayerIntro } from '/js/ui/components.js';
import { barStyle, useTimeLeft } from '/js/ui/time.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type {
  PokerAction,
  PokerHandInfo,
  PokerPlayerView,
  PokerTypes,
} from '/shared/games/poker.js';

type Api = PlayerApi<PokerTypes>;
/** Fire-and-forget events of the game. */
type Ev = GamePart<PokerTypes, 'playerEvent'>;
type View = PokerPlayerView;
/** The view data of one screen. */
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/poker/poker.css');

export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    {
      intro: screen(Intro),
      guess: screen(Guess),
      bet: screen(Bet),
      result: screen(Result),
      out: screen(Out),
      wait: screen(Wait),
    },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <Msg text={api.t('poker.player.wait')} />;
}

const Msg = ({ text }: { text: string }) => (
  <div class="p-center">
    <div class="muted">{text}</div>
  </div>
);

function Stats({ d, api }: { d: PokerHandInfo; api: Api }) {
  const { t, fmt } = api;
  const stat = (l: string, v: string) => (
    <div class="pkp-stat">
      <div class="l">{l}</div>
      <div class="v">{v}</div>
    </div>
  );
  return (
    <div class="pkp-top">
      {stat(t('poker.player.chips'), fmt(d.chips))}
      {stat(t('poker.player.pot'), fmt(d.pot))}
      {stat(t('poker.player.bet'), d.bet ? fmt(d.bet) : '–')}
    </div>
  );
}

/** The turn clock: empties, cyan → yellow → red in the last quarter. */
function Timer({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  const style = useComputed(() => {
    const f = left.fraction.value;
    return barStyle(f, f < 0.25 ? 'var(--red)' : f < 0.5 ? 'var(--yellow)' : 'var(--cyan)');
  });
  return (
    <div class="pkp-timer">
      <div style={style} />
    </div>
  );
}

const answer = (v: number, d: { year?: boolean; unit: string }) =>
  `${fmtAnswer(v, d.year)}${d.unit ? ` ${d.unit}` : ''}`;

// ------------------------------------------------------------------ screens

// the rules, one panel: a PC shows only the TV picture (PlayerIntro asks for 'watch')
function Intro({ data, api }: Props<'intro'>) {
  const { t, fmt } = api;
  return (
    <PlayerIntro
      game="poker"
      title={t('poker.name')}
      rules={['rule1', 'rule2', data.answerRound ? 'rule3Answer' : 'rule3', 'rule4'].map((k) =>
        t(`poker.intro.${k}`),
      )}
    >
      <div class="chip">{`${fmt(data.startChips)} ${t('poker.player.chips')}`}</div>
    </PlayerIntro>
  );
}

function Guess({ data: d, api }: Props<'guess'>) {
  const { t, vibrate } = api;
  useAttention(api, d.guess == null ? d : null);
  return (
    <div class="pkp">
      <Stats d={d} api={api} />
      <Timer key={d.endsAt} endsAt={d.endsAt} />
      <div class="pkp-q">{d.question}</div>
      {d.guess != null ? (
        <div class="p-center">
          <div class="qp-big pop-in">{t('poker.player.guessSent')}</div>
          <div class="pkp-hand">
            <div class="l">{t('poker.player.yourGuess')}</div>
            <div class="v">{answer(d.guess, d)}</div>
          </div>
        </div>
      ) : (
        // one pad per screen: every guess re-sends the view to all players, and a fresh pad
        // would wipe what the others are still typing
        <NumberPad
          unit={d.unit}
          grouping={!d.year}
          sendLabel={t('quiz.player.send')}
          vibrate={vibrate}
          onSubmit={(v) => {
            vibrate([30, 30, 60]);
            api.send({ a: 'guess', value: v });
          }}
        />
      )}
    </div>
  );
}

function Bet({ data: d, api }: Props<'bet'>) {
  const { t, fmt, vibrate } = api;
  // 📳 your turn to bet: buzz now and shortly before the time is up
  useAttention(
    api,
    d.myTurn && !d.folded && !d.allIn
      ? { key: `${d.key}:${d.seq}`, endsAt: d.endsAt, turn: true }
      : null,
  );
  // the raise slider starts over with every action
  const [raise, setRaise] = useState<{ seq: string; to: number } | null>(null);

  const head = (
    <>
      <Stats d={d} api={api} />
      {d.myTurn && d.endsAt ? <Timer key={d.endsAt} endsAt={d.endsAt} /> : null}
      <div class="pkp-q">{d.question}</div>
      <div class="pkp-hand">
        <div class="l">{t('poker.player.yourGuess')}</div>
        <div class="v">{d.guess != null ? answer(d.guess, d) : '–'}</div>
      </div>
      <div class="pkp-hints">
        {/* once the answer is known the hints say nothing new – the buttons need the room */}
        {d.answer != null ? (
          <div class="pkp-hint answer">
            <b>{t('poker.answer')}</b>
            {answer(d.answer, d)}
          </div>
        ) : (
          d.hints.map((x, i) => (
            <div class="pkp-hint">
              <b>{t('poker.hint', { n: i + 1 })}</b>
              {x}
            </div>
          ))
        )}
      </div>
      {d.error && <div class="pkp-err">{t(`poker.player.errors.${d.error}`)}</div>}
    </>
  );
  let rest;
  if (d.folded) rest = <div class="pkp-msg">{t('poker.player.folded')}</div>;
  else if (d.allIn) rest = <div class="qp-big">{t('poker.player.isAllIn')}</div>;
  else if (!d.myTurn) {
    const who = d.turnPid ? api.player(d.turnPid)?.name : null;
    rest = (
      <div class="pkp-msg blink">
        {who ? t('poker.player.waitFor', { name: who }) : t('poker.player.waitReveal')}
      </div>
    );
  } else if (d.options) {
    // ---- my turn
    const o = d.options;
    const act = (action: PokerAction, amount?: number) => {
      vibrate(20);
      api.send({ a: 'act', action, amount });
    };
    const target = raise?.seq === d.seq ? raise.to : o.minTarget;
    const set = (v: number) =>
      setRaise({ seq: d.seq, to: Math.max(o.minTarget, Math.min(o.maxTarget, Math.round(v))) });
    const step = Math.max(1, d.bb);
    const potAfterCall = d.pot + o.toCall;
    rest = (
      <>
        <div class="pkp-turn">{t('poker.player.yourTurn')}</div>
        <div class="pkp-actions">
          <button class="btn red" onClick={() => act('fold')}>
            {t('poker.player.fold')}
          </button>
          {o.canCheck ? (
            <button class="btn yellow" onClick={() => act('check')}>
              {t('poker.player.check')}
            </button>
          ) : (
            <button class="btn yellow" onClick={() => act('call')}>
              {o.toCall >= o.chips
                ? t('poker.player.allin', { n: fmt(o.chips) })
                : t('poker.player.call', { n: fmt(o.toCall) })}
            </button>
          )}
          {o.canRaise && o.maxTarget > o.highest && (
            <div class="pkp-raise">
              <div class="pkp-raise-row">
                <button class="btn ghost icon" onClick={() => set(target - step)}>
                  −
                </button>
                <div class="amt">{fmt(target)}</div>
                <button class="btn ghost icon" onClick={() => set(target + step)}>
                  +
                </button>
              </div>
              <div class="pkp-quick">
                <button class="btn ghost" onClick={() => set(o.minTarget)}>
                  {t('poker.player.min')}
                </button>
                <button class="btn ghost" onClick={() => set(o.highest + potAfterCall / 2)}>
                  {t('poker.player.halfPot')}
                </button>
                <button class="btn ghost" onClick={() => set(o.highest + potAfterCall)}>
                  {t('poker.player.pot')}
                </button>
                <button class="btn ghost" onClick={() => set(o.maxTarget)}>
                  ALL-IN
                </button>
              </div>
              <button
                class="btn ghost block"
                onClick={() => (target >= o.maxTarget ? act('allin') : act('raise', target))}
              >
                {target >= o.maxTarget
                  ? t('poker.player.allin', { n: fmt(o.maxTarget) })
                  : t('poker.player.raise', { n: fmt(target) })}
              </button>
            </div>
          )}
        </div>
      </>
    );
  }
  return (
    <div class="pkp">
      {head}
      {rest}
    </div>
  );
}

function Result({ data, api }: Props<'result'>) {
  const { t, fmt, vibrate } = api;
  useOnce(() => {
    if (data.won > 0) vibrate([60, 40, 60, 40, 200]);
  });
  return (
    <div class="p-center pkp">
      {data.won > 0 && <div class="qp-points pop-in">{`+${fmt(data.won)}`}</div>}
      <div class="qp-big">
        {data.won > 0 ? t('poker.player.won', { n: fmt(data.won) }) : t('poker.player.lost')}
      </div>
      <div class="panel qp-result">
        <div>{t('poker.answer')}</div>
        <div class="v">{answer(data.answer, data)}</div>
        <div>{t('poker.player.yourGuess')}</div>
        <div class="v">{data.guess != null ? fmtAnswer(data.guess, data.year) : '–'}</div>
        <div>{t('poker.player.chips')}</div>
        <div class="v">{fmt(data.chips)}</div>
      </div>
    </div>
  );
}

function Out({ api }: Props<'out'>) {
  return (
    <div class="p-center">
      <Emoji e="💸" size={96} />
      <div class="qp-big">{api.t('poker.player.out')}</div>
    </div>
  );
}
