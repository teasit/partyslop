import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, type ScreenProps } from '/js/ui/screen.js';
import { HostIntro, TeamsBar } from '/js/ui/components.js';
import { ItemLegend } from './items.js';
import { driversOf, KartScene } from './scene.js';
import { KartSound } from './sound.js';
import {
  ITEM_ICON,
  steerRocket,
  type Hazard,
  type KartEvent,
  type KartHostView,
  type KartTypes,
  type Standing,
} from '/shared/games/kart.js';
import { getTrack } from '/shared/games/kart/tracks.js';
import { teamRace, type TeamResult } from '/shared/games/kart/teams.js';
import { F_GAP, newFrame, type Track } from '/shared/games/kart/track.js';
import { RemoteKart } from '/shared/games/kart/remote.js';
import type { Kart } from '/shared/games/kart/physics.js';
import type { HostApi } from '/js/common/api.js';
import type { Emote } from '/shared/protocol.js';

type Api = HostApi<KartTypes>;
type View = KartHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

useCss('/games/kart/kart.css');

const FEED_MAX = 4;
/**
 * the TV camera stays on a kart at least this long – unless somebody fires the afterburner: then
 * straight to them, for as long as it lasts
 */
const FOCUS_MIN_MS = 4000;
/** the dots on the map move this often (s): they crawl, every frame would be the same picture */
const MAP_STEP_S = 0.05;
/** karts heard at the same time */
const VOICES = 4;
/** how tense the music is: from the start to the leader's final lap */
const CALM = 0.45;
const TENSE = 0.95;

/**
 * Only the screen that makes the lobby's sound plays the race. When that is a view inside a
 * player's page (a lobby without a TV) it stays quiet while this player is on the road: the pad has
 * the kart sounds from the driver's seat.
 */
function silent(api: Api): boolean {
  if (!api.speaker) return true;
  return window.parent !== window && !!window.parent.document.querySelector('.kt-pad');
}

