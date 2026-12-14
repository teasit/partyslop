import { useMemo } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { bustScale, type Mood } from '/js/common/bust.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Bust, Emoji, Face, HostIntro, TimerBar, useMoment } from '/js/ui/components.js';
import { Board, Hand, lost, phaseText, resultText } from './board.js';
import { QUIET_LIMIT } from '/shared/games/muehle.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { MuehleBoard, MuehleHostView, MuehleTypes, Side } from '/shared/games/muehle.js';

type Api = HostApi<MuehleTypes>;
type Ev = GamePart<MuehleTypes, 'hostEvent'>;
type View = MuehleHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/muehle/muehle.css');

/** TV of Mühle: every board that is played in parallel. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'muehle', keepOut: '.mh-board' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`muehle.intro.rule${n}`));
  if (d.flying) rules.push(t('muehle.intro.flying'));
  const Vs = ({ pid, side }: { pid: string; side: Side }) => (
    <div class={`mh-vs-p ${side ? 'black' : 'white'}`}>
      <Face p={api.player(pid)} size={36} />
      <span>{api.player(pid).name}</span>
    </div>
  );
  return (
    <HostIntro
      game="muehle"
      music="puzzle"
      endsAt={d.endsAt}
      rules={rules}
      afterRules={
        <div class="mh-pairs">
          {d.pairs.map(([w, b]) => (
            <div class="panel mh-pair slide-up">
              <Vs pid={w} side={0} />
              <span class="mh-vs">vs</span>
              <Vs pid={b} side={1} />
            </div>
          ))}
          {d.bench.map((pid) => (
            <div class="chip mh-bench">
              {t('muehle.intro.bench', { name: api.player(pid).name })}
            </div>
          ))}
        </div>
      }
    />
  );
}

/** How a side feels: thinking on their move, glad about a mill, worried when one hits them. */
function sideMood(b: MuehleBoard, s: Side): Mood {
  if (b.result) {
    if (b.result.winner === null) return 'waiting';
    return b.result.winner === s ? 'proud' : 'disappointed';
  }
  if (b.removing) return b.turn === s ? 'scored' : 'surprised';
  return b.turn === s ? 'turn' : 'waiting';
}

function SideInfo({
  api,
  b,
  s,
  n,
  moment,
}: {
  api: Api;
  b: MuehleBoard;
  s: Side;
  n: number;
  moment: { pid: string; mood: Mood } | null;
}) {
  const { t } = api;
  const p = api.player(b.pids[s]);
  const toMove = !b.result && b.turn === s;
  const scale = useMemo(() => bustScale(n > 2 ? 0.09 : 0.13), [n > 2]);
  return (
    <>
      <div class={toMove ? 'mh-face turn' : 'mh-face'}>
        <Bust p={p} mood={moment?.pid === p.id ? moment.mood : sideMood(b, s)} scale={scale} />
        {b.result?.winner === s && (
          <div class="mh-crown">
            <Emoji e="👑" size={28} />
          </div>
        )}
      </div>
      <div class="mh-name">{p.name}</div>
      <div class={`mh-color ${s ? 'black' : 'white'}`}>{t(`muehle.side.${s}`)}</div>
      <Hand n={b.hand[s]} side={s} />
      {lost(b, s) ? <div class="mh-lost">{t('muehle.taken', { n: lost(b, s) })}</div> : null}
    </>
  );
}

function Panel({ api, b, n }: { api: Api; b: MuehleBoard; n: number }) {
  const { t, audio } = api;
  const res = resultText(api, b);
  // for a moment: the side that lost a piece, and the end of the game
  const [moment, showMoment] = useMoment<{ pid: string; mood: Mood }>();
  useGameEvent<Ev>((e) => {
    if (!('board' in e) || e.board !== b.id) return;
    if (e.e === 'remove') {
      const victim = b.pids.find((pid) => pid !== e.pid);
      if (victim) showMoment({ pid: victim, mood: 'lost' });
    } else if (e.e === 'over' && e.winner) showMoment({ pid: e.winner, mood: 'scored' });
  });
  return (
    <div
      class={b.result ? 'panel mh-panel over' : 'panel mh-panel'}
      data-turn={b.result ? '' : String(b.turn)}
    >
      <div class="mh-side">
        <SideInfo api={api} b={b} s={0} n={n} moment={moment} />
      </div>
      <div class="mh-mid">
        <div class="mh-center">
          <Board b={b} />
        </div>
        <TimerBar
          endsAt={b.result ? null : b.endsAt}
          onSecond={(s) => {
            if (s <= 5 && s > 0) audio.tick(s <= 3);
          }}
        />
        <div class="mh-status">
          {res ? (
            <>
              <div class="mh-result pop-in">{res.head}</div>
              <div class="muted">{res.reason}</div>
            </>
          ) : (
            <>
              <div class={b.removing ? 'mh-turn removing' : 'mh-turn'}>
                {api.player(b.pids[b.turn]).name} {phaseText(api, b)}
              </div>
              {b.quiet >= QUIET_LIMIT - 10 && (
                <div class="muted">{t('muehle.quiet', { n: b.quiet, max: QUIET_LIMIT })}</div>
              )}
            </>
          )}
        </div>
      </div>
      <div class="mh-side">
        <SideInfo api={api} b={b} s={1} n={n} moment={moment} />
      </div>
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('puzzle');
  });
  useGameEvent<Ev>((e) => {
    if (e.e === 'place') audio.knock();
    else if (e.e === 'move') audio.click();
    else if (e.e === 'mill') audio.ding();
    else if (e.e === 'remove') audio.whoosh();
    else if (e.e === 'over') audio.fanfare();
  });
  const n = x.boards.length;
  const running = x.boards.filter((b) => !b.result).length;
  return (
    <>
      <div class="mh-head">
        <div class="mh-running">
          {x.done
            ? t('muehle.allDone')
            : n > 1
              ? t('muehle.running', { n: running, total: n })
              : ''}
        </div>
        {x.bench.length > 0 && (
          <div class="mh-benchline">
            {t('muehle.benchList')}
            {x.bench.map((pid) => (
              <span class="mh-benchp">
                <Face p={api.player(pid)} size={24} />
                {api.player(pid).name}
              </span>
            ))}
          </div>
        )}
      </div>
      <div class={`mh-grid n${n}`}>
        {x.boards.map((b) => (
          <Panel key={b.id} api={api} b={b} n={n} />
        ))}
      </div>
    </>
  );
}
