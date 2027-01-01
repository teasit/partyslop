import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { usePageLayout } from '/js/ui/layout.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { joystick } from '/js/common/controller/index.js';
import { useController, usePadMenu, usePadSession } from '/js/ui/pad.js';
import { screen, useAttention, useGameEvent, type ScreenProps } from '/js/ui/screen.js';
import { Emoji, Face, PlayerIntro, TimerBar, useMount, useWidget } from '/js/ui/components.js';
import { useTimeLeft } from '/js/ui/time.js';
import {
  BUTTON,
  BUYERS,
  GULLIES,
  GULLY_RANGE,
  NPC_RANGE,
  STATIONS,
  USE_RANGE,
  dist,
  fixStops,
  npcAt,
  stopAt,
  stopsOf,
  type Art,
  type BuyerId,
  type MiniGame,
  type PhoneTick,
  type SabKind,
  type StationId,
  type ZivtenPlayerEvent,
  type ZivtenPlayerView,
  type ZivtenTypes,
} from '/shared/games/zivten.js';
import type { PlayerApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { paintMap } from './map.js';
import { Street, type Mark } from './scene.js';
import { MiniGameBox } from './tasks.js';

type Api = PlayerApi<ZivtenTypes>;
type View = ZivtenPlayerView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/zivten/zivten.css');

/**
 * Phone of Zivtenalarm: the quarter as my character sees it (scene.ts), a stick to walk, buttons
 * for what is in reach – an errand's mini game (tasks.tsx), a slipper, the crisis button, and for
 * cops the handcuffs, the manholes and the radio. Busted or voted out: the errands by phone.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, ZivtenPlayerEvent>(
    root,
    api,
    {
      intro: screen(Intro),
      roles: screen(Roles),
      play: screen(Play),
      meet: screen(Meet),
      verdict: screen(Verdict),
      end: screen(End),
    },
    { cls: 'zivten-p' },
  );
}

function Intro({ api }: Props<'intro'>) {
  return (
    <PlayerIntro
      game="zivten"
      rules={[1, 2, 3, 5].map((n) => api.t(`zivten.intro.rule${n}`))}
      landscape
    />
  );
}

/** The role is only shown while a finger is on it – there are neighbours on the sofa. */
function Roles({ data: d, api }: Props<'roles'>) {
  const { t } = api;
  const [open, setOpen] = useState(false);
  useEffect(() => api.vibrate([80, 60, 80]), []);
  return (
    <div class="p-center zv-roles">
      <TimerBar endsAt={d.endsAt} />
      <button
        class={open ? `zv-role ${d.role}` : 'zv-role'}
        onPointerDown={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
        onPointerUp={() => setOpen(false)}
        onPointerLeave={() => setOpen(false)}
        onPointerCancel={() => setOpen(false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {open ? (
          <>
            <b class="zv-role-name">{t(`zivten.roles.${d.role}`)}</b>
            <span>{t(`zivten.roles.${d.role}Text`)}</span>
            <i>
              {d.role === 'cop' && `${t('zivten.roles.cover')} `}
              {t(`zivten.job.${d.job}`)}
            </i>
            {d.mates.length > 0 && (
              <span>
                {t('zivten.roles.mates')} {d.mates.map((p) => api.player(p).name).join(', ')}
              </span>
            )}
          </>
        ) : (
          <>
            <Emoji e="🤫" size={64} />
            {t('zivten.roles.hold')}
          </>
        )}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ in the streets

/**
 * What my character can do where it stands. `sig` is the same as long as no button changes: only
 * then the screen is rendered again – the streets themselves are drawn by scene.ts.
 */
function reach(d: V<'play'>, tick: PhoneTick | null, api: Api) {
  const now = api.serverNow();
  const me = tick && { x: tick.me[0] / 100, y: tick.me[1] / 100 };
  const near = (at: { x: number; y: number }, r = USE_RANGE) => !!me && dist(me, at) <= r;
  const goals = goalsOf(d);
  const lieLow = secs(api, d.blockAt);
  const hungry = BUYERS.filter((id) => now >= (d.soldAt[id] ?? 0));
  const goal = goals.find((x) =>
    x.npc ? !lieLow && near(npcAt(x.npc, now), NPC_RANGE) : near(STATIONS[x.at]),
  );
  const can = {
    inGully: tick?.gully != null,
    fix: fixStops(d.sab).find((x) => near(STATIONS[x.at])),
    goal,
    hungry,
    buyer: hungry.find((id) => id !== goal?.npc && near(npcAt(id, now), NPC_RANGE)),
    gully: GULLIES.some((g) => near(g, GULLY_RANGE)),
    button: near(BUTTON),
    bust: tick?.bust != null,
    report: !!tick?.report,
    /** seconds on the buttons */
    lieLow,
    meetWait: secs(api, d.meetAt),
    bustWait: secs(api, d.bustAt),
    // the radio's and the raid's
    others: [d.sabAt, d.sab?.endsAt ?? 0].map((at) => secs(api, at)),
  };
  return { ...can, sig: JSON.stringify(can) };
}
const goalsOf = (d: V<'play'>) =>
  d.tasks.flatMap(({ id, step }, i) => {
    const stop = stopsOf(id)[step];
    return stop ? [{ i, id, ...stop }] : [];
  });

type Open = { game: MiniGame; title: string; win: (art?: Art) => void };

function Play({ data: d, api }: Props<'play'>) {
  const { t } = api;
  const street = useRef<Street | null>(null);
  const tick = useRef<PhoneTick | null>(null);
  const [, render] = useState(0);
  const can = reach(d, tick.current, api);
  const [open, setOpen] = useState<Open | null>(null);
  const [toast, setToast] = useState<{ n: number; text: string; bad: boolean } | null>(null);
  const say = (text: string, bad: boolean) => setToast((x) => ({ n: (x?.n ?? 0) + 1, text, bad }));
  useGameEvent<ZivtenPlayerEvent>((e) => {
    if (e.e === 'tick') {
      street.current?.push(e);
      tick.current = e;
      if (d.fate === 'free' && reach(d, e, api).sig !== can.sig) render((n) => n + 1);
    } else if (e.e === 'busted') {
      setOpen(null);
      api.vibrate([300, 100, 300]);
      say(t('zivten.player.bustedBy', { name: api.player(e.by).name }), true);
    } else if (e.e === 'amt') {
      setOpen(null);
      api.vibrate([120, 60, 120]);
      say(t('zivten.player.amt'), true);
    } else if (e.e === 'sold') {
      api.vibrate([20, 30, 20]);
      say(t('zivten.player.sold', { n: e.eur }), false);
    } else {
      api.vibrate([40, 40, 40]);
      say(t('zivten.player.busted', { name: api.player(e.pid).name }), false);
    }
  });
  const startTask = (i: number) => {
    const { id, step } = d.tasks[i];
    const stop = stopsOf(id)[step];
    if (stop.npc && d.fate === 'free') api.send({ a: 'talk', npc: stop.npc });
    setOpen({
      game: stop.game,
      title: t(`zivten.task.${id}.name`),
      win: (art) => api.send({ a: 'done', i, art }),
    });
  };
  const startSale = (npc: BuyerId) => {
    api.send({ a: 'talk', npc });
    setOpen({
      game: 'deal',
      title: t(`zivten.npc.${npc}.want`),
      win: () => api.send({ a: 'sell', npc }),
    });
  };
  const startFix = (at: StationId, game: MiniGame, k: SabKind) =>
    setOpen({
      game,
      title: t(k === 'dark' ? 'zivten.sab.fixDark' : 'zivten.sab.fixRaid'),
      win: () => api.send({ a: 'fix', at }),
    });
  return (
    <>
      {d.fate === 'free' ? (
        <Streets {...{ d, api, can, street, startTask, startFix, startSale }} busy={!!open} />
      ) : (
        <Cell {...{ d, api, startTask }} />
      )}
      {open && (
        <MiniGameBox
          api={api}
          game={open.game}
          title={open.title}
          onClose={() => setOpen(null)}
          onWin={(art) => {
            open.win(art);
            setOpen(null);
          }}
        />
      )}
      {toast && (
        <div key={toast.n} class={toast.bad ? 'zv-toast bad' : 'zv-toast'}>
          {toast.text}
        </div>
      )}
    </>
  );
}

function Act({
  icon,
  label,
  on,
  cls = '',
  off = false,
  wait = 0,
}: {
  icon: string;
  label: string;
  on: () => void;
  cls?: string;
  off?: boolean;
  /** seconds until it works again */
  wait?: number;
}) {
  return (
    <button
      class={`btn tile zv-act ${cls}`}
      disabled={off || wait > 0}
      onPointerDown={(e) => {
        e.preventDefault();
        on();
      }}
      onClick={(e) => e.detail === 0 && on()}
    >
      {wait > 0 ? <b>{wait}</b> : <Emoji e={icon} size={34} />}
      <span>{label}</span>
    </button>
  );
}

const secs = (api: Api, at: number) => Math.max(0, Math.ceil((at - api.serverNow()) / 1000));

function Clock({ endsAt }: { endsAt: number }) {
  const left = useTimeLeft(endsAt);
  const text = useComputed(() => fmtClock(left.ms.value));
  return (
    <span class="chip">
      <Emoji e="⏱" size={14} cls="inline" /> <span>{text}</span>
    </span>
  );
}

function SabNote({ d, api }: { d: V<'play'>; api: Api }) {
  if (!d.sab) return null;
  return (
    <div class={`zv-sab ${d.sab.k}`} key={d.sab.k}>
      {api.t(`zivten.sab.${d.sab.k}Do`)}
      {d.sab.k === 'raid' && <b> {secs(api, d.sab.endsAt)}</b>}
    </div>
  );
}

function Radio({ d, api }: { d: V<'play'>; api: Api }) {
  const wait = d.sab ? 1 : secs(api, d.sabAt);
  return (
    <div class="zv-radio">
      {(
        [
          ['dark', '💡'],
          ['raid', '🚨'],
          ['doves', '🕊️'],
        ] as const
      ).map(([k, icon]) => (
        <Act
          icon={icon}
          label={api.t(`zivten.sab.${k}`)}
          cls="small"
          wait={d.sab ? 0 : wait}
          off={wait > 0}
          on={() => api.send({ a: 'sab', k })}
        />
      ))}
    </div>
  );
}

function Streets({
  d,
  api,
  can,
  street,
  busy,
  startTask,
  startFix,
  startSale,
}: {
  d: V<'play'>;
  api: Api;
  can: ReturnType<typeof reach>;
  street: { current: Street | null };
  busy: boolean;
  startTask: (i: number) => void;
  startFix: (at: StationId, game: MiniGame, k: SabKind) => void;
  startSale: (npc: BuyerId) => void;
}) {
  const { t } = api;
  const pad = useRef<HTMLDivElement>(null);
  const stick = useWidget(() => joystick({ label: t('zivten.player.stick') }));
  const [list, setList] = useState(true);
  const [radio, setRadio] = useState(false);
  const cop = d.role === 'cop';
  // a PC shows this view, too: the TV picture has no characters on it
  usePadSession(pad, { desk: false });
  usePageLayout('whole');
  const ctl = useController(() => ({
    send: (s) => {
      if (street.current) street.current.stick = { x: s.x, y: s.y };
      api.send({ a: 'pad', ...s });
    },
    stick,
  }));
  const menu = usePadMenu(api, 'zivten.pad', { stick, radius: 60, ctl });
  useLayoutEffect(() => {
    const s = new Street(
      pad.current!,
      () => paintMap((r) => t(`zivten.room.${r}`)),
      d.order.map((pid) => {
        const p = api.player(pid);
        return {
          name: p.name,
          color: p.color || '#3ee0d0',
          face: api.faceEl(p, 22, '', 'idle', { react: false }),
          mate: d.mates.includes(pid),
        };
      }),
      d.order.indexOf(d.me),
      () => api.serverNow(),
      (id, n) => ({
        name: t(`zivten.npc.${id}.name`),
        line: t(`zivten.npc.${id}.s${1 + (n % 3)}`),
      }),
    );
    street.current = s;
    return () => {
      s.destroy();
      street.current = null;
    };
  }, []);
  // a mini game is open: stand still
  useEffect(() => {
    if (busy) stick.setValue(0, 0);
    street.current!.busy = busy;
  }, [busy]);

  const goals = goalsOf(d);
  const fixes = fixStops(d.sab);
  useLayoutEffect(() => {
    const s = street.current!;
    s.cop = cop;
    s.dark = d.sab?.k === 'dark';
    s.doves = d.sab?.k === 'doves';
    s.marks = [
      ...goals.map((x): Mark => ({ ...stopAt(x, api.serverNow()), hot: false, npc: x.npc })),
      ...fixes.map((x): Mark => ({ ...STATIONS[x.at], hot: true })),
    ];
    s.walls = d.walls;
  }, [d]);

  const { inGully, fix, goal, hungry, buyer, lieLow, meetWait } = can;
  useLayoutEffect(() => {
    street.current!.hungry = new Set(hungry);
  }, [hungry.join()]);

  const sale = () => buyer && !busy && !inGully && !lieLow && startSale(buyer);
  const use = () => {
    if (busy || inGully) return;
    if (fix && d.sab) startFix(fix.at, fix.game, d.sab.k);
    else if (goal) startTask(goal.i);
  };
  const bust = () => !busy && can.bust && api.send({ a: 'bust' });
  const report = () => !busy && can.report && api.send({ a: 'report' });
  const keys = useRef({ use, bust, report, sale });
  keys.current = { use, bust, report, sale };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const k = { ' ': 'use', f: 'bust', r: 'report', e: 'sale' }[e.key.toLowerCase()] as
        'use' | 'bust' | 'report' | 'sale' | undefined;
      if (!k || e.repeat) return;
      e.preventDefault();
      keys.current[k]();
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  const left = useMount<HTMLDivElement>(stick);

  return (
    <div class={menu.cls('zv-pad')} ref={pad} style={{ '--c': api.player(d.me).color }}>
      <div class="pp-pad-left zv-left" ref={left} />
      <div class="zv-hud">
        <button class={list ? 'zv-list' : 'zv-list shut'} onClick={() => setList(!list)}>
          <b>
            {t('zivten.player.list')} {d.tasks.length - goals.length}/{d.tasks.length}
          </b>
          {list && cop && <i>{t('zivten.player.fake')}</i>}
          {list &&
            goals.map((g) => (
              <span>
                {t(`zivten.task.${g.id}.name`)}{' '}
                <em>
                  {g.npc ? t(`zivten.npc.${g.npc}.name`) : t(`zivten.room.${STATIONS[g.at].room}`)}
                </em>
              </span>
            ))}
          {list && !goals.length && <span>{t('zivten.player.all')}</span>}
        </button>
        <div class="zv-hud-r">
          <div class="zv-hud-row">
            <Clock endsAt={d.endsAt} />
            {menu.gear}
          </div>
          <span class="chip zv-cash">{d.cash} €</span>
          <div class="zv-meter">
            <div style={{ width: `${(100 * d.done) / Math.max(1, d.total)}%` }} />
          </div>
        </div>
      </div>
      <SabNote d={d} api={api} />
      {radio && <Radio d={d} api={api} />}
      <div class="zv-acts">
        {inGully ? (
          <>
            <Act
              icon="🕳️"
              label={t('zivten.player.gullyNext')}
              on={() => api.send({ a: 'gully', to: 'next' })}
            />
            <Act
              icon="🏃"
              label={t('zivten.player.gullyOut')}
              cls="green"
              on={() => api.send({ a: 'gully', to: 'out' })}
            />
          </>
        ) : (
          <>
            {cop && (
              <Act icon="📻" label={t('zivten.player.sab')} on={() => setRadio(!radio)} cls="cop" />
            )}
            {cop && can.gully && (
              <Act
                icon="🕳️"
                label={t('zivten.player.gully')}
                cls="cop"
                on={() => api.send({ a: 'gully', to: 'in' })}
              />
            )}
            {can.button && (
              <Act
                icon="📣"
                label={t('zivten.player.button')}
                cls="red"
                off={!d.meets || d.sab?.k === 'raid'}
                wait={d.meets ? meetWait : 0}
                on={() => api.send({ a: 'button' })}
              />
            )}
            {buyer && (
              <Act icon="💶" label={t('zivten.player.sell')} cls="yellow" wait={lieLow} on={sale} />
            )}
            {can.report && (
              <Act icon="🚨" label={t('zivten.player.report')} cls="red blinky" on={report} />
            )}
            {cop && (
              <Act
                icon="⛓️"
                label={t('zivten.player.bust')}
                cls="icon cop"
                off={!can.bust}
                wait={can.bustWait}
                on={bust}
              />
            )}
            <Act
              icon="💪"
              label={t('zivten.player.use')}
              cls="icon green"
              off={!fix && !goal}
              on={use}
            />
          </>
        )}
      </div>
      {matchMedia('(pointer: fine)').matches && (
        <div class="zv-keys">{t('zivten.player.keys')}</div>
      )}
      {menu.panel}
    </div>
  );
}

// ------------------------------------------------------------------ the slammer and Offenbach

/** Re-renders four times a second (countdowns in buttons). */
function useBeat() {
  const [, beat] = useState(0);
  useEffect(() => {
    const h = setInterval(() => beat((n) => n + 1), 250);
    return () => clearInterval(h);
  }, []);
}

function Cell({ d, api, startTask }: { d: V<'play'>; api: Api; startTask: (i: number) => void }) {
  const { t } = api;
  useBeat();
  const [dug, setDug] = useState(0);
  const jail = d.fate === 'jail';
  const cop = d.role === 'cop';
  const wait = secs(api, d.cellAt);
  const open = d.tasks.flatMap((x, i) => (x.step < stopsOf(x.id).length ? [{ ...x, i }] : []));
  return (
    <div class={jail ? 'zv-cell' : 'zv-cell out'}>
      <h2>{t(jail ? 'zivten.player.jailTitle' : 'zivten.player.outTitle')}</h2>
      <p>
        {t(
          cop ? 'zivten.player.outCop' : jail ? 'zivten.player.jailText' : 'zivten.player.outText',
        )}
      </p>
      <SabNote d={d} api={api} />
      {cop ? (
        <Radio d={d} api={api} />
      ) : open.length ? (
        <div class="zv-cell-list">
          {open.map((x) => (
            <button class="btn block yellow" disabled={wait > 0} onClick={() => startTask(x.i)}>
              {t(`zivten.task.${x.id}.name`)}
            </button>
          ))}
          {wait > 0 && <div class="muted">{t('zivten.player.cell', { n: wait })}</div>}
        </div>
      ) : (
        <>
          <p>{t('zivten.player.jailDone')}</p>
          <button class="btn yellow" onClick={() => setDug(dug + 1)}>
            {t('zivten.player.dig', { n: dug })}
          </button>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the meeting

function Meet({ data: d, api }: Props<'meet'>) {
  const { t } = api;
  const [sel, setSel] = useState<string | null>(null);
  const can = d.fate === 'free' && d.vote === null;
  useAttention(api, can ? { key: d.key, turn: true, endsAt: d.endsAt } : null);
  return (
    <div class="zv-meet">
      <TimerBar endsAt={d.endsAt} />
      <h2>{t('zivten.player.voteTitle')}</h2>
      <div class="zv-ballot">
        {Object.entries(d.fates).map(([pid, fate]) => {
          const p = api.player(pid);
          return (
            <button
              key={pid}
              class={`zv-sus${sel === pid ? ' on' : ''}${fate === 'free' ? '' : ' gone'}`}
              style={{ '--c': p.color }}
              disabled={!can || fate !== 'free'}
              onClick={() => setSel(pid)}
            >
              <Face p={p} size={34} />
              <span>{p.name}</span>
              {d.mates.includes(pid) && <Emoji e="🚨" size={16} />}
              {fate !== 'free' && <i>{t(`zivten.meet.${fate}`)}</i>}
            </button>
          );
        })}
      </div>
      {can ? (
        <div class="zv-row">
          <button class="btn ghost" onClick={() => api.send({ a: 'vote', pid: '' })}>
            {t('zivten.player.voteSkip')}
          </button>
          <button
            class="btn yellow"
            disabled={!sel}
            onClick={() => sel && api.send({ a: 'vote', pid: sel })}
          >
            {sel ? t('zivten.player.vote', { name: api.player(sel).name }) : '…'}
          </button>
        </div>
      ) : (
        <p class="muted">
          {t(d.fate === 'free' ? 'zivten.player.voteDone' : 'zivten.player.voteWatch')}
        </p>
      )}
    </div>
  );
}

const Center = ({ children }: { children: ComponentChildren }) => (
  <div class="p-center zv-center">{children}</div>
);

function Verdict({ data: d, api }: Props<'verdict'>) {
  const { t } = api;
  const name = d.out ? api.player(d.out).name : '';
  useEffect(() => {
    if (d.out === d.me) api.vibrate([200, 100, 400]);
  }, []);
  return (
    <Center>
      {d.out && <Face p={api.player(d.out)} size={90} />}
      <div class="big">
        {!d.out
          ? t('zivten.verdict.nobody')
          : d.out === d.me
            ? t('zivten.player.youOut')
            : t('zivten.verdict.out', { name })}
      </div>
      {d.wasCop !== null && (
        <div class="muted">
          {t(d.wasCop ? 'zivten.verdict.wasCop' : 'zivten.verdict.wasCrook', { name })}
        </div>
      )}
    </Center>
  );
}

function End({ data: d, api }: Props<'end'>) {
  const { t } = api;
  const icon = useMemo(() => (d.won ? '🏆' : d.role === 'cop' ? '🚨' : '⛓️'), []);
  return (
    <Center>
      <Emoji e={icon} size={72} />
      <div class="big">{t(d.won ? 'zivten.player.won' : 'zivten.player.lost')}</div>
      <div>{t(`zivten.end.${d.why}`)}</div>
      <div class="zv-pts">{t('zivten.player.pts', { n: d.pts })}</div>
      <div class="muted">{t('zivten.player.total', { n: d.total })}</div>
    </Center>
  );
}
