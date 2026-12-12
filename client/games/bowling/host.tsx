import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { emoteImg } from '/js/common/pixel.js';
import { screen, useEmote, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Face, HostIntro, IconText, TimerBar, useMount } from '/js/ui/components.js';
import { BowlingStage, type Bowler } from './scene.js';
import {
  type BowlingCard,
  type BowlingHostEvent,
  type BowlingHostView,
  type BowlingTurn,
  type BowlingTypes,
  type RollResult,
} from '/shared/games/bowling.js';
import type { HostApi } from '/js/common/api.js';
import type { Emote, PublicProfile } from '/shared/protocol.js';
import type { Pose } from '/shared/items.js';

type Api = HostApi<BowlingTypes>;
type View = BowlingHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

/** how long an emote floats over the lane (ms) */
const EMOTE_MS = 2600;
/** at most this many emotes float at once */
const EMOTES_MAX = 13;

useCss('/games/bowling/bowling.css');

/** TV of Bowling: a PixiJS bowling alley with a scoreboard TV at the ceiling. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, BowlingHostEvent>(
    root,
    api,
    { intro: screen(Intro), lane: screen(Lane) },
    { cls: 'bowling', reactions: false },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  return (
    <HostIntro
      game="bowling"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4, 5, 6].map((n) => t(`bowling.intro.rule${n}`))}
      info={t('bowling.intro.frames', { n: d.frames })}
      afterRules={
        <div class="bw-order">
          <span class="muted">{t('bowling.intro.order')}</span>
          {d.order.map((pid, i) => (
            <span class="chip slide-up" style={{ animationDelay: `${0.3 + i * 0.15}s` }}>
              {`${i + 1}.`}
              <Face p={api.player(pid)} size={28} />
              {api.player(pid).name}
            </span>
          ))}
        </div>
      }
    />
  );
}

/** The pin triangle (head pin at the bottom, as seen from the approach). */
export function Pins({ standing }: { standing: boolean[] }) {
  const rows = [[6, 7, 8, 9], [3, 4, 5], [1, 2], [0]];
  return (
    <div class="bw-pins">
      {rows.map((r) => (
        <div class="bw-pinrow">
          {r.map((i) => (
            <span class={standing[i] ? 'bw-pin' : 'bw-pin down'} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The scoreboard: one row per player, the frames with their marks and running totals. */
function Scoreboard({
  api,
  cards,
  frames,
  turn,
  done,
}: {
  api: Api;
  cards: BowlingCard[];
  frames: number;
  turn: BowlingTurn | null;
  done: boolean;
}) {
  const { t } = api;
  const best = Math.max(...cards.map((c) => c.total));
  return (
    <table class="bw-score">
      <tr>
        <th>{''}</th>
        {Array.from({ length: frames }, (_, i) => (
          <th class={turn && turn.frame === i ? 'cur' : undefined}>{String(i + 1)}</th>
        ))}
        <th>{t('bowling.board.total')}</th>
      </tr>
      {cards.map((c) => {
        const p = api.player(c.pid);
        const up = turn?.pid === c.pid;
        const cls = `${up ? 'up' : ''}${done && c.total === best ? `${up ? ' ' : ''}best` : ''}`;
        return (
          <tr class={cls || undefined}>
            <td class="bw-pl">
              <Face p={p} size={18} />
              <span>{p.name}</span>
            </td>
            {Array.from({ length: frames }, (_, i) => {
              const f = c.frames[i];
              const last = i === frames - 1;
              const m = f?.marks ?? [];
              return (
                <td class={turn && turn.frame === i && up ? 'bw-fr cur' : 'bw-fr'}>
                  <div class="bw-marks">
                    {Array.from({ length: last ? 3 : 2 }, (_, k) => {
                      // a strike in a normal frame sits in the second box
                      const v = !last && m[0] === 'X' ? (k === 1 ? 'X' : '') : (m[k] ?? '');
                      return (
                        <span class={v === 'X' ? 'x' : v === '/' ? 'sp' : undefined}>{v}</span>
                      );
                    })}
                  </div>
                  <div class="bw-run">{f?.total === null || !f ? '' : String(f.total)}</div>
                </td>
              );
            })}
            <td class="bw-tot">{String(c.total)}</td>
          </tr>
        );
      })}
    </table>
  );
}

/** An emote floating up one side of the alley, with the face of who sent it. */
interface Floater {
  n: number;
  side: 'left' | 'right';
  at: string;
  node: HTMLElement;
  pid: string;
}

function FloaterEl({ api, f }: { api: Api; f: Floater }) {
  const ref = useMount<HTMLDivElement>(f.node);
  return (
    <div
      class={`bw-emote ${f.side}`}
      style={{ [f.side]: f.at, animationDuration: `${EMOTE_MS}ms` }}
      ref={ref}
    >
      <Face p={api.player(f.pid)} size={28} />
    </div>
  );
}

function Lane({ data: x, api }: Props<'lane'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('thinking');
  });
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<BowlingStage | null>(null);
  const cur = useRef(x);
  cur.current = x;
  /** the scoreboard is up at the ceiling while a ball rolls */
  const [tvOn, setTvOn] = useState(true);
  /** the status bar is gone from the release until the next view */
  const [released, setReleased] = useState(false);
  const [holding, setHolding] = useState(false);
  const [steady, setSteady] = useState(false);

  const avatars = useRef(new Map<string, Bowler>()).current;
  const bowler = (pid: string): Bowler => {
    let b = avatars.get(pid);
    if (!b) {
      const p = api.player(pid);
      // the bowler is seen from behind while throwing
      b = {
        back: api.avatarEl(p, { scale: 1, react: false, facing: 'back' }).querySelector('canvas')!,
        color: p.color,
      };
      avatars.set(pid, b);
    }
    return b;
  };

  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };

  const playRoll = (r: RollResult) => {
    const s = stage.current!;
    setTvOn(false);
    s.ready.then(() =>
      s.play(r, bowler(r.pid), () => {
        // the pins settled: effect, reaction, then the scoreboard comes down again
        const p = api.player(r.pid);
        s.celebrate(
          r.effect,
          r.effect ? t(`bowling.effect.${r.effect}`) : '',
          poseCanvas(api, p, r.pose),
        );
        if (
          r.effect === 'strike' ||
          r.effect === 'double' ||
          r.effect === 'turkey' ||
          r.effect === 'hambone' ||
          r.effect === 'splitSpare'
        )
          audio.fanfare();
        else if (r.effect === 'spare') audio.achievement();
        else if (r.effect === 'gutter' || r.effect === 'miss') audio.sad();
        else if (r.effect === 'nine' || r.effect === 'split') audio.buzzer();
        else audio.ding();
        later(() => {
          if (cur.current.last?.id === r.id && !cur.current.turn) setTvOn(true);
        }, 2600);
      }),
    );
  };

  useLayoutEffect(() => {
    const s = new BowlingStage(box.current!);
    stage.current = s;
    return () => s.destroy();
  }, []);
  // a new view: a roll to play, a new turn, the position on the approach
  const lastRoll = useRef(x.last?.id ?? 0);
  const turnKey = useRef('');
  useLayoutEffect(() => {
    const s = stage.current!;
    setReleased(false);
    if (x.last && x.last.id !== lastRoll.current) {
      lastRoll.current = x.last.id;
      playRoll(x.last);
    } else if (x.turn) {
      const key = `${x.turn.pid}/${x.turn.frame}/${x.turn.roll}`;
      const tn = x.turn;
      if (key !== turnKey.current) {
        turnKey.current = key;
        setHolding(false);
        s.ready.then(() => s.aimAt(bowler(tn.pid), tn.standing, tn.pos));
        setTvOn(true);
      } else s.ready.then(() => s.setPos(tn.pos));
    } else if (x.done) setTvOn(true);
  }, [x]);
  // a TV that (re)connects mid-game shows the lane as it is
  useLayoutEffect(() => {
    const last = x.last;
    if (!x.turn && last) {
      const s = stage.current!;
      s.ready.then(() => {
        s.roll = null;
        s.standing = last.after;
        s.mode = 'after';
      });
    }
  }, []);

  // emotes: the alley fills the whole TV (no free room for the usual pop-ups), so they float up
  // the sides – over the neighbour lanes – with the face of who sent them
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const emoteN = useRef(0);
  useEmote((pid: string, emote: Emote) => {
    if (floaters.length >= EMOTES_MAX) return true;
    const n = ++emoteN.current;
    // left and right by turns, a bit scattered so a burst doesn't stack up
    const side = n % 2 ? 'left' : 'right';
    const f: Floater = { n, side, at: `${2 + Math.random() * 9}%`, node: emoteImg(emote, 64), pid };
    setFloaters((l) => [...l, f]);
    later(() => setFloaters((l) => l.filter((o) => o.n !== n)), EMOTE_MS);
    return true;
  });

  useGameEvent<BowlingHostEvent>((e) => {
    const c = cur.current;
    const s = stage.current!;
    if (!c.turn || e.pid !== c.turn.pid) return;
    if (e.e === 'arm') s.setArm(e.ang, e.dir, e.off);
    else if (e.e === 'steady') {
      s.setSteady(e.on);
      setSteady(e.on);
      if (e.on) audio.blip();
    } else if (e.e === 'hold' || e.e === 'cancel') {
      const on = e.e === 'hold';
      setHolding(on);
      setSteady(false);
      s.setHolding(on);
      if (on) audio.click();
    } else if (e.e === 'release') {
      // the run-up starts now; the roll follows when the server sent it
      setTvOn(false);
      setReleased(true);
      s.release();
      audio.whoosh();
    }
  });

  const tn = x.turn;
  const p = tn ? api.player(tn.pid) : null;
  return (
    <div class="bw-stage" ref={box}>
      <div class={tvOn ? 'bw-tv' : 'bw-tv up'}>
        <div class="bw-tv-cables" />
        <div class="bw-tv-screen">
          <Scoreboard api={api} cards={x.cards} frames={x.frames} turn={x.turn} done={x.done} />
          {x.done && <div class="bw-tv-done blink">{t('bowling.board.done')}</div>}
        </div>
      </div>
      <div class={tn && !released ? 'bw-sbar' : 'bw-sbar hidden'}>
        <div class="bw-sinfo">
          {tn && p && (
            <>
              <Face p={p} size={32} />
              <div class="bw-sname">
                <b>{t('bowling.board.up', { name: p.name })}</b>
                <div class="muted">
                  {`${t('bowling.board.frame', { n: tn.frame + 1, total: x.frames })} · ${t('bowling.board.roll', { n: tn.roll + 1 })}`}
                </div>
              </div>
              {holding && (
                <span class={steady ? 'chip bw-ready' : 'chip blink'}>
                  {t(steady ? 'bowling.board.ready' : 'bowling.board.holding')}
                </span>
              )}
              {tn.target && (
                <span class="chip bw-target">
                  <IconText
                    text={t('bowling.training.goal', {
                      target: t(`bowling.training.target.${tn.target}`),
                    })}
                  />
                </span>
              )}
              <Pins standing={tn.standing} />
            </>
          )}
        </div>
        <TimerBar
          endsAt={tn?.endsAt ?? null}
          onSecond={(sec) => {
            if (sec <= 5 && sec > 0) audio.tick(sec <= 3);
          }}
        />
      </div>
      <div class="bw-emotes">
        {floaters.map((f) => (
          <FloaterEl key={f.n} api={api} f={f} />
        ))}
      </div>
    </div>
  );
}

/** The avatar canvas of a player in a pose (for the stage). */
function poseCanvas(api: Api, p: PublicProfile, pose: Pose): HTMLCanvasElement {
  return api.avatarEl(p, { pose, scale: 1, react: false }).querySelector('canvas')!;
}
