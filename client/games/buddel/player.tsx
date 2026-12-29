import { useEffect, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useAttention, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { PlayerIntro, PlayerMessage, TextEntry, TimerBar } from '/js/ui/components.js';
import { PictureColumns } from '/js/ui/columns.js';
import { WideFrame, useWide } from '/js/ui/wide.js';
import { useKeys } from '/js/ui/keys.js';
import { CLUE_MAX, COLS, HILLS } from '/shared/games/buddel.js';
import { ClueSign, Crew, Hills, RadioLog, statusText, teamOf } from './field.js';
import type { GamePart } from '/shared/protocol.js';
import type { PlayerApi } from '/js/common/api.js';
import type { BuddelPlayerView, BuddelTypes, ClueError } from '/shared/games/buddel.js';

type Api = PlayerApi<BuddelTypes>;
type Ev = GamePart<BuddelTypes, 'playerEvent'>;
type View = BuddelPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/buddel/buddel.css');

/** Phone and PC of "Buddelfunk": the field, the navigator's map and radio, the diggers' shovel. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), field: screen(FieldScreen) },
    { fallback: screen(Wait) },
  );
}

function Wait({ api }: ScreenProps<View, Api>) {
  return <PlayerMessage text={api.t('common.wait')} />;
}

function Intro({ data: d, api }: Props<'intro'>) {
  const tm = teamOf(d.teams, d.myTeam);
  return (
    <PlayerIntro
      game="buddel"
      rules={[1, 2, 3, 4].map((n) => api.t(`buddel.intro.rule${n}`))}
      before={
        tm && (
          <span class="team-chip" style={{ '--team': tm.color }}>
            {tm.name}
          </span>
        )
      }
    />
  );
}

/** The navigator's radio: how many hills, one word, send. */
function Radio({ x, api, wide }: { x: V<'field'>; api: Api; wide: boolean }) {
  const { t } = api;
  const most = x.left[x.team];
  const [n, setN] = useState(1);
  const [error, setError] = useState<ClueError | null>(null);
  useGameEvent<Ev>((e) => {
    if (e.e !== 'error') return;
    api.vibrate([40, 30, 40]);
    setError(e.error);
  });
  return (
    <div class="bd-radio">
      <div class="bd-label">{t('buddel.player.howMany')}</div>
      <div class="bd-ns" role="radiogroup" aria-label={t('buddel.player.howMany')}>
        {Array.from({ length: most }, (_, i) => i + 1).map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={k === n}
            class={`btn small${k === n ? ' yellow' : ' ghost'}`}
            onClick={() => {
              api.vibrate(6);
              setN(k);
            }}
          >
            {k}
          </button>
        ))}
      </div>
      {/* a clue that was turned down: said right above the field, where the hint was */}
      {error ? (
        <div class="bd-error" role="alert">
          {t(`buddel.player.errors.${error}`)}
        </div>
      ) : (
        <div class="bd-label">{t('buddel.player.clueHint')}</div>
      )}
      <TextEntry
        focus={wide}
        placeholder={t('buddel.player.cluePlaceholder')}
        max={CLUE_MAX}
        sendLabel={t('buddel.player.send')}
        keepAfterSend
        vibrate={api.vibrate}
        onSubmit={(word) => {
          setError(null);
          api.send({ a: 'clue', word, n });
        }}
      />
    </div>
  );
}

