import { h } from '/js/common/dom.js';
import { useMemo } from 'preact/hooks';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useOnce, type ScreenProps } from '/js/ui/screen.js';
import { Dom, HostIntro, TeamsBar, TimerBar } from '/js/ui/components.js';
import {
  buildCourse,
  toGo,
  type BoatInfo,
  type Course,
  type KanuHostEvent,
  type KanuHostView,
  type KanuTypes,
} from '/shared/games/kanu.js';
import type { HostApi } from '/js/common/api.js';
import type { View3D } from '/js/common/3d/index.js';
import type { Look } from '/js/common/pixel.js';
import { BoatPoses } from './poses.js';
import { training } from './practice-tv.js';
import { BoatCam, RiverWorld } from './scene.js';
import { SplitStage } from './split.js';
import { paddleHowto } from './howto.js';

type Api = HostApi<KanuTypes>;
type View = KanuHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kanu/kanu.css');

/** TV of Kanu-Cup: the boats on the river in split screen (one view per team, up to four). */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KanuHostEvent>(
    root,
    api,
    { intro: screen(Intro), calib: screen(Calib), race, result: screen(Result), training },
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

const HOWTO = paddleHowto();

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
      howto={HOWTO}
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
      {v.endsAt !== null && <TimerBar endsAt={v.endsAt} />}
    </div>
  );
}

// ------------------------------------------------------------------ the race

interface Cell {
  team: number;
  info: BoatInfo;
  el: HTMLElement;
  cam: BoatCam;
  /** when the boat bumped into the buoys the last time (performance.now) */
  bumpAt: number;
  hud: {
    place: HTMLElement;
    togo: HTMLElement;
    speed: HTMLElement;
    bar: HTMLElement;
    banner: HTMLElement;
    faces: HTMLElement;
  };
}

/** ms the picture of a cell shakes after a bump */
const BUMP_MS = 250;
/** … by so much, where the camera looks (m; twice that in cells of half the height) */
const SHAKE_M = 0.14;

/** The shake after a bump: −1 … 1, in steps. */
function shakeAt(ms: number): number {
  const k = Math.floor((ms / BUMP_MS) * 16) / 16;
  if (k >= 1) return 0;
  return k < 0.25 ? -k * 4 : k < 0.75 ? k * 4 - 2 : (1 - k) * 4;
}

