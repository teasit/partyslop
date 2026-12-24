import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useGameEvent, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Avatar, Emoji, Face, HostIntro, TimerBar } from '/js/ui/components.js';
import { useEverySecond, useTimeLeft } from '/js/ui/time.js';
import {
  H,
  NAME_COUNT,
  NPC_IDS,
  ROOM_IDS,
  ROOMS,
  STATIONS,
  W,
  fixStops,
  npcAt,
  type Fate,
  type Reveal,
  type Rumour,
  type ZivtenHostEvent,
  type ZivtenHostView,
  type ZivtenTypes,
} from '/shared/games/zivten.js';
import type { HostApi } from '/js/common/api.js';
import { fmtClock } from '/shared/clock.js';
import { T, THEME, drawWalls, paintMap } from './map.js';
import { drawNpc } from './npcs.js';

type Api = HostApi<ZivtenTypes>;
type View = ZivtenHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;
type Props<S extends View['screen']> = ScreenProps<V<S>, Api>;

useCss('/games/zivten/zivten.css');

const HEADLINE_MS = 9000;
const OMA_MS = 11_000;

/**
 * TV of Zivtenalarm: the map of the quarter with the progress, Oma Gerda's rumours and now and then
 * a surveillance camera with faceless figures – never who is where or who was busted. Then the
 * crisis meetings, the votes and who was who.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, ZivtenHostEvent>(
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
    { cls: 'zivten', keepOut: '.zv-map, .zv-side, .zv-news' },
  );
}

function Intro({ data: d, api }: Props<'intro'>) {
  return (
    <HostIntro
      game="zivten"
      endsAt={d.endsAt}
      music="stakes"
      rules={[1, 2, 3, 4, 5].map((n) => api.t(`zivten.intro.rule${n}`))}
      info={api.t('zivten.intro.mode', { rounds: d.rounds })}
    />
  );
}

function Roles({ data: d, api }: Props<'roles'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.playMusic('stakes');
    audio.setIntensity(0.3);
    audio.drumroll(1.6);
  });
  return (
    <div class="zv-stage zv-siren">
      <Emoji e="🤫" size={140} />
      <h1>{t('zivten.roles.title')}</h1>
      <p>{t('zivten.roles.sub')}</p>
      <h2>{t(d.cops === 1 ? 'zivten.roles.copsOne' : 'zivten.roles.copsMany', { n: d.cops })}</h2>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}

// ------------------------------------------------------------------ the streets

function Play({ data: d, api }: Props<'play'>) {
  const { t, audio } = api;
  const box = useRef<HTMLDivElement>(null);
  const walls = useRef(d.walls);
  walls.current = d.walls;
  const [cam, setCam] = useState<[number, number][]>([]);
  const [oma, setOma] = useState<{ n: number; r: Rumour } | null>(null);
  useOnce(() => {
    audio.playMusic('stakes');
    audio.setIntensity(0.25);
  });
  useLayoutEffect(() => {
    const c = paintMap(null);
    // on top: the graffiti and the people of the quarter (never the players)
    const live = document.createElement('canvas');
    live.className = 'zv-live';
    live.width = W * T;
    live.height = H * T;
    const g = live.getContext('2d')!;
    const px = (v: number) => v * T;
    const paint = () => {
      g.clearRect(0, 0, live.width, live.height);
      drawWalls(g, walls.current, 1, px, px);
      const now = api.serverNow();
      for (const id of NPC_IDS) {
        const p = npcAt(id, now);
        drawNpc(g, id, px(p.x), px(p.y), 1, p, now);
      }
    };
    paint();
    const loop = setInterval(paint, 80);
    box.current!.prepend(c, live);
    return () => {
      clearInterval(loop);
      c.remove();
      live.remove();
    };
  }, []);
  useGameEvent<ZivtenHostEvent>((e) => {
    if (e.e === 'cam') setCam(e.p);
    else if (e.e === 'oma') {
      setOma((o) => ({ n: (o?.n ?? 0) + 1, r: e.r }));
      audio.pop();
    } else if (e.e === 'task') audio.coin();
    else audio.ding();
  });
  useEffect(() => {
    if (!oma) return;
    const h = setTimeout(() => setOma(null), OMA_MS);
    return () => clearTimeout(h);
  }, [oma?.n]);
  useEffect(() => setCam([]), [d.cam]);
  useEffect(() => {
    if (d.sab) audio.alarm();
    audio.setIntensity(d.sab?.k === 'raid' ? 1 : 0.25);
  }, [d.sab?.k]);

  const left = useTimeLeft(d.endsAt);
  const clock = useComputed(() => fmtClock(left.ms.value));
  const raid = useTimeLeft(d.sab?.endsAt ?? null);
  useEverySecond(raid, (s) => d.sab?.k === 'raid' && s > 0 && s <= 15 && audio.tick(s <= 5));
  const room = (id: string) => t(`zivten.room.${id}`);
  const at = (x: number, y: number) => ({ left: `${(100 * x) / W}%`, top: `${(100 * y) / H}%` });
  const cams = d.cam && ROOMS[d.cam];
  return (
    <div class={`zv-play ${d.sab ? `sab-${d.sab.k}` : ''}`}>
      <div class="zv-map" ref={box} style={{ aspectRatio: `${W} / ${H}` }}>
        {ROOM_IDS.map((id) => (
          <div
            class="zv-sign"
            style={{
              ...at(
                ROOMS[id].x + ROOMS[id].w / 2,
                ROOMS[id].y + (id === 'kiosk' ? 0.8 : ROOMS[id].h / 2),
              ),
              '--n': THEME[id][2],
              maxWidth: `${(100 * ROOMS[id].w) / W}%`,
            }}
          >
            {room(id)}
          </div>
        ))}
        {fixStops(d.sab).map((s) => (
          <div class="zv-here" style={at(STATIONS[s.at].x, STATIONS[s.at].y)} />
        ))}
        {cams && (
          <div
            class="zv-cam"
            style={{
              ...at(cams.x, cams.y),
              width: `${(100 * cams.w) / W}%`,
              height: `${(100 * cams.h) / H}%`,
            }}
          >
            <span>{t('zivten.tv.cam', { room: room(d.cam!) })}</span>
          </div>
        )}
        {cams && cam.map(([x, y]) => <div class="zv-ghost" style={at(x / 100, y / 100 - 0.4)} />)}
        {d.sab && (
          <div class="zv-alarm">
            {t(`zivten.sab.${d.sab.k}Do`)}
            {d.sab.k === 'raid' && <b>{raid.seconds}</b>}
          </div>
        )}
      </div>
      <div class="zv-side">
        <div class="zv-top">
          <span>{t('zivten.tv.round', { n: d.round, total: d.rounds })}</span>
          <span class="zv-clock">
            <Emoji e="⏱" size={20} cls="inline" /> <span>{clock}</span>
          </span>
        </div>
        <div class="zv-done">
          <b>
            {t('zivten.tv.done')} {d.done}/{d.total}
          </b>
          <div class="zv-meter">
            <div style={{ width: `${(100 * d.done) / Math.max(1, d.total)}%` }} />
          </div>
        </div>
        <Faces fates={d.fates} api={api} size={Object.keys(d.fates).length > 10 ? 26 : 44} />
        <div class="zv-shush">{t('zivten.tv.shush')}</div>
        {oma && (
          <div class="zv-oma" key={oma.n}>
            <Emoji e="👵" size={56} raw />
            <div>
              <b>{t('zivten.tv.oma')}</b>
              <Gossip r={oma.r} api={api} />
            </div>
          </div>
        )}
      </div>
      <News api={api} />
    </div>
  );
}

function Gossip({ r, api }: { r: Rumour; api: Api }) {
  const { t } = api;
  if (r.k === 'nonsense') return <p>{t(`zivten.nonsense.${r.n}`)}</p>;
  const room = t(`zivten.room.${r.room}`);
  if (r.k === 'seen') return <p>{t('zivten.oma.seen', { room, name: api.player(r.pid).name })}</p>;
  if (r.k === 'smell') return <p>{t('zivten.oma.smell', { room })}</p>;
  return <p>{t(r.n === 1 ? 'zivten.oma.count1' : 'zivten.oma.count', { room, n: r.n })}</p>;
}

/** The headlines of the local paper. */
function News({ api }: { api: Api }) {
  const [n, setN] = useState(() => 1 + Math.floor(Math.random() * NAME_COUNT.headlines));
  useEffect(() => {
    const h = setInterval(() => setN((x) => (x % NAME_COUNT.headlines) + 1), HEADLINE_MS);
    return () => clearInterval(h);
  }, []);
  return (
    <div class="zv-news">
      <span key={n}>{api.t(`zivten.headline.${n}`)}</span>
    </div>
  );
}

