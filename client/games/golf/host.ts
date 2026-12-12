import { h, clear, append } from '/js/common/dom.js';
import { useCss, screenRouter } from '/js/common/ui.js';
import { timerBar } from './timer.js';
import { emoteImg } from '/js/common/pixel.js';
import { GolfStage, paintGround } from './scene.js';
import { missText, rangeScreen } from './range.js';
import {
  CLUBS,
  makeHole,
  toParText,
  type GolfCard,
  type GolfHostEvent,
  type GolfHostView,
  type GolfTypes,
  type Hole,
  type PoseState,
  type ShotEvent,
  type ShotResult,
} from '/shared/games/golf.js';
import type { HostApi } from '/js/common/api.js';
import type { Emote, PublicProfile } from '/shared/protocol.js';
import type { Pose } from '/shared/items.js';

type Api = HostApi<GolfTypes>;
type View = GolfHostView;
type V<S extends View['screen']> = Extract<View, { screen: S }>;

const EMOTE_MS = 2600;
const FLYOVER_MS = 6000;

useCss('/games/golf/golf.css');

/** TV of Golf: a 3D pixel golf course, the avatar swings the club the phone swings. */
export function mount(root: HTMLElement, api: Api) {
  return screenRouter<View, Api, GolfHostEvent>(
    root,
    api,
    { calib: rangeScreen, course },
    { cls: 'gf', reactions: false },
  );
}

// ------------------------------------------------------------------ the course

/** The minimap: the hole from above, the balls and the aim on it. */
class Minimap {
  el = h('div.gf-map');
  canvas = document.createElement('canvas');
  ground: HTMLCanvasElement | null = null;
  hole: Hole | null = null;
  k = 1;
  constructor() {
    this.el.append(this.canvas);
  }
  load(h: Hole) {
    this.hole = h;
    this.ground = paintGround(h, 0.8);
    const { x0, x1, y0, y1 } = h.bounds;
    this.k = 0.8;
    this.canvas.width = Math.ceil((x1 - x0) * this.k);
    this.canvas.height = Math.ceil((y1 - y0) * this.k);
  }
  draw(
    balls: { x: number; y: number; color: string; active: boolean }[],
    aim: { x: number; y: number; deg: number; reach: number } | null,
  ) {
    const hl = this.hole;
    if (!hl || !this.ground) return;
    const c = this.canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.drawImage(this.ground, 0, 0, this.canvas.width, this.canvas.height);
    const { x0, y1 } = hl.bounds;
    const px = (x: number) => Math.round((x - x0) * this.k);
    const py = (y: number) => Math.round((y1 - y) * this.k);
    // the trees as dark dots
    c.fillStyle = '#1d5a26';
    for (const tr of hl.trees) c.fillRect(px(tr.x) - 1, py(tr.y) - 1, 3, 3);
    // the aim: a bright line from the ball to the landing zone, with a ring there
    if (aim) {
      const a = (aim.deg * Math.PI) / 180;
      const sx = Math.sin(a),
        sy = Math.cos(a);
      for (let d = 3; d < aim.reach; d += 1.2) {
        const x = px(aim.x + sx * d),
          y = py(aim.y + sy * d);
        c.fillStyle = '#140c1c';
        c.fillRect(x - 1, y - 1, 3, 3);
        c.fillStyle = '#ffe14d';
        c.fillRect(x, y, 1, 1);
      }
      const ex = px(aim.x + sx * aim.reach),
        ey = py(aim.y + sy * aim.reach);
      const r = Math.max(3, Math.round(6 * this.k));
      c.fillStyle = '#ffe14d';
      for (let k = 0; k < 24; k++) {
        const t = (k / 24) * Math.PI * 2;
        c.fillRect(Math.round(ex + Math.cos(t) * r), Math.round(ey + Math.sin(t) * r), 2, 2);
      }
    }
    // the flag
    const fx = px(hl.pin[0]),
      fy = py(hl.pin[1]);
    c.fillStyle = '#f4f4f4';
    c.fillRect(fx, fy - 6, 1, 7);
    c.fillStyle = '#ff4057';
    c.fillRect(fx + 1, fy - 6, 3, 3);
    // the balls (the active one last, with a ring)
    for (const b of [...balls].sort((a, z) => Number(a.active) - Number(z.active))) {
      const x = px(b.x),
        y = py(b.y);
      c.fillStyle = '#140c1c';
      c.fillRect(x - 2, y - 2, 5, 5);
      c.fillStyle = b.color;
      c.fillRect(x - 1, y - 1, 3, 3);
      if (b.active) {
        c.fillStyle = '#ffffff';
        c.fillRect(x - 3, y - 4, 7, 1);
        c.fillRect(x - 3, y + 4, 7, 1);
        c.fillRect(x - 4, y - 3, 1, 7);
        c.fillRect(x + 4, y - 3, 1, 7);
      }
    }
  }
}