/** Writes a text only when it changed: the same text again would lay out the page again. */
function put(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

/** The view(s) of the split screen: 1 → full, 2 → side by side, 3–4 → 2×2. */
function layoutOf(n: number) {
  return n <= 1 ? 'one' : n === 2 ? 'two' : 'four';
}

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t } = api;
  let view = d;
  const course: Course = buildCourse(d.seed, d.length, d.boats.length);
  const stageEl = h('div.kn-stage');
  const split = h(`div.kn-split.${layoutOf(d.boats.length)}`, stageEl);
  const countdown = h('div.kn-countdown');
  const clock = h('div.kn-clock.chip');
  const raceChip = h('div.kn-racechip.chip', t('kanu.race.n', { n: d.race, total: d.races }));
  root.append(h('div.kn-race-tv', split, h('div.kn-top', raceChip, clock), countdown));

  // the crews' looks
  const avatars = new Map<string, Look>();
  for (const b of d.boats) for (const pid of b.crew) avatars.set(pid, api.player(pid));

  const poses = new BoatPoses(d.rows);

  const cells: Cell[] = d.boats.map((info) => {
    const place = h('span.kn-hud-place');
    const togo = h('span.kn-hud-togo');
    const speed = h('span.kn-hud-speed');
    const barFill = h('div.kn-hud-fill');
    const banner = h('div.kn-banner.hidden');
    const faces = crewFaces(api, info, 30);
    const el = h(
      'div.kn-cell',
      { style: { '--team': info.color } },
      h(
        'div.kn-hud',
        h('div.kn-hud-team', h('span.kn-hud-name', info.name), faces),
        h('div.kn-hud-stats', place, togo, speed),
        h('div.kn-hud-bar', barFill),
      ),
      banner,
    );
    split.append(el);
    return {
      team: info.team,
      info,
      el,
      cam: new BoatCam(),
      bumpAt: -Infinity,
      hud: { place, togo, speed, bar: barFill, banner, faces },
    };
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

  const stage = new SplitStage(
    stageEl,
    cells.map((c) => c.el),
  );
  let world: RiverWorld | null = null;
  stage.ready.then((views) => {
    if (stage.destroyed) return;
    const w = (world = new RiverWorld(course, views));
    for (const b of d.boats) w.addBoat(b, avatars);
    cells.forEach((c, i) => {
      for (const b of d.boats)
        if (b.team !== c.team)
          stage.addTag(i, `b${b.team}`, b.name, parseInt(b.color.slice(1), 16));
    });
    let first = true;
    stage.stage.onFrame((dt) => {
      stage.layout();
      frame(w, views, dt);
      if (first) for (const c of cells) w.warm(c.team);
      first = false;
    });
  });

  function frame(w: RiverWorld, views: View3D[], dt: number) {
    const now = performance.now();
    const eyes = cells.map((c, i) => {
      const own = poses.at(c.team, now) ?? w.boats.get(c.team)!.pose;
      const aside = shakeAt(now - c.bumpAt) * SHAKE_M * (cells.length > 2 ? 2 : 1);
      return c.cam.update(views[i], own, c.info.crew.length, dt, aside);
    });
    for (const [team, viz] of w.boats) {
      const p = poses.at(team, now);
      if (!p) continue;
      viz.set(p, eyes, dt, w.clock);
      const at = viz.tagPoint();
      cells.forEach((c, i) => {
        if (c.team !== team)
          stage.placeTag(i, `b${team}`, at, Math.hypot(at.x - eyes[i].x, at.z - eyes[i].z) / 2);
      });
    }
    w.update(dt, eyes);
  }

  // the HUD (a few times a second) and the countdown / clock
  let lastCount = -1;
  let raf = 0;
  let hudAt = 0;
  const loop = () => {
    const now = api.serverNow();
    const left = view.goAt - now;
    if (left > 0) {
      const n = Math.ceil(left / 1000);
      put(countdown, String(n));
      countdown.className = 'kn-countdown on';
      if (n !== lastCount && n <= 3) api.audio.tick(n === 1);
      lastCount = n;
    } else if (left > -1200) {
      if (lastCount !== 0) {
        api.audio.ding();
        api.audio.playMusic('chase');
      }
      lastCount = 0;
      put(countdown, t('kanu.race.go'));
      countdown.className = 'kn-countdown on go';
    } else countdown.className = 'kn-countdown';
    const run = Math.max(0, Math.min(now, view.endsAt) - view.goAt);
    const rest = view.endsAt - now;
    put(clock, fmtTime(run));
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
    const order = [...poses.rows.entries()].sort(([ta, a], [tb, b]) => {
      const fa = finished.get(ta),
        fb = finished.get(tb);
      if (fa && fb) return fa.time - fb.time;
      if (fa) return -1;
      if (fb) return 1;
      return b.y - a.y;
    });
    for (const c of cells) {
      const b = poses.rows.get(c.team);
      if (!b) continue;
      const crew = c.info.crew.length;
      const fin = finished.get(c.team);
      const go = toGo(course, { y: b.y, crew, h: b.h, finished: fin ? fin.time : null });
      const place = order.findIndex(([team]) => team === c.team) + 1;
      put(c.hud.place, cells.length > 1 ? `${place}.` : '');
      put(c.hud.togo, fin ? '🏁' : t('kanu.race.togo', { n: Math.round(go) }));
      put(c.hud.speed, t('kanu.race.speed', { n: Math.round(Math.abs(b.v) * 3.6) }));
      const done = Math.max(0, Math.min(1, 1 - go / course.length));
      c.hud.bar.style.transform = `scaleX(${done.toFixed(3)})`;
      const dot = miniDots.get(c.team);
      if (dot) dot.style.left = `${done * 100}%`;
    }
  }

  const flashFace = (pid: string, side: number) => {
    for (const c of cells) {
      const f = c.hud.faces.querySelector<HTMLElement>(`[data-pid="${pid}"]`);
      if (!f) continue;
      // two names for the same hop: it starts again without laying out the page in between
      const cls = side < 0 ? 'l' : 'r';
      const again = f.classList.contains(cls) && !f.classList.contains('again');
      f.className = `kn-face ${cls}${again ? ' again' : ''}`;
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
        poses.push(e.b);
        for (const [pid, v] of e.l)
          for (const b of world?.boats.values() ?? []) b.setLean(pid, v / 100);
        for (const [pid, side] of e.s) {
          flashFace(pid, side);
          for (const b of world?.boats.values() ?? []) {
            const at = b.stroke(pid, side);
            if (at) world!.splash(at.x, at.y, at.z);
          }
        }
      } else if (e.e === 'bump') {
        const c = cellOf(e.team);
        if (!c) return;
        if (e.kind === 'boom') {
          api.audio.knock();
          showBanner(c, t('kanu.race.boom'), 'boom', 1300);
          const b = poses.rows.get(e.team);
          if (b) world?.splash(b.x, 0.1, -b.y - 1, true);
        } else c.bumpAt = performance.now();
      } else if (e.e === 'finish') {
        finished.set(e.team, { time: e.time, place: e.place });
        const c = cellOf(e.team);
        if (!c) return;
        // the first boat home wins, the others just arrive
        if (e.place === 1) api.audio.win();
        else api.audio.ding();
        showBanner(
          c,
          cells.length > 1
            ? t('kanu.race.finished', { place: e.place, time: fmtTime(e.time) })
            : t('kanu.race.finishedSolo', { time: fmtTime(e.time) }),
          'fin',
        );
        const b = poses.rows.get(e.team);
        if (b) world?.splash(b.x, 0.5, -b.y, true);
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      stage.destroy();
      stage.ready.then(() => world?.destroy());
    },
  };
}

// ------------------------------------------------------------------ result

function Result({ data: d, api }: ScreenProps<V<'result'>, Api>) {
  const { t } = api;
  const solo = d.boats.length === 1;
  useOnce(() => {
    api.audio.playMusic(d.last ? 'victory' : 'sunny');
    if (d.results[0]?.time !== null) api.audio.ding();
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