function FieldScreen({ data: x, api }: Props<'field'>) {
  const { t, vibrate } = api;
  const wide = useWide();
  const me = api.me()?.id ?? '';
  const turn = x.turns[x.turns.length - 1];
  const navigator = !!x.map;
  const myTurn = x.team === x.myTeam && x.phase !== 'over';
  const radio = myTurn && navigator && x.phase === 'clue';
  const digging = myTurn && !navigator && x.phase === 'dig';
  const mark = digging ? (x.marks[me] ?? null) : null;
  // where the arrow keys are (PC); none until the first key
  const [cursor, setCursor] = useState<number | null>(null);
  useEffect(() => {
    if (!digging) setCursor(null);
  }, [digging]);
  useGameEvent<Ev>((e) => {
    if (e.e === 'dig') vibrate(e.good ? [40, 30, 60] : 260);
  });
  // 📳 my crew needs me: a clue to find, hills to dig up
  useAttention(
    api,
    radio || digging
      ? { key: `${x.key}:${x.turns.length}:${x.phase}`, endsAt: x.endsAt, turn: true }
      : null,
  );

  const point = (i: number) => {
    vibrate(10);
    setCursor(null);
    api.send({ a: 'mark', i: mark === i ? null : i });
  };
  const dig = () => {
    if (mark === null) return;
    vibrate(30);
    api.send({ a: 'dig', i: mark });
  };
  const canPass = digging && turn.dug.length > 0;
  const pass = () => {
    if (!canPass) return;
    vibrate(10);
    api.send({ a: 'pass' });
  };
  useKeys(
    {
      move: (dx, dy) => {
        const from = cursor ?? mark;
        if (from === null) return setCursor(0);
        const col = ((from % COLS) + dx + COLS) % COLS;
        const rows = HILLS / COLS;
        const row = (Math.floor(from / COLS) + dy + rows) % rows;
        setCursor(row * COLS + col);
      },
      // Enter points at the hill under the cursor, once more digs it up
      main: () => {
        if (cursor !== null && cursor !== mark) {
          if (x.hills[cursor].under === null) point(cursor);
        } else dig();
      },
      back: () => {
        setCursor(null);
        if (mark !== null) api.send({ a: 'mark', i: null });
      },
      more: { p: pass },
    },
    digging && wide,
  );

  const field = (
    <Hills
      api={api}
      f={x}
      map={x.map}
      mark={mark}
      cursor={digging && wide ? cursor : null}
      onTap={digging ? point : null}
      faces={wide ? 26 : 15}
    />
  );
  const crews = (
    <div class="bd-crews">
      {x.teams.map((tm) => (
        <Crew key={tm.id} api={api} f={x} tm={tm} />
      ))}
    </div>
  );
  const role = x.phase !== 'over' && (radio || digging || navigator) && (
    <div class={`bd-role${radio || digging ? ' on' : ''}`}>
      {t(navigator ? 'buddel.player.youNavigate' : 'buddel.player.youDig')}
    </div>
  );
  const controls = (
    <>
      {role}
      <ClueSign f={x} />
      {radio ? (
        <Radio key={`${x.key}:${x.turns.length}`} x={x} api={api} wide={wide} />
      ) : digging ? (
        <div class="bd-dig">
          <button class="btn big yellow block" disabled={mark === null} onClick={dig}>
            {mark === null
              ? t('buddel.player.point')
              : t('buddel.player.dig', { word: x.hills[mark].word })}
          </button>
          <div class="bd-dig-foot">
            <span class="muted">
              {canPass ? t('buddel.status.digs', { n: x.digs }) : t('buddel.player.passHint')}
            </span>
            <button class="btn small ghost" disabled={!canPass} onClick={pass}>
              {t('buddel.player.pass')}
            </button>
          </div>
          {wide && <div class="bd-keys muted">{t('buddel.player.keys')}</div>}
        </div>
      ) : (
        <div
          class="bd-status"
          style={{ '--team': teamOf(x.teams, x.result?.team ?? x.team)?.color }}
        >
          {myTurn && navigator ? t('buddel.player.watchDig') : statusText(api, x)}
        </div>
      )}
    </>
  );
  const timer = <TimerBar endsAt={x.endsAt} label={wide} />;

  // a PC (or a tablet held sideways): the field big, clicked right there; the radio beside it
  if (wide)
    return (
      <WideFrame
        cls="bdp bd-wide"
        fill
        stage={field}
        mine={
          <>
            {timer}
            {controls}
          </>
        }
        table={
          <>
            <h3 class="wf-table-title">{t('buddel.round', { n: x.round, total: x.rounds })}</h3>
            {crews}
            <RadioLog api={api} f={x} />
          </>
        }
      />
    );
  return (
    <PictureColumns
      cls="g-col bdp"
      head={
        <>
          {crews}
          {timer}
        </>
      }
      picture={field}
      controls={
        <>
          {controls}
          {!radio && !digging && <RadioLog api={api} f={x} max={6} />}
        </>
      }
      top={radio || digging}
    />
  );
}