/**
 * TV of Vollgas: the race seen from behind the leading kart (the players look at their phones –
 * the TV is for everybody else and for a glance), the live order on the right, the track map
 * bottom left; between the races the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KartEvent>(
    root,
    api,
    { intro: screen(Intro), race, results },
    { cls: 'kart', keepOut: '.kt-tv, .kt-side, .kt-map' },
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  return (
    <HostIntro
      game="kart"
      endsAt={d.endsAt}
      music="tension"
      rules={[
        t(`kart.intro.${d.steer}`),
        t('kart.intro.rule2'),
        t('kart.intro.rule3'),
        ...(d.teams.length ? [t('kart.intro.teams')] : []),
      ]}
      aside={d.items ? <ItemLegend api={api} /> : undefined}
      info={t('kart.intro.mode', { races: d.races, laps: d.laps })}
    >
      {d.teams.length > 0 && (
        <TeamsBar api={api} teams={d.teams.map((tm) => ({ ...tm, score: 0 }))} />
      )}
    </HostIntro>
  );
}

const fmtTime = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};

/** The track from above, scaled into a canvas. */
function drawMap(c: HTMLCanvasElement, t: Track) {
  const g = c.getContext('2d')!;
  const b = t.box;
  const pad = 10;
  const k = Math.min((c.width - 2 * pad) / (b.x1 - b.x0), (c.height - 2 * pad) / (b.z1 - b.z0));
  const ox = pad + (c.width - 2 * pad - (b.x1 - b.x0) * k) / 2,
    oz = pad + (c.height - 2 * pad - (b.z1 - b.z0) * k) / 2;
  const at = (x: number, z: number): [number, number] => [ox + (x - b.x0) * k, oz + (z - b.z0) * k];
  g.clearRect(0, 0, c.width, c.height);
  g.lineCap = g.lineJoin = 'round';
  for (const [w, col] of [
    [9, 'rgba(20,12,28,.75)'],
    [5, '#c9bfe8'],
  ] as const) {
    // the shortcuts: thinner, with the hole of a jump
    g.lineWidth = w * 0.65;
    g.strokeStyle = w === 5 ? '#ffd23f' : col;
    for (const c of t.cuts) {
      g.beginPath();
      let pen = false;
      for (let i = c.base; i < c.base + c.n; i += 4) {
        const [x, y] = at(t.px[i], t.pz[i]);
        const gap = (t.flags[i] & F_GAP) !== 0;
        if (pen && !gap) g.lineTo(x, y);
        else g.moveTo(x, y);
        pen = !gap;
      }
      g.stroke();
    }
    g.beginPath();
    for (let i = 0; i <= t.n; i += 4) {
      const j = i % t.n;
      const [x, y] = at(t.px[j], t.pz[j]);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.lineWidth = w;
    g.strokeStyle = col;
    g.stroke();
  }
  // start line
  const [sx, sy] = at(t.px[0], t.pz[0]);
  g.fillStyle = '#f4f0ff';
  g.fillRect(sx - 3, sy - 3, 6, 6);
  return at;
}

function race(root: HTMLElement, d: V<'race'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('tension');
  audio.setIntensity(CALM);
  const track = getTrack(d.track);
  const stageBox = h('div.kt-tv');
  const big = h('div.kt-big');
  const board = h('div.kt-board');
  const teamBar = h('div.kt-teams');
  const feed = h('div.kt-feed');
  const raceChip = h('div.kt-chip', t('kart.board.race', { n: d.race, total: d.races }));
  const trackChip = h('div.kt-chip', t(`kart.track.${d.track}`));
  const mapC = h('canvas.kt-map', { width: 260, height: 200 }) as HTMLCanvasElement;
  const dots = h('canvas.kt-map.kt-dots', { width: 260, height: 200 }) as HTMLCanvasElement;
  root.append(
    h(
      'div.kt-play',
      stageBox,
      big,
      h('div.kt-mapbox', mapC, dots),
      h('div.kt-side', h('div.kt-top', raceChip, trackChip), teamBar, board, feed),
    ),
  );
  const at = drawMap(mapC, track);
  const dg = dots.getContext('2d')!;

  const drivers = driversOf(d.order, d.teams, (pid) => api.player(pid));
  const scene = new KartScene({ parent: stageBox, track, drivers, items: d.items, scale: 'auto' });
  const sound = new KartSound({
    audio,
    hear: (k) => scene.hear(k),
    voices: VOICES,
    silent: () => silent(api),
  });
  const karts = new Map(d.order.map((pid) => [pid, new RemoteKart(track)]));
  const boxes: Record<number, number> = { ...d.boxes };
  const hazards = new Map<number, Hazard>(d.hazards.map((x) => [x.id, { ...x }]));
  let standings: Standing[] = [];
  let focus = d.order[0];
  let focusAt = 0;
  /** who has the afterburner on */
  const jets = new Set<string>();
  // (after a pause the clock stands still until the countdown is over)
  const now = () => Math.max(api.serverNow() - d.goAt, d.at);

  const teamOf = (pid: string) => d.teams.find((tm) => tm.members.includes(pid));
  /** The teams: the points so far and what the places right now would add. */
  const drawTeams = () => {
    if (!d.teams.length) return;
    const now = teamRace(
      d.order.map((pid, i) => ({ pid, place: standings[i]?.[1] ?? i + 1, time: null })),
      d.teams,
    );
    clear(teamBar).append(
      ...d.teams.map((tm) =>
        h(
          'div.kt-team',
          { style: { '--c': tm.color } },
          h('span.kt-name', tm.name),
          h('span.kt-team-sum', String(d.teamScores[tm.id] ?? 0)),
          h('span.kt-team-now', `+${now.find((x) => x.id === tm.id)?.places ?? 0}`),
        ),
      ),
    );
  };
  let shownBoard = '';
  /** (called with every row of standings: draws only what is new) */
  const drawBoard = () => {
    const key = JSON.stringify([standings, focus, d.order.map((pid) => api.player(pid))]);
    if (key === shownBoard) return;
    shownBoard = key;
    drawTeams();
    const rows = d.order
      .map((pid, i) => ({ pid, st: standings[i] }))
      .sort((a, b) => (a.st?.[1] ?? 99) - (b.st?.[1] ?? 99));
    clear(board).append(
      ...rows.map(({ pid, st }, i) => {
        const p = api.player(pid);
        return h(
          `div.kt-row${st?.[2] ? '.home' : ''}${pid === focus ? '.focus' : ''}`,
          { style: { '--c': teamOf(pid)?.color ?? p.color } },
          h('span.kt-rank', `${i + 1}.`),
          faceEl(p, 24),
          h('span.kt-name', p.name),
          h(
            'span.kt-laps',
            st?.[2]
              ? '🏁'
              : t('kart.board.lapOf', { n: Math.min(d.laps, (st?.[0] ?? 0) + 1), total: d.laps }),
          ),
        );
      }),
    );
  };
  drawBoard();

  const addFeed = (text: string) => {
    feed.prepend(h('div.kt-feed-line', ...api.iconText(text)));
    while (feed.children.length > FEED_MAX) feed.lastElementChild?.remove();
  };

  /** the leader's lap: the music gets more tense, the final one is announced */
  let leadLap = d.at > 0 ? -1 : 0;
  const onLead = (lap: number) => {
    if (lap <= leadLap || lap >= d.laps) return;
    // (the first news of a race that is already running)
    const known = leadLap < 0;
    leadLap = lap;
    audio.setIntensity(CALM + ((TENSE - CALM) * lap) / Math.max(1, d.laps - 1));
    if (known || lap < d.laps - 1) return;
    sound.lap(true);
    big.textContent = t('kart.hud.final');
    big.className = 'kt-big final';
    setTimeout(() => (big.textContent = ''), 1800);
  };

  const f = newFrame();
  let mapWait = 0;
  const drawDots = () => {
    dg.clearRect(0, 0, dots.width, dots.height);
    dg.lineWidth = 2;
    dg.strokeStyle = '#140c1c';
    for (const [pid, r] of karts) {
      if (!r.has) continue;
      const k = r.shown;
      const p = k.air ? { x: k.p[0], z: k.p[2] } : track.toWorld(k.s, k.d, 0, f);
      const [x, y] = at(p.x, p.z);
      dg.beginPath();
      dg.arc(x, y, pid === focus ? 7 : 5, 0, Math.PI * 2);
      dg.fillStyle = api.player(pid).color || '#fff';
      dg.fill();
      dg.stroke();
    }
  };

  /** the karts for the sound (null: not on the road) */
  const heard = new Map<string, Kart | null>();
  let goShown = d.at > 0;
  let counted = 4;
  let shownSec = '';
  let alive = true;
  scene.ready.then(() => {
    if (!alive) return;
    scene.stage.onFrame((dt) => {
      const n = now();
      scene.tick(dt);
      for (const [pid, r] of karts) {
        if (n > d.at) r.update(dt);
        const k = r.has ? r.shown : null;
        heard.set(pid, k);
        scene.setKart(pid, k, dt);
      }
      scene.setBoxes(boxes, n, dt);
      for (const x of hazards.values()) {
        if (n - x.t0 > x.life) hazards.delete(x.id);
        const to = x.to ? karts.get(x.to) : null;
        if (n > d.at) steerRocket(track, x, n, dt, to?.has ? to.shown : null);
      }
      scene.setHazards(hazards.values(), n);
      // follow the leader (not too nervously)
      const lead = d.order[standings.findIndex((s) => s[1] === 1)] ?? focus;
      const look = (pid: string) => {
        focus = pid;
        focusAt = performance.now();
        drawBoard();
      };
      for (const [pid, r] of karts) {
        const on = r.has && r.shown.jetT > 0;
        if (on && !jets.has(pid)) {
          jets.add(pid);
          addFeed(`${ITEM_ICON.jet} ${t('kart.board.jet', { name: api.player(pid).name })}`);
          if (!jets.has(focus)) look(pid);
        } else if (!on) jets.delete(pid);
      }
      if (lead !== focus && !jets.has(focus) && performance.now() - focusAt > FOCUS_MIN_MS)
        look(lead);
      const fk = karts.get(focus);
      if (fk?.has) scene.chase(fk.shown, dt, { back: 7, high: 2.6, fov: 64 });
      else {
        // before the first rows: the grid from behind
        const g = track.grid(0);
        const p = track.toWorld(g.s - 14, 0, 6, f);
        const cam = scene.stage.view.camera;
        cam.position.set(p.x, p.y, p.z);
        const q = track.toWorld(g.s + 6, 0, 0, f);
        cam.lookAt(q);
      }
      sound.frame(dt, heard);
      // countdown
      if (n < 0) {
        const sec = Math.ceil(-n / 1000);
        if (sec < counted) sound.count((counted = sec));
        const text = n > -3000 ? String(sec) : '';
        if (text !== shownSec) {
          big.textContent = shownSec = text;
          big.className = 'kt-big count';
        }
      } else if (!goShown) {
        goShown = true;
        big.textContent = t('kart.hud.go');
        big.className = 'kt-big go';
        setTimeout(() => (big.textContent = ''), 1000);
        if (n < 500) sound.count(0);
      }
      if ((mapWait -= dt) <= 0) {
        mapWait = MAP_STEP_S;
        drawDots();
      }
    });
  });

  return {
    onEvent(e: KartEvent) {
      const n = now();
      if (e.e === 'tick') {
        e.k.forEach((row, i) => {
          if (row) karts.get(d.order[i])?.push(row, n);
        });
        if (e.st) {
          standings = e.st;
          drawBoard();
          onLead(Math.max(...e.st.map((s) => s[0])));
        }
      } else if (e.e === 'box') boxes[e.id] = e.at;
      else if (e.e === 'shot') {
        hazards.set(e.h.id, { ...e.h });
        sound.launch(e.h, n, () => scene.hearAt(track.toWorld(e.h.s, e.h.d, 0.5, newFrame())));
      } else if (e.e === 'gone') {
        hazards.delete(e.id);
        const k = karts.get(e.victim)?.shown;
        if (k && e.kind === 'rocket') sound.boom(scene.boom(k, 1));
        if (e.ok && e.by !== e.victim)
          addFeed(
            `${ITEM_ICON[e.kind]} ${t(`kart.board.${e.kind}`, {
              by: api.player(e.by).name,
              name: api.player(e.victim).name,
            })}`,
          );
      } else if (e.e === 'lap')
        addFeed(t('kart.board.lapDone', { name: api.player(e.pid).name, n: e.lap + 1 }));
      else if (e.e === 'fin') {
        addFeed(`🏁 ${e.place}. ${api.player(e.pid).name} · ${fmtTime(e.time)}`);
        if (e.place === 1) audio.win();
      }
    },
    // over the driver, when the kart is in the picture
    onEmote: (pid: string, emote: Emote) => scene.emote(stageBox, pid, emote),
    destroy() {
      alive = false;
      sound.destroy();
      scene.destroy();
    },
  };
}

/** The teams after a race: places + the point for the fastest team, and the points so far. */
function teamRows(teams: TeamResult[], api: Api) {
  const { t, faceEl } = api;
  return h(
    'div.kt-res-list',
    ...teams.map((tm, i) =>
      h(
        `div.kt-tres${i === 0 ? '.first' : ''}`,
        { style: { '--c': tm.color } },
        h('span.kt-name', tm.name),
        h('span.kt-faces', ...tm.members.map((pid) => faceEl(api.player(pid), 28))),
        h('span.kt-how', t('kart.results.places', { n: tm.places })),
        h('span.kt-how', ...(tm.bonus ? api.iconText(`⏱️ ${t('kart.results.fastest')}`) : [])),
        h('span.kt-pts', `+${tm.pts}`),
        h('span.kt-total', String(tm.total)),
      ),
    ),
  );
}

function results(root: HTMLElement, d: V<'results'>, api: Api) {
  const { t, faceEl } = api;
  root.append(
    h(
      'div.kt-results.panel',
      h('h2', t('kart.results.title', { n: d.race })),
      d.teams.length ? teamRows(d.teams, api) : null,
      h(
        'div.kt-res-list',
        ...d.results.map((r) => {
          const p = api.player(r.pid);
          return h(
            `div.kt-res${r.place === 1 ? '.first' : ''}`,
            {
              style: { '--c': d.teams.find((tm) => tm.members.includes(r.pid))?.color ?? p.color },
            },
            h('span.kt-rank', `${r.place}.`),
            faceEl(p, 32),
            h('span.kt-name', p.name),
            h('span.kt-time', r.time != null ? fmtTime(r.time) : t('kart.results.dnf')),
            h(
              'span.kt-best.muted',
              r.best != null ? t('kart.results.best', { t: fmtTime(r.best) }) : '',
            ),
            h('span.kt-pts', `+${r.pts}`),
            // (in a team race only the team's sum counts)
            h('span.kt-total', d.teams.length ? '' : String(d.totals[r.pid] ?? 0)),
          );
        }),
      ),
      h('div.muted', t(d.next === 'end' ? 'kart.results.end' : 'kart.results.next')),
    ),
  );
  return {};
}