function scorecard(
  api: Api,
  cards: GolfCard[],
  pars: number[],
  holes: number,
  current: number,
  done: boolean,
) {
  const { t, faceEl } = api;
  const sorted = done ? [...cards].sort((a, b) => a.total - b.total) : cards;
  const cell = (s: number | null, par: number) =>
    h(
      `td.gf-sc${s === null ? '' : s <= par - 2 ? '.eagle' : s === par - 1 ? '.birdie' : s === par ? '' : s === par + 1 ? '.bogey' : '.dbl'}`,
      s === null ? '' : String(s),
    );
  return h(
    'div.gf-scorecard.panel.pop-in',
    h('div.gf-sc-title', t('golf.board.card')),
    h(
      'table',
      h(
        'tr.gf-sc-head',
        h('th', ''),
        Array.from({ length: holes }, (_, i) =>
          h(`th${i === current ? '.cur' : ''}`, String(i + 1)),
        ),
        h('th', t('golf.board.total')),
        h('th', '±'),
      ),
      h(
        'tr.gf-sc-par',
        h('td', 'Par'),
        pars.slice(0, holes).map((p) => h('td', String(p))),
        h('td', String(pars.slice(0, holes).reduce((a, b) => a + b, 0))),
        h('td', ''),
      ),
      sorted.map((c, rank) => {
        const p = api.player(c.pid);
        return h(
          `tr.gf-sc-row.slide-up`,
          { style: { animationDelay: `${0.1 + rank * 0.08}s` } },
          h('td.gf-sc-name', faceEl(p, 24), h('span', p.name)),
          c.holes.slice(0, holes).map((s, i) => cell(s, pars[i])),
          h('td.gf-sc-tot', String(c.total)),
          h(
            `td.gf-sc-topar${c.toPar < 0 ? '.under' : c.toPar > 0 ? '.over' : ''}`,
            toParText(c.toPar),
          ),
        );
      }),
    ),
  );
}

function poseCanvas(api: Api, p: PublicProfile, pose: Pose): HTMLCanvasElement {
  return api.avatarEl(p, { pose, scale: 1, react: false }).querySelector('canvas')!;
}

