import { memo } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useCss, screenRouter } from '/js/common/ui.js';
import { emoteImg, reactAvatars } from '/js/common/pixel.js';
import { screen, useEmote, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, HostIntro, TimerBar, useMount } from '/js/ui/components.js';
import { Battlefield, type Look } from './scene.js';
import {
  rotUp,
  type TankInfo,
  type TanksHostEvent,
  type TanksHostView,
  type TanksTypes,
  type TeamInfo,
  type VolleyEvent,
} from '/shared/games/tanks.js';
import type { HostApi } from '/js/common/api.js';

type Api = HostApi<TanksTypes>;
type View = TanksHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/tanks/tanks.css');

export const WEAPON_ICON: Record<string, string> = {
  shell: '💥',
  triple: '🔱',
  bouncer: '🏀',
  cluster: '🎆',
  bomblet: '🎆',
  roller: '🎳',
  dirt: '⛰️',
  hook: '🪝',
  teleport: '🌀',
  airstrike: '✈️',
  bunker: '✈️',
  dome: '🫧',
  sunEye: '🔆',
  fatman: '☢️',
  repair: '🔧',
};

/**
 * TV of Panzerschlacht: the battlefield over the whole width, the wind and the clock above, the
 * tanks' crews below; between the rounds the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, TanksHostEvent>(
    root,
    api,
    { intro: screen(Intro), play: screen(Play), break: screen(Break) },
    { cls: 'tanks' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  const { t } = api;
  const turns = d.mode === 'turns';
  const rules: ComponentChildren[] = [
    t(turns ? 'tanks.intro.rule1Turns' : 'tanks.intro.rule1'),
    t(turns ? 'tanks.intro.rule2Turns' : 'tanks.intro.rule2'),
    t('tanks.intro.rule3'),
    t('tanks.intro.rule4'),
  ];
  if (d.weapons.length)
    rules.push(
      <div>
        {t('tanks.intro.weapons')}
        <div class="tk-intro-weapons">
          {d.weapons.map((w) => (
            <span class="tk-intro-weapon">
              <Emoji e={WEAPON_ICON[w]} size={28} />
              <span>{t(`tanks.weapon.${w}`)}</span>
            </span>
          ))}
        </div>
      </div>,
    );
  if (d.crates) rules.push(t('tanks.intro.rule5'));
  const info = [
    t('tanks.intro.mode', { rounds: d.rounds }),
    t('tanks.intro.map', { map: t(`tanks.map.${d.map}`) }),
  ];
  if (turns) info.push(t('tanks.intro.turns'));
  if (d.wind === 'off') info.push(t('tanks.intro.windOff'));
  if (d.wind === 'storm') info.push(t('tanks.intro.storm'));
  return (
    <HostIntro game="tanks" endsAt={d.endsAt} music="rave" rules={rules} info={info.join(' · ')} />
  );
}

/** the wind as arrows: one per 2.5 points, ◀ or ▶ */
export function Wind({ api, wind }: { api: { t: Api['t'] }; wind: number }) {
  const n = Math.ceil(Math.abs(wind) / 2.5);
  const arrows = wind ? (wind > 0 ? '▶' : '◀').repeat(n) : '';
  return (
    <span class={Math.abs(wind) >= 8 ? 'tk-wind strong' : 'tk-wind'}>
      <span class="tk-wind-label">{api.t('tanks.board.wind')}</span>
      {wind ? (
        <span class="tk-wind-arrows">
          {wind < 0 ? arrows : ''}
          <b>{String(Math.abs(wind))}</b>
          {wind > 0 ? arrows : ''}
        </span>
      ) : (
        <b>{api.t('tanks.board.noWind')}</b>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ the round

/** A short text over the field (damage, ✔, 💀, an emote …); `node`: a ready-made element. */
interface Label {
  n: number;
  left: string;
  top: string;
  cls: string;
  content?: ComponentChildren;
  node?: Node;
}

function LabelEl({ l }: { l: Label }) {
  const ref = useMount<HTMLDivElement>(l.node);
  return (
    <div
      class={l.cls ? `tk-label ${l.cls}` : 'tk-label'}
      style={{ left: l.left, top: l.top }}
      ref={ref}
    >
      {l.content}
    </div>
  );
}

/** The names under the tanks (moved along with them every frame – outside of rendering). */
const Names = memo(function Names({
  api,
  tanks,
  els,
}: {
  api: Api;
  tanks: TankInfo[];
  els: Map<string, HTMLElement>;
}) {
  return (
    <div class="tk-names">
      {tanks.map((tk) => (
        <div
          class="tk-name"
          style={{ '--c': api.player(tk.pid).color }}
          ref={(el) => {
            if (el) els.set(tk.pid, el);
          }}
        >
          {api.player(tk.pid).name}
        </div>
      ))}
    </div>
  );
});

function Play({ data: x, api }: Props<'play'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('rave');
    audio.setIntensity(0.25);
  });
  const stage = useRef<HTMLDivElement>(null);
  const field = useRef<Battlefield | null>(null);
  const [, bump] = useState(0);
  const redraw = () => bump((n) => n + 1);
  const cur = useRef(x);
  cur.current = x;

  // labels over the field (each one for a moment)
  const [labels, setLabels] = useState<Label[]>([]);
  const labelN = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };
  const label = (px: number, py: number, text: ComponentChildren | Node, cls = '', ms = 1600) => {
    const [rx, ry] = field.current!.rel(px, py);
    const n = ++labelN.current;
    const l: Label = { n, left: `${rx * 100}%`, top: `${ry * 100}%`, cls };
    if (text instanceof Node) l.node = text;
    else l.content = text;
    setLabels((ls) => [...ls, l]);
    later(() => setLabels((ls) => ls.filter((o) => o.n !== n)), ms);
  };
  const tankAt = (pid: string) => field.current?.tanks.find((s) => s.look.pid === pid);

  // "Feuer!" / "Zielen!" in the middle
  const [callout, setCallout] = useState<{ text: string; cls: string; on: boolean } | null>(null);
  const calloutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(calloutTimer.current), []);
  const shout = (text: string, cls = '', ms = 1400) => {
    setCallout({ text, cls, on: true });
    clearTimeout(calloutTimer.current);
    calloutTimer.current = setTimeout(() => setCallout((c) => c && { ...c, on: false }), ms);
  };

  const boomAt = useRef(0);
  const onVolley = (e: VolleyEvent, late: boolean) => {
    if (e.e === 'hit' || e.e === 'die') redraw();
    if (late) return;
    if (e.e === 'boom') {
      const now = performance.now();
      if (now - boomAt.current > 60) {
        boomAt.current = now;
        if (e.dirt) audio.knock();
        else {
          audio.noise({
            t: 0,
            dur: e.r > 40 ? 1.1 : 0.45,
            vol: e.r > 40 ? 0.32 : 0.22,
            hp: 50,
            lp: e.r > 40 ? 700 : 1100,
          });
          audio.knock();
        }
      }
    } else if (e.e === 'hit') {
      const tk = tankAt(e.pid);
      if (tk) {
        label(tk.dx, tk.dy - 50, `-${e.dmg}`, 'dmg');
        if (e.direct && e.by !== e.pid)
          label(tk.dx, tk.dy - 64, t('tanks.board.direct'), 'direct', 1800);
      }
    } else if (e.e === 'die') {
      const tk = tankAt(e.pid);
      if (tk) label(tk.dx, tk.dy - 20, e.how === 'sink' ? '🫧' : '💀', 'skull', 2200);
      audio.sad();
    } else if (e.e === 'crate') {
      const tk = tankAt(e.pid);
      if (tk)
        label(
          tk.dx,
          tk.dy - 64,
          <span>
            <Emoji e={WEAPON_ICON[e.gift]} size={22} />
            {` ${t(`tanks.weapon.${e.gift}`)}`}
          </span>,
          'gift',
          2200,
        );
      audio.coin();
    } else if (e.e === 'bounce') audio.blip();
    else if (e.e === 'split') audio.pop();
    else if (e.e === 'plane') audio.whoosh();
    else if (e.e === 'tele') audio.blip();
    else if (e.e === 'domeLand') audio.knock();
    else if (e.e === 'beam') audio.blip();
  };
  const volleyFn = useRef(onVolley);
  volleyFn.current = onVolley;

  // the battlefield (canvas) and the names that follow the tanks
  const [first] = useState(x);
  const nameEls = useRef(new Map<string, HTMLElement>()).current;
  useLayoutEffect(() => {
    const looks: Look[] = first.tanks.map((tk) => {
      const p = api.player(tk.pid);
      return {
        pid: tk.pid,
        color: p.color || '#ff4f9a',
        player: p,
      };
    });
    const f = new Battlefield(stage.current!, {
      world: first.world,
      maxHp: first.maxHp,
      tanks: first.tanks,
      looks,
      crates: first.crates,
      wind: first.wind,
      now: () => api.serverNow(),
      events: {
        onVolley: (e, late) => volleyFn.current(e, late),
        onLaunch: () => audio.whoosh(),
      },
    });
    stage.current!.prepend(f.canvas);
    field.current = f;
    let raf = 0;
    const moveNames = () => {
      for (const s of f.tanks) {
        const el = nameEls.get(s.look.pid);
        if (!el) continue;
        // under the tracks (on a planet: on the tank's own "down")
        const [ux, uy] = rotUp(s.rot);
        const [rx, ry] = f.rel(s.dx - ux * 4, s.dy - uy * 4);
        el.style.left = `${rx * 100}%`;
        el.style.top = `${ry * 100}%`;
        el.classList.toggle('dead', !s.alive);
        el.classList.toggle('active', f.active === s.look.pid);
      }
      raf = requestAnimationFrame(moveNames);
    };
    moveNames();
    return () => {
      cancelAnimationFrame(raf);
      f.destroy();
    };
  }, []);

  const teamOf = (pid: string): TeamInfo | undefined =>
    x.teams.find((tm) => tm.members.includes(pid));

  // a new view: the field follows (a volley starts, a turn begins, the round is over)
  const last = useRef({ phase: '', turn: 0, cells: x.world.cells, active: null as string | null });
  useLayoutEffect(() => {
    const f = field.current!;
    const { phase: prevPhase, turn: lastTurn, active: lastActive } = last.current;
    // turns mode: whose shot it is (they think about it, their name lights up)
    f.setActive(x.active);
    f.setWind(x.wind);
    if (x.world.cells !== last.current.cells) {
      last.current.cells = x.world.cells;
      f.setWorld(x.world);
    }
    if (x.phase === 'fire' && x.volley) {
      const fresh = f.volley?.id !== x.volley.id;
      // a new volley starts from the tanks before it; the same one again (reconnect, after a
      // pause) just goes on from where the replay is
      if (fresh) {
        f.setTanks(x.tanks);
        f.setCrates(x.crates, false);
      }
      f.play(x.volley, x.fireAt);
      if (fresh) {
        shout(t('tanks.board.fire'), 'fire', 1200);
        audio.setIntensity(0.7);
      }
    } else {
      f.volley = null;
      // a turn begins: positions and health from the server (the volley is over)
      const fresh = prevPhase !== 'aim' || x.turn !== lastTurn || x.active !== lastActive;
      f.setTanks(x.tanks, fresh);
      f.setCrates(x.crates);
      if (x.phase === 'aim' && fresh) {
        audio.ding();
        audio.setIntensity(0.25 + 0.5 * (x.turn / x.maxTurns));
        shout(
          x.active
            ? t('tanks.board.turnOf', { name: api.player(x.active).name })
            : x.turn === x.maxTurns
              ? t('tanks.board.lastTurn')
              : t('tanks.board.aim'),
          'aim',
          1400,
        );
      }
    }
    f.cheer(x.phase === 'over' ? x.winners : []);
    if (x.phase === 'over' && prevPhase !== 'over') audio.fanfare();
    last.current.phase = x.phase;
    last.current.turn = x.turn;
    last.current.active = x.active;
    redraw();
  }, [x]);

  const clock = useSignal('');
  const hot = useSignal(false);
  useLayoutEffect(() => {
    const step = () => {
      const c = cur.current;
      const left = Math.max(0, c.endsAt - api.serverNow());
      clock.value = c.phase === 'aim' ? `⏱ ${Math.ceil(left / 1000)}` : '⏱ –';
      hot.value = c.phase === 'aim' && left < 5000;
    };
    const loop = setInterval(step, 200);
    return () => clearInterval(loop);
  }, []);

  useGameEvent<TanksHostEvent>((e) => {
    if (e.e === 'aim') {
      field.current?.aim(e.t);
      redraw();
    } else if (e.e === 'ready') {
      audio.click();
      const s = tankAt(e.pid);
      if (s) {
        s.ready = true;
        label(s.dx, s.dy - 50, '✔', 'ready', 1000);
      }
      redraw();
    }
  });
  // emotes pop up over the tank instead of flying through the screen – and the player in the
  // tank acts the emotion out (the TV skips that when a game shows the emote itself)
  useEmote((pid, emote) => {
    const s = tankAt(pid);
    if (!s) return false;
    label(s.dx, s.dy - 58, emoteImg(emote, 48), 'emote', 2600);
    reactAvatars(pid, emote.emotion);
    return true;
  });

  let banner: ComponentChildren = null;
  if (x.phase === 'over') {
    const tm = x.winners.length > 1 ? teamOf(x.winners[0]) : undefined;
    const title = !x.winners.length
      ? t('tanks.board.nobody')
      : tm && x.winners.every((p) => teamOf(p)?.id === tm.id)
        ? t('tanks.board.teamWins', { name: tm.name })
        : x.winners.length > 1
          ? t('tanks.board.draw')
          : t('tanks.board.wins', { name: api.player(x.winners[0]).name });
    banner = (
      <>
        <div class="tk-banner-faces">
          {x.winners.map((p) => (
            <Face p={api.player(p)} size={64} />
          ))}
        </div>
        <div class="tk-banner-title">{title}</div>
      </>
    );
  }
  const sprites = field.current?.tanks;
  return (
    <div class="tk-play">
      <div class="tk-top">
        <span class="chip tk-round">{t('tanks.board.round', { n: x.round, total: x.rounds })}</span>
        <span class={x.turn === x.maxTurns ? 'chip tk-turn last' : 'chip tk-turn'}>
          {t('tanks.board.turn', { n: x.turn, total: x.maxTurns })}
        </span>
        <span class="tk-windbox">
          <Wind api={api} wind={x.wind} />
        </span>
        <span class={hot.value ? 'chip tk-clock hot' : 'chip tk-clock'}>{clock}</span>
      </div>
      <div class="tk-stage" ref={stage}>
        <Names api={api} tanks={first.tanks} els={nameEls} />
        <div class="tk-labels">
          {labels.map((l) => (
            <LabelEl key={l.n} l={l} />
          ))}
        </div>
        <div
          class={
            callout
              ? `tk-callout ${callout.cls}${callout.on ? '' : ' hidden'}`
              : 'tk-callout hidden'
          }
        >
          {callout?.text ?? ''}
        </div>
        <div class={banner ? 'tk-banner' : 'tk-banner hidden'}>{banner}</div>
        <TimerBar
          endsAt={x.phase === 'aim' ? x.endsAt : null}
          cls="tk-timer"
          onSecond={(s) => s <= 5 && s > 0 && audio.tick(s <= 3)}
        />
      </div>
      <div class="tk-roster">
        {x.tanks.map((tk, i) => {
          const p = api.player(tk.pid);
          const s = sprites?.[i];
          const hp = s ? Math.max(0, s.hp) : tk.hp;
          const alive = s ? s.alive : tk.alive;
          const ready = s ? s.ready : tk.ready;
          const tm = teamOf(tk.pid);
          const cls = `tk-pl${alive ? '' : ' dead'}${ready && x.phase === 'aim' && alive ? ' ready' : ''}${x.winners.includes(tk.pid) ? ' won' : ''}`;
          return (
            <div class={cls} style={{ '--c': p.color, '--tc': tm?.color || 'transparent' }}>
              <Face p={p} size={30} />
              <div class="tk-pmid">
                <div class="tk-pname">{p.name}</div>
                <div class="tk-hp">
                  <div
                    class={`tk-hp-fill ${hp > 50 ? 'ok' : hp > 25 ? 'mid' : 'low'}`}
                    style={{ width: `${Math.min(100, (hp / x.maxHp) * 100)}%` }}
                  />
                </div>
              </div>
              <div class="tk-pright">
                <div class="tk-pscore">{String(x.scores[tk.pid] || 0)}</div>
                <div class="tk-pstate">
                  {!alive ? '💀' : ready && x.phase === 'aim' ? '✔' : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ between the rounds

function Break({ data: d, api }: Props<'break'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.2);
    audio.chips(3);
  });
  const totals = Object.entries(d.totals).sort((a, b) => b[1] - a[1]);
  return (
    <div class="tk-break">
      <h2 class="tk-break-title">{t('tanks.break.title', { n: d.round })}</h2>
      <div class="tk-break-body">
        <div class="panel tk-results">
          {d.results.map((r) => {
            const p = api.player(r.pid);
            return (
              <div class={r.place === 1 ? 'tk-res first' : 'tk-res'} style={{ '--c': p.color }}>
                <span class="tk-res-place">
                  {r.place === 1 ? '🏆' : t('tanks.break.place', { n: r.place })}
                </span>
                <Face p={p} size={30} />
                <span class="tk-res-name">{p.name}</span>
                <span class="tk-res-stat">{t('tanks.break.dmg', { n: r.dmg })}</span>
                <span class="tk-res-stat">
                  {r.kills ? t('tanks.break.kills', { n: r.kills }) : ''}
                </span>
                <span class="tk-res-pts">{`+${r.pts}`}</span>
              </div>
            );
          })}
        </div>
        <div class="panel tk-totals">
          {d.teams.length
            ? d.teams.map((tm) => (
                <div class="tk-tot team" style={{ '--c': tm.color }}>
                  <span class="tk-tot-name">{tm.name}</span>
                  <span class="tk-tot-pts">{String(tm.score)}</span>
                </div>
              ))
            : totals.map(([pid, n], i) => (
                <div class="tk-tot">
                  <span class="tk-tot-rank">{`${i + 1}.`}</span>
                  <Face p={api.player(pid)} size={24} />
                  <span class="tk-tot-name">{api.player(pid).name}</span>
                  <span class="tk-tot-pts">{String(n)}</span>
                </div>
              ))}
        </div>
      </div>
      <div class="tk-next">{d.next === 'end' ? t('tanks.break.end') : t('tanks.break.next')}</div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}
