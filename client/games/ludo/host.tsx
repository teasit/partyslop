import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import { Board, Die, homeCount, phaseText } from './board.js';
import { PIECES } from '/shared/games/ludo.js';
import type { GamePart } from '/shared/protocol.js';
import type { HostApi } from '/js/common/api.js';
import type { LudoBoard, LudoHostView, LudoTypes } from '/shared/games/ludo.js';

type Api = HostApi<LudoTypes>;
type Ev = GamePart<LudoTypes, 'hostEvent'>;
type View = LudoHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/ludo/ludo.css');

/** TV of Rauswurf!: one board, or two boards side by side. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, Ev>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play) },
    { cls: 'ludo' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const rules = [1, 2, 3, 4].map((n) => t(`ludo.intro.rule${n}`));
  if (d.mustCapture) rules.push(t('ludo.intro.mustCapture'));
  return (
    <HostIntro
      game="ludo"
      endsAt={d.endsAt}
      rules={rules}
      afterRules={
        <div class="ld-tables">
          {d.tables.map((seats, i) => (
            <div class="panel ld-table slide-up">
              {d.tables.length > 1 && (
                <div class="ld-table-name">{t('ludo.intro.table', { n: i + 1 })}</div>
              )}
              {seats.map(
                (pid, s) =>
                  pid && (
                    <div class={`ld-seat c${s}`}>
                      <div class="ld-dot" />
                      <Face p={api.player(pid)} size={32} />
                      <span>{api.player(pid).name}</span>
                    </div>
                  ),
              )}
            </div>
          ))}
        </div>
      }
    />
  );
}

function Seat({ api, b, s, n }: { api: Api; b: LudoBoard; s: number; n: number }) {
  const { t } = api;
  const pid = b.seats[s];
  if (!pid) return null;
  const p = api.player(pid);
  const place = b.places.indexOf(pid);
  const cls = ['ld-row', `c${s}`];
  if (!b.over && b.turn === s) cls.push('turn');
  if (place >= 0) cls.push('done');
  return (
    <div class={cls.join(' ')}>
      <div class="ld-dot" />
      <Face p={p} size={n > 1 ? 28 : 36} />
      <span class="ld-name">{p.name}</span>
      {place === 0 && <Emoji e="👑" size={22} />}
      <span class="ld-home">
        {place >= 0
          ? t('ludo.place', { n: place + 1 })
          : t('ludo.home', { n: homeCount(b, s), max: PIECES })}
      </span>
    </div>
  );
}

function Panel({ api, b, n }: { api: Api; b: LudoBoard; n: number }) {
  const { t } = api;
  return (
    <div class={b.over ? 'panel ld-panel over' : 'panel ld-panel'}>
      <div class="ld-center">
        <Board b={b} />
      </div>
      <div class="ld-info">
        {n > 1 && <div class="ld-table-name">{t('ludo.intro.table', { n: b.id + 1 })}</div>}
        <div class="ld-diebox">
          <Die b={b} />
        </div>
        <div class="ld-status">
          {b.over ? (
            <div class="ld-result pop-in">{t('ludo.tableOver')}</div>
          ) : (
            <div class={`ld-turn c${b.turn}`}>
              <div class="ld-dot" />
              {`${api.player(b.seats[b.turn]!).name} ${phaseText(api, b)}`}
            </div>
          )}
        </div>
        <TimerBar endsAt={b.over || !b.endsAt ? null : b.endsAt} tick={3} />
        <div class="ld-list">
          {b.seats.map((_, s) => (
            <Seat key={s} api={api} b={b} s={s} n={n} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useMusic('thinking');
  useGameEvent<Ev>((e) => {
    if (e.e === 'roll') audio.chips(2);
    else if (e.e === 'move') {
      if (e.goal) audio.coin();
      else if (e.out) audio.join();
      else audio.knock();
    } else if (e.e === 'capture') {
      audio.whoosh();
      audio.pop();
    } else if (e.e === 'pass') audio.blip();
    else if (e.e === 'home') audio.ding();
    else if (e.e === 'over') audio.fanfare();
  });
  const n = x.boards.length;
  const running = x.boards.filter((b) => !b.over).length;
  return (
    <>
      <div class="ld-head">
        <div class="ld-running">
          {x.done ? t('ludo.allDone') : n > 1 ? t('ludo.running', { n: running, total: n }) : ''}
        </div>
      </div>
      <div class={`ld-grid n${n}`}>
        {x.boards.map((b) => (
          <Panel key={b.id} api={api} b={b} n={n} />
        ))}
      </div>
    </>
  );
}
