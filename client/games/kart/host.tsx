import { orbitalAt, STRIKE_MS, type Strike } from '/shared/games/kart/orbital.js';
import { h, clear } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { screen, useMusic, type ScreenProps } from '/js/ui/screen.js';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Face, HostIntro, TeamsBar, TimerBar } from '/js/ui/components.js';
import { ItemLegend } from './items.js';
import { Flight, flyTitle } from './flight.js';
import { driversOf, KartScene } from './scene.js';
import { KartSound } from './sound.js';
import {
  FINISH_EMOJI,
  finishMood,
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
/** so many pictures on the split screen at most … */
const VIEWS_MAX = 8;
/** … and of bots, when nobody else drives */
const BOT_VIEWS = 4;
/** the camera of a picture: a little further back and higher than on the phone (m, degrees) */
const CAMERA = { back: 6, high: 2.2, fov: 64 };
/** the pixels of the flight over the track: about as many as four pictures have */
const FLY_SIZE = { width: 1024, height: 576 };
/** between two pictures (CSS pixels) */
const GAP = 6;
/** the dots on the map move this often (s): they crawl, every frame would be the same picture */
const MAP_STEP_S = 0.05;
/** karts heard at the same time */
const VOICES = 4;
/** the music's intensity (how fast it is): from the start to the leader's final lap */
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
 * TV of Vollgas: the race as a split screen, a picture from behind every player's kart (the bots'
 * only when nobody else drives), the live order and the track map on the right; between the races
 * the results.
 */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, KartEvent>(
    root,
    api,
    { intro: screen(Intro), garage: screen(Garage), race, results },
    { cls: 'kart', keepOut: '.kt-tv, .kt-side, .kt-map' },
  );
}

function Intro({ data: d, api }: ScreenProps<V<'intro'>, Api>) {
  const { t } = api;
  return (
    <HostIntro
      game="kart"
      endsAt={d.endsAt}
      music="kartGarage"
      rules={[
        t('kart.intro.garage'),
        t('kart.intro.rule2'),
        t('kart.intro.rule3'),
        ...(d.teams.length ? [t('kart.intro.teams')] : []),
      ]}
      aside={d.kinds.length ? <ItemLegend api={api} items={d.kinds} /> : undefined}
      info={t('kart.intro.mode', { races: d.races, laps: d.laps })}
    >
      {d.teams.length > 0 && (
        <TeamsBar api={api} teams={d.teams.map((tm) => ({ ...tm, score: 0 }))} />
      )}
    </HostIntro>
  );
}

