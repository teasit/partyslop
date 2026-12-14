import { h } from '/js/common/dom.js';
import { useMemo } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Dom, HostIntro, TeamsBar, TimerBar } from '/js/ui/components.js';
import { Stage3D } from '/js/common/3d/index.js';
import {
  buildCourse,
  toGo,
  TICK_MS,
  type BoatInfo,
  type BoatRow,
  type Course,
  type KanuHostEvent,
  type KanuHostView,
  type KanuTypes,
} from '/shared/games/kanu.js';
import type { HostApi } from '/js/common/api.js';
import type { Look } from '/js/common/pixel.js';
import { BoatCam, RiverWorld, riverStage, type BoatPose } from './scene.js';

type Api = HostApi<KanuTypes>;
type View = KanuHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kanu/kanu.css');

/** TV of Kanu-Cup: the boats on the river in split screen (one view per team, up to four). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KanuHostEvent>(
    root,
    api,
    { intro: screen(Intro), calib: screen(Calib), race, result: screen(Result) },
    { cls: 'kanu', keepOut: '.kn-split, .kn-boats, .kn-results' },
  );
}

export function fmtTime(ms: number) {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function crewFaces(api: Api, b: BoatInfo, size: number, mark?: (pid: string) => Node | null) {
  return h(
    'div.kn-faces',
    b.crew.map((pid) =>
      h(
        'span.kn-face',
        { 'data-pid': pid },
        api.faceEl(api.player(pid), size),
        mark ? mark(pid) : null,
      ),
    ),
  );
}

function boatCard(api: Api, b: BoatInfo, mark?: (pid: string) => Node | null) {
  return h(
    'div.kn-boat.panel',
    { style: { '--team': b.color } },
    h('div.kn-boat-name', b.name, h('span.muted', ` · ${b.crew.length} 🛶`)),
    crewFaces(api, b, 40, mark),
  );
}

// ------------------------------------------------------------------ intro

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  const boats = useMemo(
    () =>
      h(
        'div.kn-boats',
        d.boats.map((b) => boatCard(api, b)),
      ),
    [d.boats],
  );
  return (
    <HostIntro
      game="kanu"
      endsAt={d.endsAt}
      rules={[1, 2, 3, 4, 5].map((n) => t(`kanu.intro.rule${n}`))}
      afterRules={<Dom node={boats} />}
      info={t('kanu.intro.info', { n: d.races, m: d.length })}
    />
  );
}

// ------------------------------------------------------------------ calibration

function Calib({ data: v, api }: ScreenProps<V<'calib'>, Api>) {
  const { t } = api;
  useOnce(() => api.audio.playMusic('thinking'));
  const boats = useMemo(() => {
    const ready = new Set(v.ready);
    const btn = new Set(v.buttons);
    return h(
      'div.kn-boats',
      v.boats.map((b) =>
        boatCard(api, b, (pid) =>
          h(
            `span.kn-mark${ready.has(pid) ? '.ok' : ''}`,
            ready.has(pid) ? (btn.has(pid) ? '🔘' : '✓') : '…',
          ),
        ),
      ),
    );
  }, [v.boats, v.ready, v.buttons]);
  return (
    <div class="kn-calib-tv center-screen">
      <h1>{t('kanu.calib.title')}</h1>
      <div class="kn-steps">
        {(['mid', 'left', 'right'] as const).map((s, i) => (
          <div class="kn-step panel" key={s}>
            <div class={`kn-pose big ${s}`} />
            <div class="kn-step-n">{i + 1}</div>
            <div>{t(`kanu.calib.${s}`)}</div>
          </div>
        ))}
      </div>
      <p class="muted">{t('kanu.calib.hint')}</p>
      <Dom node={boats} />
      <TimerBar endsAt={v.endsAt} />
    </div>
  );
}

// ------------------------------------------------------------------ the race

interface Cell {
  team: number;
  info: BoatInfo;
  el: HTMLElement;
  stage: Stage3D;
  world: RiverWorld | null;
  cam: BoatCam;
  hud: {
    place: HTMLElement;
    togo: HTMLElement;
    speed: HTMLElement;
    bar: HTMLElement;
    banner: HTMLElement;
    faces: HTMLElement;
  };
}

/** The view(s) of the split screen: 1 → full, 2 → side by side, 3–4 → 2×2. */
function layoutOf(n: number) {
  return n <= 1 ? 'one' : n === 2 ? 'two' : 'four';
}

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t } = api;
  let view = d;
  const course: Course = buildCourse(d.seed, d.length, d.boats.length);
  const split = h(`div.kn-split.${layoutOf(d.boats.length)}`);
  const countdown = h('div.kn-countdown');
  const clock = h('div.kn-clock.chip');
  const raceChip = h('div.kn-racechip.chip', t('kanu.race.n', { n: d.race, total: d.races }));
  root.append(h('div.kn-race-tv', split, h('div.kn-top', raceChip, clock), countdown));

  // the crews' looks (every stage paints its own avatars)
  const avatars = new Map<string, Look>();
  for (const b of d.boats) for (const pid of b.crew) avatars.set(pid, api.player(pid));

  // the latest two ticks: the boats are drawn between them
  const rowsOf = (rows: BoatRow[]) =>
    new Map<number, BoatPose & { fin: boolean }>(
      rows.map((r) => [r[0], { x: r[1], y: r[2], h: r[3] / 1000, v: r[4] / 100, fin: !!r[5] }]),
    );
  let prev = { t: performance.now(), rows: rowsOf(d.rows) };
  let cur = prev;
  const poseOf = (team: number, now: number): BoatPose | null => {
    const b = cur.rows.get(team);
    if (!b) return null;
    const a = prev.rows.get(team) ?? b;
    const span = Math.max(1, cur.t - prev.t);
    const k = Math.max(0, Math.min(1.25, (now - TICK_MS - prev.t) / span));
    let dh = b.h - a.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, h: a.h + dh * k, v: b.v };
  };

  const cells: Cell[] = d.boats.map((info) => {
    const stageEl = h('div.kn-stage');
    const place = h('span.kn-hud-place');
    const togo = h('span.kn-hud-togo');
    const speed = h('span.kn-hud-speed');
    const barFill = h('div.kn-hud-fill');
    const banner = h('div.kn-banner.hidden');
    const faces = crewFaces(api, info, 30);
    const el = h(
      'div.kn-cell',
      { style: { '--team': info.color } },
      stageEl,
      h(
        'div.kn-hud',
        h('div.kn-hud-team', h('span.kn-hud-name', info.name), faces),
        h('div.kn-hud-stats', place, togo, speed),
        h('div.kn-hud-bar', barFill),
      ),
      banner,
    );
    split.append(el);
    const stage = new Stage3D(riverStage({ parent: stageEl, scale: 'auto' }));
    const cell: Cell = {
      team: info.team,
      info,
      el,
      stage,
      world: null,
      cam: new BoatCam(),
      hud: { place, togo, speed, bar: barFill, banner, faces },
    };
    stage.ready.then(() => {
      if (stage.destroyed) return;
      const world = new RiverWorld(course, stage.view);
      for (const b of d.boats) {
        world.addBoat(b, avatars);
        if (b.team !== info.team)
          stage.tags.add(`b${b.team}`, b.name, { color: parseInt(b.color.slice(1), 16) });
      }
      cell.world = world;
      stage.onFrame((dt) => frame(cell, dt));
    });
    return cell;
  });
  // three boats: the fourth corner shows the course from above
  let mini: HTMLElement | null = null;
  if (d.boats.length === 3) {
    mini = h('div.kn-mini');
    split.append(
      h('div.kn-cell.kn-overview', h('div.kn-mini-title', t('kanu.race.overview')), mini),
    );
  }
  const miniDots = new Map<number, HTMLElement>();
  if (mini)
    for (const b of d.boats) {
      const dot = h('div.kn-mini-dot', { style: { '--team': b.color } }, b.name);
      miniDots.set(b.team, dot);
      mini.append(h('div.kn-mini-lane', { style: { '--team': b.color } }, dot));
    }

  function frame(cell: Cell, dt: number) {
    const world = cell.world!;
    const now = performance.now();
    const own = poseOf(cell.team, now);
    if (!own) return;
    const eye = cell.cam.update(cell.stage.view, own, cell.info.crew.length, dt);
    for (const [team, viz] of world.boats) {
      const p = team === cell.team ? own : poseOf(team, now);
      if (!p) continue;
      viz.set(p, eye, dt, world.clock);
      if (team !== cell.team)
        cell.stage.tags.place(
          `b${team}`,
          viz.tagPoint(),
          Math.hypot(viz.tagPoint().x - eye.x, viz.tagPoint().z - eye.z) / 2,
        );
    }
    world.update(dt);
  }

  // the avatars are painted late: refresh their textures a few times
  let refreshes = 0;
  const refresher = setInterval(() => {
    for (const c of cells) for (const b of c.world?.boats.values() ?? []) b.refresh();
    if (++refreshes >= 6) clearInterval(refresher);
  }, 1000);

  // the HUD (a few times a second) and the countdown / clock
  let lastCount = -1;
  let raf = 0;
  let hudAt = 0;
  const loop = () => {
    const now = api.serverNow();
    const left = view.goAt - now;
    if (left > 0) {
      const n = Math.ceil(left / 1000);
      countdown.textContent = String(n);
      countdown.className = 'kn-countdown on';
      if (n !== lastCount && n <= 3) api.audio.tick(n === 1);
      lastCount = n;
    } else if (left > -1200) {
      if (lastCount !== 0) {
        api.audio.fanfare();
        api.audio.playMusic('chase');
      }
      lastCount = 0;
      countdown.textContent = t('kanu.race.go');
      countdown.className = 'kn-countdown on go';
    } else countdown.className = 'kn-countdown';
    const run = Math.max(0, Math.min(now, view.endsAt) - view.goAt);
    const rest = view.endsAt - now;
    clock.textContent = fmtTime(run);
    clock.classList.toggle('urgent', rest < 15_000 && rest > 0);
    if (performance.now() - hudAt > 200) {
      hudAt = performance.now();
      hud();
    }
    raf = requestAnimationFrame(loop);
  };

  const finished = new Map<number, { time: number; place: number }>(
    Object.entries(d.finished).map(([k, v], i) => [Number(k), { time: v, place: i + 1 }]),
  );
  function hud() {
    const order = [...cur.rows.entries()].sort(([ta, a], [tb, b]) => {
      const fa = finished.get(ta),
        fb = finished.get(tb);
      if (fa && fb) return fa.time - fb.time;
      if (fa) return -1;
      if (fb) return 1;
      return b.y - a.y;
    });
    for (const c of cells) {
      const b = cur.rows.get(c.team);
      if (!b) continue;
      const crew = c.info.crew.length;
      const fin = finished.get(c.team);
      const go = toGo(course, { y: b.y, crew, h: b.h, finished: fin ? fin.time : null });
      const place = order.findIndex(([team]) => team === c.team) + 1;
      c.hud.place.textContent = cells.length > 1 ? `${place}.` : '';
      c.hud.togo.textContent = fin ? '🏁' : t('kanu.race.togo', { n: Math.round(go) });
      c.hud.speed.textContent = t('kanu.race.speed', { n: Math.round(Math.abs(b.v) * 3.6) });
      const done = Math.max(0, Math.min(1, 1 - go / course.length));
      c.hud.bar.style.width = `${done * 100}%`;
      const dot = miniDots.get(c.team);
      if (dot) dot.style.left = `${done * 100}%`;
    }
  }

  const flashFace = (pid: string, side: number) => {
    for (const c of cells) {
      const f = c.hud.faces.querySelector<HTMLElement>(`[data-pid="${pid}"]`);
      if (!f) continue;
      f.classList.remove('l', 'r');
      void f.offsetWidth;
      f.classList.add(side < 0 ? 'l' : 'r');
    }
  };

  const cellOf = (team: number) => cells.find((c) => c.team === team);
  const showBanner = (c: Cell, text: string, cls: string, ms = 0) => {
    c.hud.banner.textContent = text;
    c.hud.banner.className = `kn-banner ${cls}`;
    if (ms)
      setTimeout(() => {
        if (c.hud.banner.classList.contains(cls)) c.hud.banner.className = 'kn-banner hidden';
      }, ms);
  };

  loop();
  return {
    update(nd: V<'race'>) {
      view = nd;
      for (const [k, v] of Object.entries(nd.finished))
        if (!finished.has(Number(k)))
          finished.set(Number(k), { time: v, place: finished.size + 1 });
    },
    onEvent(e: KanuHostEvent) {
      if (e.e === 'tick') {
        prev = cur;
        cur = { t: performance.now(), rows: rowsOf(e.b) };
        for (const [pid, v] of e.l)
          for (const c of cells)
            for (const b of c.world?.boats.values() ?? []) b.setLean(pid, v / 100);
        for (const [pid, side] of e.s) {
          flashFace(pid, side);
          for (const c of cells) {
            if (!c.world) continue;
            for (const b of c.world.boats.values()) {
              const at = b.stroke(pid, side);
              if (at) c.world.splash(at.x, at.y, at.z);
            }
          }
        }
      } else if (e.e === 'bump') {
        const c = cellOf(e.team);
        if (!c) return;
        if (e.kind === 'boom') {
          api.audio.knock();
          showBanner(c, t('kanu.race.boom'), 'boom', 1300);
          const b = cur.rows.get(e.team);
          if (b && c.world) c.world.splash(b.x, 0.1, -b.y - 1, true);
        } else {
          c.el.classList.remove('bump');
          void c.el.offsetWidth;
          c.el.classList.add('bump');
        }
      } else if (e.e === 'finish') {
        finished.set(e.team, { time: e.time, place: e.place });
        const c = cellOf(e.team);
        if (!c) return;
        api.audio.fanfare();
        c.el.classList.add('done');
        showBanner(
          c,
          cells.length > 1
            ? t('kanu.race.finished', { place: e.place, time: fmtTime(e.time) })
            : t('kanu.race.finishedSolo', { time: fmtTime(e.time) }),
          'fin',
        );
        if (c.world) {
          const b = cur.rows.get(e.team);
          if (b) c.world.splash(b.x, 0.5, -b.y, true);
        }
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearInterval(refresher);
      for (const c of cells) c.stage.destroy();
    },
  };
}