function course(root: HTMLElement, d: V<'course'>, api: Api) {
  const { t, audio, faceEl } = api;
  audio.playMusic('thinking');
  const stageBox = h('div.gf-stage');
  const holeInfo = h('div.gf-holeinfo');
  const windEl = h('div.gf-windbox');
  const map = new Minimap();
  const bar = timerBar({
    onSecond: (s) => {
      if (s <= 5 && s > 0) audio.tick(s <= 3);
    },
  });
  const upInfo = h('div.gf-upinfo');
  const upBar = h('div.gf-upbar', upInfo, bar.el);
  const banner = h('div.gf-banner');
  const overlay = h('div.gf-overlay');
  const emoteBox = h('div.gf-emotes');
  const hud = h(
    'div.gf-hud',
    h('div.gf-hud-top', holeInfo, windEl),
    map.el,
    upBar,
    banner,
    overlay,
    emoteBox,
  );
  stageBox.append(hud);
  root.append(stageBox);
  const stage = new GolfStage(stageBox);

  let cur = d;
  let loaded = '';
  let lastShot = 0;
  let turnPid = '';
  let poseSt: PoseState = 'idle';
  let aimNow = 0;
  let playingShot: ShotResult | null = null;
  const colors = new Map<string, number>();
  const colorOf = (pid: string) => api.player(pid).color || '#ffffff';
  const timers: number[] = [];
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

  const avatarCache = new Map<string, HTMLCanvasElement>();
  const avatarOf = (pid: string) => {
    let c = avatarCache.get(pid);
    if (!c) {
      c = api
        .avatarEl(api.player(pid), { scale: 1, react: false, facing: 'front' })
        .querySelector('canvas')!;
      avatarCache.set(pid, c);
    }
    return c;
  };

  const drawHoleInfo = (x: V<'course'>, hole: Hole) => {
    append(clear(holeInfo), [
      h('div.gf-holeno', t('golf.board.hole', { n: x.hole + 1, total: x.holes })),
      h(
        'div.gf-holesub',
        `${t('golf.board.par', { n: hole.par })} · ${t('golf.board.len', { n: Math.round(hole.length) })}`,
      ),
    ]);
    const w = x.wind;
    if (w.speed < 0.5) append(clear(windEl), [h('div.gf-windlbl', t('golf.board.calm'))]);
    else
      append(clear(windEl), [
        h('div.gf-windarrow', { style: { transform: `rotate(${w.dir}deg)` } }, '➤'),
        h('div.gf-windlbl', t('golf.board.wind', { n: w.speed })),
      ]);
  };

  const drawMap = () => {
    const x = cur;
    const tn = x.turn;
    const balls = x.balls
      .filter((b) => !b.holed && !b.picked)
      .map((b) => {
        let bx = b.x,
          by = b.y;
        if (playingShot && playingShot.pid === b.pid) {
          bx = stage.ballPos.x;
          by = stage.ballPos.y;
        }
        return {
          x: bx,
          y: by,
          color: colorOf(b.pid),
          active: b.pid === (tn?.pid ?? playingShot?.pid),
        };
      });
    const aim =
      tn && x.phase === 'aim'
        ? (() => {
            const b = x.balls.find((z) => z.pid === tn.pid)!;
            return {
              x: b.x,
              y: b.y,
              deg: tn.aimBase + aimNow,
              reach: CLUBS[tn.club].putter ? 15 : CLUBS[tn.club].carry,
            };
          })()
        : null;
    map.draw(balls, aim);
  };

  /** where the player aims, in words (as on the phone) */
  const aimText = (dist: number, clubN: number) => {
    const c = CLUBS[clubN];
    const a = Math.round(aimNow);
    if (a !== 0) return t(a > 0 ? 'golf.turn.aimRight' : 'golf.turn.aimLeft', { n: Math.abs(a) });
    return t(c.putter || dist <= c.carry * 1.08 ? 'golf.turn.atPin' : 'golf.turn.atFairway');
  };

  const drawUp = () => {
    const x = cur;
    const tn = x.turn;
    upBar.classList.toggle('hidden', !tn || x.phase !== 'aim');
    if (!tn) {
      bar.set(null);
      return;
    }
    const p = api.player(tn.pid);
    const club = CLUBS[tn.club];
    append(clear(upInfo), [
      faceEl(p, 40),
      h(
        'div.gf-upname',
        h('b', t('golf.board.up', { name: p.name })),
        h(
          'div.muted',
          `${t('golf.board.stroke', { n: tn.strokes + 1 })} · ${t(`golf.lie.${tn.lie}`)} · ${t('golf.board.toPin', { n: Math.round(tn.dist) })}`,
        ),
      ),
      h('span.chip.gf-clubchip', h('b', club.short), ` ${t(`golf.club.${club.id}`)}`),
      h('span.chip.gf-aimchip', aimText(tn.dist, tn.club)),
      poseSt !== 'idle'
        ? h(
            `span.chip.gf-pose.${poseSt}`,
            t(
              poseSt === 'settle'
                ? 'golf.board.address'
                : poseSt === 'address'
                  ? 'golf.board.ready'
                  : 'golf.board.swing',
            ),
          )
        : null,
    ]);
    bar.set(tn.endsAt);
  };

  /** under the banner: how far off, and the main reason (as on the phone) */
  const whyLine = (s: ShotResult) => {
    if (!s.why) return;
    const miss = putt(s) ? '' : missText(api, s.why);
    const r = s.why.reasons[0];
    if (!miss && !r) return;
    banner.append(
      h(
        `div.gf-banner-why${r?.k === 'good' ? '.good' : ''}`,
        miss ? h('b', miss) : null,
        r ? h('span', `${miss ? ' – ' : ''}${t(`golf.why.${r.k}`, { n: r.n ?? 0 })}`) : null,
      ),
    );
  };
  const putt = (s: ShotResult) => !!CLUBS[s.club].putter;

  const showBanner = (
    big: string,
    small: string[],
    cls = '',
    pose?: { pid: string; pose: Pose },
  ) => {
    clear(banner).className = `gf-banner show ${cls}`;
    if (pose)
      banner.append(h('div.gf-banner-av', poseCanvas(api, api.player(pose.pid), pose.pose)));
    banner.append(
      h('div.gf-banner-big', big),
      h(
        'div.gf-banner-small',
        small.map((s) => h('span.chip', s)),
      ),
    );
  };
  const hideBanner = () => (banner.className = 'gf-banner');

  const sfx = (e: ShotEvent) => {
    const at = audio.ctx?.currentTime;
    if (!at) return;
    if (e === 'bounce')
      audio.tone({ freq: 180, slide: 90, dur: 0.06, wave: 'triangle', vol: 0.12 });
    else if (e === 'tree') {
      audio.noise({ dur: 0.25, vol: 0.12, hp: 1800 });
      audio.tone({ freq: 140, slide: 70, dur: 0.08, wave: 'square', vol: 0.08 });
    } else if (e === 'splash') audio.noise({ dur: 0.6, vol: 0.18, hp: 600, lp: 3000 });
    else if (e === 'cup') {
      audio.tone({ freq: 520, dur: 0.05, wave: 'triangle', vol: 0.15 });
      audio.tone({ freq: 330, t: at + 0.08, dur: 0.08, wave: 'triangle', vol: 0.15 });
    } else if (e === 'lip')
      audio.tone({ freq: 700, slide: 400, dur: 0.1, wave: 'triangle', vol: 0.12 });
    else if (e === 'pin') audio.tone({ freq: 1400, dur: 0.15, wave: 'sine', vol: 0.12 });
  };

  const playShot = (s: ShotResult) => {
    playingShot = s;
    hideBanner();
    upBar.classList.add('hidden');
    bar.set(null);
    const putt = !!CLUBS[s.club].putter;
    stage.ready.then(() => {
      if (stage.hole === null) return;
      stage.playShot(s, {
        onImpact() {
          if (putt) audio.tone({ freq: 900, dur: 0.04, wave: 'triangle', vol: 0.15 });
          else {
            audio.tone({ freq: 1200, slide: 300, dur: 0.07, wave: 'square', vol: 0.14 });
            audio.whoosh();
          }
        },
        onEvent: sfx,
        onRest() {
          const p = api.player(s.pid);
          const chips: string[] = [];
          if (!putt) chips.push(t('golf.shot.carry', { n: s.carry }));
          chips.push(t('golf.shot.total', { n: s.total }));
          if (s.swing && !s.swing.meter) chips.push(t('golf.shot.club', { n: s.clubKmh }));
          chips.push(t('golf.shot.ball', { n: s.ballKmh }));
          if (s.auto) chips.push(t('golf.board.auto'));
          if (s.outcome) {
            const good = ['holeInOne', 'albatross', 'eagle', 'birdie'].includes(s.outcome);
            if (good) audio.fanfare();
            else if (s.outcome === 'par') audio.achievement();
            else audio.sad();
            showBanner(
              t(`golf.score.${s.outcome}`),
              [p.name, ...(s.gimme ? [t('golf.shot.gimme')] : [])],
              `o-${s.outcome}`,
              {
                pid: s.pid,
                pose: s.pose,
              },
            );
            if (good) stage.ready.then(() => confetti(stageBox));
          } else if (s.penalty) {
            audio.buzzer();
            showBanner(t(`golf.shot.${s.penalty}`), [p.name], 'pen', { pid: s.pid, pose: s.pose });
          } else {
            if (s.total >= 230) audio.achievement();
            else audio.ding();
            showBanner(`${s.total} m`, [t(`golf.lie.${s.lie}`), ...chips.slice(0, 3)], '', {
              pid: s.pid,
              pose: s.pose,
            });
            whyLine(s);
          }
          drawMap();
        },
      });
    });
  };

  const showOverlay = (x: V<'course'>) => {
    clear(overlay);
    overlay.classList.toggle('show', x.phase === 'card' || x.phase === 'done');
    if (x.phase === 'card' || x.phase === 'done') {
      hideBanner();
      overlay.append(scorecard(api, x.cards, x.pars, x.holes, x.hole, x.phase === 'done'));
      if (x.phase === 'done') overlay.prepend(h('div.gf-done.pop-in', t('golf.board.done')));
      stage.ready.then(() => stage.orbit());
    }
  };

  function draw(x: V<'course'>) {
    const prev = cur;
    cur = x;
    for (const pid of x.order) colors.set(pid, parseInt(colorOf(pid).slice(1), 16));
    const holeKey = `${x.seed}:${x.hole}`;
    const hole = makeHole(x.seed, x.hole);
    if (holeKey !== loaded) {
      loaded = holeKey;
      map.load(hole);
      playingShot = null;
      turnPid = '';
      hideBanner();
      stage.ready.then(() => {
        stage.loadHole(x.seed, x.hole);
        if (cur.phase === 'flyover') stage.flyover(FLYOVER_MS);
        aimTurn(cur);
        stage.setOthers(cur.balls, colors, cur.turn?.pid ?? null);
      });
      if (x.phase === 'flyover') audio.whoosh();
    }
    drawHoleInfo(x, hole);
    if (x.shot && x.shot.id !== lastShot) {
      lastShot = x.shot.id;
      playShot(x.shot);
    }
    if (x.phase === 'flyover' && prev.phase !== 'flyover' && holeKey === loaded)
      stage.ready.then(() => stage.flyover(FLYOVER_MS));
    if (x.phase === 'aim' && x.turn) {
      if (x.turn.pid !== turnPid || prev.phase !== 'aim') {
        poseSt = 'idle';
        aimNow = x.turn.aim;
        stage.ready.then(() => aimTurn(cur));
      }
    }
    turnPid = x.phase === 'aim' && x.turn ? x.turn.pid : '';
    stage.ready.then(() =>
      stage.setOthers(cur.balls, colors, cur.turn?.pid ?? playingShot?.pid ?? null),
    );
    showOverlay(x);
    drawUp();
    drawMap();
  }

  /** The player at turn steps up to the ball. */
  function aimTurn(x: V<'course'>) {
    if (!x.turn || x.phase !== 'aim' || !stage.hole) return;
    const tn = x.turn;
    const b = x.balls.find((z) => z.pid === tn.pid);
    if (!b) return;
    playingShot = null;
    hideBanner();
    const p = api.player(tn.pid);
    stage.setGolfer(avatarOf(tn.pid), { color: p.color || '#ff4f9a' }, tn.lefty);
    stage.aim({ x: b.x, y: b.y }, tn.aimBase + tn.aim, tn.club);
    audio.blip();
    // selfies and gear arrive late: paint the golfer again a few times
    for (const ms of [400, 1200, 3000]) later(ms, () => stage.refreshGolfer());
  }

  // the map follows the ball in flight
  let mapRaf = 0;
  const mapLoop = () => {
    if (playingShot) drawMap();
    mapRaf = window.setTimeout(mapLoop, 120) as unknown as number;
  };
  mapLoop();

  draw(d);
  let emoteSide = 0;
  return {
    update: draw,
    onEvent(e: GolfHostEvent) {
      const tn = cur.turn;
      if (e.e === 'practice' || !tn || e.pid !== tn.pid || cur.phase !== 'aim') return;
      if (e.e === 'pose') {
        if (e.st !== poseSt) {
          if (e.st === 'address') audio.blip();
          poseSt = e.st;
          drawUp();
        }
        stage.setTheta(e.st === 'swing' ? e.th : 0);
        // thumb on the grip: from down the line to face-on at the golfer
        stage.setView(e.st === 'idle' ? 'line' : 'face');
      } else if (e.e === 'aim') {
        aimNow = e.aim;
        stage.setAimDeg(tn.aimBase + e.aim);
        drawUp();
        drawMap();
      } else if (e.e === 'club') {
        cur = { ...cur, turn: { ...tn, club: e.club, aimBase: e.aimBase } };
        stage.setClub(e.club, e.aimBase + aimNow);
        audio.click();
        drawUp();
        drawMap();
      }
    },
    onEmote(pid: string, emote: Emote) {
      if (emoteBox.childElementCount > 12) return true;
      const side = emoteSide++ % 2 ? 'right' : 'left';
      const el = h(
        `div.gf-emote.${side}`,
        { style: { [side]: `${2 + Math.random() * 9}%`, animationDuration: `${EMOTE_MS}ms` } },
        emoteImg(emote, 64),
        faceEl(api.player(pid), 28),
      );
      emoteBox.append(el);
      setTimeout(() => el.remove(), EMOTE_MS);
      return true;
    },
    destroy() {
      clearTimeout(mapRaf);
      for (const id of timers) clearTimeout(id);
      bar.stop();
      stage.destroy();
    },
  };
}

/** Pixel confetti over the stage. */
function confetti(box: HTMLElement) {
  const colors = ['#ffe14d', '#ff4057', '#4fd1ff', '#7dff6a', '#ff9f1c', '#ffffff'];
  const layer = h('div.gf-confetti');
  for (let i = 0; i < 70; i++) {
    layer.append(
      h('i', {
        style: {
          left: `${Math.random() * 100}%`,
          background: colors[i % colors.length],
          animationDelay: `${Math.random() * 0.6}s`,
          animationDuration: `${1.6 + Math.random() * 1.4}s`,
          '--dx': `${(Math.random() - 0.5) * 160}px`,
        },
      }),
    );
  }
  box.append(layer);
  setTimeout(() => layer.remove(), 3500);
}