/** Between the races: the next track, and who is still in the garage. */
function Garage({ data: d, api }: ScreenProps<V<'garage'>, Api>) {
  const { t } = api;
  useMusic('kartGarage');
  const map = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => void drawMap(map.current!, getTrack(d.track)), [d.track]);
  return (
    <div class="kt-hgar">
      <div class="kt-hgar-next">
        <div class="kt-chip">{t('kart.board.race', { n: d.race, total: d.races })}</div>
        <div class="kt-hgar-track">{t(`kart.track.${d.track}`)}</div>
        <canvas class="kt-map" width={520} height={400} ref={map} />
        <TimerBar endsAt={d.endsAt} label />
      </div>
      <div class="kt-hgar-list">
        <div class="kt-hgar-title">{t('kart.garage.title')}</div>
        <div class="kt-hgar-sub">{t('kart.garage.tv')}</div>
        <div class="kt-hgar-grid">
          {d.order.map((pid) => {
            const p = api.player(pid);
            const team = d.teams.find((tm) => tm.members.includes(pid));
            const done = d.ready.includes(pid);
            return (
              <div
                key={pid}
                class={done ? 'kt-hgar-p done' : 'kt-hgar-p'}
                style={{ '--c': team?.color ?? p.color }}
              >
                <Face p={p} size={44} />
                <div class="kt-hgar-who">
                  <div class="kt-name">{p.name}</div>
                  <div class="kt-hgar-cls">
                    {t(`kart.garage.cls.${d.fast.includes(pid) ? 'fast' : 'easy'}`)}
                  </div>
                </div>
                <div class="kt-hgar-mark">{done ? '✔' : '…'}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const fmtTime = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};

/** The pixels of one picture of the split screen: fewer of them for many pictures. */
const viewSize = (n: number) =>
  n <= 2
    ? { width: 640, height: 360 }
    : n <= 4
      ? { width: 512, height: 288 }
      : { width: 400, height: 225 };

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
    // the shortcuts: thinner, with the hole of a jump (nobody tells of the secret ones)
    g.lineWidth = w * 0.65;
    g.strokeStyle = w === 5 ? '#ffd23f' : col;
    for (const c of t.cuts) {
      if (c.secret) continue;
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
  const track = getTrack(d.track);
  audio.playMusic(track.def.music);
  audio.setIntensity(CALM);
  const teamOf = (pid: string) => d.teams.find((tm) => tm.members.includes(pid));
  // a picture for everybody at a phone; the bots drive along in them
  const bots = new Set(
    api
      .players()
      .filter((p) => p.bot)
      .map((p) => p.id),
  );
  const people = d.order.filter((pid) => !bots.has(pid));
  const views = people.length ? people.slice(0, VIEWS_MAX) : d.order.slice(0, BOT_VIEWS);
  const cells = new Map(
    views.map((pid) => {
      const p = api.player(pid);
      const place = h('span.kt-cell-place');
      const lap = h('span.kt-cell-lap');
      const el = h(
        'div.kt-cell',
        { style: { '--c': teamOf(pid)?.color ?? p.color } },
        h('div.kt-cell-tag', faceEl(p, 22), h('span.kt-name', p.name), lap),
        place,
      );
      return [pid, { el, place, lap }];
    }),
  );
  const stageBox = h('div.kt-tv', ...[...cells.values()].map((c) => c.el));
  const skipEl = h('span.kt-fly-skip');
  const flyEl = flyTitle(d, api, skipEl);
  const big = h('div.kt-big');
  const board = h('div.kt-board');
  const teamBar = h('div.kt-teams');
  const feed = h('div.kt-feed');
  const raceChip = h('div.kt-chip', t('kart.board.race', { n: d.race, total: d.races }));
  const trackChip = h('div.kt-chip', t(`kart.track.${d.track}`));
  const mapC = h('canvas.kt-map', { width: 260, height: 200 }) as HTMLCanvasElement;
  const dots = h('canvas.kt-map.kt-dots', { width: 260, height: 200 }) as HTMLCanvasElement;
  const play = root.appendChild(
    h(
      'div.kt-play',
      stageBox,
      flyEl,
      big,
      h(
        'div.kt-side',
        h('div.kt-top', raceChip, trackChip),
        teamBar,
        board,
        feed,
        h('div.kt-mapbox', mapC, dots),
      ),
    ),
  );
  const at = drawMap(mapC, track);
  const dg = dots.getContext('2d')!;

  const drivers = driversOf(d.order, d.teams, (pid) => api.player(pid));
  const scene = new KartScene({
    track,
    drivers,
    items: d.items,
    views,
    viewSize: viewSize(views.length),
  });
  const sound = new KartSound({
    audio,
    hear: (k) => scene.hear(k),
    voices: VOICES,
    silent: () => silent(api),
  });
  const karts = new Map(d.order.map((pid) => [pid, new RemoteKart(track)]));
  for (const pid of d.fast) if (karts.has(pid)) karts.get(pid)!.k.fast = true;
  const boxes: Record<number, number> = { ...d.boxes };
  const hazards = new Map<number, Hazard>(d.hazards.map((x) => [x.id, { ...x }]));
  let strike: Strike | null = d.strike;
  let standings: Standing[] = [];
  /** who has the afterburner on */
  const jets = new Set<string>();
  // (after a pause the clock stands still until the countdown is over)
  let { goAt } = d;
  const now = () => Math.max(api.serverNow() - goAt, d.at);
  // the flight over the track before the countdown: one big picture
  const flight = new Flight();
  let fly: number | null = null;
  const drawSkip = (v: V<'race'>) => {
    skipEl.textContent = v.skips.length
      ? t('kart.fly.skipped', { n: v.skips.length, of: v.skipsNeeded })
      : t('kart.fly.tv');
  };
  drawSkip(d);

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
  const lapText = (st: Standing | undefined) =>
    st?.[2]
      ? '🏁'
      : t('kart.board.lapOf', { n: Math.min(d.laps, (st?.[0] ?? 0) + 1), total: d.laps });
  /** The place and the lap in every picture; who is home shows how it went. */
  const drawCells = () => {
    d.order.forEach((pid, i) => {
      const st = standings[i];
      const mood = st?.[2] ? finishMood(st[1], d.order.length) : null;
      const c = cells.get(pid);
      scene.mood(c?.el ?? stageBox, pid, mood);
      if (!c) return;
      c.place.textContent = st ? `${st[1]}.` : '';
      c.lap.textContent = mood ? `${FINISH_EMOJI[mood]} ${lapText(st)}` : lapText(st);
      c.el.classList.toggle('home', !!mood);
      c.el.classList.toggle('lead', st?.[1] === 1);
    });
  };
  let shownBoard = '';
  /** (called with every row of standings: draws only what is new) */
  const drawBoard = () => {
    const key = JSON.stringify([standings, d.order.map((pid) => api.player(pid))]);
    if (key === shownBoard) return;
    shownBoard = key;
    drawTeams();
    drawCells();
    const rows = d.order
      .map((pid, i) => ({ pid, st: standings[i] }))
      .sort((a, b) => (a.st?.[1] ?? 99) - (b.st?.[1] ?? 99));
    clear(board).append(
      ...rows.map(({ pid, st }, i) => {
        const p = api.player(pid);
        return h(
          `div.kt-row${st?.[2] ? '.home' : ''}`,
          { style: { '--c': teamOf(pid)?.color ?? p.color } },
          h('span.kt-rank', `${i + 1}.`),
          faceEl(p, 24),
          h('span.kt-name', p.name),
          h('span.kt-laps', lapText(st)),
        );
      }),
    );
  };
  drawBoard();

  const addFeed = (text: string) => {
    feed.prepend(h('div.kt-feed-line', ...api.iconText(text)));
    while (feed.children.length > FEED_MAX) feed.lastElementChild?.remove();
  };

  /** the leader's lap: the music gets faster, the final one is announced */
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
      dg.arc(x, y, cells.has(pid) ? 6 : 4.5, 0, Math.PI * 2);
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
  /** Once per frame: the karts, the boxes, rockets and oil, the sound, the countdown, the map. */
  const frame = (dt: number) => {
    const n = now();
    fly = flight.at(n);
    play.classList.toggle('fly', fly !== null);
    mv.solo(fly === null ? null : FLY_SIZE);
    scene.tick(dt);
    for (const [pid, r] of karts) {
      if (n > d.at) r.update(dt);
      const k = r.has ? r.shown : null;
      heard.set(pid, k);
      scene.setKart(pid, k, dt);
      const on = !!k && k.jetT > 0;
      if (on && !jets.has(pid)) {
        jets.add(pid);
        addFeed(`${ITEM_ICON.jet} ${t('kart.board.jet', { name: api.player(pid).name })}`);
      } else if (!on) jets.delete(pid);
    }
    scene.setBoxes(boxes, n, dt);
    for (const x of hazards.values()) {
      if (n - x.t0 > x.life) hazards.delete(x.id);
      const to = x.to ? karts.get(x.to) : null;
      if (n > d.at) steerRocket(track, x, n, dt, to?.has ? to.shown : null);
    }
    scene.setHazards(hazards.values(), n);
    const age = strike ? (n - strike.t0) / 1000 : 0;
    const at = scene.strike((strike && heard.get(strike.to)) || null, age);
    if (strike && at) sound.orbital(strike.t0, orbitalAt(age)!, at, dt);
    if (strike && age * 1000 > STRIKE_MS) strike = null;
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
  };

  // the grid: as big as the pictures fit (16:9 each), the cells exactly over their parts of the canvas
  const mv = scene.multi!;
  mv.mount(stageBox);
  mv.onGrid = (g) => {
    const px = {
      cw: g.w,
      ch: g.h,
      gx: g.gapX,
      gy: g.gapY,
      left: Math.max(0, Math.floor((stageBox.clientWidth - g.width) / 2)),
      top: Math.max(0, Math.floor((stageBox.clientHeight - g.height) / 2)),
    };
    stageBox.style.setProperty('--cols', String(g.cols));
    for (const [k, v] of Object.entries(px)) stageBox.style.setProperty(`--${k}`, `${v}px`);
    scene.headZoom = g.h / Math.max(1, window.innerHeight);
  };
  const fit = () => mv.fit(stageBox.clientWidth, stageBox.clientHeight, GAP);
  fit();
  const sized = new ResizeObserver(fit);
  // (the grid changes the padding: only the size outside counts, or it would call itself)
  sized.observe(stageBox, { box: 'border-box' });
  let alive = true;
  scene.ready.then(() => {
    if (!alive) return;
    mv.start({
      frame,
      // from behind the kart (before the first news of it: the grid from behind)
      view(i, dt) {
        if (fly !== null) {
          scene.look(0, null, dt, CAMERA);
          return scene.flyover(fly);
        }
        const r = karts.get(views[i]);
        scene.look(i, r?.has ? r.shown : null, dt, CAMERA);
      },
    });
  });

  return {
    update(x: V<'race'>) {
      goAt = x.goAt;
      drawSkip(x);
    },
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
      } else if (e.e === 'wave') {
        const at = scene.wave(e.pid);
        if (at) sound.shock(at);
      } else if (e.e === 'shoved') {
        if (e.ok)
          addFeed(
            `${ITEM_ICON.shock} ${t('kart.board.shock', {
              by: api.player(e.by).name,
              name: api.player(e.victim).name,
            })}`,
          );
      } else if (e.e === 'strike') {
        strike = { ...e.strike };
        addFeed(
          `${ITEM_ICON.orbital} ${t('kart.board.strike', {
            by: api.player(strike.by).name,
            name: api.player(strike.to).name,
          })}`,
        );
      } else if (e.e === 'zapped') {
        if (e.ok) addFeed(`💀 ${t('kart.board.zapped', { name: api.player(e.victim).name })}`);
      } else if (e.e === 'lap')
        addFeed(t('kart.board.lapDone', { name: api.player(e.pid).name, n: e.lap + 1 }));
      else if (e.e === 'fin') {
        addFeed(`🏁 ${e.place}. ${api.player(e.pid).name} · ${fmtTime(e.time)}`);
        if (e.place === 1) audio.win();
      }
    },
    // over the driver, in their own picture
    onEmote: (pid: string, emote: Emote) => {
      const c = cells.get(pid);
      return !!c && scene.emote(c.el, pid, emote);
    },
    destroy() {
      alive = false;
      sized.disconnect();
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