// ------------------------------------------------------------------ result

function Result({ data: d, api }: ScreenProps<V<'result'>, Api>) {
  const { t } = api;
  const solo = d.boats.length === 1;
  useOnce(() => {
    api.audio.playMusic(d.last ? 'victory' : 'sunny');
    if (d.results[0]?.time !== null) api.audio.fanfare();
  });
  const results = useMemo(() => {
    const byTeam = new Map<number, BoatInfo>(d.boats.map((b) => [b.team, b]));
    return h(
      'div.kn-results',
      d.results.map((r, i) => {
        const b = byTeam.get(r.team)!;
        return h(
          `div.kn-res-row.panel.slide-up${r.time === null ? '.dnf' : ''}`,
          { style: { '--team': b.color, animationDelay: `${i * 0.25}s` } },
          h('div.kn-res-place', solo ? (r.time !== null ? '🏁' : '⏱') : `${r.place}.`),
          h('div.kn-res-team', h('div.kn-res-name', b.name), crewFaces(api, b, 30)),
          h(
            'div.kn-res-time',
            r.time !== null ? fmtTime(r.time) : t('kanu.result.short', { n: r.short }),
          ),
          h(
            'div.kn-res-hits.muted',
            r.boomHits ? t('kanu.result.boom', { n: r.boomHits }) : '',
            r.buoyHits ? ` ${t('kanu.result.buoys', { n: r.buoyHits })}` : '',
          ),
          h('div.kn-res-pts', r.pts ? `+${r.pts}` : ''),
        );
      }),
    );
  }, [d.boats, d.results]);
  return (
    <div class="kn-result center-screen">
      <h1>
        {t(d.last ? 'kanu.result.final' : 'kanu.result.title', { n: d.race, total: d.races })}
      </h1>
      <Dom node={results} />
      {!solo && (
        <TeamsBar
          api={api}
          teams={d.teams.map((tm) => ({
            id: tm.team,
            name: tm.name,
            color: tm.color,
            members: tm.members,
            score: tm.score,
          }))}
        />
      )}
      <TimerBar endsAt={d.endsAt} />
    </div>
  );
}