function Faces({
  fates,
  api,
  size,
  voted,
}: {
  fates: Record<string, Fate>;
  api: Api;
  size: number;
  voted?: string[];
}) {
  return (
    <div class="zv-faces">
      {Object.entries(fates).map(([pid, fate]) => {
        const p = api.player(pid);
        return (
          <div key={pid} class={`zv-face ${fate}`} style={{ '--c': p.color }}>
            <Face p={p} size={size} />
            <span>{p.name}</span>
            {fate !== 'free' && <i>{api.t(`zivten.meet.${fate}`)}</i>}
            {voted?.includes(pid) && <em>{api.t('zivten.meet.voted')}</em>}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ the crisis meeting

function Meet({ data: d, api }: Props<'meet'>) {
  const { t, audio } = api;
  const name = (pid: string) => api.player(pid).name;
  useOnce(() => {
    audio.alarm();
    audio.playMusic('stakes');
    audio.setIntensity(0.6);
  });
  useEffect(() => {
    if (d.voted.length) audio.submit();
  }, [d.voted.length]);
  return (
    <div class="zv-stage zv-crisis">
      <h1>{t('zivten.meet.title')}</h1>
      <h2>
        {d.call.slipper
          ? t('zivten.meet.found', { name: name(d.call.by), victim: name(d.call.slipper) })
          : t('zivten.meet.button', { name: name(d.call.by) })}
      </h2>
      {d.call.slipper && (
        <p>{t('zivten.meet.where', { room: t(`zivten.room.${d.call.room ?? 'street'}`) })}</p>
      )}
      <Faces fates={d.fates} api={api} size={84} voted={d.voted} />
      <p class="zv-talk">{t('zivten.meet.talk')}</p>
      <TimerBar endsAt={d.endsAt} label onSecond={(s) => s <= 5 && audio.tick(true)} />
    </div>
  );
}

function Verdict({ data: d, api }: Props<'verdict'>) {
  const { t, audio } = api;
  const [told, setTold] = useState(false);
  useOnce(() => {
    audio.drumroll(2.6);
    const h = setTimeout(() => {
      setTold(true);
      if (d.out) audio.whoosh();
      else audio.roundOver();
    }, 2800);
    return () => clearTimeout(h);
  });
  const targets = new Map<string, string[]>();
  for (const [voter, v] of Object.entries(d.votes))
    targets.set(v, [...(targets.get(v) ?? []), voter]);
  const rows = [...targets].sort((a, b) => b[1].length - a[1].length);
  const out = d.out ? api.player(d.out) : null;
  return (
    <div class="zv-stage zv-crisis">
      <div class="zv-votes">
        {rows.map(([pid, voters]) => (
          <div class={told && pid === d.out && pid ? 'zv-vote out' : 'zv-vote'}>
            {pid ? <Face p={api.player(pid)} size={56} /> : <Emoji e="🤷" size={50} raw />}
            <b>{pid ? api.player(pid).name : t('zivten.verdict.skip')}</b>
            <span>
              {voters.map((v) => (
                <Face p={api.player(v)} size={34} />
              ))}
            </span>
          </div>
        ))}
      </div>
      {told && (
        <div class="zv-told">
          {out && (
            <div class="zv-bye">
              <Avatar p={out} />
              <div class="zv-place">OFFENBACH</div>
            </div>
          )}
          <h1>{out ? t('zivten.verdict.out', { name: out.name }) : t('zivten.verdict.nobody')}</h1>
          {out && (
            <h2 class={d.wasCop ? 'good' : ''}>
              {d.wasCop === null
                ? t('zivten.verdict.secret')
                : t(d.wasCop ? 'zivten.verdict.wasCop' : 'zivten.verdict.wasCrook', {
                    name: out.name,
                  })}
            </h2>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ who was who

function End({ data: d, api }: Props<'end'>) {
  const { t, audio } = api;
  useOnce(() => {
    audio.setIntensity(0.2);
    audio.win();
  });
  const group = (role: Reveal['role']) => (
    <div class={`panel zv-group ${role}`}>
      <h2>{t(role === 'cop' ? 'zivten.end.cops' : 'zivten.end.crooks')}</h2>
      <div class={d.reveal.length > 10 ? 'zv-people tight' : 'zv-people'}>
        {d.reveal
          .filter((r) => r.role === role)
          .map((r) => {
            const p = api.player(r.pid);
            return (
              <div class="zv-who" style={{ '--c': p.color }}>
                <Face p={p} size={44} />
                <div>
                  <b>{p.name}</b>
                  {d.reveal.length <= 10 && <i>{t(`zivten.job.${r.job}`)}</i>}
                </div>
                <span>
                  {role === 'cop'
                    ? t('zivten.end.bustsN', { n: r.busts })
                    : `${t('zivten.end.tasksN', { n: r.tasks })} · ${r.cash} €`}
                </span>
                <em>+{r.pts}</em>
                <small>{t('zivten.end.total', { n: d.totals[r.pid] ?? 0 })}</small>
              </div>
            );
          })}
      </div>
    </div>
  );
  return (
    <div class={`zv-stage zv-end ${d.winner}`}>
      <h1>{t(`zivten.end.${d.winner}`)}</h1>
      <p>{t(`zivten.end.${d.why}`)}</p>
      <div class="zv-groups">
        {group('cop')}
        {group('crook')}
      </div>
      <div class="muted">{t(d.round >= d.rounds ? 'zivten.end.last' : 'zivten.end.next')}</div>
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}
